import * as vscode from 'vscode';

export interface StatusBarState {
  enabled: boolean;
  commandAvailable: boolean;
  activeAcceptCount: number;
  debounceMs: number;
  pollIntervalMs: number;
  typingCooldownMs: number;
}

const OPEN_SETTINGS_URI = `command:workbench.action.openSettings?${encodeURIComponent(
  JSON.stringify(['antigravityAutoAccept'])
)}`;

export class StatusBarController implements vscode.Disposable {
  private readonly item: vscode.StatusBarItem;
  private readonly toggleCommandId: string;
  private readonly acceptNowCommandId: string;
  private readonly showLogCommandId: string;

  constructor(toggleCommandId: string, acceptNowCommandId: string, showLogCommandId: string) {
    this.toggleCommandId = toggleCommandId;
    this.acceptNowCommandId = acceptNowCommandId;
    this.showLogCommandId = showLogCommandId;
    this.item = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, 100);
    this.item.name = 'Antigravity Auto Accept Diffs';
    this.item.command = toggleCommandId;
    this.item.show();
  }

  update(state: StatusBarState): void {
    const modeSummary =
      state.pollIntervalMs > 0
        ? `Event-driven (${state.debounceMs}ms) + fallback poll (${state.pollIntervalMs}ms)`
        : `Event-driven only (${state.debounceMs}ms debounce)`;

    if (!state.enabled) {
      this.item.text = '$(circle-slash) Auto Accept: OFF';
      this.item.backgroundColor = undefined;
      this.item.color = new vscode.ThemeColor('disabledForeground');
      this.item.tooltip = this.buildTooltip(
        '$(circle-slash) **Antigravity Auto Accept Diffs** — `OFF`',
        [
          `Auto-accept is paused. Click the status bar item to turn it back **ON**.`,
          `Mode: ${modeSummary}`,
          `Accepted runs this session: **${state.activeAcceptCount}**`
        ],
        false
      );
      return;
    }

    if (!state.commandAvailable) {
      this.item.text = '$(warning) Auto Accept: Waiting';
      this.item.backgroundColor = new vscode.ThemeColor('statusBarItem.warningBackground');
      this.item.color = new vscode.ThemeColor('statusBarItem.warningForeground');
      this.item.tooltip = this.buildTooltip(
        '$(warning) **Antigravity Auto Accept Diffs** — `Waiting`',
        [
          `Waiting for Antigravity to register \`antigravity.acceptAllChanges\`.`,
          `Make sure you are running **Antigravity IDE (v2.6+)** or **VS Code** with the official Google Antigravity extension.`
        ],
        true
      );
      return;
    }

    this.item.text = '$(check-all) Auto Accept: ON';
    this.item.backgroundColor = undefined;
    this.item.color = undefined;
    this.item.tooltip = this.buildTooltip(
      '$(check-all) **Antigravity Auto Accept Diffs** — `ON`',
      [
        `Automatically clears pending inline file diffs via \`antigravity.acceptAllChanges\`.`,
        `Mode: ${modeSummary} · Typing guard: ${state.typingCooldownMs}ms`,
        `Accepted runs this session: **${state.activeAcceptCount}**`
      ],
      true
    );
  }

  private buildTooltip(header: string, lines: readonly string[], isEnabled: boolean): vscode.MarkdownString {
    const toggleLabel = isEnabled ? 'Pause' : 'Turn ON';
    const actions = [
      `[${toggleLabel}](command:${this.toggleCommandId})`,
      `[Accept Now](command:${this.acceptNowCommandId})`,
      `[Show Log](command:${this.showLogCommandId})`,
      `[Settings](${OPEN_SETTINGS_URI})`
    ].join('  ·  ');

    const md = new vscode.MarkdownString(`${header}\n\n${lines.join('\n\n')}\n\n---\n\n${actions}`, true);
    md.supportThemeIcons = true;
    md.isTrusted = {
      enabledCommands: [
        this.toggleCommandId,
        this.acceptNowCommandId,
        this.showLogCommandId,
        'workbench.action.openSettings'
      ]
    };
    return md;
  }

  dispose(): void {
    this.item.dispose();
  }
}
