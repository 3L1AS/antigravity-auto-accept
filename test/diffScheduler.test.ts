import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { DiffScheduler, type SchedulerClock, type TriggerReason } from '../src/diffScheduler.js';

interface ScheduledTimer {
  id: number;
  runAt: number;
  fn: () => void;
  cleared: boolean;
}

class FakeClock implements SchedulerClock {
  private currentTime = 10_000;
  private nextId = 1;
  private timers: ScheduledTimer[] = [];

  now(): number {
    return this.currentTime;
  }

  setTimeout(fn: () => void, ms: number): unknown {
    const timer: ScheduledTimer = {
      id: this.nextId++,
      runAt: this.currentTime + Math.max(0, ms),
      fn,
      cleared: false
    };
    this.timers.push(timer);
    return timer.id;
  }

  clearTimeout(handle: unknown): void {
    const t = this.timers.find((x) => x.id === handle);
    if (t) {
      t.cleared = true;
    }
  }

  async advanceBy(ms: number): Promise<void> {
    const target = this.currentTime + ms;
    while (true) {
      const next = this.timers
        .filter((t) => !t.cleared && t.runAt <= target)
        .sort((a, b) => a.runAt - b.runAt || a.id - b.id)[0];

      if (!next) {
        break;
      }

      next.cleared = true;
      this.currentTime = next.runAt;
      next.fn();
      // Flush microtasks so async triggers settle before evaluating subsequent timers.
      await Promise.resolve();
      await Promise.resolve();
    }
    this.currentTime = target;
  }
}

describe('DiffScheduler', () => {
  it('coalesces rapid workspace activity bursts into one debounced trigger', async () => {
    const clock = new FakeClock();
    const reasons: TriggerReason[] = [];
    const scheduler = new DiffScheduler(
      { enabled: true, debounceMs: 1000, pollIntervalMs: 0, typingCooldownMs: 2000 },
      async (reason) => {
        reasons.push(reason);
        return true;
      },
      clock
    );

    scheduler.start();
    scheduler.notifyWorkspaceActivity();
    await clock.advanceBy(500);
    scheduler.notifyWorkspaceActivity();
    await clock.advanceBy(500);
    assert.deepEqual(reasons, []);

    await clock.advanceBy(500);
    assert.deepEqual(reasons, ['event']);
    scheduler.dispose();
  });

  it('defers debounced event trigger during typing cooldown and runs once cooldown expires', async () => {
    const clock = new FakeClock();
    const reasons: TriggerReason[] = [];
    const scheduler = new DiffScheduler(
      { enabled: true, debounceMs: 500, pollIntervalMs: 0, typingCooldownMs: 2000 },
      async (reason) => {
        reasons.push(reason);
        return true;
      },
      clock
    );

    scheduler.start();
    scheduler.notifyUserEditing();
    scheduler.notifyWorkspaceActivity();

    await clock.advanceBy(1500);
    assert.deepEqual(reasons, []);

    await clock.advanceBy(600);
    assert.deepEqual(reasons, ['event']);
    scheduler.dispose();
  });

  it('runs periodic fallback poll and skips silently while typing cooldown is active', async () => {
    const clock = new FakeClock();
    const reasons: TriggerReason[] = [];
    const scheduler = new DiffScheduler(
      { enabled: true, debounceMs: 1000, pollIntervalMs: 2000, typingCooldownMs: 1500 },
      async (reason) => {
        reasons.push(reason);
        return true;
      },
      clock
    );

    scheduler.start();
    await clock.advanceBy(2000);
    assert.deepEqual(reasons, ['poll']);

    // Simulate typing shortly before the next poll tick at +4000ms.
    await clock.advanceBy(1500);
    scheduler.notifyUserEditing();
    await clock.advanceBy(500);
    assert.deepEqual(reasons, ['poll']);

    // Next poll tick at +6000ms (2500ms after typing) should fire.
    await clock.advanceBy(2000);
    assert.deepEqual(reasons, ['poll', 'poll']);
    scheduler.dispose();
  });

  it('disables polling when pollIntervalMs is 0', async () => {
    const clock = new FakeClock();
    const reasons: TriggerReason[] = [];
    const scheduler = new DiffScheduler(
      { enabled: true, debounceMs: 500, pollIntervalMs: 0, typingCooldownMs: 1000 },
      async (reason) => {
        reasons.push(reason);
        return true;
      },
      clock
    );

    scheduler.start();
    await clock.advanceBy(10_000);
    assert.deepEqual(reasons, []);
    scheduler.dispose();
  });

  it('prevents overlapping executions via re-entrancy lock', async () => {
    const clock = new FakeClock();
    let resolveFirst!: () => void;
    let calls = 0;

    const scheduler = new DiffScheduler(
      { enabled: true, debounceMs: 500, pollIntervalMs: 1000, typingCooldownMs: 0 },
      async () => {
        calls++;
        if (calls === 1) {
          await new Promise<void>((resolve) => {
            resolveFirst = resolve;
          });
        }
        return true;
      },
      clock
    );

    scheduler.start();
    await clock.advanceBy(1000);
    assert.equal(calls, 1);

    // Manual trigger and another poll tick while first is still in flight should be skipped.
    const manualDuringFlight = await scheduler.triggerNow();
    assert.equal(manualDuringFlight, false);
    await clock.advanceBy(1000);
    assert.equal(calls, 1);

    resolveFirst();
    await Promise.resolve();
    await Promise.resolve();

    const manualAfter = await scheduler.triggerNow();
    assert.equal(manualAfter, true);
    assert.equal(calls, 2);
    scheduler.dispose();
  });

  it('ignores workspace activity echoes during trigger and within postTriggerIgnoreMs', async () => {
    const clock = new FakeClock();
    const reasons: TriggerReason[] = [];
    let scheduler!: DiffScheduler;

    scheduler = new DiffScheduler(
      { enabled: true, debounceMs: 500, pollIntervalMs: 0, typingCooldownMs: 0, postTriggerIgnoreMs: 300 },
      async (reason) => {
        reasons.push(reason);
        // Echo event fired while trigger is running:
        scheduler.notifyWorkspaceActivity();
        return true;
      },
      clock
    );

    scheduler.start();
    scheduler.notifyWorkspaceActivity();
    await clock.advanceBy(500);
    assert.deepEqual(reasons, ['event']);

    // Echo event fired 100ms after completion should also be ignored:
    await clock.advanceBy(100);
    scheduler.notifyWorkspaceActivity();
    await clock.advanceBy(1000);
    assert.deepEqual(reasons, ['event']);

    // Event after ignore window should fire normally:
    scheduler.notifyWorkspaceActivity();
    await clock.advanceBy(500);
    assert.deepEqual(reasons, ['event', 'event']);
    scheduler.dispose();
  });

  it('triggerNow bypasses typing cooldown', async () => {
    const clock = new FakeClock();
    const reasons: TriggerReason[] = [];
    const scheduler = new DiffScheduler(
      { enabled: true, debounceMs: 500, pollIntervalMs: 0, typingCooldownMs: 5000 },
      async (reason) => {
        reasons.push(reason);
        return true;
      },
      clock
    );

    scheduler.start();
    scheduler.notifyUserEditing();
    const ran = await scheduler.triggerNow();
    assert.equal(ran, true);
    assert.deepEqual(reasons, ['manual']);
    scheduler.dispose();
  });

  it('cancels pending timers on setEnabled(false) and dispose()', async () => {
    const clock = new FakeClock();
    const reasons: TriggerReason[] = [];
    const scheduler = new DiffScheduler(
      { enabled: true, debounceMs: 500, pollIntervalMs: 1000, typingCooldownMs: 0 },
      async (reason) => {
        reasons.push(reason);
        return true;
      },
      clock
    );

    scheduler.start();
    scheduler.notifyWorkspaceActivity();
    scheduler.setEnabled(false);
    await clock.advanceBy(5000);
    assert.deepEqual(reasons, []);

    scheduler.setEnabled(true);
    scheduler.notifyWorkspaceActivity();
    scheduler.dispose();
    await clock.advanceBy(5000);
    assert.deepEqual(reasons, []);
  });
});
