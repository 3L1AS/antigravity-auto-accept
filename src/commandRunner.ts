import type { TriggerReason } from './diffScheduler.js';

export const ANTIGRAVITY_ACCEPT_ALL_COMMAND = 'antigravity.acceptAllChanges';

export interface CommandApi {
  getCommands(filterInternal?: boolean): PromiseLike<string[]>;
  executeCommand(command: string, ...rest: unknown[]): PromiseLike<unknown>;
}

export interface AcceptRunResult {
  available: boolean;
  executed: boolean;
  error?: string;
}

export class AntigravityCommandRunner {
  private readonly api: CommandApi;
  private available = false;
  private count = 0;

  constructor(api: CommandApi) {
    this.api = api;
  }

  get isAvailable(): boolean {
    return this.available;
  }

  get executionCount(): number {
    return this.count;
  }

  async checkAvailability(): Promise<boolean> {
    try {
      const commands = await this.api.getCommands(true);
      this.available = commands.includes(ANTIGRAVITY_ACCEPT_ALL_COMMAND);
      return this.available;
    } catch {
      this.available = false;
      return false;
    }
  }

  async acceptAll(_reason: TriggerReason): Promise<AcceptRunResult> {
    if (!this.available) {
      const found = await this.checkAvailability();
      if (!found) {
        return { available: false, executed: false };
      }
    }

    try {
      await this.api.executeCommand(ANTIGRAVITY_ACCEPT_ALL_COMMAND);
      this.count++;
      return { available: true, executed: true };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      return { available: true, executed: false, error: message };
    }
  }
}
