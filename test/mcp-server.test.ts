import { describe, expect, it } from 'vitest';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { createServer } from '../src/mcp/server.js';
import { ClaudePluginManager } from '../src/core/manager.js';
import type { AgyBridge } from '../src/core/agy-bridge.js';
import type { AgyInstalledPlugin } from '../src/core/types.js';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

class MockBridge implements AgyBridge {
  plugins = new Map<string, AgyInstalledPlugin>();
  async listPlugins(): Promise<AgyInstalledPlugin[]> {
    return Array.from(this.plugins.values());
  }
  async installPlugin(pluginDir: string): Promise<string> {
    const manifest = JSON.parse(
      fs.readFileSync(path.join(pluginDir, 'plugin.json'), 'utf8')
    ) as { name: string; version?: string; description?: string };
    this.plugins.set(manifest.name, {
      name: manifest.name,
      dir: manifest.name,
      enabled: true,
      version: manifest.version,
      description: manifest.description,
    });
    return `Installed ${manifest.name}`;
  }
  async uninstallPlugin(name: string): Promise<string> {
    this.plugins.delete(name);
    return `Uninstalled ${name}`;
  }
  async enablePlugin(name: string): Promise<string> {
    const p = this.plugins.get(name);
    if (p) p.enabled = true;
    return `Enabled ${name}`;
  }
  async disablePlugin(name: string): Promise<string> {
    const p = this.plugins.get(name);
    if (p) p.enabled = false;
    return `Disabled ${name}`;
  }
}

describe('MCP Server registration', () => {
  it('exposes global sidebar entrypoint tool, UI resource, app-only tools, and model tools', async () => {
    const tmpDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'agy-cpm-mcp-'));
    try {
      const manager = new ClaudePluginManager({
        dataDir: tmpDataDir,
        agyBridge: new MockBridge(),
      });
      const server = createServer(manager);
      const client = new Client({ name: 'test-client', version: '1.0.0' });
      const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();

      await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);

      const tools = await client.listTools();
      const openTool = tools.tools.find((t) => t.name === 'open_claude_plugins');
      expect(openTool).toBeDefined();
      expect(openTool?._meta).toMatchObject({
        ui: { resourceUri: 'ui://claude-plugins/app.html' },
        'com.google.antigravity/ui': {
          entrypoints: [
            { type: 'global', title: 'Claude Plugins' },
            { type: 'aux_pane', title: 'Claude Plugins' },
          ],
        },
      });

      const uiStateTool = tools.tools.find((t) => t.name === 'ui_get_state');
      expect(uiStateTool?._meta).toMatchObject({
        ui: { visibility: ['app'] },
      });

      const uiSearchTool = tools.tools.find((t) => t.name === 'ui_search_plugins');
      expect(uiSearchTool?._meta).toMatchObject({
        ui: { visibility: ['app'] },
      });

      const resources = await client.listResources();
      const appRes = resources.resources.find((r) => r.uri === 'ui://claude-plugins/app.html');
      expect(appRes).toBeDefined();
      expect(appRes?.mimeType).toBe('text/html;profile=mcp-app');

      // Calling open_claude_plugins with empty `{}` (how sidebar global entrypoints invoke it)
      const callRes = await client.callTool({ name: 'open_claude_plugins', arguments: {} });
      expect(callRes.isError).toBeFalsy();
      const structured = callRes.structuredContent as {
        marketplaces: Array<{ id: string }>;
      };
      expect(structured.marketplaces.map((m) => m.id)).toEqual([
        'claude-plugins-official',
        'claude-plugins-community',
      ]);

      // Verify ui_get_cli_setup returns structured macLinux + windows snippets
      const cliSetupRes = await client.callTool({ name: 'ui_get_cli_setup', arguments: {} });
      expect(cliSetupRes.isError).toBeFalsy();
      const cliSetup = cliSetupRes.structuredContent as {
        platform: string;
        macLinux: { zshShimCmd: string; bashShimCmd: string; fishShimCmd: string };
        windows: { persistPathCmd: string; powershellShimCmd: string };
      };
      expect(cliSetup.platform).toBe(process.platform);
      expect(cliSetup.macLinux.zshShimCmd).toContain('shell-init zsh');
      expect(cliSetup.windows.powershellShimCmd).toContain('shell-init powershell');

      await client.close();
      await server.close();
    } finally {
      fs.rmSync(tmpDataDir, { recursive: true, force: true });
    }
  });

  it('supports ui_search_plugins, direct ui_inspect/install, and direct claude_plugin_inspect/install', async () => {
    const tmpDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'agy-cpm-mcp-direct-'));
    const localMp = fs.mkdtempSync(path.join(os.tmpdir(), 'agy-cpm-mcp-mp-'));
    const directPlugin = fs.mkdtempSync(path.join(os.tmpdir(), 'agy-cpm-mcp-plug-'));

    try {
      // Seed a local marketplace for ui_search_plugins
      fs.mkdirSync(path.join(localMp, '.claude-plugin'), { recursive: true });
      fs.writeFileSync(
        path.join(localMp, '.claude-plugin', 'marketplace.json'),
        JSON.stringify({
          name: 'test-mp',
          plugins: [
            {
              name: 'alpha-search',
              description: 'A'.repeat(250),
              source: './plugins/alpha-search',
              category: 'dev',
            },
          ],
        })
      );

      // Seed a direct local plugin
      fs.mkdirSync(path.join(directPlugin, '.claude-plugin'), { recursive: true });
      fs.mkdirSync(path.join(directPlugin, 'skills', 'greet'), { recursive: true });
      fs.writeFileSync(
        path.join(directPlugin, '.claude-plugin', 'plugin.json'),
        JSON.stringify({
          name: 'direct-greeter',
          version: '0.2.0',
          description: 'Direct local plugin for MCP test',
        })
      );
      fs.writeFileSync(
        path.join(directPlugin, 'skills', 'greet', 'SKILL.md'),
        '---\nname: greet\ndescription: Greets users\n---\n\nGreet warmly.\n'
      );

      const bridge = new MockBridge();
      const manager = new ClaudePluginManager({ dataDir: tmpDataDir, agyBridge: bridge });
      await manager.addMarketplace(localMp);

      const server = createServer(manager);
      const client = new Client({ name: 'test-client', version: '1.0.0' });
      const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
      await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);

      // 1. ui_search_plugins returns compact results without raw source
      const searchRes = await client.callTool({
        name: 'ui_search_plugins',
        arguments: { query: 'alpha', marketplaceId: 'test-mp', limit: 10 },
      });
      expect(searchRes.isError).toBeFalsy();
      const searchData = searchRes.structuredContent as {
        total: number;
        plugins: Array<{ name: string; description: string; source?: unknown }>;
      };
      expect(searchData.total).toBe(1);
      expect(searchData.plugins[0].name).toBe('alpha-search');
      expect(searchData.plugins[0].source).toBeUndefined();
      expect(searchData.plugins[0].description.length).toBeLessThanOrEqual(200);

      // 2. ui_inspect_plugin + ui_install_plugin via direct source
      const uiInspectRes = await client.callTool({
        name: 'ui_inspect_plugin',
        arguments: { source: directPlugin },
      });
      expect(uiInspectRes.isError).toBeFalsy();
      const uiInspectData = uiInspectRes.structuredContent as {
        marketplaceId: string;
        targetName: string;
        sourceLabel?: string;
      };
      expect(uiInspectData.marketplaceId).toBe('direct');
      expect(uiInspectData.targetName).toBe('direct-greeter');
      expect(uiInspectData.sourceLabel).toBe(directPlugin);

      const uiInstallRes = await client.callTool({
        name: 'ui_install_plugin',
        arguments: { source: directPlugin, targetName: 'custom-greeter' },
      });
      expect(uiInstallRes.isError).toBeFalsy();
      const uiInstallData = uiInstallRes.structuredContent as {
        result: { installedName: string; marketplaceId: string };
        installed: Array<{ installedName: string; sourceLabel?: string }>;
      };
      expect(uiInstallData.result.installedName).toBe('custom-greeter');
      expect(uiInstallData.result.marketplaceId).toBe('direct');
      expect(
        uiInstallData.installed.some(
          (p) => p.installedName === 'custom-greeter' && p.sourceLabel === directPlugin
        )
      ).toBe(true);

      // 3. Model-visible claude_plugin_inspect + claude_plugin_install via direct source
      const modelInspectRes = await client.callTool({
        name: 'claude_plugin_inspect',
        arguments: { source: directPlugin },
      });
      expect(modelInspectRes.isError).toBeFalsy();

      const modelInstallRes = await client.callTool({
        name: 'claude_plugin_install',
        arguments: { source: directPlugin, targetName: 'model-greeter' },
      });
      expect(modelInstallRes.isError).toBeFalsy();
      expect(bridge.plugins.has('model-greeter')).toBe(true);

      await client.close();
      await server.close();
    } finally {
      fs.rmSync(tmpDataDir, { recursive: true, force: true });
      fs.rmSync(localMp, { recursive: true, force: true });
      fs.rmSync(directPlugin, { recursive: true, force: true });
    }
  });

  it('exposes settings and self-update app-only tools and hydrates settings in open_claude_plugins / ui_get_state', async () => {
    const tmpDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'agy-cpm-mcp-settings-'));
    try {
      const bridge = new MockBridge();
      const manager = new ClaudePluginManager({
        dataDir: tmpDataDir,
        agyBridge: bridge,
        selfUpdater: {
          currentVersion: '0.1.0',
          fetchImpl: async () =>
            new Response(
              JSON.stringify({
                schemaVersion: 1,
                name: 'claude-plugins',
                version: '0.2.0',
                tag: 'v0.2.0',
                publishedAt: '2026-12-08T00:00:00.000Z',
                minNodeVersion: '22.0.0',
                releaseUrl: 'https://github.com/szchan/agy-claude-plugins/releases/tag/v0.2.0',
                notes: 'New release',
                asset: {
                  name: 'claude-plugins-v0.2.0.zip',
                  url: 'https://github.com/szchan/agy-claude-plugins/releases/download/v0.2.0/claude-plugins-v0.2.0.zip',
                  sha256: 'a'.repeat(64),
                  size: 1024,
                },
              }),
              { status: 200 }
            ),
        },
      });
      const server = createServer(manager);
      const client = new Client({ name: 'test-client', version: '1.0.0' });
      const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
      await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);

      const tools = await client.listTools();
      for (const name of [
        'ui_get_settings',
        'ui_update_settings',
        'ui_check_self_update',
        'ui_apply_self_update',
      ]) {
        const t = tools.tools.find((item) => item.name === name);
        expect(t).toBeDefined();
        expect(t?._meta).toMatchObject({ ui: { visibility: ['app'] } });
      }

      const openRes = await client.callTool({ name: 'open_claude_plugins', arguments: {} });
      const openData = openRes.structuredContent as {
        settings: { autoCheckUpdates: boolean; autoUpdate: boolean; updateCheckIntervalHours: number };
        settingsFile: string;
        selfUpdate: { state: string };
      };
      expect(openData.settings).toEqual({
        autoCheckUpdates: true,
        autoUpdate: true,
        updateCheckIntervalHours: 6,
      });
      expect(openData.settingsFile).toContain('settings.json');
      expect(openData.selfUpdate.state).toBe('idle');

      const updateRes = await client.callTool({
        name: 'ui_update_settings',
        arguments: { autoUpdate: false, updateCheckIntervalHours: 24 },
      });
      expect(updateRes.isError).toBeFalsy();
      const updated = updateRes.structuredContent as {
        settings: { autoCheckUpdates: boolean; autoUpdate: boolean; updateCheckIntervalHours: number };
      };
      expect(updated.settings).toEqual({
        autoCheckUpdates: true,
        autoUpdate: false,
        updateCheckIntervalHours: 24,
      });

      const checkRes = await client.callTool({
        name: 'ui_check_self_update',
        arguments: { force: true },
      });
      expect(checkRes.isError).toBeFalsy();
      const checked = checkRes.structuredContent as {
        status: { state: string; latestVersion: string; updateAvailable: boolean };
      };
      expect(checked.status.state).toBe('update_available');
      expect(checked.status.latestVersion).toBe('0.2.0');
      expect(checked.status.updateAvailable).toBe(true);

      await client.close();
      await server.close();
    } finally {
      fs.rmSync(tmpDataDir, { recursive: true, force: true });
    }
  });
});
