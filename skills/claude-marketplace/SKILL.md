---
name: claude-marketplace
description: Manage Claude Code plugin marketplaces in Antigravity — list default Official and Community marketplaces, add custom GitHub/URL/local marketplaces, refresh catalogs, or remove custom marketplaces.
---

# Claude Marketplace Management

Use the `claude-plugins` MCP server tools to manage Claude Code marketplaces inside Antigravity.

## Available Operations

1. **List marketplaces**: Call `claude_marketplace_list` to show `claude-plugins-official`, `claude-plugins-community`, and any custom marketplaces.
2. **Add a marketplace**: Call `claude_marketplace_add` with `source` (accepts GitHub `owner/repo`, GitHub URL, raw `marketplace.json` URL, or local directory path) and optional `id`.
3. **Remove a custom marketplace**: Call `claude_marketplace_remove` with `id`. Built-in official and community marketplaces cannot be removed.
4. **Open visual browser**: Call `open_claude_plugins` to open the full **Claude Plugins** manager UI in Antigravity Desktop.

## Guidelines

- When the user asks to browse or visually compare marketplaces, invoke `open_claude_plugins` directly.
- After adding a marketplace, briefly confirm its ID and offer to search or install plugins from it.
