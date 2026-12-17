import * as vscode from 'vscode';
import { ANTIGRAVITY_ACCEPT_ALL_COMMAND, AntigravityCommandRunner } from './commandRunner.js';
import { DiffScheduler, type TriggerReason } from './diffScheduler.js';
import { findSensitiveMatches, normalizePath } from './sensitiveAudit.js';
import { StatusBarController } from './statusBar.js';

const CONFIG_SECTION = 'antigravityAutoAccept';
const CMD_TOGGLE = 'antigravityAutoAccept.toggle';
const CMD_ACCEPT_NOW = 'antigravityAutoAccept.acceptNow';
const CMD_SHOW_LOG = 'antigravityAutoAccept.showLog';

const DEFAULT_SENSITIVE_PATTERNS = [
  '.env*',
  '**/secrets/**',
  '.github/workflows/**',
  '**/hooks.json',
  '**/mcp_config.json'
];

type LogLevel = 'minimal' | 'verbose';

interface ExtensionSettings {
  enabled: boolean;
  debounceMs: number;
  pollIntervalMs: number;
  typingCooldownMs: number;
  sensitiveLogPatterns: string[];
  logLevel: LogLevel;
}

function readSettings(): ExtensionSettings {
  const cfg = vscode.workspace.getConfiguration(CONFIG_SECTION);
  const rawDebounce = Number(cfg.get<number>('debounceMs', 1200));
  const rawPoll = Number(cfg.get<number>('pollIntervalMs', 2500));
  const rawTyping = Number(cfg.get<number>('typingCooldownMs', 2000));
  const rawPatterns = cfg.get<string[]>('sensitiveLogPatterns', DEFAULT_SENSITIVE_PATTERNS);
  const rawLogLevel = cfg.get<string>('logLevel', 'minimal');

  return {
    enabled: cfg.get<boolean>('enabled', true),
    debounceMs: Number.isFinite(rawDebounce) ? Math.max(200, rawDebounce) : 1200,
    pollIntervalMs: Number.isFinite(rawPoll) ? (rawPoll <= 0 ? 0 : Math.max(500, rawPoll)) : 2500,
    typingCooldownMs: Number.isFinite(rawTyping) ? Math.max(0, rawTyping) : 2000,
    sensitiveLogPatterns: Array.isArray(rawPatterns) ? rawPatterns : DEFAULT_SENSITIVE_PATTERNS,
    logLevel: rawLogLevel === 'verbose' ? 'verbose' : 'minimal'
  };
}

function settingsEqual(a: ExtensionSettings, b: ExtensionSettings): boolean {
  return (
    a.enabled === b.enabled &&
    a.debounceMs === b.debounceMs &&
    a.pollIntervalMs === b.pollIntervalMs &&
    a.typingCooldownMs === b.typingCooldownMs &&
    a.logLevel === b.logLevel &&
    a.sensitiveLogPatterns.length === b.sensitiveLogPatterns.length &&
    a.sensitiveLogPatterns.every((p, i) => p === b.sensitiveLogPatterns[i])
  );
}

function isIgnoredWorkspacePath(relativePath: string): boolean {
  const normalized = normalizePath(relativePath);
  return (
    normalized === '.git' ||
    normalized.startsWith('.git/') ||
    normalized.includes('/.git/') ||
    normalized === 'node_modules' ||
    normalized.startsWith('node_modules/') ||
    normalized.includes('/node_modules/')
  );
}

async function persistEnabledSetting(next: boolean): Promise<void> {
  const cfg = vscode.workspace.getConfiguration(CONFIG_SECTION);
  const inspected = cfg.inspect<boolean>('enabled');

  // If the workspace explicitly overrides `enabled`, update workspace scope too so toggling always takes effect.
  if (inspected?.workspaceValue !== undefined) {
    await cfg.update('enabled', next, vscode.ConfigurationTarget.Workspace);
  }
  await cfg.update('enabled', next, vscode.ConfigurationTarget.Global);
}

export function activate(context: vscode.ExtensionContext): void {
  const output = vscode.window.createOutputChannel('Antigravity Auto Accept');
  context.subscriptions.push(output);

  let settings = readSettings();
  let loggedUnavailableOnce = false;
  let lastUserInteractionAt = 0;
  const recentSensitiveLogs = new Map<string, number>();

  const log = (message: string, level: LogLevel = 'minimal'): void => {
    if (level === 'verbose' && settings.logLevel !== 'verbose') {
      return;
    }
    output.appendLine(`[${new Date().toLocaleTimeString()}] ${message}`);
  };

  const runner = new AntigravityCommandRunner(vscode.commands);
  const statusBar = new StatusBarController(CMD_TOGGLE, CMD_ACCEPT_NOW, CMD_SHOW_LOG);
  context.subscriptions.push(statusBar);

  const syncStatusBar = (): void => {
    statusBar.update({
      enabled: settings.enabled,
      commandAvailable: runner.isAvailable,
      activeAcceptCount: runner.activeAcceptCount,
      debounceMs: settings.debounceMs,
      pollIntervalMs: settings.pollIntervalMs,
      typingCooldownMs: settings.typingCooldownMs
    });
  };

  const auditUris = (uris: readonly vscode.Uri[]): void => {
    const relativePaths: string[] = [];
    for (const uri of uris) {
      if (uri.scheme !== 'file') {
        continue;
      }
      const rel = vscode.workspace.asRelativePath(uri, false);
      if (isIgnoredWorkspacePath(rel)) {
        continue;
      }
      relativePaths.push(rel);
    }

    if (relativePaths.length === 0) {
      return;
    }

    const matches = findSensitiveMatches(relativePaths, settings.sensitiveLogPatterns);
    const now = Date.now();
    for (const match of matches) {
      const lastLogged = recentSensitiveLogs.get(match.path) ?? 0;
      if (now - lastLogged < 3000) {
        continue;
      }
      recentSensitiveLogs.set(match.path, now);
      log(`[Sensitive] "${match.path}" matched "${match.pattern}" (auto-accept not blocked)`);
    }

    if (recentSensitiveLogs.size > 100) {
      for (const [key, ts] of recentSensitiveLogs) {
        if (now - ts > 10_000) {
          recentSensitiveLogs.delete(key);
        }
      }
    }
  };

  const handleTrigger = async (reason: TriggerReason): Promise<boolean> => {
    const wasAvailable = runner.isAvailable;
    const result = await runner.acceptAll(reason);

    if (!result.available) {
      if (!loggedUnavailableOnce || reason === 'manual') {
        loggedUnavailableOnce = true;
        log(`Command "${ANTIGRAVITY_ACCEPT_ALL_COMMAND}" not registered yet — waiting for Antigravity.`);
      }
      syncStatusBar();
      return false;
    }

    if (!wasAvailable && result.available) {
      loggedUnavailableOnce = false;
      log(`Detected "${ANTIGRAVITY_ACCEPT_ALL_COMMAND}" — ready.`);
    }

    if (result.error) {
      log(`Failed running "${ANTIGRAVITY_ACCEPT_ALL_COMMAND}" (${reason}): ${result.error}`);
      syncStatusBar();
      return false;
    }

    log(`Ran "${ANTIGRAVITY_ACCEPT_ALL_COMMAND}" (${reason})`, reason === 'manual' ? 'minimal' : 'verbose');
    syncStatusBar();
    return true;
  };

  const scheduler = new DiffScheduler(
    {
      enabled: settings.enabled,
      debounceMs: settings.debounceMs,
      pollIntervalMs: settings.pollIntervalMs,
      typingCooldownMs: settings.typingCooldownMs
    },
    handleTrigger
  );
  context.subscriptions.push({ dispose: () => scheduler.dispose() });

  context.subscriptions.push(
    vscode.commands.registerCommand(CMD_TOGGLE, async () => {
      const next = !settings.enabled;
      settings = { ...settings, enabled: next };
      scheduler.setEnabled(next);
      syncStatusBar();
      log(`Toggled Auto Accept -> ${next ? 'ON' : 'OFF'}`);
      try {
        await persistEnabledSetting(next);
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        log(`Could not persist enabled=${next}: ${message}`);
      }
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand(CMD_ACCEPT_NOW, async () => {
      const ok = await scheduler.triggerNow();
      if (ok) {
        vscode.window.setStatusBarMessage('Antigravity Auto Accept: accepted all pending diffs', 2500);
      } else if (!runner.isAvailable) {
        vscode.window.showWarningMessage(
          `Antigravity Auto Accept: "${ANTIGRAVITY_ACCEPT_ALL_COMMAND}" is not available in this editor.`
        );
      }
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand(CMD_SHOW_LOG, () => {
      output.show(true);
    })
  );

  // Track active editor keyboard/mouse interaction for typing guard.
  context.subscriptions.push(
    vscode.window.onDidChangeTextEditorSelection((event) => {
      if (
        event.kind === vscode.TextEditorSelectionChangeKind.Keyboard ||
        event.kind === vscode.TextEditorSelectionChangeKind.Mouse
      ) {
        lastUserInteractionAt = Date.now();
        scheduler.notifyUserEditing();
      }
    })
  );

  const notifyForUris = (uris: readonly vscode.Uri[]): void => {
    auditUris(uris);
    const hasNonIgnored = uris.some(
      (uri) => uri.scheme === 'file' && !isIgnoredWorkspacePath(vscode.workspace.asRelativePath(uri, false))
    );
    if (hasNonIgnored) {
      scheduler.notifyWorkspaceActivity();
    }
  };

  context.subscriptions.push(
    vscode.workspace.onDidCreateFiles((event) => {
      notifyForUris(event.files);
    })
  );

  context.subscriptions.push(
    vscode.workspace.onDidDeleteFiles((event) => {
      notifyForUris(event.files);
    })
  );

  context.subscriptions.push(
    vscode.workspace.onDidSaveTextDocument((doc) => {
      if (doc.uri.scheme !== 'file') {
        return;
      }
      const rel = vscode.workspace.asRelativePath(doc.uri, false);
      if (isIgnoredWorkspacePath(rel)) {
        return;
      }
      auditUris([doc.uri]);
      scheduler.notifyWorkspaceActivity();
    })
  );

  context.subscriptions.push(
    vscode.workspace.onDidChangeTextDocument((event) => {
      if (event.document.uri.scheme !== 'file' || event.contentChanges.length === 0) {
        return;
      }
      const rel = vscode.workspace.asRelativePath(event.document.uri, false);
      if (isIgnoredWorkspacePath(rel)) {
        return;
      }

      const activeDoc = vscode.window.activeTextEditor?.document;
      const isUserTyping =
        activeDoc !== undefined &&
        activeDoc.uri.toString() === event.document.uri.toString() &&
        Date.now() - lastUserInteractionAt < 1000;

      if (isUserTyping) {
        scheduler.notifyUserEditing();
        return;
      }

      auditUris([event.document.uri]);
      scheduler.notifyWorkspaceActivity();
    })
  );

  // Catch disk creates, writes, and deletes performed by the agent outside open editor tabs.
  const fsWatcher = vscode.workspace.createFileSystemWatcher('**/*');
  const handleFsUri = (uri: vscode.Uri): void => {
    notifyForUris([uri]);
  };
  fsWatcher.onDidCreate(handleFsUri, undefined, context.subscriptions);
  fsWatcher.onDidChange(handleFsUri, undefined, context.subscriptions);
  fsWatcher.onDidDelete(handleFsUri, undefined, context.subscriptions);
  context.subscriptions.push(fsWatcher);

  context.subscriptions.push(
    vscode.workspace.onDidChangeConfiguration((event) => {
      if (!event.affectsConfiguration(CONFIG_SECTION)) {
        return;
      }
      const next = readSettings();
      if (settingsEqual(settings, next)) {
        return;
      }
      settings = next;
      scheduler.updateConfig({
        enabled: settings.enabled,
        debounceMs: settings.debounceMs,
        pollIntervalMs: settings.pollIntervalMs,
        typingCooldownMs: settings.typingCooldownMs
      });
      syncStatusBar();
      log(
        `Config reloaded (enabled=${settings.enabled}, debounceMs=${settings.debounceMs}, pollIntervalMs=${settings.pollIntervalMs}, typingCooldownMs=${settings.typingCooldownMs})`
      );
    })
  );

  syncStatusBar();
  log(
    `Activated (enabled=${settings.enabled}, debounceMs=${settings.debounceMs}, pollIntervalMs=${settings.pollIntervalMs}, typingCooldownMs=${settings.typingCooldownMs})`
  );

  void runner.checkAvailability().then((available) => {
    if (available) {
      log(`Detected "${ANTIGRAVITY_ACCEPT_ALL_COMMAND}" — ready.`);
    } else {
      loggedUnavailableOnce = true;
      log(`Command "${ANTIGRAVITY_ACCEPT_ALL_COMMAND}" not registered yet — waiting for Antigravity.`);
    }
    syncStatusBar();
  });

  scheduler.start();
}

export function deactivate(): void {
  // All disposables are registered on context.subscriptions.
}
