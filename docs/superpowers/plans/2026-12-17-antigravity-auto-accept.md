# Antigravity Auto Accept Diffs Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build and package the `aiquotamonitor.antigravity-auto-accept` OpenVSX extension that automatically accepts pending Antigravity inline diffs via `antigravity.acceptAllChanges` with typing protection, non-blocking sensitive-file audit logging, and a status bar toggle.

**Architecture:** TypeScript VS Code extension bundled into a single `dist/extension.js` via `esbuild` with zero runtime dependencies. Pure scheduling (`diffScheduler.ts`) and glob auditing (`sensitiveAudit.ts`) are isolated from VS Code APIs (`commandRunner.ts`, `statusBar.ts`, `extension.ts`) so core logic is thoroughly unit-tested with Node's built-in `node:test`.

**Tech Stack:** TypeScript 5.x, Node 22 (`node:test` + `tsx`), `esbuild`, `@types/vscode`, `@vscode/vsce`, `ovsx` (for publishing).

## Global Constraints

- Extension ID: `aiquotamonitor.antigravity-auto-accept`
- Display Name: `Antigravity Auto Accept Diffs`
- License: `MIT`
- Engine: `vscode: ^1.90.0`
- Zero runtime dependencies in `package.json` (`dependencies` omitted; all tooling in `devDependencies`).
- No Chrome DevTools Protocol (CDP), no `--remote-debugging-port`, no `.lnk` shortcut modification, no DOM scraping, and no bypassing permission/command prompts.
- Settings namespace: `antigravityAutoAccept.*` (`enabled`, `debounceMs`, `pollIntervalMs`, `typingCooldownMs`, `sensitiveLogPatterns`, `logLevel`).
- Commands: `antigravityAutoAccept.toggle`, `antigravityAutoAccept.acceptNow`, `antigravityAutoAccept.showLog`.

---

### Task 1: Project Scaffolding, TypeScript & Build Tooling

**Files:**
- Create: `package.json`
- Create: `tsconfig.json`
- Create: `.gitignore`
- Create: `.vscodeignore`
- Create: `LICENSE`
- Create: `media/icon.png` (128x128 extension icon generated cleanly for OpenVSX)

**Interfaces:**
- Produces: npm scripts `typecheck`, `test`, `build`, `package`; VS Code extension manifest with all settings and commands.

- [ ] **Step 1: Create `package.json`, `tsconfig.json`, `.gitignore`, `.vscodeignore`, and `LICENSE`**

Create `package.json`:
```json
{
  "name": "antigravity-auto-accept",
  "displayName": "Antigravity Auto Accept Diffs",
  "description": "Automatically accepts pending Antigravity inline file diffs using Antigravity's built-in diff commands — no CDP, no shortcut patching, with typing guard and status bar toggle.",
  "version": "0.1.0",
  "publisher": "aiquotamonitor",
  "license": "MIT",
  "icon": "media/icon.png",
  "engines": {
    "vscode": "^1.90.0"
  },
  "categories": [
    "AI",
    "Other"
  ],
  "keywords": [
    "antigravity",
    "auto-accept",
    "diff",
    "inline-diff",
    "gemini"
  ],
  "activationEvents": [
    "onStartupFinished"
  ],
  "main": "./dist/extension.js",
  "contributes": {
    "commands": [
      {
        "command": "antigravityAutoAccept.toggle",
        "title": "Antigravity Auto Accept: Toggle ON/OFF"
      },
      {
        "command": "antigravityAutoAccept.acceptNow",
        "title": "Antigravity Auto Accept: Accept All Diffs Now"
      },
      {
        "command": "antigravityAutoAccept.showLog",
        "title": "Antigravity Auto Accept: Show Log"
      }
    ],
    "configuration": {
      "title": "Antigravity Auto Accept Diffs",
      "properties": {
        "antigravityAutoAccept.enabled": {
          "type": "boolean",
          "default": true,
          "description": "Automatically accept pending Antigravity inline file diffs."
        },
        "antigravityAutoAccept.debounceMs": {
          "type": "number",
          "default": 1200,
          "minimum": 200,
          "description": "Milliseconds to wait after workspace file activity settles before accepting diffs."
        },
        "antigravityAutoAccept.pollIntervalMs": {
          "type": "number",
          "default": 2500,
          "minimum": 0,
          "description": "Periodic fallback check interval in milliseconds (0 disables polling and uses event-driven mode only; non-zero values clamp to at least 500ms)."
        },
        "antigravityAutoAccept.typingCooldownMs": {
          "type": "number",
          "default": 2000,
          "minimum": 0,
          "description": "Milliseconds to pause auto-accept after keyboard or mouse editor interaction."
        },
        "antigravityAutoAccept.sensitiveLogPatterns": {
          "type": "array",
          "items": {
            "type": "string"
          },
          "default": [
            ".env*",
            "**/secrets/**",
            ".github/workflows/**",
            "**/hooks.json",
            "**/mcp_config.json"
          ],
          "description": "Glob patterns logged as [Sensitive] in the Output panel when modified (never blocks auto-accept)."
        },
        "antigravityAutoAccept.logLevel": {
          "type": "string",
          "enum": [
            "minimal",
            "verbose"
          ],
          "default": "minimal",
          "description": "Output panel verbosity."
        }
      }
    }
  },
  "scripts": {
    "typecheck": "tsc --noEmit",
    "test": "node --import tsx --test test/*.test.ts",
    "build": "esbuild src/extension.ts --bundle --platform=node --format=cjs --outfile=dist/extension.js --external:vscode --sourcemap",
    "package": "npm run build && npx --yes @vscode/vsce package --no-dependencies"
  },
  "devDependencies": {
    "@types/node": "^22.0.0",
    "@types/vscode": "^1.90.0",
    "esbuild": "^0.25.0",
    "tsx": "^4.19.0",
    "typescript": "^5.7.0"
  }
}
```

Create `tsconfig.json`:
```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "NodeNext",
    "moduleResolution": "NodeNext",
    "lib": ["ES2022"],
    "strict": true,
    "noUncheckedIndexedAccess": true,
    "esModuleInterop": true,
    "skipLibCheck": true,
    "forceConsistentCasingInFileNames": true,
    "rootDir": ".",
    "noEmit": true
  },
  "include": ["src/**/*.ts", "test/**/*.ts"]
}
```

- [ ] **Step 2: Install devDependencies and generate clean 128x128 PNG icon at `media/icon.png`**

Run: `npm install`
Expected: `node_modules/` installed, `package-lock.json` created, exit code 0.

- [ ] **Step 3: Commit scaffolding**

Run: `git add package.json package-lock.json tsconfig.json .gitignore .vscodeignore LICENSE media/icon.png && git commit -m "chore: scaffold TypeScript VS Code extension"`

---

### Task 2: Sensitive File Audit Glob Matcher (`src/sensitiveAudit.ts`)

**Files:**
- Create: `test/sensitiveAudit.test.ts`
- Create: `src/sensitiveAudit.ts`

**Interfaces:**
- Produces:
  - `export interface SensitiveMatch { path: string; pattern: string; }`
  - `export function normalizePath(filePath: string): string`
  - `export function globToRegExp(pattern: string): RegExp`
  - `export function findSensitiveMatches(relativePaths: readonly string[], patterns: readonly string[]): SensitiveMatch[]`

- [ ] **Step 1: Write failing tests in `test/sensitiveAudit.test.ts`**

```ts
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { findSensitiveMatches, normalizePath } from '../src/sensitiveAudit.js';

describe('sensitiveAudit', () => {
  it('normalizes Windows backslashes and leading ./', () => {
    assert.equal(normalizePath('.\\config\\secrets\\key.json'), 'config/secrets/key.json');
    assert.equal(normalizePath('/.env.local'), '.env.local');
  });

  it('matches root dotfile globs like .env*', () => {
    const matches = findSensitiveMatches(
      ['.env', '.env.production', 'src/index.ts'],
      ['.env*']
    );
    assert.deepEqual(matches, [
      { path: '.env', pattern: '.env*' },
      { path: '.env.production', pattern: '.env*' }
    ]);
  });

  it('matches nested double-star globs like **/secrets/** and **/hooks.json', () => {
    const matches = findSensitiveMatches(
      ['hooks.json', 'packages/app/hooks.json', 'infra\\secrets\\db.key', 'src/app.ts'],
      ['**/secrets/**', '**/hooks.json']
    );
    assert.deepEqual(matches, [
      { path: 'hooks.json', pattern: '**/hooks.json' },
      { path: 'packages/app/hooks.json', pattern: '**/hooks.json' },
      { path: 'infra/secrets/db.key', pattern: '**/secrets/**' }
    ]);
  });

  it('matches workflow globs and ignores empty patterns', () => {
    const matches = findSensitiveMatches(
      ['.github/workflows/release.yml', '.github/README.md'],
      ['', '  ', '.github/workflows/**']
    );
    assert.deepEqual(matches, [
      { path: '.github/workflows/release.yml', pattern: '.github/workflows/**' }
    ]);
  });

  it('returns only the first matching pattern per path', () => {
    const matches = findSensitiveMatches(['.env.local'], ['.env*', '**/.env*']);
    assert.equal(matches.length, 1);
    assert.equal(matches[0]?.pattern, '.env*');
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test`
Expected: FAIL (`Cannot find module '../src/sensitiveAudit.js'`).

- [ ] **Step 3: Implement `src/sensitiveAudit.ts`**

Implement `normalizePath`, `globToRegExp` (supporting `**/` optional directory prefix, `**`, `*`, `?`, escaping regex metacharacters, case-insensitive on Windows-friendly matching), and `findSensitiveMatches`.

- [ ] **Step 4: Run test and typecheck to verify pass**

Run: `npm test && npm run typecheck`
Expected: All `sensitiveAudit` tests PASS, exit code 0.

- [ ] **Step 5: Commit**

Run: `git add src/sensitiveAudit.ts test/sensitiveAudit.test.ts && git commit -m "feat: add non-blocking sensitive file glob matcher"`

---

### Task 3: Hybrid Diff Scheduler with Typing & Anti-Echo Guards (`src/diffScheduler.ts`)

**Files:**
- Create: `test/diffScheduler.test.ts`
- Create: `src/diffScheduler.ts`

**Interfaces:**
- Produces:
  - `export type TriggerReason = 'event' | 'poll' | 'manual';`
  - `export interface SchedulerConfig { enabled: boolean; debounceMs: number; pollIntervalMs: number; typingCooldownMs: number; postTriggerIgnoreMs?: number; }`
  - `export interface SchedulerClock { now(): number; setTimeout(fn: () => void, ms: number): unknown; clearTimeout(handle: unknown): void; }`
  - `export class DiffScheduler` with methods: `start()`, `setEnabled(enabled: boolean)`, `updateConfig(partial: Partial<SchedulerConfig>)`, `notifyWorkspaceActivity()`, `notifyUserEditing()`, `triggerNow(): Promise<boolean>`, `dispose()`.

- [ ] **Step 1: Write failing tests in `test/diffScheduler.test.ts`**

Cover:
1. Coalesces rapid `notifyWorkspaceActivity()` bursts into a single `'event'` trigger after `debounceMs`.
2. Suppresses `'event'` trigger during `typingCooldownMs`, then retries automatically once the cooldown expires.
3. Periodic `'poll'` fallback triggers every `pollIntervalMs` when enabled, and skips silently while typing cooldown is active.
4. `pollIntervalMs = 0` disables periodic polling completely while keeping event-driven debouncing active.
5. Re-entrancy lock prevents overlapping triggers while an earlier trigger promise is in flight.
6. Anti-echo guard ignores `notifyWorkspaceActivity()` calls during `inFlight` and for `postTriggerIgnoreMs` (`300ms`) after completion.
7. `triggerNow()` invokes `'manual'` immediately even during typing cooldown (while respecting re-entrancy lock).
8. `setEnabled(false)` and `dispose()` cancel pending timers and prevent further triggers.

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test`
Expected: FAIL (`Cannot find module '../src/diffScheduler.js'`).

- [ ] **Step 3: Implement `src/diffScheduler.ts`**

Write clean, minimal `DiffScheduler` passing all 8 test cases using the injected `SchedulerClock` (defaulting to global `Date.now` / `setTimeout` / `clearTimeout`).

- [ ] **Step 4: Run test and typecheck to verify pass**

Run: `npm test && npm run typecheck`
Expected: All tests PASS, exit code 0.

- [ ] **Step 5: Commit**

Run: `git add src/diffScheduler.ts test/diffScheduler.test.ts && git commit -m "feat: add hybrid diff scheduler with typing and anti-echo guards"`

---

### Task 4: Antigravity Command Runner (`src/commandRunner.ts`)

**Files:**
- Create: `test/commandRunner.test.ts`
- Create: `src/commandRunner.ts`

**Interfaces:**
- Consumes: `TriggerReason` from `./diffScheduler.js`
- Produces:
  - `export const ANTIGRAVITY_ACCEPT_ALL_COMMAND = 'antigravity.acceptAllChanges';`
  - `export interface CommandApi { getCommands(filterInternal?: boolean): PromiseLike<string[]>; executeCommand<T = unknown>(command: string, ...rest: unknown[]): PromiseLike<T>; }`
  - `export interface AcceptRunResult { available: boolean; executed: boolean; error?: string; }`
  - `export class AntigravityCommandRunner` with `checkAvailability(): Promise<boolean>`, `acceptAll(reason: TriggerReason): Promise<AcceptRunResult>`, `get isAvailable(): boolean`, `get executionCount(): number`.

- [ ] **Step 1: Write failing tests in `test/commandRunner.test.ts`**

Cover:
1. Detects when `antigravity.acceptAllChanges` is registered and executes it, incrementing `executionCount`.
2. When command is missing initially, returns `{ available: false, executed: false }` without throwing, and succeeds once command appears later (lazy activation).
3. Catches and reports errors from `executeCommand` cleanly without rejecting.

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test`
Expected: FAIL (`Cannot find module '../src/commandRunner.js'`).

- [ ] **Step 3: Implement `src/commandRunner.ts`**

Implement `AntigravityCommandRunner` with injected `CommandApi` (defaults to `vscode.commands` when instantiated in `extension.ts`).

- [ ] **Step 4: Run test and typecheck to verify pass**

Run: `npm test && npm run typecheck`
Expected: All tests PASS, exit code 0.

- [ ] **Step 5: Commit**

Run: `git add src/commandRunner.ts test/commandRunner.test.ts && git commit -m "feat: add Antigravity command runner with lazy availability check"`

---

### Task 5: Status Bar, Extension Wiring & Documentation (`src/statusBar.ts`, `src/extension.ts`, `README.md`, `CHANGELOG.md`)

**Files:**
- Create: `src/statusBar.ts`
- Create: `src/extension.ts`
- Create: `README.md`
- Create: `CHANGELOG.md`

**Interfaces:**
- Consumes: `DiffScheduler`, `AntigravityCommandRunner`, `findSensitiveMatches`, `normalizePath`
- Produces: VS Code extension `activate(context)` and `deactivate()`, bundled `dist/extension.js`, and `.vsix` package.

- [ ] **Step 1: Create `src/statusBar.ts`**

Implements `StatusBarController` displaying `$(check-all) Auto Accept: ON`, `$(warning) Auto Accept: Waiting`, or `$(circle-slash) Auto Accept: OFF` with rich tooltip and toggle command binding.

- [ ] **Step 2: Create `src/extension.ts`**

Wires:
- Output Channel (`Antigravity Auto Accept`) with `minimal`/`verbose` log filtering.
- Config reader with clamping (`debounceMs >= 200`, `pollIntervalMs === 0 || pollIntervalMs >= 500`, `typingCooldownMs >= 0`).
- `AntigravityCommandRunner`, `DiffScheduler`, and `StatusBarController`.
- Commands: `antigravityAutoAccept.toggle`, `antigravityAutoAccept.acceptNow`, `antigravityAutoAccept.showLog`.
- Listeners: `onDidCreateFiles`, `onDidSaveTextDocument`, `onDidChangeTextDocument`, `onDidChangeTextEditorSelection`, `createFileSystemWatcher('**/*')` (ignoring `.git/` and `node_modules/`), and `onDidChangeConfiguration`.
- Initial availability probe on activation.

- [ ] **Step 3: Create `README.md` and `CHANGELOG.md`**

Document features, settings, commands, why it uses official Antigravity commands instead of CDP, and how to use it alongside Antigravity's native permission presets.

- [ ] **Step 4: Run full verification (typecheck, unit tests, bundle, and `.vsix` package)**

Run: `npm run typecheck && npm test && npm run package`
Expected:
- Zero TypeScript errors
- All unit tests pass
- `dist/extension.js` built cleanly
- `antigravity-auto-accept-0.1.0.vsix` created

- [ ] **Step 5: Commit**

Run: `git add src/statusBar.ts src/extension.ts README.md CHANGELOG.md && git commit -m "feat: wire extension lifecycle, status bar, docs, and VSIX build"`
