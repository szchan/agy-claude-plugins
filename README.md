# Claude Plugins for Antigravity (`agy-claude-plugins`)

English | [简体中文](./README_cn.md)

Bring the **Claude Code Plugin Marketplace** ecosystem into **Google Antigravity** (Desktop & CLI) across **macOS, Windows, and Linux** through one unified plugin and three synchronized surfaces:

1. **Antigravity Desktop Left Sidebar ("Claude Plugins")** — Full-page MCP App preloaded with **Claude Official** (`anthropics/claude-plugins-official`) and **Claude Community** (`anthropics/claude-plugins-community`), custom marketplace support, search/category filters, compatibility inspection, and one-click Install / Enable / Disable / Uninstall.
2. **In-Chat Skills** — `/claude-marketplace` and `/claude-plugin` usable inside Antigravity Desktop chats and `agy` TUI sessions.
3. **Terminal CLI (`agy-cpm`) + Opt-in `agy` Shell Shim** — Standalone CLI (`agy-cpm`) for macOS, Linux, and Windows (`agy-cpm.cmd` / `agy-cpm.ps1`) plus an optional shell wrapper (`zsh`, `bash`, `fish`, `powershell`) enabling literal `agy plugin marketplace add ...` and `agy plugin install <plugin>@<marketplace>` commands.

---

## Requirements

- **Node.js >= 22**
- **Git** (used to fetch `git-subdir` and repository-backed Claude plugins)
- **Antigravity Desktop / CLI (`agy`)**

---

## Installation

### Option 1: One-Line Installer (macOS / Linux)

By default, the installer fetches the latest verified GitHub Release `.zip` via `latest.json`, verifies its SHA-256 checksum, and enforces **SLSA Build Provenance** attestation verification (`gh attestation verify`, `cosign`, or Node `sigstore` fallback):

```bash
curl -fsSL https://raw.githubusercontent.com/szchan/agy-claude-plugins/main/scripts/install.sh | bash -s -- --with-cli --with-shim
```

- Pass `--version <x.y.z>` to install a specific release version.
- Pass `--ref <branch|tag>` (e.g. `--ref develop`) to install directly from a GitHub branch/source archive instead of a Release.
- Pass `--skip-attestation` only if you intentionally want to bypass SLSA provenance verification (not recommended).
- Omit `--with-shim` if you only want the Desktop sidebar, in-chat skills, and standalone `agy-cpm` CLI.
- Omit `--with-cli` if you only want the Antigravity Desktop plugin & skills.

### Option 2: One-Line Installer (Windows PowerShell)

```powershell
$script = Invoke-RestMethod "https://raw.githubusercontent.com/szchan/agy-claude-plugins/main/scripts/install.ps1"
& ([scriptblock]::Create($script)) -WithCli -WithShim
```

- Pass `-Version <x.y.z>` for a specific release, or `-Ref <branch|tag>` to install from a source branch (or `-SkipAttestation` to bypass SLSA provenance verification).

### Option 3: Install from GitHub Release `.zip` or `git clone`

**From a Release zip (`claude-plugins-vX.Y.Z.zip`):**
```bash
# Optional: verify SLSA build provenance attestation with GitHub CLI
gh attestation verify claude-plugins-v0.1.0.zip --repo szchan/agy-claude-plugins

agy plugin install /path/to/claude-plugins-v0.1.0.zip
```

**From source (`git clone`):**
```bash
git clone https://github.com/szchan/agy-claude-plugins.git
cd agy-claude-plugins
npm ci && npm run build
npm run install:agy
```

Once installed:
- Open **Claude Plugins** from the Antigravity Desktop left sidebar.
- Or use `/claude-plugin` / `/claude-marketplace` in any chat session.

---

## Terminal CLI (`agy-cpm`) & Shell Shim

Use the **CLI Setup** button inside the Desktop **Claude Plugins** page to copy the exact PATH & shim commands for your OS, or configure manually:

### macOS / Linux (`zsh` / `bash` / `fish`)

```bash
export PATH="$HOME/.gemini/config/plugins/claude-plugins/bin:$PATH"

# Optional: enable `agy plugin marketplace add` & `agy plugin install <plugin>@<claude-mp>`
eval "$(agy-cpm shell-init zsh)"   # or bash
# Fish: agy-cpm shell-init fish | source
```

### Windows (PowerShell)

```powershell
# Add to User PATH (persist across terminals)
$bin = "$env:USERPROFILE\.gemini\config\plugins\claude-plugins\bin"
[Environment]::SetEnvironmentVariable("Path", [Environment]::GetEnvironmentVariable("Path","User") + ";$bin", "User")

# Optional: add to $PROFILE for seamless `agy plugin marketplace` & `agy plugin install <p>@<mp>`
Invoke-Expression (& agy-cpm shell-init powershell | Out-String)
```

### CLI Commands

```bash
agy-cpm doctor                         # Check OS, Node, agy CLI, git, config, and shared state path
agy-cpm self-update [--check]          # Check for or install SLSA-verified plugin self-updates
agy-cpm config [list|get|set|reset]    # View or update settings.json (autoCheckUpdates, autoUpdate, interval)
agy-cpm marketplace list
agy-cpm marketplace add anthropics/skills
agy-cpm marketplace update
agy-cpm search review --marketplace claude-plugins-official
agy-cpm inspect code-review@claude-plugins-official
agy-cpm install code-review@claude-plugins-official
agy-cpm disable code-review
agy-cpm enable code-review
agy-cpm uninstall code-review
```

### Shared State Location

Marketplaces and installation metadata are shared between the Desktop sidebar, chat skills, and CLI:
- **macOS / Linux**: `~/.config/agy-claude-plugins/` (or `$XDG_CONFIG_HOME/agy-claude-plugins/`)
- **Windows**: `%APPDATA%\agy-claude-plugins\`
- Override anywhere via `AGY_CPM_DATA_DIR`.

---

## How Claude → Antigravity Adaptation Works

When installing a Claude plugin, the adapter automatically:
- Generates a valid Antigravity `plugin.json` and detects name collisions with existing Antigravity plugins (auto-prefixing with `cc-` when needed).
- Normalizes `skills/*/SKILL.md` frontmatter and converts `commands/*.md` slash commands into Antigravity skills.
- Maps Claude subagent tool grants (`Read`/`Edit`/`Write`/`Bash`/`WebSearch`) to Antigravity native tools (`read_file`/`edit_file`/`write_file`/`run_command`/`search_web`).
- Converts `.mcp.json` / inline `mcpServers` to `mcp_config.json`, rewriting `${CLAUDE_PLUGIN_ROOT}` to `${PLUGIN_ROOT}`, declaring `${VAR}` variables, and wrapping legacy SSE servers via `mcp-remote`.
- Stages `hooks/hooks.json` to root `hooks.json` and reports compatibility warnings for Claude-specific hook tool matchers or unsupported LSP definitions.

---

## Contributing

Contributions are welcome! See [CONTRIBUTE.md](./CONTRIBUTE.md) for local setup, fast UI iteration, cross-platform guidelines, and the release workflow.

## Documentation

- [docs/spec.md](./docs/spec.md) — Product specification, tool/CLI contracts, and Claude → Antigravity adaptation rules
- [docs/design.md](./docs/design.md) — Technical architecture, MCP App integration, and cross-platform implementation details
- [AGENTS.md](./AGENTS.md) — Concise guidance and invariants for AI coding agents

## License

[MIT](./LICENSE)
