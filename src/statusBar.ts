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
    const detailLines = [
      `Event-driven: \`${state.debounceMs}ms\``,
      `Fallback poll: ${state.pollIntervalMs > 0 ? `\`${state.pollIntervalMs}ms\`` : '`Off`'}`,
      `Typing guard: \`${state.typingCooldownMs}ms\``,
      `Accepted runs: **${state.activeAcceptCount}**`
    ];

    if (!state.enabled) {
      this.item.text = '$(circle-slash) Auto Accept: OFF';
      this.item.backgroundColor = undefined;
      this.item.color = new vscode.ThemeColor('disabledForeground');
      this.item.tooltip = this.buildTooltip(
        '$(circle-slash) **Antigravity Auto Accept** — `OFF`',
        detailLines,
        false
      );
      return;
    }

    if (!state.commandAvailable) {
      this.item.text = '$(warning) Auto Accept: Waiting';
      this.item.backgroundColor = new vscode.ThemeColor('statusBarItem.warningBackground');
      this.item.color = new vscode.ThemeColor('statusBarItem.warningForeground');
      this.item.tooltip = this.buildTooltip(
        '$(warning) **Antigravity Auto Accept** — `Waiting`',
        [
          `Waiting for \`antigravity.acceptAllChanges\``,
          `Requires Antigravity IDE or VS Code extension`
        ],
        true
      );
      return;
    }

    this.item.text = '$(check-all) Auto Accept: ON';
    this.item.backgroundColor = undefined;
    this.item.color = undefined;
    this.item.tooltip = this.buildTooltip(
      '$(check-all) **Antigravity Auto Accept** — `ON`',
      detailLines,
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
    ].join(' · ');

    const body = lines.join('  \n');
    const md = new vscode.MarkdownString(`${header}\n\n${body}\n\n---\n\n${actions}`, true);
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
