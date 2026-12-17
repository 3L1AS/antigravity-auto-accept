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
  private activeAccepts = 0;
  private pollChecks = 0;

  constructor(api: CommandApi) {
    this.api = api;
  }

  get isAvailable(): boolean {
    return this.available;
  }

  get activeAcceptCount(): number {
    return this.activeAccepts;
  }

  get pollCheckCount(): number {
    return this.pollChecks;
  }

  get executionCount(): number {
    return this.activeAccepts + this.pollChecks;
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

  async acceptAll(reason: TriggerReason): Promise<AcceptRunResult> {
    if (!this.available) {
      const found = await this.checkAvailability();
      if (!found) {
        return { available: false, executed: false };
      }
    }

    try {
      await this.api.executeCommand(ANTIGRAVITY_ACCEPT_ALL_COMMAND);
      if (reason === 'poll') {
        this.pollChecks++;
      } else {
        this.activeAccepts++;
      }
      return { available: true, executed: true };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      return { available: true, executed: false, error: message };
    }
  }
}
