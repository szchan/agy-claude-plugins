# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [0.1.0] - 2026-12-07

### Added
- Antigravity Desktop sidebar MCP App ("Claude Plugins") with preloaded Official and Community marketplaces, search/category filters, compatibility inspection, and one-click Install / Enable / Disable / Uninstall.
- In-chat skills (`/claude-marketplace`, `/claude-plugin`) and cross-platform `agy-cpm` CLI + opt-in `agy` shell shim (`zsh`, `bash`, `fish`, `powershell`).
- Direct and marketplace Add Plugin flow across Desktop UI, MCP tools, and CLI.
- Automatic UI localization synced with Antigravity host locale across 8 bundled languages with English fallback.
- Fail-closed SLSA Build Provenance + SHA-256 self-update engine (`SelfUpdater`, `slsa-verifier`), persistent `settings.json` preferences (`autoCheckUpdates`, `autoUpdate`, `updateCheckIntervalHours`), Desktop **Settings** modal + update banner, app-only MCP tools (`ui_get_settings`, `ui_update_settings`, `ui_check_self_update`, `ui_apply_self_update`), and `agy-cpm self-update` / `agy-cpm config` CLI commands.
- Cross-platform one-line installers (`scripts/install.sh` and `scripts/install.ps1`) downloading GitHub Release `.zip` archives via `latest.json` with SHA-256 and fail-closed SLSA attestation verification (`gh`, `cosign`, or Node `sigstore` fallback), plus `--version`, `--ref`, `--skip-attestation`, `--with-cli`, and `--with-shim`.
- CI-built GitHub Release workflow emitting `claude-plugins-v<version>.zip`, `claude-plugins-v<version>.sigstore.json`, `SHA256SUMS.txt`, and `latest.json`, alongside `scripts/verify-release.mjs`, `scripts/release-prepare.mjs`, `.github/release.yml`, and `develop` -> PR -> `main` branch protection rules.

### Changed
- Require Node.js `>= 22.0.0` across runtime, installers, and CI matrix (Node 22/24/26 across macOS, Linux, and Windows).
- Unify plugin version metadata through build-time `APP_VERSION` injection (`package.json` -> UI, MCP server, HTTP `User-Agent`, and `agy-cpm --version` / `doctor`).
- Stop tracking prebuilt `dist/` artifacts in Git; build and SLSA-attest official release `.zip` bundles exclusively in GitHub Actions with `actions/attest-build-provenance@v4`.

[Unreleased]: https://github.com/szchan/agy-claude-plugins/compare/v0.1.0...HEAD
[0.1.0]: https://github.com/szchan/agy-claude-plugins/releases/tag/v0.1.0
