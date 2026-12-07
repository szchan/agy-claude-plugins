# Architecture & Technical Design (`agy-claude-plugins`)

## 1. Architecture Overview

All user surfaces share a single TypeScript core engine (`src/core/`) so marketplace state, catalog caches, and plugin adaptation behavior stay identical across Desktop UI, in-chat skills, and terminal workflows.

```mermaid
flowchart TB
  subgraph Surfaces["User Surfaces"]
    UI["Desktop Sidebar MCP App\n(src/ui/App.tsx)"]
    Skills["Chat / TUI Skills\n(skills/*/SKILL.md)"]
    CLI["Standalone CLI\n(src/cli/index.ts, bin/agy-cpm*)"]
    Shim["Opt-in Shell Shim\n(src/cli/shell-init.ts)"]
  end

  subgraph Core["Shared Core & Server"]
    MCP["MCP Server (stdio)\n(src/mcp/server.ts)"]
    Manager["ClaudePluginManager\n(src/core/manager.ts)"]
    Store["StateStore (src/core/store.ts)"]
    MP["Marketplace Parser (src/core/marketplace.ts)"]
    Fetcher["Source Fetcher (src/core/fetcher.ts)"]
    Adapter["Claude→AGY Adapter (src/core/adapter.ts)"]
    Bridge["CliAgyBridge (src/core/agy-bridge.ts)"]
  end

  subgraph External["External Systems"]
    Disk["Shared State Dir\n(~/.config or %APPDATA%)"]
    GitHub["GitHub / Git / Local MPs"]
    Agy["agy plugin CLI"]
  end

  UI -- "app.callServerTool() (app-only)" --> MCP
  Skills -- "model tools" --> MCP
  Shim --> CLI
  MCP --> Manager
  CLI --> Manager
  Manager --> Store
  Manager --> MP
  Manager --> Fetcher
  Manager --> Adapter
  Manager --> Bridge
  Store --> Disk
  MP --> GitHub
  Fetcher --> GitHub
  Bridge --> Agy
```

### Dependency Boundaries
- `src/core/` has zero imports from React, Vite, or the MCP SDK, keeping it directly testable in Node and reusable by both `src/mcp/` and `src/cli/`.
- `AgyBridge` is an interface injected into `ClaudePluginManager` (`ManagerOptions.agyBridge`), allowing tests to use `MockAgyBridge` without touching `~/.gemini/config/`.

---

## 2. Core Module Responsibilities

| Module | Responsibility |
| :--- | :--- |
| `src/core/types.ts` | Shared TypeScript interfaces for marketplaces, catalog entries, sources, compatibility reports, and installed records. |
| `src/core/store.ts` | Lazy directory initialization, default marketplace seeding, 15-minute catalog cache read/write, persistent `settings.json` configuration, `cache/self-update.json` state, and cross-platform atomic JSON persistence. |
| `src/core/self-update.ts` | Self-update engine (`SelfUpdater`): interval-gated release check against `latest.json`, download + SHA-256 check, fail-closed SLSA attestation gate, temp extraction to `claude-plugins/`, `AgyBridge.installPlugin()` installation, and pending-restart tracking. |
| `src/core/slsa-verifier.ts` | Cryptographic Sigstore / SLSA Build Provenance v1 verifier pinning GitHub Actions OIDC issuer, repository, `.github/workflows/release.yml`, and `refs/tags/v<version>` before any archive extraction. |
| `src/core/marketplace.ts` | Input parsing (`parseMarketplaceInput`, `isLocalPathInput`), catalog validation, raw HTTP fetch with Git sparse-clone fallback. |
| `src/core/plugin-source.ts` | Direct standalone plugin source parsing (`parseDirectPluginInput`, `parsePluginTargetInput`, `formatPluginSourceLabel`) across GitHub shorthand/URLs, Git/SSH URLs, local paths, and `<plugin>@<marketplace>` targets. |
| `src/core/fetcher.ts` | Sparse Git checkout (`--depth 1 --filter=blob:none --sparse`), pinned SHA checkout, and local directory copying across both marketplace entries (`fetchPluginSource`) and direct plugin specs (`fetchDirectPluginSource`). |
| `src/core/fs-utils.ts` | Recursive directory copy (`copyDirSync`) with safe symlink fallback (`copySymlinkOrTarget`) for Windows environments without symlink permission. |
| `src/core/adapter.ts` | Stages a Claude plugin into a clean `<targetName>` directory, transforms manifest/skills/commands/agents/rules/MCP/hooks, detects collisions, and emits `CompatReport`. |
| `src/core/agy-bridge.ts` | Resolves `agy` binary across OSes, normalizes child-process `PATH`/`Path`, invokes `agy plugin` subcommands, and parses `agy plugin list --json`. |
| `src/core/manager.ts` | Orchestration facade combining store, catalog caching, live AGY status enrichment, inspection, installation, toggle, and uninstall. |

---

## 3. Key Flows

### Catalog Fetch & Live Status Enrichment
1. `ClaudePluginManager.getMarketplaceCatalog()` reads `cache/<id>.json` if within TTL (15 min) unless `refresh: true`.
2. On miss or refresh, it fetches `.claude-plugin/marketplace.json` and updates the cache; on network failure with an existing cache, it falls back to the stale cache.
3. In parallel, `agy.listPlugins()` queries Antigravity's live installed plugins.
4. `enrichEntries()` joins catalog entries with `installed.json` and live AGY state so each item accurately reflects `installed`, `enabled`, `installedName`, and `hasCollision`.

### Inspect & Install Pipeline
```text
(marketplace) resolvePluginInMarketplace(plugin, mp) -> fetchPluginSource() [temp dir]
(direct)      parseDirectPluginInput(source, opts) -> fetchDirectPluginSource() -> buildDirectPluginEntry()
  -> agy.listPlugins()
  -> adaptClaudePlugin() [temp staged dir named <targetName>]
  -> (if inspect) return CompatReport & cleanup
  -> (if install) abort on severity:"error" -> agy.installPlugin(stagedDir) -> upsert installed.json -> cleanup
```
Staging into a directory literally named `<targetName>` ensures `agy plugin install <stagedDir>` registers the plugin under the exact resolved/prefixed directory name.

### Self-Update Flow
1. On MCP server startup (`main()`) or Desktop UI connect (if `settings.autoCheckUpdates` is enabled and `cache/self-update.json` exceeds `updateCheckIntervalHours`), `SelfUpdater` fetches `latest.json` from GitHub Releases. Manual checks bypass the TTL.
2. When applying an update (automatically if `settings.autoUpdate` is enabled and not on `0.0.0-dev`, or manually via UI / `agy-cpm self-update`), `SelfUpdater` verifies:
   - Release asset URL origin matches the expected GitHub release prefix (when no custom override is set).
   - `minNodeVersion` is satisfied.
   - Downloaded `.zip` SHA-256 matches `manifest.asset.sha256`.
   - **Fail-closed SLSA Build Provenance attestation** (`verifySlsaAttestation`) passes Sigstore verification against `.sigstore.json` release asset (or GitHub Attestations API fallback) with pinned OIDC issuer, repository, `.github/workflows/release.yml`, and `refs/tags/v<version>`.
3. Only after verification passes is the `.zip` extracted into `<tmp>/claude-plugins`, checked for required runtime files, and installed via `agy.installPlugin()`, recording `installedPendingVersion` until Antigravity reloads.

---

## 4. MCP App & Antigravity Desktop Integration

- **SDK & Lifecycle**: The frontend (`src/ui/App.tsx`) connects via `useApp()` and applies host theming via `useHostStyles(app, app?.getHostContext())` from `@modelcontextprotocol/ext-apps/react`.
- **Automatic i18n**: `useI18n(app)` (`src/ui/i18n/useI18n.tsx`) reads `app.getHostContext()?.locale` and subscribes via `app.addEventListener('hostcontextchanged', ...)` (without overriding `onhostcontextchanged`), falling back to `navigator.languages` / `navigator.language` and defaulting to `en` across 8 bundled locale dictionaries (`src/ui/i18n/locales/`).
- **Pre-connect Handler Registration**: `app.ontoolresult` is registered inside `onAppCreated` *before* `connect()` completes so the initial `{}` call to `open_claude_plugins` delivered by Antigravity's sidebar launcher hydrates the UI immediately without an extra round-trip.
- **Single-File Bundling & CSP**: Antigravity renders MCP Apps in an isolated iframe with `default-src 'none'`. Vite + `vite-plugin-singlefile` inline all JS and CSS into a single `dist/ui/index.html` (~527 KB).
- **Large Catalog Budget**: Because `claude-plugins-community` contains 2,200+ entries (~1.5 MB raw JSON), `ui_get_marketplace_catalog` strips raw `source` objects and truncates descriptions to 260 characters before returning `structuredContent`, while `App.tsx` renders pages of 60 cards with incremental **Show more** expansion.

---

## 5. Cross-Platform Engineering

### `agy` Binary Discovery & Windows Invocation
- `resolveAgyBinary()` checks `AGY_BIN` first, then OS-specific install locations (macOS Homebrew `/opt/homebrew/bin/agy`, `/usr/local/bin/agy`, Linux `~/.local/bin/agy` & `~/.cargo/bin/agy`, Windows `%LOCALAPPDATA%\Programs\Antigravity\agy.exe` / `bin\agy.cmd`, `%APPDATA%\npm\agy.cmd`, Scoop shims).
- On `win32`, `.cmd`/`.bat` shims and bare `agy` commands are spawned via `process.env.ComSpec || 'cmd.exe'` with `['/d', '/c', agyBin, ...args]` and `windowsHide: true`, preventing both Node's `EINVAL` on `.cmd` files without `shell: true` and console window flashes.

### Environment & Path Handling
- `buildExecEnv()` locates the existing PATH key case-insensitively (`Path` vs `PATH`) on Windows so child processes never inherit duplicate path variables, and joins entries with `;` on `win32` vs `:` on POSIX.
- `isLocalPathInput()` recognizes both POSIX paths and Windows drive/UNC/relative backslash paths (`C:\...`, `D:/...`, `.\...`, `\\server\share`).
- `normalizeRelativeSubpath()` normalizes `\` to `/` before `path.posix` traversal checks and `git sparse-checkout set`.

### Atomic Writes & Symlink Fallbacks
- `writeJsonAtomic()` writes to a temp file and renames; on Windows `EPERM`/`EEXIST`/`EBUSY` rename collisions, it falls back to `fs.copyFileSync` + temp cleanup.
- `copySymlinkOrTarget()` catches `EPERM`/`ENOTSUP`/`EACCES` from `fs.symlinkSync` (common on Windows without Developer Mode) and copies the resolved target file or directory instead.

### Launchers, Line Endings & Shell Shims
- `.gitattributes` enforces LF across code, scripts, and `bin/agy-cpm`, and CRLF on `bin/agy-cpm.cmd` (`*.cmd`/`*.bat`).
- Windows users get both `bin/agy-cpm.cmd` (for `cmd.exe` and child spawns) and `bin/agy-cpm.ps1` (for PowerShell).
- The PowerShell `agy` shim resolves the underlying executable via `Get-Command -CommandType Application agy` (falling back to `ExternalScript`) so calling `& $realAgy @args` never recurses into the `agy` wrapper function.

---

## 6. Build, Packaging & CI/CD Pipeline

- **Single-source `APP_VERSION`**: `package.json` (kept in sync with `plugin.json`) is injected at build/test time via Vite (`vite.config.ts`), esbuild (`scripts/build-node.mjs`), and Vitest (`vitest.config.ts`) into `src/core/version.ts` (`APP_VERSION`), ensuring UI, MCP server, HTTP `User-Agent`, and `agy-cpm --version` / `doctor` always report the exact same version without Node `fs` imports in browser code.
- **UI build**: `vite build` → `dist/ui/index.html` (single self-contained HTML document).
- **Node build**: `scripts/build-node.mjs` uses `esbuild` (`platform: 'node'`, `target: 'node22'`, `format: 'esm'`) with a `createRequire` banner for CJS interop, emitting `dist/mcp-server.mjs` and `dist/agy-cpm.mjs`.
- **Gitignored `dist/` & CI-built releases**: `dist/` and `release/` are gitignored. End-user distributions (`claude-plugins-v<version>.zip`, `claude-plugins-v<version>.sigstore.json`, `SHA256SUMS.txt`, `latest.json`) are built cleanly in GitHub Actions so official artifacts carry verifiable SLSA build provenance without polluting git history.
- **Validation & Release Packaging**: `scripts/lib/release-utils.mjs` powers `scripts/validate-plugin.mjs`, `scripts/package-release.mjs`, and `scripts/verify-release.mjs`. They stage only runtime assets (`plugin.json`, `mcp_config.json`, `README.md`, `LICENSE`, `assets/`, `skills/`, `bin/`, `dist/`)—excluding dev-only root `AGENTS.md`, `CHANGELOG.md`, and `docs/`—verify allowlisted manifest keys, line endings, and permissions, package `release/claude-plugins-v<version>.zip` + `SHA256SUMS.txt` + `latest.json` (extracting release notes from `CHANGELOG.md`), and verify the extracted archive contents.
- **GitHub Actions & Branch Protection**:
  - `.github/workflows/ci.yml`: Runs `typecheck`, `build`, `test`, `package:zip`, `verify:release`, and installer syntax checks (`bash -n` on POSIX, PowerShell AST parse on Windows) on `ubuntu-latest`, `macos-latest`, and `windows-latest` across Node 22, 24, and 26 for `main` and `develop`.
  - `.github/workflows/protect-main.yml` + `.github/rulesets/protect-main.json`: Enforces `develop` / `release/*` / `hotfix/*` → PR → `main` workflow and blocks direct pushes to `main`.
  - `.github/workflows/release.yml`: Runs on `v*` tags, validates semver & prerelease status, packages and verifies `claude-plugins-v<version>.zip`, `SHA256SUMS.txt`, and `latest.json`, attaches SLSA Build Provenance via `actions/attest-build-provenance@v4`, stages `claude-plugins-v<version>.sigstore.json`, and publishes the GitHub Release.

---

## 7. Key Trade-offs & Future Extension Points

- **Opt-in shell shim vs binary wrapping**: Keeping the `agy` wrapper opt-in via `eval "$(agy-cpm shell-init)"` avoids mutating user shell configs unexpectedly while still offering exact `agy plugin marketplace add` / `agy plugin install <p>@<mp>` ergonomics for users who want them.
- **`AgyBridge` vs direct `config.json` writes**: Calling `agy plugin ...` delegates config locking and live reloads to Antigravity itself, at the cost of a small subprocess overhead per lifecycle action.
- **Future extension points**:
  - Add `agy-cpm update` / UI "Update available" badge comparing installed `installed.json` version/SHA against refreshed marketplace catalogs.
  - Extend `adapter.ts` hook transpilation to translate common Claude `PreToolUse` / `PostToolUse` tool matchers (`Bash` → `run_command`, `Edit` → `edit_file`) with user opt-in.
  - Support plugin logos or README previews in the Desktop inspect modal.
