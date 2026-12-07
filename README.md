<div align="center">

<img src="./assets/logo.svg" width="84" alt="Claude Plugins for Antigravity" />

<h1>Claude Plugins for Antigravity</h1>

<p>Browse, inspect, and install Claude Code plugins directly inside Google Antigravity — across Desktop, Chat, and Terminal.</p>

<p>
  <a href="https://github.com/szchan/agy-claude-plugins/releases"><img src="https://img.shields.io/github/v/release/szchan/agy-claude-plugins?label=Release&color=D97757" alt="Release" /></a>
  <a href="https://github.com/szchan/agy-claude-plugins/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/szchan/agy-claude-plugins/ci.yml?branch=main&label=CI" alt="CI" /></a>
  <img src="https://img.shields.io/badge/Node.js-%3E%3D22-339933?logo=node.js&logoColor=white" alt="Node.js >= 22" />
  <img src="https://img.shields.io/badge/Platform-macOS%20%7C%20Windows%20%7C%20Linux-555" alt="macOS | Windows | Linux" />
  <a href="https://slsa.dev/"><img src="https://img.shields.io/badge/SLSA-Build%20Provenance-4A90E2" alt="SLSA Build Provenance" /></a>
  <a href="./LICENSE"><img src="https://img.shields.io/badge/License-MIT-blue" alt="License: MIT" /></a>
</p>

<p>
  <strong>English</strong> ·
  <a href="./README_cn.md">简体中文</a> ·
  <a href="./docs/i18n/README.zh-TW.md">繁體中文</a> ·
  <a href="./docs/i18n/README.ja.md">日本語</a> ·
  <a href="./docs/i18n/README.ko.md">한국어</a> ·
  <a href="./docs/i18n/README.es.md">Español</a> ·
  <a href="./docs/i18n/README.fr.md">Français</a> ·
  <a href="./docs/i18n/README.de.md">Deutsch</a>
</p>

<p>
  <a href="#quick-start">Quick Start</a> ·
  <a href="#key-highlights">Features</a> ·
  <a href="#how-to-use">How to Use</a> ·
  <a href="#how-automatic-compatibility-works">Compatibility</a> ·
  <a href="#automatic-updates--security">Updates &amp; Security</a> ·
  <a href="#terminal-cli-agy-cpm--shell-integration">Terminal CLI</a> ·
  <a href="#faq">FAQ</a>
</p>

<br />
<img src="./docs/images/marketplace.png" alt="Claude Plugins sidebar in Antigravity Desktop" width="100%" />

</div>

---

## Three Synchronized Ways to Use It

Everything stays in sync — marketplaces you add or plugins you install in one place immediately appear in the others:

| Surface | Best For | What You Get |
| :--- | :--- | :--- |
| **Antigravity Desktop Sidebar (`Claude Plugins`)** *(Recommended)* | Visual browsing & one-click management | Preloaded Official & Community marketplaces, `+ Add Plugin` (marketplace search or direct Git/local), compatibility preview, one-click toggle/uninstall, **Settings** & auto-updates, and an 8-language UI |
| **In-Chat Commands (`/claude-plugin`, `/claude-marketplace`)** | Managing plugins without leaving your conversation | Ask Antigravity in natural language to search marketplaces, inspect compatibility, add custom sources, or install plugins directly in Desktop chat or `agy` TUI |
| **Terminal CLI (`agy-cpm`) + Optional `agy` Shortcut** | Scripting, terminal workflows & diagnostics | Cross-platform CLI (`macOS`, `Windows`, `Linux`) plus an optional shell wrapper enabling native-feeling `agy plugin marketplace ...` and `agy plugin install <plugin>@<marketplace>` commands |

---

## Key Highlights

- **Official & Community Marketplaces Out of the Box**: Preloaded with **Claude Official** (`anthropics/claude-plugins-official`) and **Claude Community** (`anthropics/claude-plugins-community`), plus any custom marketplace from GitHub, a JSON URL, or a local folder.
- **Direct Plugin Installation (`+ Add Plugin`)**: Install standalone plugins directly from any GitHub repository (`owner/repo`), Git URL, specific branch/tag/commit SHA, subdirectory, or local directory — no marketplace listing required.
- **Pre-Install Compatibility Preview & Conflict Safety**: Inspect bundled skills, commands, subagents, MCP servers, hooks, and required environment variables before installing, with automatic `cc-` prefixing if a plugin name already exists in Antigravity.
- **8-Language UI Synced with Antigravity**: Automatically matches Antigravity's interface language (with OS/browser and English fallback) across English, 简体中文, 繁體中文, 日本語, 한국어, Español, Français, and Deutsch.
- **Native Antigravity Look & Feel**: Automatically follows Antigravity's light and dark themes and visual styling for a seamless, consistent native experience.
- **Supply-Chain Verified Installs & Auto-Updates**: Uses [SLSA Build Provenance](https://slsa.dev/) (anti-supply-chain-attack verification) for installs and background updates — checks GitHub Releases every 6 hours by default, notifies you with a subtle top banner, and gives you full control in **Settings**.

---

## Quick Start

**Requirements**: **Antigravity Desktop / CLI (`agy`)**, **Node.js 22+**, and **Git**.

### Option 1: Let Your Antigravity Agent Install It *(Easiest)*

Copy and send this message to your Antigravity agent:

```text
Help me install this Antigravity plugin: https://github.com/szchan/agy-claude-plugins
```

### Option 2: One-Line Terminal Installer

**macOS / Linux (`bash` / `zsh`):**

```bash
curl -fsSL https://raw.githubusercontent.com/szchan/agy-claude-plugins/main/scripts/install.sh | bash -s -- --with-cli --with-shim
```

**Windows (`PowerShell`):**

```powershell
$script = Invoke-RestMethod "https://raw.githubusercontent.com/szchan/agy-claude-plugins/main/scripts/install.ps1"
& ([scriptblock]::Create($script)) -WithCli -WithShim
```

> `--with-cli` adds `agy-cpm` to your terminal `PATH`; `--with-shim` also lets you run `agy plugin marketplace ...` and `agy plugin install <plugin>@<marketplace>` directly. Omit either flag if you only want the Desktop sidebar and in-chat commands.

<details>
<summary>Advanced install options, manual Release <code>.zip</code>, or build from source</summary>

#### Installer Flags

- **Specific release version**: `--version <x.y.z>` (macOS/Linux) or `-Version <x.y.z>` (Windows)
- **GitHub branch or tag archive**: `--ref <branch|tag>` (e.g. `--ref develop`) or `-Ref <branch|tag>`
- **Skip SLSA attestation check** *(not recommended)*: `--skip-attestation` or `-SkipAttestation`

#### Install from a GitHub Release `.zip`

```bash
# Optional: verify SLSA build provenance with GitHub CLI
gh attestation verify claude-plugins-v0.1.0.zip --repo szchan/agy-claude-plugins

agy plugin install /path/to/claude-plugins-v0.1.0.zip
```

#### Build & Install from Source

```bash
git clone https://github.com/szchan/agy-claude-plugins.git
cd agy-claude-plugins
npm ci && npm run build
npm run install:agy
```

</details>

### First Steps After Installing

1. Open **Claude Plugins** from the left sidebar in Antigravity Desktop.
2. Browse **Claude Official** / **Claude Community**, search by keyword or category, or click **+ Add Plugin** to install from any Git repo or local folder.
3. Review the pre-install compatibility report and click **Install**.

---

## How to Use

### Desktop Sidebar (`Claude Plugins`)

- **Browse & Filter**: Switch between **Claude Official**, **Claude Community**, any custom marketplace tab you added, and your **Installed** plugins list. Filter instantly with search and category chips.
- **Add Custom Marketplaces (`+ Add Marketplace`)**: Paste a GitHub `owner/repo`, GitHub URL, raw `marketplace.json` URL, or local folder path.
- **Install Any Plugin (`+ Add Plugin`)**:
  - **From Marketplace**: Search across all registered marketplaces at once with **Search All**, or enter `<plugin>@<marketplace>`.
  - **Direct Source (Git / Local)**: Paste a GitHub `owner/repo`, Git/SSH URL, or local directory, optionally specify a branch/tag/commit SHA, subdirectory path, or custom install name, preview compatibility, and install.
- **Manage Installed Plugins**: Toggle plugins on/off with one click or uninstall them cleanly from the **Installed** tab.

| Add from Marketplace or Git / Local | Pre-Install Compatibility Preview |
| :---: | :---: |
| <img src="./docs/images/add-plugin.png" alt="Add Claude Plugin modal supporting Marketplace search and Direct Git/Local sources" width="100%" /> | <img src="./docs/images/compat-preview.png" alt="Pre-install compatibility report preview modal" width="100%" /> |

### In Chat (`/claude-plugin` & `/claude-marketplace`)

Ask Antigravity naturally in Desktop chat or `agy` TUI:

```text
/claude-plugin search for code review plugins in claude-plugins-official
```

```text
/claude-plugin inspect and install owner/my-claude-plugin on branch main
```

```text
/claude-marketplace add anthropics/skills
```

---

## How Automatic Compatibility Works

When you inspect or install a Claude Code plugin, the built-in adapter automatically translates it into a valid Antigravity plugin and warns you about any differences beforehand:

| Claude Plugin Component | What Happens in Antigravity |
| :--- | :--- |
| **Plugin Manifest & Name** | Generates a clean Antigravity `plugin.json`. If a plugin with the same name already exists in Antigravity, automatically adds a `cc-` prefix (or lets you choose a custom name). |
| **Skills & Slash Commands** | Normalizes `skills/*/SKILL.md` metadata and converts `commands/*.md` slash commands into Antigravity skills. |
| **Subagents (`agents/*.md`)** | Maps Claude tool permissions (`Read`, `Edit`, `Write`, `Bash`, `WebSearch`, etc.) to Antigravity native tools and auto-prefixes names that collide with built-in Antigravity agents. |
| **Rules & `CLAUDE.md`** | Copies `rules/` and converts `CLAUDE.md` into `rules/claude.md` with `trigger: always_on`. |
| **MCP Servers (`.mcp.json`)** | Converts server configs into `mcp_config.json`, rewrites `${CLAUDE_PLUGIN_ROOT}` to `${PLUGIN_ROOT}`, extracts `${VAR}` environment variables for setup, and bridges legacy SSE servers via `mcp-remote`. |
| **Hooks (`hooks/hooks.json`)** | Stages hooks to `hooks.json`, updates root path variables, and flags Claude-specific tool matchers for review. |
| **LSP Configs (`.lsp.json`)** | Skipped cleanly with a compatibility notice, as Claude Code LSP definitions are not loaded by Antigravity. |

**Compatibility Badges Shown Before Install:**
- **`native`** — Ready as-is with no adjustments needed.
- **`adapted`** — Automatically converted (e.g., slash commands or subagent tools mapped cleanly).
- **`partial`** — Usable with minor warnings (e.g., `cc-` collision prefixing, SSE bridge, Claude-specific hook matchers, or ignored LSP configs).
- **`unsupported`** — Missing usable components or blocked by a configuration error.

---

## Automatic Updates & Security

- **Automatic Background Updates**: By default, Claude Plugins checks GitHub Releases every **6 hours** and downloads verified updates automatically. When an update is ready, a subtle banner appears at the top of the Desktop view so you can restart to apply it.
- **Customize Anytime**: Click **Settings** in the top bar of **Claude Plugins** (or run `agy-cpm config`) to check manually, toggle auto-check or auto-install, or change the check interval (`1h` to `72h`).

<details>
<summary>How downloads and self-updates are verified (SHA-256 + SLSA Build Provenance)</summary>

Every official release `.zip` is built in GitHub Actions and published with a SHA-256 checksum (`SHA256SUMS.txt`), a release manifest (`latest.json`), and a Sigstore **SLSA Build Provenance** attestation bundle (`*.sigstore.json`).

Both the installers (`install.sh` / `install.ps1`) and the built-in self-updater verify **SHA-256** and enforce fail-closed **SLSA Build Provenance** verification (using `gh attestation verify`, `cosign`, or the bundled Node `sigstore` verifier) pinned to this repository's release workflow and version tag.

You can also verify any downloaded release archive manually with GitHub CLI:

```bash
gh attestation verify claude-plugins-v0.1.0.zip --repo szchan/agy-claude-plugins
```

</details>

---

## Terminal CLI (`agy-cpm`) & Shell Integration

> **Fastest way to configure**: Open **Claude Plugins** in Antigravity Desktop and click **CLI Setup** to copy the exact setup commands for your operating system (`macOS / Linux`, `Windows PowerShell`, or `Fish`).

<details>
<summary>Manual PATH, shell shim setup, and shared state directory</summary>

#### macOS / Linux (`zsh` / `bash` / `fish`)

```bash
export PATH="$HOME/.gemini/config/plugins/claude-plugins/bin:$PATH"

# Optional: enable literal `agy plugin marketplace ...` & `agy plugin install <p>@<mp>`
eval "$(agy-cpm shell-init zsh)"   # or bash
# Fish: agy-cpm shell-init fish | source
```

#### Windows (`PowerShell`)

```powershell
# Add agy-cpm to User PATH
$bin = "$env:USERPROFILE\.gemini\config\plugins\claude-plugins\bin"
[Environment]::SetEnvironmentVariable("Path", [Environment]::GetEnvironmentVariable("Path","User") + ";$bin", "User")

# Optional: add to $PROFILE for `agy plugin marketplace ...` & `agy plugin install <p>@<mp>`
Invoke-Expression (& agy-cpm shell-init powershell | Out-String)
```

#### Shared State Directory

Desktop sidebar, in-chat commands, and `agy-cpm` share one configuration and cache directory:
- **macOS / Linux**: `~/.config/agy-claude-plugins/` (or `$XDG_CONFIG_HOME/agy-claude-plugins/`)
- **Windows**: `%APPDATA%\agy-claude-plugins\`
- Override anywhere with the `AGY_CPM_DATA_DIR` environment variable.

</details>

### Common CLI Commands

```bash
# Marketplaces
agy-cpm marketplace list
agy-cpm marketplace add anthropics/skills
agy-cpm marketplace update
agy-cpm marketplace remove <id>

# Search, Inspect & Install (Marketplace or Direct Git/Local)
agy-cpm search review --marketplace claude-plugins-official
agy-cpm inspect code-review@claude-plugins-official
agy-cpm install code-review@claude-plugins-official
agy-cpm install owner/claude-plugin --ref main --subpath plugins/demo
agy-cpm install ./my-local-plugin --name custom-plugin --dry-run

# Manage Installed Plugins
agy-cpm list
agy-cpm enable code-review
agy-cpm disable code-review
agy-cpm uninstall code-review

# Updates, Settings & Diagnostics
agy-cpm self-update [--check]
agy-cpm config [list | get <key> | set <key> <value> | reset]
agy-cpm doctor
```

---

## FAQ

<details>
<summary><strong>Where do I enter API keys or environment variables required by an MCP plugin?</strong></summary>

During the pre-install preview, Claude Plugins lists any required MCP environment variables. After installation, open that plugin's **Customizations** page in Antigravity to fill in those values.

</details>

<details>
<summary><strong>Why was <code>cc-</code> added in front of my installed plugin name?</strong></summary>

If Antigravity already has another plugin (or built-in subagent) with the same name, Claude Plugins automatically adds a `cc-` prefix so your existing setup isn't overwritten. You can customize the install name in the pre-install modal or pass `--name <custom>` / `--no-prefix` in the CLI.

</details>

<details>
<summary><strong>How do I change the UI language or disable automatic updates?</strong></summary>

The Desktop UI automatically follows your Antigravity language across 8 supported languages (falling back to English for others). To adjust or turn off automatic update checks/installs, click **Settings** in the **Claude Plugins** sidebar header or run `agy-cpm config set autoUpdate false`.

</details>

<details>
<summary><strong>Something isn't working — how do I diagnose my setup?</strong></summary>

Run `agy-cpm doctor` in your terminal to verify your OS, Node.js version, `agy` CLI path, `git`, `settings.json`, and shared state directory.

</details>

---

## Contributing, Documentation & License

- **Contributing**: [CONTRIBUTE.md](./CONTRIBUTE.md) — local setup, fast UI iteration, cross-platform rules, and release workflow
- **Changelog**: [CHANGELOG.md](./CHANGELOG.md) — version history and release notes
- **Specifications & Architecture**: [docs/spec.md](./docs/spec.md) · [docs/design.md](./docs/design.md) · [AGENTS.md](./AGENTS.md)
- **License**: [MIT](./LICENSE)
