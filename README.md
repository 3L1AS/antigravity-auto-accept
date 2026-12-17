# Antigravity Auto Accept Diffs

Automatically clears pending **Antigravity inline file diffs** (the blue **Accept all** bar above the chat input) using Antigravity's official built-in command (`antigravity.acceptAllChanges`).

Works in **Antigravity IDE (v2.6+)** and **VS Code (v1.90+)** with the official Google Antigravity extension.

---

## Why This Extension?

When an Antigravity agent creates, edits, or deletes files in your workspace, those changes stay pending in the **Files With Changes / Accept all** bar until you manually click **Accept all** (Antigravity's native `antigravity.autoAcceptOnChat` only clears background files when you send your next prompt and leaves the active file open).

Unlike older community auto-clickers, **Antigravity Auto Accept Diffs**:

* **Never opens a local debug port** (no Chrome DevTools Protocol / `--remote-debugging-port`)
* **Never modifies your desktop or Start Menu shortcuts**
* **Never scrapes or injects JavaScript into webview DOMs**
* **Never bypasses security or command permission prompts** — terminal commands, MCP tools, web access, and outside-workspace edits stay protected by Antigravity's native permission engine (**Request Review / Auto / Turbo + Allow/Deny rules**)
* **Makes zero network requests and collects zero telemetry**

## Features

* **Official API Only** — Invokes `antigravity.acceptAllChanges` directly through `vscode.commands.executeCommand`.
* **Hybrid Trigger (Fast + Reliable)** — Debounces bursts of file creates/edits/deletes (`1200ms` default) so multi-file agent turns coalesce cleanly, backed by a lightweight periodic check (`2500ms` default, set `0` to disable) to catch unsaved in-memory diffs.
* **Typing Guard** — Automatically pauses for `2000ms` (configurable) whenever you type or click in an editor so it never interferes with manual editing.
* **Interactive Status Bar Control** — Shows `Auto Accept: ON` / `Auto Accept: OFF` in the bottom-right status bar; click to toggle, or hover for quick links to **Pause**, **Accept Now**, **Show Log**, and **Settings**.
* **Sensitive File Audit Log** — Logs `[Sensitive]` entries in the **Antigravity Auto Accept** Output panel whenever edits touch configurable glob patterns (`.env*`, `**/secrets/**`, `.github/workflows/**`, `hooks.json`, `mcp_config.json`) without blocking your workflow.

## Commands

Open the Command Palette (`Ctrl+Shift+P` / `Cmd+Shift+P`):

| Command | Description |
| --- | --- |
| `Antigravity Auto Accept: Toggle ON/OFF` | Enable or pause automatic diff acceptance. |
| `Antigravity Auto Accept: Accept All Diffs Now` | Immediately invoke `antigravity.acceptAllChanges`. |
| `Antigravity Auto Accept: Show Log` | Open the **Antigravity Auto Accept** Output panel. |

## Settings

| Setting | Type | Default | Description |
| --- | --- | --- | --- |
| `antigravityAutoAccept.enabled` | `boolean` | `true` | Master toggle (synced with the status bar button). |
| `antigravityAutoAccept.debounceMs` | `number` | `1200` | Wait time (ms) after workspace file changes settle before accepting diffs. |
| `antigravityAutoAccept.pollIntervalMs` | `number` | `2500` | Periodic fallback check interval (ms). Set to `0` for event-driven mode only. |
| `antigravityAutoAccept.typingCooldownMs` | `number` | `2000` | Pause duration (ms) after manual keyboard or mouse editor interaction. |
| `antigravityAutoAccept.sensitiveLogPatterns` | `string[]` | `[".env*", "**/secrets/**", ".github/workflows/**", "**/hooks.json", "**/mcp_config.json"]` | Glob patterns logged as `[Sensitive]` in the Output panel when touched. |
| `antigravityAutoAccept.logLevel` | `"minimal" \| "verbose"` | `"minimal"` | Output panel verbosity (`minimal` or `verbose`). |

## Troubleshooting

* **Status bar shows `Auto Accept: Waiting`:** This means `antigravity.acceptAllChanges` is not registered in the current editor. Ensure you are running **Antigravity IDE (v2.6+)** or **VS Code** with the official **Google Antigravity** extension installed and signed in.
* **Want to inspect every trigger?** Set `antigravityAutoAccept.logLevel` to `verbose` and run **Antigravity Auto Accept: Show Log**.

## Source & Issues

Open-source under the MIT license: [github.com/3L1AS/antigravity-auto-accept](https://github.com/3L1AS/antigravity-auto-accept)
