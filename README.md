# Antigravity Auto Accept Diffs

Automatically accepts pending **Antigravity inline file diffs** ("Accept all") using Antigravity's official built-in diff command (`antigravity.acceptAllChanges`) — with **no Chrome DevTools Protocol**, **no `--remote-debugging-port`**, **no shortcut patching**, and **no DOM scraping**.

Works in **Antigravity IDE (v2.6+)** and **VS Code (v1.90+)** with the official Google Antigravity extension.

---

## Why This Extension?

When an Antigravity agent creates or modifies files in your workspace, the edits stay highlighted as inline diffs with an **Accept all / Reject all** bar above the chat input until you click it (Antigravity's built-in `antigravity.autoAcceptOnChat` only clears background files when you send your next prompt, leaving the active file open).

This extension automates **only** inline file-diff acceptance through official VS Code APIs, while intentionally leaving terminal commands, MCP calls, web browsing, and outside-workspace access under Antigravity's own permission engine (**Request Review / Auto / Turbo + Allow/Deny rules**).

## Features

* **Zero Hacks, Zero CDP** — Calls `antigravity.acceptAllChanges` directly through `vscode.commands.executeCommand`. No open debug ports and no fragile HTML/CSS selectors that break on IDE updates.
* **Hybrid Trigger (Event-Driven + Light Periodic Fallback)** — Debounces bursts of file creations/edits (`1200ms` default) so multi-file agent turns settle cleanly, backed by a lightweight periodic check (`2500ms` default, set `0` to disable) to catch unsaved in-memory inline diffs.
* **Typing Guard** — Automatically pauses for a short cooldown (`2000ms` default) whenever you're typing or clicking in an editor, then resumes once you stop.
* **One-Click Status Bar Toggle** — Shows `Auto Accept: ON` / `Auto Accept: OFF` in the status bar so you can pause immediately when you want to inspect diffs carefully.
* **Sensitive File Audit Log** — Logs `[Sensitive]` entries in the **Antigravity Auto Accept** Output panel whenever edits touch configurable glob patterns (such as `.env*`, `**/secrets/**`, `.github/workflows/**`, `hooks.json`, `mcp_config.json`) without blocking your workflow.

## Commands

Open the Command Palette (`Ctrl+Shift+P` / `Cmd+Shift+P`):

| Command | Description |
| --- | --- |
| `Antigravity Auto Accept: Toggle ON/OFF` | Enable or disable automatic diff acceptance. |
| `Antigravity Auto Accept: Accept All Diffs Now` | Immediately run `antigravity.acceptAllChanges`. |
| `Antigravity Auto Accept: Show Log` | Open the **Antigravity Auto Accept** Output panel. |

## Settings

| Setting | Type | Default | Description |
| --- | --- | --- | --- |
| `antigravityAutoAccept.enabled` | `boolean` | `true` | Master toggle (synced with the status bar button). |
| `antigravityAutoAccept.debounceMs` | `number` | `1200` | Wait time (ms) after workspace file changes settle before accepting diffs. |
| `antigravityAutoAccept.pollIntervalMs` | `number` | `2500` | Periodic fallback check interval (ms). Set to `0` for event-driven mode only. |
| `antigravityAutoAccept.typingCooldownMs` | `number` | `2000` | Pause duration (ms) after manual keyboard or mouse editor interaction. |
| `antigravityAutoAccept.sensitiveLogPatterns` | `string[]` | `[".env*", "**/secrets/**", ".github/workflows/**", "**/hooks.json", "**/mcp_config.json"]` | Glob patterns logged as `[Sensitive]` in the Output panel when touched. |
| `antigravityAutoAccept.logLevel` | `"minimal" \| "verbose"` | `"minimal"` | Output panel verbosity. |

## License

MIT
