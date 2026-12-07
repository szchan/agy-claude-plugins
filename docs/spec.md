# Product & Behavioral Specification (`agy-claude-plugins`)

## 1. Overview & Surfaces

`agy-claude-plugins` is an Antigravity plugin (`claude-plugins`) that brings the Claude Code plugin marketplace ecosystem into Google Antigravity across **macOS, Windows, and Linux**.

### Goals
- Provide first-class browsing and lifecycle management of Claude Code marketplaces and plugins from Antigravity Desktop's left sidebar (**Claude Plugins**).
- Expose equivalent capabilities in chat and `agy` TUI sessions via skills (`/claude-marketplace`, `/claude-plugin`).
- Provide a standalone cross-platform CLI (`agy-cpm`) plus an opt-in shell wrapper (`agy-cpm shell-init`) that supports literal `agy plugin marketplace ...` and `agy plugin install <plugin>@<marketplace>` commands.
- Automatically inspect and transpile Claude Code plugins into valid Antigravity plugins during installation.

### Non-Goals
- Modifying the compiled `agy` binary directly (Antigravity plugins cannot inject subcommands into `agy` or intercept `agy` interactive TUI `/plugin` commands).
- Rewriting `~/.gemini/config/config.json` directly (all Antigravity plugin lifecycle changes go through `agy plugin ...`).

---

## 2. Marketplace & Catalog Contract

### Built-in Default Marketplaces
Seeded automatically when `marketplaces.json` does not yet exist:

| ID | Display Name | Source | Removable |
| :--- | :--- | :--- | :--- |
| `claude-plugins-official` | Claude Official | `anthropics/claude-plugins-official` | No (`builtin: true`) |
| `claude-plugins-community` | Claude Community | `anthropics/claude-plugins-community` | No (`builtin: true`) |

### Accepted Custom Marketplace Inputs
`parseMarketplaceInput()` accepts:
1. **GitHub shorthand**: `owner/repo` or `owner/repo#branch`
2. **GitHub URL**: `https://github.com/owner/repo[.git][/tree/branch]`
3. **Direct JSON URL**: `https://.../marketplace.json`
4. **Generic Git URL**: `https://...`
5. **Local filesystem path**: POSIX (`/path`, `./path`, `../path`, `~/path`, `~`) and Windows (`C:\path`, `D:/path`, `.\path`, `..\path`, `~\path`, `\\server\share\path`)

### Catalog Resolution & Caching
- Expects `.claude-plugin/marketplace.json` containing a `plugins` array (and optional `name`, `description`, `owner`, `metadata.pluginRoot`, `renames`).
- GitHub sources attempt `raw.githubusercontent.com` (`ref` or `main` → `master`), then fall back to `git clone --depth 1 --filter=blob:none --sparse` (supporting private repos configured with local Git credentials/SSH).
- Cache TTL is **15 minutes** (`900,000 ms`, configurable via `ManagerOptions.cacheTtlMs`). If a network refresh fails while a stale cache exists, the manager falls back to the stale cache.

### Supported Plugin `source` Forms
1. Relative path string (e.g. `"./plugins/code-review"`, resolved with `metadata.pluginRoot` if present). Also supports inline-only entries with `mcpServers` when no local directory exists.
2. `{"source": "github", "repo": "owner/repo", "ref"?, "sha"?, "path"?}`
3. `{"source": "git-subdir", "url": "https://...", "path": "...", "ref"?, "sha"?}`
4. `{"source": "url", "url": "https://...git", "ref"?, "sha"?, "path"?}`
5. `{"source": "local", "path": "/abs/path/to/plugin"}` (used for direct local plugin installations with `marketplaceId: "direct"`).

### Direct Standalone Plugin Sources (`parseDirectPluginInput()`)
In addition to `<plugin>@<marketplace>`, users can inspect and install standalone plugins directly (stored under `marketplaceId: "direct"`, `DIRECT_MARKETPLACE_ID`) from:
1. **GitHub shorthand**: `owner/repo[#ref][:subpath]` or `owner/repo/subpath[#ref]`
2. **GitHub URL**: `https://github.com/owner/repo[.git][/tree/<ref>[/<subpath>]]`
3. **Generic / SSH Git URL**: `https://...`, `ssh://...`, `git@host:owner/repo.git`
4. **Local directory path**: POSIX (`/path`, `./path`, `../path`, `~/path`, `~`) and Windows (`C:\path`, `D:/path`, `.\path`, `..\path`, `~\path`, `\\server\share\path`)
- Optional `ref` (40-char hex SHAs are automatically promoted to `sha` checkout), `sha`, and `subpath` are supported across UI, MCP, and CLI.
- If a direct source contains `.claude-plugin/marketplace.json` with no plugin manifest or components, inspection/installation fails with an actionable message directing the user to **Add Marketplace** or to specify a plugin subdirectory.

---

## 3. Shared State Schema

All three surfaces (Desktop UI, skills, CLI) share one state directory:
- **Resolution precedence** (`resolveDataDir()`):
  1. Explicit `override` / `--data-dir`
  2. `AGY_CPM_DATA_DIR`
  3. `XDG_CONFIG_HOME` + `/agy-claude-plugins`
  4. Windows (`win32`): `%APPDATA%\agy-claude-plugins` (fallback: `~/AppData/Roaming/agy-claude-plugins`)
  5. macOS / Linux: `~/.config/agy-claude-plugins`

- **Files**:
  - `marketplaces.json`: `MarketplaceConfig[]`
  - `installed.json`: `InstalledPluginRecord[]` (maps `installedName` ↔ `originalName@marketplaceId`, version, timestamp, source, `compatReport`)
  - `settings.json`: `PluginSettings` (`autoCheckUpdates` default `true`, `autoUpdate` default `true`, `updateCheckIntervalHours` default `6`, clamped `1..168`)
  - `cache/<marketplace-id>.json`: `{ marketplaceId, fetchedAt, catalog }`
  - `cache/self-update.json`: `{ checkedAt, manifest?, installedPendingVersion?, installedAt?, lastError? }`

---

## 4. Claude → Antigravity Adaptation Rules

`adaptClaudePlugin()` inspects and transpiles a fetched Claude plugin into a temporary staging directory named `<targetName>` before running `agy plugin install <stagedDir>`:

| Claude Component | Antigravity Output | Notes & Compatibility Warnings |
| :--- | :--- | :--- |
| `.claude-plugin/plugin.json` | `plugin.json` | Maps allowlisted fields (`name`, `displayName`, `version`, `description`, `author`, `homepage`, `repository`); strips unknown fields. |
| Name collision | `cc-<name>` (default) | Detects non-CPM plugins in `agy plugin list --json`. Auto-prefixes unless `autoPrefixOnCollision: false` (which emits an `error` issue). |
| `skills/<dir>/SKILL.md` | `skills/<slug>/SKILL.md` | Ensures YAML frontmatter with matching `name` and non-empty `description`. |
| `commands/**/*.md` | `skills/<cmd>/SKILL.md` | Nested paths join with `-`; rewrites `$ARGUMENTS` and `$1` to natural instructions. |
| `agents/**/*.md` | `agents/<name>.md` | Sets `subagent: true`, `mainAgent: false`; prefixes built-in agent collisions (`self`, `browser`, `research`, `deepagent`, `review-agent`, `image-generator`) with `cc-`; maps `Read`/`Glob`/`Grep` → `read_file`, `Edit`/`MultiEdit` → `edit_file`, `Write` → `write_file`, `Bash` → `run_command, manage_task`, `WebSearch`/`WebFetch` → `search_web`. |
| `rules/` & `CLAUDE.md` | `rules/*` & `rules/claude.md` | Adds `trigger: always_on` frontmatter to `CLAUDE.md` if absent. |
| `.mcp.json` / inline `mcpServers` | `mcp_config.json` | Rewrites `${CLAUDE_PLUGIN_ROOT}` → `${PLUGIN_ROOT}`; normalizes `${env:X}` / `${X:-default}` → `${X}`; drops redundant `"X": "${X}"` pass-through `env` entries; declares `${VAR}` placeholders in `variables`; wraps legacy `type: "sse"` or `/sse` URLs with `npx -y mcp-remote <url>` + warning; prefixes server keys if plugin was prefixed. |
| `hooks/hooks.json` | `hooks.json` | Stages to plugin root and rewrites `${CLAUDE_PLUGIN_ROOT}` → `${PLUGIN_ROOT}`; emits warning if Claude tool matchers (`Bash`, `Edit`, `Write`, etc.) appear. |
| `.lsp.json` / `lspServers` | *(skipped)* | Emits warning that LSP configs are Claude Code specific and not loaded by Antigravity. |

### Compatibility Levels (`CompatLevel`)
- `native` — No issues.
- `adapted` — Informational adjustments applied (e.g., frontmatter normalization, command conversion, agent tool mapping).
- `partial` — One or more `warning` issues (e.g., name collision prefixing, legacy SSE wrapping, Claude hook matchers, LSP ignored).
- `unsupported` — Any `error` issue, or zero usable components alongside unsupported LSP with no hooks.

---

## 5. MCP Server & Desktop Sidebar UI Contract

### Entrypoint & UI Resource
- **Resource**: `ui://claude-plugins/app.html` (`mimeType: "text/html;profile=mcp-app"`, `prefersBorder: false`).
- **Entrypoint Tool**: `open_claude_plugins` (all arguments optional so `{}` works when launched from the sidebar):
  - `_meta.ui.resourceUri`: `"ui://claude-plugins/app.html"`
  - `_meta["com.google.antigravity/ui"].entrypoints`: `[{"type": "global", "title": "Claude Plugins"}, {"type": "aux_pane", "title": "Claude Plugins"}]`

### Tools Inventory

| Tool Name | Visibility | Purpose |
| :--- | :--- | :--- |
| `open_claude_plugins` | Model + UI | Opens the sidebar/aux-pane view and returns initial marketplaces + installed summary |
| `ui_get_state` | App-only (`["app"]`) | Fetch marketplaces, installed Claude plugins, and `dataDir` |
| `ui_get_marketplace_catalog` | App-only (`["app"]`) | Fetch/refresh catalog (compacted descriptions, omits raw `source`) |
| `ui_search_plugins` | App-only (`["app"]`) | Search plugins across registered marketplaces (compacted, capped at `limit`, default 25) |
| `ui_add_marketplace` | App-only (`["app"]`) | Register custom marketplace |
| `ui_remove_marketplace` | App-only (`["app"]`) | Remove custom marketplace |
| `ui_inspect_plugin` | App-only (`["app"]`) | Download & run compatibility inspection before install (marketplace or direct `source` with optional `ref`, `subpath`, `targetName`, `autoPrefixOnCollision`) |
| `ui_install_plugin` | App-only (`["app"]`) | Stage, adapt, and install plugin (marketplace or direct `source` with optional `ref`, `subpath`, `targetName`, `autoPrefixOnCollision`) |
| `ui_uninstall_plugin` | App-only (`["app"]`) | Uninstall plugin |
| `ui_enable_plugin` / `ui_disable_plugin` | App-only (`["app"]`) | Enable or disable installed plugin |
| `ui_get_cli_setup` | App-only (`["app"]`) | Return OS-specific PATH & shell-shim setup snippets (`macLinux`, `windows`, flat fields) |
| `ui_get_settings` / `ui_update_settings` | App-only (`["app"]`) | Read or update `settings.json` preferences (`autoCheckUpdates`, `autoUpdate`, `updateCheckIntervalHours`) and cached self-update status |
| `ui_check_self_update` / `ui_apply_self_update` | App-only (`["app"]`) | Check GitHub Releases `latest.json` (or run interval-gated auto-update cycle) and apply SLSA-verified + SHA-256-verified self-update |
| `claude_marketplace_list` / `add` / `remove` | Model | Marketplace management for `/claude-marketplace` skill |
| `claude_plugin_search` / `inspect` / `install` / `uninstall` / `toggle` / `list_installed` | Model | Plugin lifecycle for `/claude-plugin` skill (supports both marketplace `<plugin>@<marketplace>` and direct `source`, `ref`, `subpath`, `targetName`, `autoPrefixOnCollision`) |

### Desktop Sidebar UI Features (`src/ui/App.tsx`)
- Marketplace tabs (built-in + custom with remove button + **Installed** tab).
- Live search bar and dynamic category filter chips.
- Client-side pagination (`60` items per page + **Show more** button).
- Pre-install inspection modal showing compatibility badge, component counts, required MCP variables, issues list, editable install name, and `autoPrefixOnCollision` toggle.
- Per-card enable/disable toggle switch and **Uninstall** button (direct-installed plugins show a `Direct` badge and `sourceLabel`).
- **+ Add Marketplace** modal, **+ Add Plugin** modal (supporting both **From Marketplace** with cross-marketplace `Search All` + instant suggestions and **Direct Source (Git / Local)** with optional branch/tag/SHA, subdirectory path, custom install name, collision auto-prefix toggle, and 2-step compatibility preview), **CLI Setup** modal with **macOS / Linux**, **Windows (PowerShell)**, and **Fish** tabs + copy buttons, and **Settings** modal (auto-check/auto-update toggles, check interval, manual check & update with SLSA + SHA-256 verification, release notes link, and `settings.json` path) plus a lightweight top update banner when an update is available or pending restart.
- **Automatic UI i18n** (`src/ui/i18n/`): Syncs with Antigravity's `hostContext.locale` (and `hostcontextchanged` updates), falls back to browser/OS language (`navigator.languages` / `navigator.language`) when the host omits `locale`, and falls back to `en` for unsupported languages. Supports 8 locales: `en`, `zh-CN`, `zh-TW`, `ja`, `ko`, `es`, `fr`, `de`.

---

## 6. In-Chat Skills & Terminal CLI / Shell Shim Contract

### Skills
- `/claude-marketplace` ([skills/claude-marketplace/SKILL.md](../skills/claude-marketplace/SKILL.md))
- `/claude-plugin` ([skills/claude-plugin/SKILL.md](../skills/claude-plugin/SKILL.md))

### Standalone CLI (`agy-cpm`)
- `agy-cpm marketplace list [--json]`
- `agy-cpm marketplace add <owner/repo | url | path> [--id <slug>]`
- `agy-cpm marketplace remove <id>`
- `agy-cpm marketplace update [id]`
- `agy-cpm search [query] [--marketplace <id>] [--json]`
- `agy-cpm inspect <plugin[@marketplace] | owner/repo | url | path> [--marketplace <id>] [--ref <ref>] [--subpath <dir>] [--name <target>] [--no-prefix] [--json]`
- `agy-cpm install <plugin[@marketplace] | owner/repo | url | path> [--marketplace <id>] [--ref <ref>] [--subpath <dir>] [--name <target>] [--no-prefix] [--dry-run]`
- `agy-cpm uninstall <name>` | `enable <name>` | `disable <name>` | `list [--json]`
- `agy-cpm shell-init [zsh|bash|fish|powershell]` (aliases: `pwsh`, `ps1`; defaults via OS/shell detection)
- `agy-cpm self-update [--check] [--force] [--json]` (checks `latest.json` or downloads, verifies SHA-256 + SLSA provenance attestation, and installs via `agy plugin install`)
- `agy-cpm config [list | get <key> | set <key> <value> | reset] [--json]` (manages `settings.json`)
- `agy-cpm doctor [--json]` (includes `pluginVersion`, `settingsFile`, and `settings`)
- `agy-cpm --version` / `-v` / `version`
- Internal check: `agy-cpm --is-claude-marketplace <id>` (exits `0` only for registered non-Antigravity marketplaces)

### Opt-in Shell Shim Guarantees
Generated `agy` wrapper functions (`zsh`, `bash`, `fish`, `powershell`):
1. Intercept `agy plugin marketplace ...` (and `agy plugins marketplace ...`) → `agy-cpm marketplace ...`.
2. Intercept `agy plugin install <name>@<mp>` **only** when `agy-cpm --is-claude-marketplace <mp>` exits `0`.
3. Never intercept `antigravity-plugins-official` or `antigravity-plugins-partners`.
4. Forward all other `agy ...` invocations directly to the real `agy` executable (`command agy "$@"` on POSIX, `Get-Command -CommandType Application agy` on PowerShell to avoid recursion).

---

## 7. Cross-Platform & Distribution Requirements

- **Supported platforms**: macOS (`darwin`), Linux (`linux`), Windows (`win32`), Node.js `>= 22.0.0`.
- **Lean runtime package**: `plugin.json`, `mcp_config.json`, `README.md`, `LICENSE`, `assets/`, `skills/`, `bin/` (`agy-cpm`, `agy-cpm.cmd`, `agy-cpm.ps1`), `dist/` (`mcp-server.mjs`, `agy-cpm.mjs`, `ui/index.html`).
- **GitHub Release Artifacts (CI-built + SLSA-attested)**:
  - `claude-plugins-v<version>.zip`: stages runtime items at archive root so `agy plugin validate --strict <zip>` and `agy plugin install <zip>` succeed directly.
  - `claude-plugins-v<version>.sigstore.json`: Sigstore SLSA build provenance attestation bundle attached directly to the GitHub Release alongside the zip.
  - `SHA256SUMS.txt`: standard `<sha256>  claude-plugins-v<version>.zip` checksum file.
  - `latest.json`: machine-readable release manifest (`schemaVersion: 1`) fetched via `https://github.com/<repo>/releases/latest/download/latest.json` (avoiding GitHub REST API rate limits) for installers and self-update checks:
    ```json
    {
      "schemaVersion": 1,
      "name": "claude-plugins",
      "version": "0.1.0",
      "tag": "v0.1.0",
      "publishedAt": "2026-12-07T00:00:00.000Z",
      "minNodeVersion": "22.0.0",
      "releaseUrl": "https://github.com/szchan/agy-claude-plugins/releases/tag/v0.1.0",
      "notes": "...",
      "asset": {
        "name": "claude-plugins-v0.1.0.zip",
        "url": "https://github.com/szchan/agy-claude-plugins/releases/download/v0.1.0/claude-plugins-v0.1.0.zip",
        "sha256": "<64-hex>",
        "size": 364027
      },
      "attestation": {
        "name": "claude-plugins-v0.1.0.sigstore.json",
        "url": "https://github.com/szchan/agy-claude-plugins/releases/download/v0.1.0/claude-plugins-v0.1.0.sigstore.json"
      }
    }
    ```
  - Semver prerelease tags (`vX.Y.Z-<pre>`) publish with `prerelease: true` so they do not overwrite `/releases/latest`.
- **Installers & Self-Update Security**: `scripts/install.sh` (macOS/Linux), `scripts/install.ps1` (Windows), and runtime self-update (`src/core/self-update.ts` + `src/core/slsa-verifier.ts`) default to downloading the latest GitHub Release `.zip` via `latest.json`, verifying SHA-256, and enforcing fail-closed **SLSA Build Provenance** verification (pinned to GitHub Actions OIDC issuer, `szchan/agy-claude-plugins/.github/workflows/release.yml`, and `refs/tags/v<version>`). Installers also support `--version`/`-Version` for pinned releases, `--ref`/`-Ref` for explicit branch/source installs, `--skip-attestation`/`-SkipAttestation` to opt out explicitly, and `--with-cli`/`-WithCli` and `--with-shim`/`-WithShim`.
