# `agy-claude-plugins`

Antigravity plugin (`claude-plugins`) with a shared TypeScript core (`src/core/`) powering three synchronized surfaces: an Antigravity Desktop sidebar MCP App (`src/ui/`, `src/mcp/`), two in-chat skills (`skills/`), and the cross-platform `agy-cpm` CLI + opt-in `agy` shell shim (`src/cli/`, `bin/`).

## Context Pointers

- [docs/spec.md](./docs/spec.md) — Read when changing CLI commands or flags, shell-shim routing, MCP tool or UI contracts, Claude → Antigravity adaptation rules, marketplace parsing, or shared state schemas.
- [docs/design.md](./docs/design.md) — Read when changing module boundaries, MCP App/host lifecycle, cross-platform process/path/symlink layers, or build/install pipelines.
- [CONTRIBUTE.md](./CONTRIBUTE.md) — Read when preparing releases, updating CI workflows, or changing build/packaging scripts.

## Repository Invariants

- **Do not commit `dist/` or `release/`**: Both `dist/` and `release/` are gitignored. Local developers run `npm run build` before `npm run validate` / `npm run install:agy`; end users install CI-built GitHub Release `.zip` archives.
- **Single-source `APP_VERSION`**: Define the plugin version in `package.json` (synced with `plugin.json`) and consume it via `APP_VERSION` in `src/core/version.ts` (injected at build/test time by Vite, esbuild, and Vitest). Never hardcode version strings in `src/`.
- **Branch & release workflow**: Develop on `develop` and merge into `main` via PR (guarded by `.github/workflows/protect-main.yml` and `.github/rulesets/protect-main.json`). Official release artifacts (`.zip`, `SHA256SUMS.txt`, `latest.json`) are built and SLSA-attested exclusively in GitHub Actions on `v*` tags.
- **Strict `plugin.json` schema**: Keep `plugin.json` restricted to Antigravity's allowlisted top-level fields (`name`, `displayName`, `version`, `description`, `logo`, `suggestedPrompts`, `author`, `homepage`, `repository`, `disabled`). Unknown fields fail `agy plugin validate --strict`.
- **Short MCP server key**: Keep the server key in `mcp_config.json` as `"cpm"` so namespaced tool IDs (`mcp_claude-plugins_cpm_<tool>`) stay comfortably under Antigravity's 64-character limit.
- **Lifecycle mutations via `AgyBridge`**: Install, uninstall, enable, and disable plugins through `AgyBridge` (`agy plugin ...`), keeping `~/.gemini/config/config.json` managed exclusively by Antigravity.
- **Cross-platform portability**:
  - Resolve `agy`, `PATH` delimiters (`;` vs `:`), and Windows `Path` key casing through `resolveAgyBinary()` and `buildExecEnv()` in `src/core/agy-bridge.ts`.
  - Pass `windowsHide: true` to all spawned child processes (`agy`, `git`, `zip`/PowerShell).
  - Resolve shared state paths through `resolveDataDir()` in `src/core/store.ts` and copy directories/symlinks through `copyDirSync()` in `src/core/fs-utils.ts`.
  - Preserve line endings per `.gitattributes`: `bin/agy-cpm.cmd` uses CRLF; all other scripts, sources, and `bin/agy-cpm` use LF.
- **Keep `AGENTS.md` at repo root only**: Root `AGENTS.md` guides repository contributors and coding agents (do not place it in `rules/AGENTS.md`, which would inject dev rules into end users' conversations). Run strict validation on the staged runtime bundle via `node scripts/validate-plugin.mjs`.
- **Large catalog budget**: Keep `ui_get_marketplace_catalog` responses compact (omit raw `source`, cap description length) and paginate UI lists (`claude-plugins-community` exceeds 2,200 plugins / 1.5 MB raw JSON).

## Verification Gate

Run every check after code changes and confirm all pass before finishing:

1. Typecheck: `./node_modules/.bin/tsc --noEmit`
2. Build runtime bundles: `./node_modules/.bin/vite build && node scripts/build-node.mjs`
3. Unit & integration tests: `./node_modules/.bin/vitest run`
4. Strict plugin validation: `node scripts/validate-plugin.mjs`
5. When changing installers, packaging, or manifest files, also verify:
   - `bash -n scripts/install.sh`
   - `node scripts/package-release.mjs`
   - `node scripts/verify-release.mjs`
   - `agy plugin validate --strict release/claude-plugins-v<version>.zip`
