# Contributing to `agy-claude-plugins`

Thank you for contributing to **Claude Plugins for Antigravity**!

Before making substantive changes, read:
- [docs/spec.md](./docs/spec.md) — product behavior, contracts, and adaptation rules
- [docs/design.md](./docs/design.md) — module architecture and cross-platform design
- [AGENTS.md](./AGENTS.md) — repository invariants and verification gates

---

## Prerequisites

- **Node.js >= 20** (tested on Node 20 and 22)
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

## Packaging & Release Workflow

1. **Always commit rebuilt `dist/` artifacts** (`dist/ui/index.html`, `dist/mcp-server.mjs`, `dist/agy-cpm.mjs`) whenever `src/` changes. Committing `dist/` keeps `git clone` and one-line GitHub installs zero-build across macOS, Windows, and Linux.
2. Bump `"version"` in both `package.json` and `plugin.json` together.
3. Run full local checks before tagging:
   ```bash
   npm run typecheck
   npm run build
   npm test
   npm run validate
   npm run package:zip
   agy plugin validate --strict release/claude-plugins-v<version>.zip
   ```
   On macOS/Linux, also check the shell installer syntax:
   ```bash
   bash -n scripts/install.sh
   ```
4. Tag and push (`v<version>`):
   ```bash
   git tag v<version>
   git push origin main --tags
   ```
   GitHub Actions ([`.github/workflows/release.yml`](./.github/workflows/release.yml)) automatically runs checks, builds `release/claude-plugins-v<version>.zip`, and attaches it to the GitHub Release.
