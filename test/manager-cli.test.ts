import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { describe, expect, it } from 'vitest';
import type { AgyBridge } from '../src/core/agy-bridge.js';
import type { AgyInstalledPlugin } from '../src/core/types.js';
import { ClaudePluginManager } from '../src/core/manager.js';
import { runCli } from '../src/cli/index.js';
import { generateShellInit } from '../src/cli/shell-init.js';

const execFileAsync = promisify(execFile);

class MockAgyBridge implements AgyBridge {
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
    if (!this.plugins.has(name)) throw new Error(`Not installed: ${name}`);
    this.plugins.delete(name);
    return `Uninstalled ${name}`;
  }

  async enablePlugin(name: string): Promise<string> {
    const p = this.plugins.get(name);
    if (!p) throw new Error(`Not installed: ${name}`);
    p.enabled = true;
    return `Enabled ${name}`;
  }

  async disablePlugin(name: string): Promise<string> {
    const p = this.plugins.get(name);
    if (!p) throw new Error(`Not installed: ${name}`);
    p.enabled = false;
    return `Disabled ${name}`;
  }
}

function createTempLocalMarketplace(): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'agy-cpm-e2e-mp-'));
  fs.mkdirSync(path.join(root, '.claude-plugin'), { recursive: true });
  fs.mkdirSync(path.join(root, 'plugins', 'linear', '.claude-plugin'), { recursive: true });
  fs.mkdirSync(path.join(root, 'plugins', 'linear', 'skills', 'triage'), { recursive: true });

  fs.writeFileSync(
    path.join(root, '.claude-plugin', 'marketplace.json'),
    JSON.stringify({
      name: 'acme-claude-mp',
      description: 'Acme internal Claude plugins',
      plugins: [
        {
          name: 'linear',
          version: '1.0.0',
          description: 'Linear issue triage workflows',
          category: 'productivity',
          source: './plugins/linear',
        },
      ],
    })
  );

  fs.writeFileSync(
    path.join(root, 'plugins', 'linear', '.claude-plugin', 'plugin.json'),
    JSON.stringify({
      name: 'linear',
      version: '1.0.0',
      description: 'Linear issue triage workflows',
    })
  );

  fs.writeFileSync(
    path.join(root, 'plugins', 'linear', 'skills', 'triage', 'SKILL.md'),
    '---\nname: triage\ndescription: Triage Linear issues\n---\n\nTriage issues neatly.\n'
  );

  return root;
}

describe('ClaudePluginManager + CLI end-to-end', () => {
  it('seeds official & community marketplaces and completes full add -> install -> toggle -> uninstall flow', async () => {
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'agy-cpm-data-'));
    const localMp = createTempLocalMarketplace();
    const bridge = new MockAgyBridge();
    // Simulate a pre-existing native AGY plugin named 'linear' to test collision handling!
    bridge.plugins.set('linear', { name: 'linear', dir: 'linear', enabled: true });

    const manager = new ClaudePluginManager({ dataDir, agyBridge: bridge });

    try {
      // 1. Default marketplaces exist
      const listRes = await runCli(['marketplace', 'list', '--json'], manager);
      expect(listRes.exitCode).toBe(0);
      const defaults = JSON.parse(listRes.stdout) as Array<{ id: string }>;
      expect(defaults.map((m) => m.id)).toEqual([
        'claude-plugins-official',
        'claude-plugins-community',
      ]);

      // 2. Add custom local marketplace
      const addRes = await runCli(['marketplace', 'add', localMp], manager);
      expect(addRes.exitCode).toBe(0);
      expect(addRes.stdout).toContain('acme-claude-mp');

      // 3. --is-claude-marketplace check for shell shim
      expect(
        (await runCli(['--is-claude-marketplace', 'acme-claude-mp'], manager)).exitCode
      ).toBe(0);
      expect(
        (await runCli(['--is-claude-marketplace', 'claude-plugins-official'], manager)).exitCode
      ).toBe(0);
      expect(
        (await runCli(['--is-claude-marketplace', 'antigravity-plugins-official'], manager))
          .exitCode
      ).toBe(1);

      // 4. Search
      const searchRes = await runCli(
        ['search', 'triage', '--marketplace', 'acme-claude-mp', '--json'],
        manager
      );
      expect(searchRes.exitCode).toBe(0);
      const hits = JSON.parse(searchRes.stdout) as Array<{ name: string; hasCollision: boolean }>;
      expect(hits).toHaveLength(1);
      expect(hits[0].name).toBe('linear');
      expect(hits[0].hasCollision).toBe(true);

      // 5. Install (should auto-prefix to cc-linear due to native 'linear' collision)
      const installRes = await runCli(['install', 'linear@acme-claude-mp'], manager);
      expect(installRes.exitCode).toBe(0);
      expect(installRes.stdout).toContain('Installed "cc-linear"');
      expect(bridge.plugins.has('cc-linear')).toBe(true);
      expect(bridge.plugins.has('linear')).toBe(true); // original untouched!

      // 6. Disable & Enable
      const disableRes = await runCli(['disable', 'cc-linear'], manager);
      expect(disableRes.exitCode).toBe(0);
      expect(bridge.plugins.get('cc-linear')?.enabled).toBe(false);

      const enableRes = await runCli(['enable', 'cc-linear'], manager);
      expect(enableRes.exitCode).toBe(0);
      expect(bridge.plugins.get('cc-linear')?.enabled).toBe(true);

      // 7. Uninstall
      const uninstallRes = await runCli(['uninstall', 'cc-linear'], manager);
      expect(uninstallRes.exitCode).toBe(0);
      expect(bridge.plugins.has('cc-linear')).toBe(false);

      // 8. Remove custom marketplace; built-in removal fails
      const rmRes = await runCli(['marketplace', 'remove', 'acme-claude-mp'], manager);
      expect(rmRes.exitCode).toBe(0);

      const rmBuiltin = await runCli(
        ['marketplace', 'remove', 'claude-plugins-official'],
        manager
      );
      expect(rmBuiltin.exitCode).toBe(1);

      // 9. Direct local plugin inspect + install + collision handling + list + uninstall
      const directRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'agy-cpm-direct-'));
      try {
        const directPluginDir = path.join(directRoot, 'plugins', 'my-direct');
        fs.mkdirSync(path.join(directPluginDir, '.claude-plugin'), { recursive: true });
        fs.mkdirSync(path.join(directPluginDir, 'skills', 'hello'), { recursive: true });
        fs.writeFileSync(
          path.join(directPluginDir, '.claude-plugin', 'plugin.json'),
          JSON.stringify({
            name: 'linear',
            version: '2.0.0',
            description: 'Direct plugin colliding with native linear',
          })
        );
        fs.writeFileSync(
          path.join(directPluginDir, 'skills', 'hello', 'SKILL.md'),
          '---\nname: hello\ndescription: Say hello\n---\n\nHello!\n'
        );

        // Marketplace root without plugin components should fail with actionable error
        const mpRootInspect = await runCli(['inspect', localMp], manager);
        expect(mpRootInspect.exitCode).toBe(1);
        expect(mpRootInspect.stderr).toContain('Add Marketplace');

        // Direct inspect with --subpath and --no-prefix reports collision error
        const directInspectNoPrefix = await runCli(
          ['inspect', directRoot, '--subpath', 'plugins/my-direct', '--no-prefix', '--json'],
          manager
        );
        expect(directInspectNoPrefix.exitCode).toBe(0);
        const inspectedNoPrefix = JSON.parse(directInspectNoPrefix.stdout) as {
          report: { level: string; issues: Array<{ severity: string; component: string }> };
        };
        expect(inspectedNoPrefix.report.level).toBe('unsupported');
        expect(
          inspectedNoPrefix.report.issues.some(
            (i) => i.severity === 'error' && i.component === 'collision'
          )
        ).toBe(true);

        // Direct install with --no-prefix aborts on collision error
        const directInstallNoPrefix = await runCli(
          ['install', directRoot, '--subpath', 'plugins/my-direct', '--no-prefix'],
          manager
        );
        expect(directInstallNoPrefix.exitCode).toBe(1);

        // Direct install with default auto-prefix succeeds as cc-linear
        const directInstallRes = await runCli(
          ['install', directRoot, '--subpath', 'plugins/my-direct'],
          manager
        );
        expect(directInstallRes.exitCode).toBe(0);
        expect(directInstallRes.stdout).toContain('Installed "cc-linear"');
        expect(bridge.plugins.has('cc-linear')).toBe(true);

        // list --json includes sourceLabel for direct plugin
        const listInstalledRes = await runCli(['list', '--json'], manager);
        expect(listInstalledRes.exitCode).toBe(0);
        const installedItems = JSON.parse(listInstalledRes.stdout) as Array<{
          installedName: string;
          marketplaceId: string;
          sourceLabel?: string;
        }>;
        const directRec = installedItems.find((i) => i.installedName === 'cc-linear');
        expect(directRec).toBeDefined();
        expect(directRec?.marketplaceId).toBe('direct');
        expect(directRec?.sourceLabel).toBe(directPluginDir);

        // Uninstall direct plugin
        const directUninstall = await runCli(['uninstall', 'cc-linear'], manager);
        expect(directUninstall.exitCode).toBe(0);
        expect(bridge.plugins.has('cc-linear')).toBe(false);
      } finally {
        fs.rmSync(directRoot, { recursive: true, force: true });
      }
    } finally {
      fs.rmSync(dataDir, { recursive: true, force: true });
      fs.rmSync(localMp, { recursive: true, force: true });
    }
  });
});

describe('shell-init wrapper syntax & dispatch', () => {
  it('produces valid zsh, bash, fish, and PowerShell scripts', async () => {
    const zshScript = generateShellInit('zsh', '/mock/agy-cpm');
    expect(zshScript).toContain('agy() {');
    expect(zshScript).toContain('--is-claude-marketplace');

    if (process.platform !== 'win32' && fs.existsSync('/bin/zsh')) {
      const { stderr } = await execFileAsync('/bin/zsh', ['-f', '-n', '-c', zshScript]);
      expect(stderr).toBe('');
    }

    const bashScript = generateShellInit('bash', '/mock/agy-cpm');
    if (process.platform !== 'win32' && fs.existsSync('/bin/bash')) {
      const bashCheck = await execFileAsync(
        '/bin/bash',
        ['--norc', '--noprofile', '-n', '-c', bashScript],
        { env: { PATH: process.env.PATH } }
      );
      expect(bashCheck.stderr).toBe('');
    }

    const fishScript = generateShellInit('fish', '/mock/agy-cpm');
    expect(fishScript).toContain('function agy');

    const psScript = generateShellInit('powershell', 'C:\\plugins\\bin\\agy-cpm.cmd');
    expect(psScript).toContain('function agy');
    expect(psScript).toContain('Get-Command -CommandType Application agy');
    expect(psScript).toContain('--is-claude-marketplace');
  });

  it('supports shell-init pwsh alias and doctor --json', async () => {
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'agy-cpm-doc-'));
    try {
      const manager = new ClaudePluginManager({ dataDir, agyBridge: new MockAgyBridge() });
      const psInit = await runCli(['shell-init', 'pwsh'], manager);
      expect(psInit.exitCode).toBe(0);
      expect(psInit.stdout).toContain('function agy');

      const docRes = await runCli(['doctor', '--json'], manager);
      expect(docRes.exitCode).toBe(0);
      const doc = JSON.parse(docRes.stdout) as {
        platform: string;
        nodeVersion: string;
        marketplacesCount: number;
        settingsFile: string;
        settings: { autoCheckUpdates: boolean; autoUpdate: boolean; updateCheckIntervalHours: number };
      };
      expect(doc.platform).toBe(process.platform);
      expect(doc.nodeVersion).toBe(process.version);
      expect(doc.marketplacesCount).toBe(2);
      expect(doc.settingsFile).toContain('settings.json');
      expect(doc.settings.autoCheckUpdates).toBe(true);
    } finally {
      fs.rmSync(dataDir, { recursive: true, force: true });
    }
  });

  it('supports config list/get/set/reset and self-update --check via CLI', async () => {
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'agy-cpm-cli-cfg-'));
    try {
      const manager = new ClaudePluginManager({
        dataDir,
        agyBridge: new MockAgyBridge(),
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
                notes: 'CLI test release',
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

      const listRes = await runCli(['config', 'list', '--json'], manager);
      expect(listRes.exitCode).toBe(0);
      const listed = JSON.parse(listRes.stdout) as {
        settings: { autoCheckUpdates: boolean; autoUpdate: boolean; updateCheckIntervalHours: number };
      };
      expect(listed.settings.autoCheckUpdates).toBe(true);
      expect(listed.settings.autoUpdate).toBe(true);
      expect(listed.settings.updateCheckIntervalHours).toBe(6);

      // Kebab-case and camelCase keys
      expect((await runCli(['config', 'set', 'auto-check-updates', 'false'], manager)).exitCode).toBe(0);
      expect((await runCli(['config', 'set', 'autoUpdate', 'off'], manager)).exitCode).toBe(0);
      expect((await runCli(['config', 'set', 'update-check-interval-hours', '12'], manager)).exitCode).toBe(0);
      expect((await runCli(['config', 'get', 'autoCheckUpdates'], manager)).stdout.trim()).toBe('false');
      expect((await runCli(['config', 'get', 'autoUpdate'], manager)).stdout.trim()).toBe('false');
      expect((await runCli(['config', 'get', 'updateCheckIntervalHours'], manager)).stdout.trim()).toBe('12');

      // Invalid key / value errors
      expect((await runCli(['config', 'set', 'unknownKey', 'true'], manager)).exitCode).toBe(1);
      expect((await runCli(['config', 'set', 'autoUpdate', 'maybe'], manager)).exitCode).toBe(1);
      expect((await runCli(['config', 'set', 'interval', '999'], manager)).exitCode).toBe(1);

      // Reset
      const resetRes = await runCli(['config', 'reset', '--json'], manager);
      expect(resetRes.exitCode).toBe(0);
      expect(JSON.parse(resetRes.stdout).settings).toEqual({
        autoCheckUpdates: true,
        autoUpdate: true,
        updateCheckIntervalHours: 6,
      });

      // self-update --check --json
      const checkRes = await runCli(['self-update', '--check', '--json'], manager);
      expect(checkRes.exitCode).toBe(0);
      const checked = JSON.parse(checkRes.stdout) as {
        state: string;
        latestVersion: string;
        updateAvailable: boolean;
      };
      expect(checked.state).toBe('update_available');
      expect(checked.latestVersion).toBe('0.2.0');
      expect(checked.updateAvailable).toBe(true);
    } finally {
      fs.rmSync(dataDir, { recursive: true, force: true });
    }
  });
});
