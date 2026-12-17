import * as vscode from 'vscode';

export interface StatusBarState {
  enabled: boolean;
  commandAvailable: boolean;
  executionCount: number;
  debounceMs: number;
  pollIntervalMs: number;
}

export class StatusBarController implements vscode.Disposable {
  private readonly item: vscode.StatusBarItem;

  constructor(toggleCommandId: string) {
    this.item = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, 100);
    this.item.command = toggleCommandId;
    this.item.show();
  }

  update(state: StatusBarState): void {
    const modeSummary =
      state.pollIntervalMs > 0
        ? `debounce ${state.debounceMs}ms + poll ${state.pollIntervalMs}ms`
        : `event-driven (debounce ${state.debounceMs}ms)`;

    if (!state.enabled) {
      this.item.text = '$(circle-slash) Auto Accept: OFF';
      this.item.backgroundColor = undefined;
      this.item.color = new vscode.ThemeColor('disabledForeground');
      this.item.tooltip =
        `Antigravity Auto Accept Diffs: OFF\n` +
        `Click to enable (${modeSummary})\n` +
        `Session runs: ${state.executionCount}`;
      return;
    }

    if (!state.commandAvailable) {
      this.item.text = '$(warning) Auto Accept: Waiting';
      this.item.backgroundColor = new vscode.ThemeColor('statusBarItem.warningBackground');
      this.item.color = new vscode.ThemeColor('statusBarItem.warningForeground');
      this.item.tooltip =
        `Antigravity Auto Accept Diffs: Waiting for Antigravity\n` +
        `Command "antigravity.acceptAllChanges" is not registered yet.\n` +
        `Click to turn OFF.`;
      return;
    }

    this.item.text = '$(check-all) Auto Accept: ON';
    this.item.backgroundColor = undefined;
    this.item.color = undefined;
    this.item.tooltip =
      `Antigravity Auto Accept Diffs: ON\n` +
      `Mode: ${modeSummary}\n` +
      `Session runs: ${state.executionCount}\n` +
      `Click to turn OFF`;
  }

  dispose(): void {
    this.item.dispose();
  }
}
