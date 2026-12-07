import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import {
  registerAppResource,
  registerAppTool,
  RESOURCE_MIME_TYPE,
} from '@modelcontextprotocol/ext-apps/server';
import { z } from 'zod';
import { ClaudePluginManager } from '../core/manager.js';
import {
  MAX_UPDATE_CHECK_INTERVAL_HOURS,
  MIN_UPDATE_CHECK_INTERVAL_HOURS,
} from '../core/types.js';
import { APP_VERSION } from '../core/version.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const APP_URI = 'ui://claude-plugins/app.html';

function resolvePluginRoot(): string {
  // dist/mcp-server.mjs -> parent is plugin root
  return path.resolve(__dirname, '..');
}

function loadAppHtml(): string {
  const candidates = [
    process.env.CLAUDE_PLUGINS_APP_HTML,
    path.resolve(__dirname, 'ui/index.html'),
    path.resolve(__dirname, '../dist/ui/index.html'),
  ].filter((p): p is string => Boolean(p));

  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return fs.readFileSync(candidate, 'utf8');
    }
  }

  return `<!doctype html>
<html>
  <body style="font-family: system-ui, sans-serif; padding: 24px;">
    <h2>Claude Plugins UI bundle missing</h2>
    <p>Run <code>npm run build</code> in the plugin directory to generate <code>dist/ui/index.html</code>.</p>
  </body>
</html>`;
}

function jsonResult<T extends Record<string, unknown>>(text: string, data: T) {
  return {
    content: [{ type: 'text' as const, text }],
    structuredContent: data,
  };
}

function errorResult(err: unknown) {
  const message = err instanceof Error ? err.message : String(err);
  return {
    isError: true as const,
    content: [{ type: 'text' as const, text: `Error: ${message}` }],
    structuredContent: { error: message },
  };
}

export function createServer(manager = new ClaudePluginManager()): McpServer {
  const server = new McpServer({
    name: 'claude-plugins',
    version: APP_VERSION,
  });

  // 1. Register the single-file MCP App HTML resource
  registerAppResource(
    server,
    'Claude Plugins Manager',
    APP_URI,
    {
      description: 'Interactive Claude Code plugin marketplace browser and manager for Antigravity.',
      _meta: {
        ui: {
          prefersBorder: false,
        },
      },
    },
    async () => ({
      contents: [
        {
          uri: APP_URI,
          mimeType: RESOURCE_MIME_TYPE,
          text: loadAppHtml(),
          _meta: {
            ui: {
              prefersBorder: false,
            },
          },
        },
      ],
    })
  );

  // 2. Entrypoint tool for Left Sidebar ("global") and Side Pane ("aux_pane")
  registerAppTool(
    server,
    'open_claude_plugins',
    {
      title: 'Claude Plugins',
      description:
        'Open the Claude Plugins marketplace manager UI to browse Claude Official, Community, and custom marketplaces and install, enable, disable, or uninstall Claude plugins.',
      inputSchema: {
        marketplaceId: z
          .string()
          .optional()
          .describe('Optional marketplace ID to focus initially.'),
      },
      _meta: {
        ui: { resourceUri: APP_URI },
        'com.google.antigravity/ui': {
          entrypoints: [
            { type: 'global', title: 'Claude Plugins' },
            { type: 'aux_pane', title: 'Claude Plugins' },
          ],
        },
      },
    },
    async (args) => {
      try {
        const marketplaces = manager.listMarketplaces();
        const installed = await manager.listInstalled();
        const initialMarketplaceId =
          args?.marketplaceId && marketplaces.some((m) => m.id === args.marketplaceId)
            ? args.marketplaceId
            : marketplaces[0]?.id || 'claude-plugins-official';

        return jsonResult(
          `Opened Claude Plugins manager (${marketplaces.length} marketplaces, ${installed.length} installed Claude plugins).`,
          {
            marketplaces,
            installed,
            initialMarketplaceId,
            dataDir: manager.store.dataDir,
            settings: manager.getSettings(),
            settingsFile: manager.store.settingsFile,
            selfUpdate: manager.getSelfUpdateStatus(),
          }
        );
      } catch (err) {
        return errorResult(err);
      }
    }
  );

  // ---------------------------------------------------------------------------
  // 3. App-only tools (hidden from LLM; called directly by the Sidebar UI)
  // ---------------------------------------------------------------------------
  const APP_ONLY_META = { ui: { visibility: ['app' as const] } };

  registerAppTool(
    server,
    'ui_get_state',
    {
      description: 'Get registered marketplaces and installed Claude plugins.',
      _meta: APP_ONLY_META,
    },
    async () => {
      try {
        const marketplaces = manager.listMarketplaces();
        const installed = await manager.listInstalled();
        return jsonResult('OK', {
          marketplaces,
          installed,
          dataDir: manager.store.dataDir,
          settings: manager.getSettings(),
          settingsFile: manager.store.settingsFile,
          selfUpdate: manager.getSelfUpdateStatus(),
        });
      } catch (err) {
        return errorResult(err);
      }
    }
  );

  registerAppTool(
    server,
    'ui_get_marketplace_catalog',
    {
      description: 'Fetch or read cached plugin catalog for a marketplace.',
      inputSchema: {
        marketplaceId: z.string(),
        refresh: z.boolean().optional(),
      },
      _meta: APP_ONLY_META,
    },
    async ({ marketplaceId, refresh }) => {
      try {
        const view = await manager.getMarketplaceCatalog(marketplaceId, { refresh });
        // Compact list payload so large catalogs (2,000+ community plugins) stay fast & under size caps
        const compactPlugins = view.plugins.map(({ source: _source, ...rest }) => ({
          ...rest,
          description:
            rest.description.length > 260
              ? rest.description.slice(0, 257) + '...'
              : rest.description,
        }));
        return jsonResult(`Loaded ${compactPlugins.length} plugins from ${marketplaceId}`, {
          marketplace: view.marketplace,
          fetchedAt: view.fetchedAt,
          fromCache: view.fromCache,
          categories: view.categories,
          plugins: compactPlugins,
        });
      } catch (err) {
        return errorResult(err);
      }
    }
  );

  registerAppTool(
    server,
    'ui_add_marketplace',
    {
      description: 'Register a new Claude marketplace from GitHub, URL, or local path.',
      inputSchema: {
        source: z.string(),
        id: z.string().optional(),
      },
      _meta: APP_ONLY_META,
    },
    async ({ source, id }) => {
      try {
        const marketplace = await manager.addMarketplace(source, id);
        const marketplaces = manager.listMarketplaces();
        return jsonResult(`Added marketplace ${marketplace.id}`, {
          marketplace,
          marketplaces,
        });
      } catch (err) {
        return errorResult(err);
      }
    }
  );

  registerAppTool(
    server,
    'ui_remove_marketplace',
    {
      description: 'Remove a custom Claude marketplace.',
      inputSchema: {
        id: z.string(),
      },
      _meta: APP_ONLY_META,
    },
    async ({ id }) => {
      try {
        const removed = manager.removeMarketplace(id);
        const marketplaces = manager.listMarketplaces();
        return jsonResult(removed ? `Removed marketplace ${id}` : `Marketplace ${id} not found`, {
          removed,
          marketplaces,
        });
      } catch (err) {
        return errorResult(err);
      }
    }
  );

  registerAppTool(
    server,
    'ui_search_plugins',
    {
      description: 'Search available plugins across registered Claude marketplaces.',
      inputSchema: {
        query: z.string().default(''),
        marketplaceId: z.string().optional(),
        limit: z.number().int().min(1).max(100).optional(),
      },
      _meta: APP_ONLY_META,
    },
    async ({ query, marketplaceId, limit }) => {
      try {
        const results = await manager.searchPlugins(query, marketplaceId);
        const cap = limit ?? 25;
        const compact = results.slice(0, cap).map(({ source: _source, ...rest }) => ({
          ...rest,
          description:
            rest.description.length > 200
              ? rest.description.slice(0, 197) + '...'
              : rest.description,
        }));
        return jsonResult(`Found ${results.length} matching plugin(s)`, {
          total: results.length,
          plugins: compact,
        });
      } catch (err) {
        return errorResult(err);
      }
    }
  );

  registerAppTool(
    server,
    'ui_inspect_plugin',
    {
      description: 'Download and inspect a Claude plugin before installing.',
      inputSchema: {
        pluginName: z.string().optional(),
        marketplaceId: z.string().optional(),
        source: z.string().optional(),
        ref: z.string().optional(),
        subpath: z.string().optional(),
        targetName: z.string().optional(),
        autoPrefixOnCollision: z.boolean().optional(),
      },
      _meta: APP_ONLY_META,
    },
    async ({
      pluginName,
      marketplaceId,
      source,
      ref,
      subpath,
      targetName,
      autoPrefixOnCollision,
    }) => {
      try {
        const inspection = source?.trim()
          ? await manager.inspectDirectPlugin(source, {
              ref,
              subpath,
              targetName,
              autoPrefixOnCollision,
            })
          : pluginName?.trim()
            ? await manager.inspectTarget(pluginName, {
                marketplaceId,
                ref,
                subpath,
                targetName,
                autoPrefixOnCollision,
              })
            : (() => {
                throw new Error('Provide either pluginName or source.');
              })();
        const label = inspection.sourceLabel || `${inspection.plugin.name}@${inspection.marketplaceId}`;
        return jsonResult(`Inspected ${label}`, {
          ...inspection,
        });
      } catch (err) {
        return errorResult(err);
      }
    }
  );

  registerAppTool(
    server,
    'ui_install_plugin',
    {
      description: 'Install a Claude plugin into Antigravity.',
      inputSchema: {
        pluginName: z.string().optional(),
        marketplaceId: z.string().optional(),
        source: z.string().optional(),
        ref: z.string().optional(),
        subpath: z.string().optional(),
        targetName: z.string().optional(),
        autoPrefixOnCollision: z.boolean().optional(),
      },
      _meta: APP_ONLY_META,
    },
    async ({
      pluginName,
      marketplaceId,
      source,
      ref,
      subpath,
      targetName,
      autoPrefixOnCollision,
    }) => {
      try {
        const result = source?.trim()
          ? await manager.installDirectPlugin(source, {
              ref,
              subpath,
              targetName,
              autoPrefixOnCollision,
            })
          : pluginName?.trim()
            ? await manager.installTarget(pluginName, {
                marketplaceId,
                ref,
                subpath,
                targetName,
                autoPrefixOnCollision,
              })
            : (() => {
                throw new Error('Provide either pluginName or source.');
              })();
        const installed = await manager.listInstalled();
        return jsonResult(`Installed ${result.installedName}`, {
          result,
          installed,
        });
      } catch (err) {
        return errorResult(err);
      }
    }
  );

  registerAppTool(
    server,
    'ui_uninstall_plugin',
    {
      description: 'Uninstall a Claude plugin from Antigravity.',
      inputSchema: {
        name: z.string(),
      },
      _meta: APP_ONLY_META,
    },
    async ({ name }) => {
      try {
        const result = await manager.uninstallPlugin(name);
        const installed = await manager.listInstalled();
        return jsonResult(`Uninstalled ${result.installedName}`, {
          result,
          installed,
        });
      } catch (err) {
        return errorResult(err);
      }
    }
  );

  registerAppTool(
    server,
    'ui_enable_plugin',
    {
      description: 'Enable an installed Claude plugin.',
      inputSchema: {
        name: z.string(),
      },
      _meta: APP_ONLY_META,
    },
    async ({ name }) => {
      try {
        const result = await manager.enablePlugin(name);
        const installed = await manager.listInstalled();
        return jsonResult(`Enabled ${result.installedName}`, {
          result,
          installed,
        });
      } catch (err) {
        return errorResult(err);
      }
    }
  );

  registerAppTool(
    server,
    'ui_disable_plugin',
    {
      description: 'Disable an installed Claude plugin.',
      inputSchema: {
        name: z.string(),
      },
      _meta: APP_ONLY_META,
    },
    async ({ name }) => {
      try {
        const result = await manager.disablePlugin(name);
        const installed = await manager.listInstalled();
        return jsonResult(`Disabled ${result.installedName}`, {
          result,
          installed,
        });
      } catch (err) {
        return errorResult(err);
      }
    }
  );

  registerAppTool(
    server,
    'ui_get_cli_setup',
    {
      description: 'Get terminal setup commands for agy-cpm and optional agy shell shim.',
      _meta: APP_ONLY_META,
    },
    async () => {
      const pluginRoot = resolvePluginRoot();
      const binDir = path.join(pluginRoot, 'bin');
      const binName = process.platform === 'win32' ? 'agy-cpm.cmd' : 'agy-cpm';
      const binPath = path.join(binDir, binName);
      const posixBinDir = binDir.replace(/\\/g, '/');
      const cmdBinPath = path.win32.join(binDir, 'agy-cpm.cmd');
      return jsonResult('CLI setup info', {
        platform: process.platform,
        pluginRoot,
        binDir,
        binPath,
        dataDir: manager.store.dataDir,
        // Backwards-compatible flat fields
        symlinkCmd: `ln -sf "${path.join(binDir, 'agy-cpm')}" /usr/local/bin/agy-cpm`,
        pathExportCmd: `export PATH="${posixBinDir}:$PATH"`,
        shellShimCmd: `eval "$(agy-cpm shell-init zsh)"`,
        // Structured per-OS snippets
        macLinux: {
          pathExportCmd: `export PATH="${posixBinDir}:$PATH"`,
          symlinkCmd: `ln -sf "${path.join(binDir, 'agy-cpm')}" /usr/local/bin/agy-cpm`,
          zshShimCmd: `eval "$(agy-cpm shell-init zsh)"`,
          bashShimCmd: `eval "$(agy-cpm shell-init bash)"`,
          fishPathCmd: `fish_add_path "${posixBinDir}"`,
          fishShimCmd: `agy-cpm shell-init fish | source`,
        },
        windows: {
          cmdBinPath,
          pathAddCmd: `$env:PATH = "${binDir};" + $env:PATH`,
          persistPathCmd: `[Environment]::SetEnvironmentVariable("Path", [Environment]::GetEnvironmentVariable("Path","User") + ";${binDir}", "User")`,
          powershellShimCmd: `Invoke-Expression (& "${cmdBinPath}" shell-init powershell | Out-String)`,
        },
      });
    }
  );

  registerAppTool(
    server,
    'ui_get_settings',
    {
      description: 'Get plugin settings, config file path, and cached self-update status.',
      _meta: APP_ONLY_META,
    },
    async () => {
      try {
        return jsonResult('OK', {
          settings: manager.getSettings(),
          settingsFile: manager.store.settingsFile,
          selfUpdate: manager.getSelfUpdateStatus(),
        });
      } catch (err) {
        return errorResult(err);
      }
    }
  );

  registerAppTool(
    server,
    'ui_update_settings',
    {
      description: 'Update plugin configuration settings.',
      inputSchema: {
        autoCheckUpdates: z.boolean().optional(),
        autoUpdate: z.boolean().optional(),
        updateCheckIntervalHours: z
          .number()
          .int()
          .min(MIN_UPDATE_CHECK_INTERVAL_HOURS)
          .max(MAX_UPDATE_CHECK_INTERVAL_HOURS)
          .optional(),
      },
      _meta: APP_ONLY_META,
    },
    async ({ autoCheckUpdates, autoUpdate, updateCheckIntervalHours }) => {
      try {
        const settings = manager.updateSettings({
          ...(autoCheckUpdates !== undefined ? { autoCheckUpdates } : {}),
          ...(autoUpdate !== undefined ? { autoUpdate } : {}),
          ...(updateCheckIntervalHours !== undefined ? { updateCheckIntervalHours } : {}),
        });
        return jsonResult('Updated plugin settings', {
          settings,
          settingsFile: manager.store.settingsFile,
          selfUpdate: manager.getSelfUpdateStatus(),
        });
      } catch (err) {
        return errorResult(err);
      }
    }
  );

  registerAppTool(
    server,
    'ui_check_self_update',
    {
      description: 'Check for plugin updates (or run the automatic check/update cycle).',
      inputSchema: {
        force: z.boolean().optional(),
        autoApply: z.boolean().optional(),
      },
      _meta: APP_ONLY_META,
    },
    async ({ force, autoApply }) => {
      try {
        const status = autoApply
          ? await manager.runAutoUpdateCycle()
          : await manager.checkSelfUpdate({ force: force ?? true });
        return jsonResult(`Self-update check: ${status.state}`, {
          status,
          settings: manager.getSettings(),
        });
      } catch (err) {
        return errorResult(err);
      }
    }
  );

  registerAppTool(
    server,
    'ui_apply_self_update',
    {
      description: 'Download, SLSA-verify, and install the latest claude-plugins release.',
      inputSchema: {
        force: z.boolean().optional(),
      },
      _meta: APP_ONLY_META,
    },
    async ({ force }) => {
      try {
        const result = await manager.applySelfUpdate({ force });
        return jsonResult(
          result.updated
            ? `Updated claude-plugins to v${result.newVersion}`
            : `Already on v${result.newVersion}`,
          {
            result,
            status: result.status,
            settings: manager.getSettings(),
          }
        );
      } catch (err) {
        return errorResult(err);
      }
    }
  );

  // ---------------------------------------------------------------------------
  // 4. Model-visible tools (used by /claude-plugin and /claude-marketplace skills)
  // ---------------------------------------------------------------------------
  server.registerTool(
    'claude_marketplace_list',
    {
      title: 'List Claude Marketplaces',
      description: 'List all registered Claude plugin marketplaces (official, community, and custom).',
    },
    async () => {
      try {
        const marketplaces = manager.listMarketplaces();
        const lines = marketplaces.map(
          (m) => `- ${m.id} (${m.displayName}): ${m.source} [${m.builtin ? 'built-in' : 'custom'}]`
        );
        return jsonResult(lines.join('\n') || 'No marketplaces configured.', { marketplaces });
      } catch (err) {
        return errorResult(err);
      }
    }
  );

  server.registerTool(
    'claude_marketplace_add',
    {
      title: 'Add Claude Marketplace',
      description:
        'Add a Claude Code plugin marketplace from GitHub (owner/repo or URL), a marketplace.json URL, or a local directory.',
      inputSchema: {
        source: z.string().describe('GitHub owner/repo, GitHub URL, marketplace.json URL, or local path'),
        id: z.string().optional().describe('Optional custom marketplace slug ID'),
      },
    },
    async ({ source, id }) => {
      try {
        const mp = await manager.addMarketplace(source, id);
        return jsonResult(
          `Added Claude marketplace "${mp.id}" (${mp.source}).`,
          { marketplace: mp }
        );
      } catch (err) {
        return errorResult(err);
      }
    }
  );

  server.registerTool(
    'claude_marketplace_remove',
    {
      title: 'Remove Claude Marketplace',
      description: 'Remove a custom Claude plugin marketplace by ID.',
      inputSchema: {
        id: z.string().describe('Marketplace ID to remove'),
      },
    },
    async ({ id }) => {
      try {
        const removed = manager.removeMarketplace(id);
        return jsonResult(
          removed ? `Removed marketplace "${id}".` : `Marketplace "${id}" was not found.`,
          { removed, id }
        );
      } catch (err) {
        return errorResult(err);
      }
    }
  );

  server.registerTool(
    'claude_plugin_search',
    {
      title: 'Search Claude Plugins',
      description:
        'Search available plugins across registered Claude marketplaces (or a specific marketplace).',
      inputSchema: {
        query: z.string().default('').describe('Search keyword (empty returns all plugins)'),
        marketplaceId: z.string().optional().describe('Optional marketplace ID filter'),
      },
    },
    async ({ query, marketplaceId }) => {
      try {
        const results = await manager.searchPlugins(query, marketplaceId);
        const top = results.slice(0, 40);
        const lines = top.map(
          (p) =>
            `- ${p.name}@${p.marketplaceId}${p.installed ? (p.enabled ? ' [installed, enabled]' : ' [installed, disabled]') : ''}: ${p.description}`
        );
        return jsonResult(
          lines.length > 0
            ? `Found ${results.length} plugin(s) (showing ${top.length}):\n${lines.join('\n')}`
            : 'No matching Claude plugins found.',
          { total: results.length, plugins: top }
        );
      } catch (err) {
        return errorResult(err);
      }
    }
  );

  server.registerTool(
    'claude_plugin_inspect',
    {
      title: 'Inspect Claude Plugin Compatibility',
      description:
        'Inspect a Claude plugin before installing (from a marketplace or direct GitHub/Git/local source) to see bundled components (skills, commands, agents, MCP, hooks), compatibility report, and name collisions.',
      inputSchema: {
        pluginName: z
          .string()
          .optional()
          .describe('Plugin slug name, "<plugin>@<marketplace>", or direct source'),
        marketplaceId: z
          .string()
          .optional()
          .describe('Marketplace ID (e.g. claude-plugins-official)'),
        source: z
          .string()
          .optional()
          .describe('Direct plugin source (GitHub owner/repo, GitHub URL, Git URL, or local directory)'),
        ref: z.string().optional().describe('Optional branch, tag, or commit SHA for direct Git sources'),
        subpath: z.string().optional().describe('Optional subdirectory path within direct source'),
        targetName: z.string().optional().describe('Optional custom install name'),
        autoPrefixOnCollision: z
          .boolean()
          .optional()
          .describe('Auto-prefix with cc- on collision (default true)'),
      },
    },
    async ({
      pluginName,
      marketplaceId,
      source,
      ref,
      subpath,
      targetName,
      autoPrefixOnCollision,
    }) => {
      try {
        const res = source?.trim()
          ? await manager.inspectDirectPlugin(source, {
              ref,
              subpath,
              targetName,
              autoPrefixOnCollision,
            })
          : pluginName?.trim()
            ? await manager.inspectTarget(pluginName, {
                marketplaceId,
                ref,
                subpath,
                targetName,
                autoPrefixOnCollision,
              })
            : (() => {
                throw new Error('Provide either pluginName or source.');
              })();
        const label = res.sourceLabel || `${res.plugin.name}@${res.marketplaceId}`;
        return jsonResult(
          `Inspection for ${label} -> target "${res.targetName}" (${res.report.level}): ` +
            `${res.report.components.skills.length} skills, ${res.report.components.commands.length} commands, ` +
            `${res.report.components.agents.length} agents, ${res.report.components.mcpServers.length} MCP servers.`,
          { ...res }
        );
      } catch (err) {
        return errorResult(err);
      }
    }
  );

  server.registerTool(
    'claude_plugin_install',
    {
      title: 'Install Claude Plugin',
      description:
        'Download, adapt, and install a Claude Code plugin into Antigravity from a marketplace (<plugin>@<marketplace>) or directly from GitHub, Git URL, or local directory.',
      inputSchema: {
        pluginName: z
          .string()
          .optional()
          .describe('Plugin name, "<plugin>@<marketplace>", or direct source'),
        marketplaceId: z.string().optional().describe('Marketplace ID if not included in pluginName'),
        source: z
          .string()
          .optional()
          .describe('Direct plugin source (GitHub owner/repo, GitHub URL, Git URL, or local directory)'),
        ref: z.string().optional().describe('Optional branch, tag, or commit SHA for direct Git sources'),
        subpath: z.string().optional().describe('Optional subdirectory path within direct source'),
        targetName: z.string().optional().describe('Optional custom install name'),
        autoPrefixOnCollision: z
          .boolean()
          .optional()
          .describe('Auto-prefix with cc- on collision (default true)'),
      },
    },
    async ({
      pluginName,
      marketplaceId,
      source,
      ref,
      subpath,
      targetName,
      autoPrefixOnCollision,
    }) => {
      try {
        const res = source?.trim()
          ? await manager.installDirectPlugin(source, {
              ref,
              subpath,
              targetName,
              autoPrefixOnCollision: autoPrefixOnCollision ?? true,
            })
          : pluginName?.trim()
            ? await manager.installTarget(pluginName, {
                marketplaceId,
                ref,
                subpath,
                targetName,
                autoPrefixOnCollision: autoPrefixOnCollision ?? true,
              })
            : (() => {
                throw new Error('Provide either pluginName or source.');
              })();
        const label = res.sourceLabel || `${res.originalName}@${res.marketplaceId}`;
        return jsonResult(
          `Installed "${res.installedName}" from ${label} (compatibility: ${res.report.level}).`,
          { ...res }
        );
      } catch (err) {
        return errorResult(err);
      }
    }
  );

  server.registerTool(
    'claude_plugin_uninstall',
    {
      title: 'Uninstall Claude Plugin',
      description: 'Uninstall an installed Claude plugin from Antigravity.',
      inputSchema: {
        name: z.string().describe('Installed plugin name'),
      },
    },
    async ({ name }) => {
      try {
        const res = await manager.uninstallPlugin(name);
        return jsonResult(`Uninstalled "${res.installedName}".`, { ...res });
      } catch (err) {
        return errorResult(err);
      }
    }
  );

  server.registerTool(
    'claude_plugin_toggle',
    {
      title: 'Enable or Disable Claude Plugin',
      description: 'Enable or disable an installed Claude plugin in Antigravity.',
      inputSchema: {
        name: z.string().describe('Installed plugin name'),
        enabled: z.boolean().describe('true to enable, false to disable'),
      },
    },
    async ({ name, enabled }) => {
      try {
        const res = enabled
          ? await manager.enablePlugin(name)
          : await manager.disablePlugin(name);
        return jsonResult(
          `${enabled ? 'Enabled' : 'Disabled'} "${res.installedName}".`,
          { ...res, enabled }
        );
      } catch (err) {
        return errorResult(err);
      }
    }
  );

  server.registerTool(
    'claude_plugin_list_installed',
    {
      title: 'List Installed Claude Plugins',
      description: 'List all Claude plugins currently installed via Claude Plugins manager.',
    },
    async () => {
      try {
        const installed = await manager.listInstalled();
        const lines = installed.map(
          (p) =>
            `- ${p.installedName} (from ${p.originalName}@${p.marketplaceId}) [${p.enabled ? 'enabled' : 'disabled'}]`
        );
        return jsonResult(
          lines.join('\n') || 'No Claude plugins currently installed.',
          { installed }
        );
      } catch (err) {
        return errorResult(err);
      }
    }
  );

  return server;
}

async function main() {
  const manager = new ClaudePluginManager();
  const server = createServer(manager);
  const transport = new StdioServerTransport();
  await server.connect(transport);
  // Run interval-gated auto-check/auto-update non-blockingly after MCP connect
  void manager.runAutoUpdateCycle().catch(() => {});
}

// Run when invoked directly as entrypoint
const isDirectRun =
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(__filename);

if (isDirectRun) {
  main().catch((err) => {
    console.error('[claude-plugins MCP server] fatal error:', err);
    process.exit(1);
  });
}
