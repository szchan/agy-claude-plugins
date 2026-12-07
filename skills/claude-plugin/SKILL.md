---
name: claude-plugin
description: Search, inspect compatibility, install, enable, disable, or uninstall Claude Code plugins from registered Claude marketplaces or direct GitHub/Git/local sources into Antigravity.
---

# Claude Plugin Management

Use the `claude-plugins` MCP server tools to discover and manage Claude Code plugins inside Antigravity.

## Available Operations

1. **Browse UI**: Call `open_claude_plugins` to open the interactive **Claude Plugins** manager UI (includes **+ Add Marketplace** and **+ Add Plugin**).
2. **Search plugins**: Call `claude_plugin_search` with `query` and optional `marketplaceId` (e.g. `claude-plugins-official` or `claude-plugins-community`).
3. **Inspect before installing**: Call `claude_plugin_inspect` with either:
   - `pluginName` (`<plugin>` or `<plugin>@<marketplace>`) and optional `marketplaceId`, or
   - `source` (direct GitHub `owner/repo`, GitHub URL, Git URL, or local directory path) with optional `ref` (branch/tag/SHA) and `subpath` (subdirectory), plus optional `targetName` and `autoPrefixOnCollision`.
   Previews bundled components (skills, commands, agents, MCP servers, hooks), compatibility warnings, and name collisions with existing Antigravity plugins.
4. **Install a plugin**: Call `claude_plugin_install` with either `pluginName` (`<plugin>`, `<plugin>@<marketplace>`, or direct source) + optional `marketplaceId`, or `source` + optional `ref`, `subpath`, `targetName`, and `autoPrefixOnCollision` (defaults to `true`, auto-prefixing collisions with `cc-`).
5. **Enable / Disable**: Call `claude_plugin_toggle` with `name` and `enabled: true | false`.
6. **Uninstall**: Call `claude_plugin_uninstall` with `name`.
7. **List installed**: Call `claude_plugin_list_installed`.

## Guidelines

- Before installing an unfamiliar third-party plugin, run `claude_plugin_inspect` first if the user hasn't explicitly skipped inspection, and summarize any compatibility warnings (such as Claude-specific hooks, legacy SSE MCP servers, or unsupported LSP configs).
- If the installed plugin's MCP server declares required `variables`, remind the user to fill them in on the plugin's Customizations page in Antigravity.
