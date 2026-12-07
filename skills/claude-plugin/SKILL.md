---
name: claude-plugin
description: Search, inspect compatibility, install, enable, disable, or uninstall Claude Code plugins from registered Claude marketplaces into Antigravity.
---

# Claude Plugin Management

Use the `claude-plugins` MCP server tools to discover and manage Claude Code plugins inside Antigravity.

## Available Operations

1. **Browse UI**: Call `open_claude_plugins` to open the interactive **Claude Plugins** manager UI.
2. **Search plugins**: Call `claude_plugin_search` with `query` and optional `marketplaceId` (e.g. `claude-plugins-official` or `claude-plugins-community`).
3. **Inspect before installing**: Call `claude_plugin_inspect` with `pluginName` and `marketplaceId` to preview bundled components (skills, commands, agents, MCP servers, hooks), check compatibility warnings, and detect name collisions with existing Antigravity plugins.
4. **Install a plugin**: Call `claude_plugin_install` with `pluginName` (supports `<plugin>@<marketplace>` syntax) and optional `marketplaceId` / `targetName`. If a name collision exists with an existing non-Claude Antigravity plugin, it automatically prefixes with `cc-`.
5. **Enable / Disable**: Call `claude_plugin_toggle` with `name` and `enabled: true | false`.
6. **Uninstall**: Call `claude_plugin_uninstall` with `name`.
7. **List installed**: Call `claude_plugin_list_installed`.

## Guidelines

- Before installing an unfamiliar third-party plugin, run `claude_plugin_inspect` first if the user hasn't explicitly skipped inspection, and summarize any compatibility warnings (such as Claude-specific hooks, legacy SSE MCP servers, or unsupported LSP configs).
- If the installed plugin's MCP server declares required `variables`, remind the user to fill them in on the plugin's Customizations page in Antigravity.
