import { describe, expect, it } from 'vitest';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { createServer } from '../src/mcp/server.js';
import { ClaudePluginManager } from '../src/core/manager.js';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

describe('MCP Server registration', () => {
  it('exposes global sidebar entrypoint tool, UI resource, app-only tools, and model tools', async () => {
    const tmpDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'agy-cpm-mcp-'));
    try {
      const manager = new ClaudePluginManager({
        dataDir: tmpDataDir,
        agyBridge: {
          listPlugins: async () => [],
          installPlugin: async () => 'ok',
          uninstallPlugin: async () => 'ok',
          enablePlugin: async () => 'ok',
          disablePlugin: async () => 'ok',
        },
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
});
