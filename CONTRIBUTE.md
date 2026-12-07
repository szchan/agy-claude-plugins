# Contributing to `agy-claude-plugins`

Thank you for contributing to **Claude Plugins for Antigravity**!

Before making substantive changes, read:
- [docs/spec.md](./docs/spec.md) — product behavior, contracts, and adaptation rules
- [docs/design.md](./docs/design.md) — module architecture and cross-platform design
- [AGENTS.md](./AGENTS.md) — repository invariants and verification gates

---

## Prerequisites

- **Node.js >= 22** (tested on Node 22, 24, and 26)
- **npm** (comes with Node.js)
- **Git**
- **Antigravity CLI (`agy`)** (optional for unit tests, required for `npm run validate` and live Desktop/CLI verification)

---

## Local Development

```bash
npm ci
npm run typecheck
npm test
npm run build
npm run validate
npm run install:agy
```

> `npm run validate` runs `scripts/validate-plugin.mjs` against a staged runtime bundle (excluding dev-only root files like `AGENTS.md` and `docs/`) so strict validation checks the exact files distributed to users.

### Fast UI Iteration

You do not need to reinstall the plugin after every UI edit during local development:

1. Point the MCP server at your workspace's built UI HTML file via `CLAUDE_PLUGINS_APP_HTML=/abs/path/to/agy-claude-plugins/dist/ui/index.html`.
2. Run `npm run build:ui` after editing files in `src/ui/`.
3. Reopen the **Claude Plugins** view in Antigravity Desktop to pick up the updated bundle immediately.

When changing `src/mcp/` or `src/core/`, run `npm run build` and restart the `claude-plugins_cpm` MCP server from Antigravity's **MCP Servers** settings (or re-run `npm run install:agy`).

---

## Cross-Platform Conventions

- **Line endings (`.gitattributes`)**: All `.ts`, `.tsx`, `.js`, `.mjs`, `.json`, `.md`, `.yml`, `.sh`, `.ps1`, and `bin/agy-cpm` files must use **LF**; `.cmd` / `.bat` files (including `bin/agy-cpm.cmd`) must use **CRLF**.
- **Process & path portability**:
  - Use `resolveAgyBinary()` and `buildExecEnv()` in `src/core/agy-bridge.ts` instead of hardcoding `:` or `PATH`.
  - Pass `windowsHide: true` to all `execFile` calls.
  - Use `copyDirSync()` / `copySymlinkOrTarget()` from `src/core/fs-utils.ts` so Windows environments without symlink privileges fall back cleanly to copying.
  - Use `resolveDataDir()` in `src/core/store.ts` for shared state paths.
- **Diagnostics**: Run `./bin/agy-cpm doctor` (or `bin\agy-cpm.cmd doctor` on Windows) to inspect platform, Node, `agy`, `git`, and data directory resolution.

---

## Branching & Packaging / Release Workflow

1. **Develop on `develop`, never push directly to `main`**:
   - All feature and release preparation work happens on `develop` (or short-lived branches merged into `develop`) and lands on `main` via Pull Request.
   - [`.github/workflows/protect-main.yml`](./.github/workflows/protect-main.yml) rejects PRs into `main` from non-release branches and fails loudly on direct pushes without a merged PR.
   - To enforce this at the GitHub repository level, apply the declarative ruleset [`.github/rulesets/protect-main.json`](./.github/rulesets/protect-main.json):
     ```bash
     gh api repos/szchan/agy-claude-plugins/rulesets \
       --method POST \
       --input .github/rulesets/protect-main.json
     ```
2. **Do not commit `dist/` or `release/`**: Both directories are gitignored. End-user release `.zip` archives are built exclusively by GitHub Actions so every release carries verifiable SLSA build provenance.
3. **Prepare a release on `develop`**:
   - Ensure `CHANGELOG.md` has all notable changes under `## [Unreleased]`.
   - Run the release preparation helper (updates `package.json`, `plugin.json`, `package-lock.json`, and moves `## [Unreleased]` into `## [<version>] - YYYY-MM-DD`):
     ```bash
     npm run release:prepare -- patch   # or minor / major / 0.2.0
     ```
4. **Run full local verification gates before opening a PR to `main`**:
   ```bash
   npm run typecheck
   npm run build
   npm test
   npm run validate
   npm run package:zip
   npm run verify:release
   agy plugin validate --strict release/claude-plugins-v<version>.zip
   ```
   On macOS/Linux, also check the shell installer syntax:
   ```bash
   bash -n scripts/install.sh
   ```
5. **Merge PR into `main`, then tag `v<version>` on `main`**:
   ```bash
   git checkout main
   git pull origin main
   git tag v<version>
   git push origin v<version>
   ```
   - Semver prerelease tags containing a hyphen (e.g. `v0.2.0-rc.1`) are automatically marked `prerelease: true` so they do not override `/releases/latest`.
   - GitHub Actions ([`.github/workflows/release.yml`](./.github/workflows/release.yml)) runs checks, builds `claude-plugins-v<version>.zip`, `SHA256SUMS.txt`, and `latest.json`, signs SLSA build provenance attestations (`actions/attest-build-provenance`) and uploads `claude-plugins-v<version>.sigstore.json` to the GitHub Release for fail-closed verification by installers and `agy-cpm self-update`, and publishes the GitHub Release.
   - Users and maintainers can verify downloaded release artifacts with:
     ```bash
     gh attestation verify claude-plugins-v<version>.zip --repo szchan/agy-claude-plugins
     ```
