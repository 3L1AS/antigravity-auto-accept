import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  ANTIGRAVITY_ACCEPT_ALL_COMMAND,
  AntigravityCommandRunner,
  type CommandApi
} from '../src/commandRunner.js';

describe('AntigravityCommandRunner', () => {
  it('detects and executes antigravity.acceptAllChanges when registered', async () => {
    const executed: string[] = [];
    const api: CommandApi = {
      getCommands: async () => ['workbench.action.files.save', ANTIGRAVITY_ACCEPT_ALL_COMMAND],
      executeCommand: async (cmd) => {
        executed.push(cmd);
        return undefined;
      }
    };

    const runner = new AntigravityCommandRunner(api);
    const result = await runner.acceptAll('event');

    assert.deepEqual(result, { available: true, executed: true });
    assert.equal(runner.isAvailable, true);
    assert.equal(runner.executionCount, 1);
    assert.equal(runner.activeAcceptCount, 1);
    assert.equal(runner.pollCheckCount, 0);
    assert.deepEqual(executed, [ANTIGRAVITY_ACCEPT_ALL_COMMAND]);
  });

  it('tracks active accepts (event/manual) separately from silent poll checks', async () => {
    const api: CommandApi = {
      getCommands: async () => [ANTIGRAVITY_ACCEPT_ALL_COMMAND],
      executeCommand: async () => undefined
    };

    const runner = new AntigravityCommandRunner(api);
    await runner.acceptAll('event');
    await runner.acceptAll('poll');
    await runner.acceptAll('poll');
    await runner.acceptAll('manual');

    assert.equal(runner.activeAcceptCount, 2);
    assert.equal(runner.pollCheckCount, 2);
    assert.equal(runner.executionCount, 4);
  });

  it('handles missing command gracefully and picks it up on lazy activation', async () => {
    let registered = false;
    const executed: string[] = [];
    const api: CommandApi = {
      getCommands: async () => (registered ? [ANTIGRAVITY_ACCEPT_ALL_COMMAND] : ['other.command']),
      executeCommand: async (cmd) => {
        executed.push(cmd);
        return undefined;
      }
    };

    const runner = new AntigravityCommandRunner(api);
    const first = await runner.acceptAll('poll');
    assert.deepEqual(first, { available: false, executed: false });
    assert.equal(runner.isAvailable, false);
    assert.equal(runner.executionCount, 0);

    registered = true;
    const second = await runner.acceptAll('event');
    assert.deepEqual(second, { available: true, executed: true });
    assert.equal(runner.isAvailable, true);
    assert.equal(runner.activeAcceptCount, 1);
    assert.equal(runner.pollCheckCount, 0);
    assert.deepEqual(executed, [ANTIGRAVITY_ACCEPT_ALL_COMMAND]);
  });

  it('catches execution errors and returns them without rejecting', async () => {
    const api: CommandApi = {
      getCommands: async () => [ANTIGRAVITY_ACCEPT_ALL_COMMAND],
      executeCommand: async () => {
        throw new Error('command failed');
      }
    };

    const runner = new AntigravityCommandRunner(api);
    const result = await runner.acceptAll('manual');

    assert.equal(result.available, true);
    assert.equal(result.executed, false);
    assert.equal(result.error, 'command failed');
    assert.equal(runner.executionCount, 0);
    assert.equal(runner.activeAcceptCount, 0);
  });
});
