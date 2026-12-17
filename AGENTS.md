# Development & Maintenance Guide (`aiquotamonitor.antigravity-auto-accept`)

Quick reference for future debugging, updates, and releases of **Antigravity Auto Accept Diffs**.

## Project Overview

* **Extension ID:** `aiquotamonitor.antigravity-auto-accept`
* **OpenVSX Listing:** https://open-vsx.org/extension/aiquotamonitor/antigravity-auto-accept
* **GitHub Repo:** https://github.com/3L1AS/antigravity-auto-accept
* **Architecture Spec:** `docs/superpowers/specs/2026-12-17-antigravity-auto-accept-design.md`

### Key Design Decisions (Do Not Regress)

1. **Official Antigravity API only — never add CDP or shortcut patching.**
   - Calls `antigravity.acceptAllChanges` via `vscode.commands.executeCommand`.
   - Zero `--remote-debugging-port`, zero DOM scraping, zero `.lnk` modification, zero telemetry/network calls.
   - Terminal/command/MCP/web permission prompts are intentionally left to Antigravity's native permission engine (`Request Review` / `Auto` / `Turbo` + Allow/Deny rules).
2. **Module layout (`src/`):**
   - `src/diffScheduler.ts` — Pure scheduler (debounced workspace events, optional periodic fallback, typing guard, re-entrancy lock, 300ms anti-echo window). Keep VS Code-agnostic for fast unit testing.
   - `src/commandRunner.ts` — Lazy discovery + safe execution of `antigravity.acceptAllChanges`. Tracks `activeAcceptCount` (`event`/`manual`) separately from silent `pollCheckCount` so the status bar counter does not inflate while idle.
   - `src/sensitiveAudit.ts` — Pure glob matcher for non-blocking `[Sensitive]` Output Channel logging (never blocks auto-accept).
   - `src/statusBar.ts` — Compact right-aligned status bar item + Markdown hover card (`Pause · Show Log · Settings`, using an explicit `enabledCommands` allowlist).
   - `src/extension.ts` — Wires VS Code listeners (`onDidCreateFiles`, `onDidDeleteFiles`, `onDidSaveTextDocument`, `onDidChangeTextDocument`, `onDidChangeTextEditorSelection`, `FileSystemWatcher` for create/change/delete). Ignores non-`file` schemes (so Output Channel writes never self-trigger), `.git/`, and `node_modules/`.
3. **Toggle persistence:** `persistEnabledSetting()` updates workspace scope if a workspace override exists, in addition to global scope, and `settingsEqual()` suppresses duplicate `Config reloaded` log entries.

## Debugging Checklist

1. **Enable verbose logging:** Set `antigravityAutoAccept.logLevel` to `"verbose"` in Settings and run **`Antigravity Auto Accept: Show Log`**.
2. **Status bar shows `Auto Accept: Waiting`:** Antigravity's `antigravity.acceptAllChanges` command is not registered in the current host. Check whether Antigravity IDE / the Google Antigravity VS Code extension renamed the command (`vscode.commands.getCommands(true)` filtered by `antigravity.`).
3. **Typing guard check:** With `verbose` logging open, typing in an editor should pause periodic `poll` logs for `typingCooldownMs` (`2000ms` default) and resume afterward.
4. **Local `.vsix` reinstall cache:** Reinstalling the exact same version over itself can keep Electron's cached `icon.png` or files in memory. Use **Uninstall → `Developer: Reload Window` → `Extensions: Install from VSIX...`** (or bump the patch version).

## Build, Test & Release Runbook

```powershell
# 1. Typecheck and run all unit tests (Node 22 + tsx)
npm run typecheck
npm test

# 2. Bundle with esbuild and package VSIX (no runtime dependencies, no source maps)
npm run package
```

### Publishing a New Version to OpenVSX

OpenVSX versions are immutable — always bump `version` in `package.json` and update `CHANGELOG.md` before packaging:

```powershell
# Update version in package.json and CHANGELOG.md, then:
npm run typecheck && npm test && npm run package
git add -A
git commit -m "release: v0.1.X"
git tag v0.1.X
git push origin main --tags

# Publish via CLI (or upload the .vsix at https://open-vsx.org/user-settings/extensions)
npx ovsx publish antigravity-auto-accept-0.1.X.vsix -p <OPENVSX_ACCESS_TOKEN>
```
