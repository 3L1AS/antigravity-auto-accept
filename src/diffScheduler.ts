export type TriggerReason = 'event' | 'poll' | 'manual';

export interface SchedulerConfig {
  enabled: boolean;
  debounceMs: number;
  pollIntervalMs: number;
  typingCooldownMs: number;
  postTriggerIgnoreMs?: number;
}

export interface SchedulerClock {
  now(): number;
  setTimeout(fn: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
}

const DEFAULT_CLOCK: SchedulerClock = {
  now: () => Date.now(),
  setTimeout: (fn, ms) => globalThis.setTimeout(fn, ms),
  clearTimeout: (handle) => globalThis.clearTimeout(handle as ReturnType<typeof setTimeout>)
};

const DEFAULT_POST_TRIGGER_IGNORE_MS = 300;

export class DiffScheduler {
  private config: Required<SchedulerConfig>;
  private readonly onTrigger: (reason: TriggerReason) => Promise<boolean>;
  private readonly clock: SchedulerClock;

  private debounceTimer: unknown = null;
  private pollTimer: unknown = null;
  private lastUserActivityAt = -Infinity;
  private ignoreActivityUntil = -Infinity;
  private inFlight = false;
  private started = false;
  private disposed = false;

  constructor(
    config: SchedulerConfig,
    onTrigger: (reason: TriggerReason) => Promise<boolean>,
    clock: SchedulerClock = DEFAULT_CLOCK
  ) {
    this.config = {
      enabled: config.enabled,
      debounceMs: Math.max(200, config.debounceMs),
      pollIntervalMs: config.pollIntervalMs <= 0 ? 0 : Math.max(500, config.pollIntervalMs),
      typingCooldownMs: Math.max(0, config.typingCooldownMs),
      postTriggerIgnoreMs: Math.max(0, config.postTriggerIgnoreMs ?? DEFAULT_POST_TRIGGER_IGNORE_MS)
    };
    this.onTrigger = onTrigger;
    this.clock = clock;
  }

  get enabled(): boolean {
    return this.config.enabled;
  }

  start(): void {
    if (this.disposed) {
      return;
    }
    this.started = true;
    this.scheduleNextPoll();
  }

  setEnabled(enabled: boolean): void {
    this.updateConfig({ enabled });
  }

  updateConfig(partial: Partial<SchedulerConfig>): void {
    if (this.disposed) {
      return;
    }
    this.config = {
      enabled: partial.enabled ?? this.config.enabled,
      debounceMs: partial.debounceMs !== undefined ? Math.max(200, partial.debounceMs) : this.config.debounceMs,
      pollIntervalMs:
        partial.pollIntervalMs !== undefined
          ? partial.pollIntervalMs <= 0
            ? 0
            : Math.max(500, partial.pollIntervalMs)
          : this.config.pollIntervalMs,
      typingCooldownMs:
        partial.typingCooldownMs !== undefined
          ? Math.max(0, partial.typingCooldownMs)
          : this.config.typingCooldownMs,
      postTriggerIgnoreMs:
        partial.postTriggerIgnoreMs !== undefined
          ? Math.max(0, partial.postTriggerIgnoreMs)
          : this.config.postTriggerIgnoreMs
    };

    if (!this.config.enabled) {
      this.clearDebounceTimer();
      this.clearPollTimer();
    } else if (this.started) {
      this.clearPollTimer();
      this.scheduleNextPoll();
    }
  }

  notifyUserEditing(): void {
    if (this.disposed) {
      return;
    }
    this.lastUserActivityAt = this.clock.now();
  }

  notifyWorkspaceActivity(): void {
    if (this.disposed || !this.started || !this.config.enabled) {
      return;
    }
    if (this.inFlight || this.clock.now() < this.ignoreActivityUntil) {
      return;
    }
    this.scheduleDebouncedEvent(this.config.debounceMs);
  }

  async triggerNow(): Promise<boolean> {
    if (this.disposed || this.inFlight) {
      return false;
    }
    return this.executeTrigger('manual');
  }

  dispose(): void {
    if (this.disposed) {
      return;
    }
    this.disposed = true;
    this.clearDebounceTimer();
    this.clearPollTimer();
  }

  private scheduleDebouncedEvent(delayMs: number): void {
    this.clearDebounceTimer();
    this.debounceTimer = this.clock.setTimeout(() => {
      this.debounceTimer = null;
      void this.handleDebouncedEvent();
    }, delayMs);
  }

  private async handleDebouncedEvent(): Promise<void> {
    if (this.disposed || !this.config.enabled) {
      return;
    }

    const remainingCooldown = this.remainingTypingCooldownMs();
    if (remainingCooldown > 0) {
      this.scheduleDebouncedEvent(remainingCooldown);
      return;
    }

    if (this.inFlight) {
      return;
    }

    await this.executeTrigger('event');
  }

  private scheduleNextPoll(): void {
    this.clearPollTimer();
    if (this.disposed || !this.started || !this.config.enabled || this.config.pollIntervalMs <= 0) {
      return;
    }

    this.pollTimer = this.clock.setTimeout(() => {
      this.pollTimer = null;
      void this.handlePollTick();
    }, this.config.pollIntervalMs);
  }

  private async handlePollTick(): Promise<void> {
    if (this.disposed || !this.config.enabled) {
      return;
    }

    if (!this.inFlight && this.remainingTypingCooldownMs() <= 0) {
      await this.executeTrigger('poll');
    }

    this.scheduleNextPoll();
  }

  private remainingTypingCooldownMs(): number {
    if (this.config.typingCooldownMs <= 0) {
      return 0;
    }
    const elapsed = this.clock.now() - this.lastUserActivityAt;
    return Math.max(0, this.config.typingCooldownMs - elapsed);
  }

  private async executeTrigger(reason: TriggerReason): Promise<boolean> {
    this.inFlight = true;
    try {
      return await this.onTrigger(reason);
    } finally {
      this.inFlight = false;
      this.ignoreActivityUntil = this.clock.now() + this.config.postTriggerIgnoreMs;
    }
  }

  private clearDebounceTimer(): void {
    if (this.debounceTimer !== null) {
      this.clock.clearTimeout(this.debounceTimer);
      this.debounceTimer = null;
    }
  }

  private clearPollTimer(): void {
    if (this.pollTimer !== null) {
      this.clock.clearTimeout(this.pollTimer);
      this.pollTimer = null;
    }
  }
}
