# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [0.1.0] - 2026-12-07

### Added

- **Three Synchronized Surfaces**:
  - **Antigravity Desktop Left Sidebar ("Claude Plugins")**: Full-page MCP App for browsing marketplaces, inspecting compatibility, managing installed plugins, copying CLI setup snippets, and configuring automatic updates.
  - **In-Chat Skills**: `/claude-marketplace` and `/claude-plugin` usable inside Antigravity Desktop conversations and `agy` TUI sessions.
  - **Cross-Platform Terminal CLI (`agy-cpm`) & Optional `agy` Shell Shim**: Standalone CLI (`macOS`, `Linux`, and `Windows`) plus opt-in shell integration (`zsh`, `bash`, `fish`, `PowerShell`) enabling `agy plugin marketplace ...` and `agy plugin install <plugin>@<marketplace>`.
- **Marketplace & Direct Plugin Management**:
  - Preloaded **Claude Official** (`anthropics/claude-plugins-official`) and **Claude Community** (`anthropics/claude-plugins-community`) marketplaces, plus custom marketplace support via GitHub `owner/repo`, Git/JSON URL, or local directory.
  - Live search, dynamic category filters, pagination, and per-plugin enable/disable/uninstall controls synced across all three surfaces.
  - **`+ Add Plugin` Flow**: Install plugins from cross-marketplace search (`Search All`) or directly from any GitHub repository, Git URL, branch/tag/commit SHA, subdirectory path, or local folder across Desktop UI, chat skills, and CLI.
- **Automatic Claude → Antigravity Adaptation**:
  - Pre-install compatibility inspection (`native`, `adapted`, `partial`, `unsupported`) previewing components, warnings, and required MCP environment variables.
  - Automatic `plugin.json` generation and `cc-` prefixing on plugin or built-in subagent name collisions.
  - Conversion of `skills/*/SKILL.md`, `commands/*.md` slash commands, `agents/*.md` subagent tool grants, `rules/` and `CLAUDE.md` (`trigger: always_on`), `.mcp.json` / inline `mcpServers` (including `${PLUGIN_ROOT}`, `${VAR}` declarations, and `mcp-remote` bridging for legacy SSE servers), and `hooks/hooks.json` plus LSP compatibility warnings.
- **Automatic 8-Language Localization**:
  - Desktop UI automatically syncs with Antigravity's locale (falling back to OS/browser language and English) across **English**, **简体中文**, **繁體中文**, **日本語**, **한국어**, **Español**, **Français**, and **Deutsch**.
- **Automatic Updates & Security**:
  - Periodic background update checks and self-updates via the Desktop **Settings** modal, top update banner, `agy-cpm self-update`, and `agy-cpm config` (`settings.json`).
  - Downloads verified via SHA-256 checksums and fail-closed **SLSA Build Provenance** attestation (`gh`, `cosign`, or built-in Node `sigstore`).
- **Cross-Platform Distribution (Node.js >= 22)**:
  - One-line installers (`scripts/install.sh` for macOS/Linux and `scripts/install.ps1` for Windows) supporting `--with-cli`, `--with-shim`, `--version`, and `--ref`.
  - Automated GitHub Releases delivering `claude-plugins-v0.1.0.zip`, `claude-plugins-v0.1.0.sigstore.json`, `SHA256SUMS.txt`, and `latest.json`.

[Unreleased]: https://github.com/szchan/agy-claude-plugins/compare/v0.1.0...HEAD
[0.1.0]: https://github.com/szchan/agy-claude-plugins/releases/tag/v0.1.0
