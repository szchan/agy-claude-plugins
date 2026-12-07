# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Changed
- Stop tracking prebuilt `dist/` artifacts in Git; build and attest official release `.zip` bundles exclusively in GitHub Actions with SLSA Build Provenance (`actions/attest-build-provenance`).
- Unify plugin version metadata through build-time `APP_VERSION` injection (`package.json` -> UI, MCP server, HTTP `User-Agent`, and `agy-cpm --version` / `doctor`).
- Switch `scripts/install.sh` and `scripts/install.ps1` to download verified GitHub Release `.zip` archives via `latest.json` and SHA-256 verification by default (keeping `--ref` / `-Ref` for explicit branch/source installs).
- Enforce `develop` -> PR -> `main` workflow with `.github/workflows/protect-main.yml` and `.github/rulesets/protect-main.json`.

### Added
- Emit `SHA256SUMS.txt` and `latest.json` alongside `claude-plugins-v<version>.zip` in GitHub Releases.
- Add `scripts/verify-release.mjs` (`npm run verify:release`), `scripts/release-prepare.mjs` (`npm run release:prepare`), `CHANGELOG.md`, and `.github/release.yml`.

## [0.1.0] - 2026-12-07

### Added
- Antigravity Desktop sidebar MCP App ("Claude Plugins") with preloaded Official and Community marketplaces, search/category filters, compatibility inspection, and one-click Install / Enable / Disable / Uninstall.
- In-chat skills (`/claude-marketplace`, `/claude-plugin`) and cross-platform `agy-cpm` CLI + opt-in `agy` shell shim (`zsh`, `bash`, `fish`, `powershell`).
- Direct and marketplace Add Plugin flow across Desktop UI, MCP tools, and CLI.
- Automatic UI localization synced with Antigravity host locale across 8 bundled languages with English fallback.

[Unreleased]: https://github.com/szchan/agy-claude-plugins/compare/v0.1.0...HEAD
[0.1.0]: https://github.com/szchan/agy-claude-plugins/releases/tag/v0.1.0
