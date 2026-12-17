# Antigravity Auto Accept Diffs — Design Spec

**Date:** 2026-12-17  
**Extension ID:** `aiquotamonitor.antigravity-auto-accept`  
**Display Name:** Antigravity Auto Accept Diffs  
**License:** MIT  
**Target Hosts:** Antigravity IDE (v2.6+) and VS Code (v1.90+) with the official Google Antigravity extension.

---

## 1. Problem & Goal

In Antigravity IDE, when an AI agent creates or modifies files in a workspace, the edits remain highlighted as inline diffs with an **Accept all / Reject all** bar above the chat input. The native `antigravity.autoAcceptOnChat` setting only clears background files when the user sends a follow-up prompt and still leaves the active editor tab unaccepted.

Existing community auto-accept extensions rely on Chrome DevTools Protocol (`--remote-debugging-port`), automated Windows `.lnk` shortcut patching, and fragile DOM scraping — which both expose local security surfaces and break whenever Antigravity updates its webview UI.

**Goal:** Build a clean, publishable OpenVSX extension that automatically accepts pending Antigravity inline file diffs using **only documented VS Code Extension APIs and Antigravity's official built-in diff commands** (`antigravity.acceptAllChanges`), while leaving terminal/tool permission prompts strictly to Antigravity's native permission engine.

---

## 2. Scope & Non-Goals

### In Scope
- Automatically trigger `antigravity.acceptAllChanges` after workspace edits settle (event-driven debounce) plus a lightweight periodic fallback tick.
- Typing guard that pauses auto-accept during active manual editing or cursor selection.
- Non-blocking audit logging in the Output Channel whenever changed files match configurable sensitive glob patterns.
- One-click Status Bar toggle (`ON` / `OFF`), Command Palette actions, and clean Output Channel logging.
- Graceful detection of whether `antigravity.acceptAllChanges` is registered in the host editor (including lazy activation).
- Ready-to-publish OpenVSX metadata, README, CHANGELOG, LICENSE, icon, and `.vsix` packaging script.

### Non-Goals
- No Chrome DevTools Protocol (CDP), no `--remote-debugging-port`, no `.lnk` shortcut modification.
- No DOM injection or webview scraping.
- No auto-approval of terminal commands, MCP calls, browser actions, or outside-workspace permission prompts.
- No blocking modal popups on sensitive files (audit logging only, per user preference).

---

## 3. Architecture & Module Boundaries

All source lives under `src/` in TypeScript and bundles into a single `dist/extension.js` via `esbuild` (zero runtime dependencies packaged into the `.vsix`).

```text
src/
├── extension.ts        # VS Code activation, event wiring, command registration, config sync
├── diffScheduler.ts    # Pure scheduler: debounce, periodic fallback, typing guard, re-entrancy lock
├── commandRunner.ts    # Wraps vscode.commands discovery + execution of Antigravity diff commands
├── sensitiveAudit.ts   # Pure glob matcher for non-blocking [Sensitive] audit logging
└── statusBar.ts        # StatusBarItem presentation (ON / OFF / Unavailable + tooltip & counter)
```

### 3.1 `src/diffScheduler.ts` (Pure, VS Code-agnostic)
Responsibilities:
- Accepts an injected `trigger: () => Promise<boolean>` callback and clock/timer interface for deterministic unit testing.
- `notifyWorkspaceActivity()`: schedules a debounced trigger after `debounceMs` (resets timer on bursts so multi-file turns coalesce).
- `notifyUserEditing()`: records `lastUserActivityAt = now` to activate the typing guard for `typingCooldownMs`.
- Periodic fallback timer (`pollIntervalMs`): while enabled and `pollIntervalMs > 0`, schedules a periodic check so unsaved/in-memory inline diffs are still caught even if no disk event fired.
- Guard checks before calling `trigger()`:
  1. Scheduler is enabled (`enabled === true`).
  2. Not currently executing a trigger (`inFlight === false`).
  3. Typing cooldown has elapsed (`now - lastUserActivityAt >= typingCooldownMs`).
     - If a debounced workspace event fires during the typing cooldown, reschedule for the remaining cooldown time instead of dropping it.
- Anti-echo guard: ignores `notifyWorkspaceActivity()` calls while `inFlight === true` or within `300ms` after a trigger completes, so buffer updates caused by accepting diffs never create a feedback loop.
- `triggerNow()`: manual invocation (used by **Accept All Diffs Now** command), bypasses typing cooldown while still respecting the re-entrancy lock.
- `updateConfig(...)`, `setEnabled(boolean)`, `dispose()`.

### 3.2 `src/commandRunner.ts`
Responsibilities:
- Checks `vscode.commands.getCommands(true)` for `antigravity.acceptAllChanges`.
- Caches positive availability, and re-checks lazily if initially unavailable (in case the Antigravity extension activates after `onStartupFinished`).
- `acceptAll(reason: string)`:
  - Verifies command availability; if absent, returns `{ executed: false, available: false }` without throwing.
  - Calls `await vscode.commands.executeCommand('antigravity.acceptAllChanges')`.
  - Wraps execution in `try/catch` so unexpected host errors are logged to the Output Channel without popping error notifications.
  - Tracks `invocationCount` and `lastRunAt` for status tooltip / logging.

### 3.3 `src/sensitiveAudit.ts` (Pure, VS Code-agnostic)
Responsibilities:
- Normalizes Windows backslashes (`\`) to POSIX forward slashes (`/`) and strips leading `./`.
- Supports standard glob syntax (`*`, `**`, `?`) compiled safely to `RegExp` (no external dependency required).
- `findSensitiveMatches(relativePaths: string[], patterns: string[]): Array<{ path: string; pattern: string }>`.
- Called on workspace file create/change/save events; matched paths are logged as `[Sensitive] <path> matched "<pattern>"` in the Output Channel without preventing auto-accept.

### 3.4 `src/statusBar.ts`
Responsibilities:
- Owns one right-aligned `vscode.StatusBarItem` wired to `antigravityAutoAccept.toggle`.
- States:
  - **Enabled & Ready:** `$(check-all) Auto Accept: ON` — tooltip shows mode, debounce/poll settings, trigger count, and click hint.
  - **Enabled & Command Not Found Yet:** `$(warning) Auto Accept: Waiting` — tooltip explains `antigravity.acceptAllChanges` is not registered yet (Antigravity IDE / extension not active).
  - **Disabled:** `$(circle-slash) Auto Accept: OFF` — dimmed foreground, tooltip prompts click to enable.

### 3.5 `src/extension.ts`
Responsibilities:
- Loads `antigravityAutoAccept.*` settings and persists toggle state via VS Code global configuration (`antigravityAutoAccept.enabled`) so Settings UI and Status Bar stay in sync.
- Registers commands:
  - `antigravityAutoAccept.toggle` — Toggle ON/OFF.
  - `antigravityAutoAccept.acceptNow` — Immediately invoke `antigravity.acceptAllChanges`.
  - `antigravityAutoAccept.showLog` — Reveal the **Antigravity Auto Accept** Output Channel.
- Wires VS Code event listeners:
  - `vscode.workspace.onDidCreateFiles` → audit paths + `scheduler.notifyWorkspaceActivity()`.
  - `vscode.workspace.onDidSaveTextDocument` → audit path + `scheduler.notifyWorkspaceActivity()`.
  - `vscode.workspace.onDidChangeTextDocument` → distinguish user active-editor edits vs background/external edits; if active editor has recent keyboard selection, record user editing; otherwise notify workspace activity + audit path.
  - `vscode.window.onDidChangeTextEditorSelection` → when `event.kind === Keyboard` or `Mouse`, call `scheduler.notifyUserEditing()`.
  - `vscode.workspace.createFileSystemWatcher('**/*')` → catches agent disk writes/creations outside open editor buffers (ignoring `.git/**` and `node_modules/**` noise).
  - `vscode.workspace.onDidChangeConfiguration` → hot-reloads all settings live without requiring window reload.

---

## 4. Configuration Schema (`antigravityAutoAccept.*`)

| Setting | Type | Default | Constraints | Description |
| --- | --- | --- | --- | --- |
| `enabled` | `boolean` | `true` | — | Enable automatic acceptance of Antigravity inline file diffs. |
| `debounceMs` | `number` | `1200` | `>= 200` | Milliseconds to wait after workspace file activity settles before accepting diffs. |
| `pollIntervalMs` | `number` | `2500` | `0` or `>= 500` | Periodic fallback interval in milliseconds (`0` disables polling and uses event-driven mode only). |
| `typingCooldownMs` | `number` | `2000` | `>= 0` | Milliseconds to pause auto-accept after keyboard/mouse editor interaction. |
| `sensitiveLogPatterns` | `string[]` | `[".env*", "**/secrets/**", ".github/workflows/**", "**/hooks.json", "**/mcp_config.json"]` | — | Glob patterns logged as `[Sensitive]` in the Output Channel when touched (never blocks auto-accept). |
| `logLevel` | `"minimal" \| "verbose"` | `"minimal"` | enum | Output Channel verbosity (`minimal` logs startup, toggles, errors, and sensitive files; `verbose` logs every trigger and skip reason). |

---

## 5. Error Handling & Edge Cases

- **Antigravity command unavailable (e.g. plain VS Code without Antigravity):** Extension activates cleanly without errors, displays `Auto Accept: Waiting` in the status bar, logs once at `minimal` level, and retries command discovery periodically when enabled.
- **Rapid multi-file agent edits:** Debounce timer resets on each burst event and coalesces into a single `antigravity.acceptAllChanges` call once edits pause for `debounceMs`.
- **Re-entrant calls:** If an earlier `executeCommand` call is still pending, concurrent timer ticks are skipped cleanly.
- **Noisy workspace folders:** FileSystemWatcher ignores `.git/` and `node_modules/` events so git index updates or `npm install` don't cause log spam or needless churn.
- **Disposing cleanly:** All timers, watchers, status bar items, and Output Channel are registered in `context.subscriptions` and torn down on `deactivate()`.

---

## 6. Testing & Verification Strategy

1. **Automated Unit Tests (`node:test` + `tsx` / compiled TS):**
   - `diffScheduler.test.ts`: debounce coalescing, typing-guard suppression & post-cooldown retry, periodic fallback tick, `pollIntervalMs = 0` disabling polling, re-entrancy lock, `triggerNow()` bypassing typing cooldown, clean `dispose()`.
   - `sensitiveAudit.test.ts`: Windows/POSIX path normalization, `*` / `**` / `?` glob patterns, multiple matches, empty patterns, non-matching paths.
2. **Build & Typecheck:**
   - `npm run typecheck` (`tsc --noEmit`)
   - `npm test`
   - `npm run build` (`esbuild` bundle to `dist/extension.js`)
   - `npm run package` (`npx @vscode/vsce package` producing `antigravity-auto-accept-0.1.0.vsix`)
3. **Live Smoke Test in Antigravity IDE:**
   - Install the built `.vsix` locally in Antigravity IDE (`Extensions: Install from VSIX...`), verify Status Bar shows `Auto Accept: ON`, confirm idle polling produces zero UI noise, and verify agent file creation + edits automatically clear the **Accept all** bar.
