import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import type { AgyBridge } from '../src/core/agy-bridge.js';
import { ClaudePluginManager } from '../src/core/manager.js';
import type { AgyInstalledPlugin } from '../src/core/types.js';
import { APP_VERSION } from '../src/core/version.js';
import { runCli } from '../src/cli/index.js';
import {
  buildReleaseManifest,
  bumpSemver,
  extractChangelogSection,
  parseSemver,
  verifyBundleDir,
} from '../scripts/lib/release-utils.mjs';

class NoopAgyBridge implements AgyBridge {
  async listPlugins(): Promise<AgyInstalledPlugin[]> {
    return [];
  }
  async installPlugin(): Promise<string> {
    return '';
  }
  async uninstallPlugin(): Promise<string> {
    return '';
  }
  async enablePlugin(): Promise<string> {
    return '';
  }
  async disablePlugin(): Promise<string> {
    return '';
  }
  async getVersion(): Promise<string | null> {
    return null;
  }
  getBinaryPath(): string {
    return 'agy';
  }
}

function createValidBundleFixture(rootDir: string, version = '0.1.0'): void {
  fs.mkdirSync(path.join(rootDir, 'dist', 'ui'), { recursive: true });
  fs.mkdirSync(path.join(rootDir, 'bin'), { recursive: true });
  fs.mkdirSync(path.join(rootDir, 'assets'), { recursive: true });
  fs.mkdirSync(path.join(rootDir, 'skills', 'claude-marketplace'), { recursive: true });
  fs.mkdirSync(path.join(rootDir, 'skills', 'claude-plugin'), { recursive: true });

  fs.writeFileSync(
    path.join(rootDir, 'plugin.json'),
    JSON.stringify({ name: 'claude-plugins', version, description: 'test' }, null, 2),
    'utf8'
  );
  fs.writeFileSync(
    path.join(rootDir, 'mcp_config.json'),
    JSON.stringify({
      mcpServers: {
        cpm: {
          command: 'node',
          args: ['${PLUGIN_ROOT}/dist/mcp-server.mjs'],
        },
      },
    }),
    'utf8'
  );
  fs.writeFileSync(path.join(rootDir, 'README.md'), '# README\n', 'utf8');
  fs.writeFileSync(path.join(rootDir, 'LICENSE'), 'MIT\n', 'utf8');
  fs.writeFileSync(path.join(rootDir, 'dist', 'ui', 'index.html'), '<html></html>\n', 'utf8');
  fs.writeFileSync(path.join(rootDir, 'dist', 'mcp-server.mjs'), '// mcp\n', 'utf8');
  fs.writeFileSync(path.join(rootDir, 'dist', 'agy-cpm.mjs'), '// cli\n', 'utf8');
  fs.writeFileSync(path.join(rootDir, 'bin', 'agy-cpm'), '#!/usr/bin/env sh\n', 'utf8');
  if (process.platform !== 'win32') {
    fs.chmodSync(path.join(rootDir, 'bin', 'agy-cpm'), 0o755);
  }
  fs.writeFileSync(path.join(rootDir, 'bin', 'agy-cpm.cmd'), '@echo off\r\n', 'utf8');
  fs.writeFileSync(path.join(rootDir, 'bin', 'agy-cpm.ps1'), '# ps1\n', 'utf8');
  fs.writeFileSync(path.join(rootDir, 'assets', 'logo.svg'), '<svg></svg>\n', 'utf8');
  fs.writeFileSync(
    path.join(rootDir, 'skills', 'claude-marketplace', 'SKILL.md'),
    '# mp\n',
    'utf8'
  );
  fs.writeFileSync(path.join(rootDir, 'skills', 'claude-plugin', 'SKILL.md'), '# pl\n', 'utf8');
}

describe('version single source of truth & CLI version flags', () => {
  it('injects APP_VERSION matching package.json and plugin.json', () => {
    const pkg = JSON.parse(
      fs.readFileSync(path.resolve(process.cwd(), 'package.json'), 'utf8')
    ) as { version: string };
    const plugin = JSON.parse(
      fs.readFileSync(path.resolve(process.cwd(), 'plugin.json'), 'utf8')
    ) as { version: string };

    expect(APP_VERSION).toBe(pkg.version);
    expect(APP_VERSION).toBe(plugin.version);
  });

  it('supports --version, -v, version, and doctor --json pluginVersion', async () => {
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'agy-cpm-ver-'));
    try {
      const manager = new ClaudePluginManager({ dataDir, agyBridge: new NoopAgyBridge() });

      for (const args of [['--version'], ['-v'], ['version']]) {
        const res = await runCli(args, manager);
        expect(res.exitCode).toBe(0);
        expect(res.stdout).toBe(`${APP_VERSION}\n`);
      }

      const docRes = await runCli(['doctor', '--json'], manager);
      expect(docRes.exitCode).toBe(0);
      const doc = JSON.parse(docRes.stdout) as { pluginVersion: string };
      expect(doc.pluginVersion).toBe(APP_VERSION);
    } finally {
      fs.rmSync(dataDir, { recursive: true, force: true });
    }
  });
});

describe('release-utils helpers', () => {
  it('parses and bumps semver versions', () => {
    expect(parseSemver('0.1.0')).toEqual({
      major: 0,
      minor: 1,
      patch: 0,
      prerelease: null,
      build: null,
      isPrerelease: false,
    });
    expect(parseSemver('v1.2.3-rc.1')).toEqual({
      major: 1,
      minor: 2,
      patch: 3,
      prerelease: 'rc.1',
      build: null,
      isPrerelease: true,
    });
    expect(parseSemver('not-a-version')).toBeNull();

    expect(bumpSemver('0.1.0', 'patch')).toBe('0.1.1');
    expect(bumpSemver('0.1.9', 'minor')).toBe('0.2.0');
    expect(bumpSemver('0.2.3', 'major')).toBe('1.0.0');
    expect(bumpSemver('0.1.0', 'v0.3.0-beta.1')).toBe('0.3.0-beta.1');
    expect(() => bumpSemver('0.1.0', 'invalid')).toThrow();
  });

  it('extracts matching version section from CHANGELOG.md', () => {
    const md = [
      '# Changelog',
      '',
      '## [Unreleased]',
      '',
      '### Changed',
      '- Pending item',
      '',
      '## [0.2.0] - 2026-12-08',
      '',
      '### Added',
      '- Auto update banner',
      '',
      '## [0.1.0] - 2026-12-07',
      '',
      '### Added',
      '- Initial release',
      '',
      '[Unreleased]: https://github.com/szchan/agy-claude-plugins/compare/v0.2.0...HEAD',
      '[0.2.0]: https://github.com/szchan/agy-claude-plugins/compare/v0.1.0...v0.2.0',
      '[0.1.0]: https://github.com/szchan/agy-claude-plugins/releases/tag/v0.1.0',
    ].join('\n');

    expect(extractChangelogSection(md, '0.2.0')).toBe('### Added\n- Auto update banner');
    expect(extractChangelogSection(md, '0.1.0')).toBe('### Added\n- Initial release');
    expect(extractChangelogSection(md, '9.9.9')).toBeNull();
  });

  it('builds latest.json manifest with expected schema', () => {
    const manifest = buildReleaseManifest({
      version: '0.2.0',
      repo: 'szchan/agy-claude-plugins',
      assetName: 'claude-plugins-v0.2.0.zip',
      sha256: 'a'.repeat(64),
      size: 123456,
      publishedAt: '2026-12-08T00:00:00Z',
      minNodeVersion: '22.0.0',
      notes: '### Added\n- Something new',
    });

    expect(manifest).toEqual({
      schemaVersion: 1,
      name: 'claude-plugins',
      version: '0.2.0',
      tag: 'v0.2.0',
      publishedAt: '2026-12-08T00:00:00Z',
      minNodeVersion: '22.0.0',
      releaseUrl: 'https://github.com/szchan/agy-claude-plugins/releases/tag/v0.2.0',
      notes: '### Added\n- Something new',
      asset: {
        name: 'claude-plugins-v0.2.0.zip',
        url: 'https://github.com/szchan/agy-claude-plugins/releases/download/v0.2.0/claude-plugins-v0.2.0.zip',
        sha256: 'a'.repeat(64),
        size: 123456,
      },
      attestation: {
        name: 'claude-plugins-v0.2.0.sigstore.json',
        url: 'https://github.com/szchan/agy-claude-plugins/releases/download/v0.2.0/claude-plugins-v0.2.0.sigstore.json',
      },
    });
  });

  it('validates runtime bundle layout and rejects common defects', () => {
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'agy-cpm-bundle-'));
    try {
      const validDir = path.join(tmpRoot, 'valid');
      createValidBundleFixture(validDir, '0.1.0');
      expect(verifyBundleDir(validDir, { expectedVersion: '0.1.0' })).toEqual({
        ok: true,
        errors: [],
      });

      // Unknown plugin.json key
      const badKeyDir = path.join(tmpRoot, 'bad-key');
      createValidBundleFixture(badKeyDir, '0.1.0');
      fs.writeFileSync(
        path.join(badKeyDir, 'plugin.json'),
        JSON.stringify({ name: 'claude-plugins', version: '0.1.0', unknownField: true }),
        'utf8'
      );
      expect(verifyBundleDir(badKeyDir, { expectedVersion: '0.1.0' }).ok).toBe(false);

      // Version mismatch
      expect(verifyBundleDir(validDir, { expectedVersion: '0.2.0' }).ok).toBe(false);

      // Leaked AGENTS.md
      const leakedDir = path.join(tmpRoot, 'leaked');
      createValidBundleFixture(leakedDir, '0.1.0');
      fs.writeFileSync(path.join(leakedDir, 'AGENTS.md'), '# dev only\n', 'utf8');
      expect(verifyBundleDir(leakedDir, { expectedVersion: '0.1.0' }).ok).toBe(false);

      // CRLF in bin/agy-cpm
      const badLfDir = path.join(tmpRoot, 'bad-lf');
      createValidBundleFixture(badLfDir, '0.1.0');
      fs.writeFileSync(path.join(badLfDir, 'bin', 'agy-cpm'), '#!/usr/bin/env sh\r\n', 'utf8');
      expect(verifyBundleDir(badLfDir, { expectedVersion: '0.1.0' }).ok).toBe(false);

      // LF-only in bin/agy-cpm.cmd
      const badCrlfDir = path.join(tmpRoot, 'bad-crlf');
      createValidBundleFixture(badCrlfDir, '0.1.0');
      fs.writeFileSync(path.join(badCrlfDir, 'bin', 'agy-cpm.cmd'), '@echo off\n', 'utf8');
      expect(verifyBundleDir(badCrlfDir, { expectedVersion: '0.1.0' }).ok).toBe(false);

      // Missing dist/ui/index.html
      const missingDistDir = path.join(tmpRoot, 'missing-dist');
      createValidBundleFixture(missingDistDir, '0.1.0');
      fs.rmSync(path.join(missingDistDir, 'dist', 'ui', 'index.html'));
      expect(verifyBundleDir(missingDistDir, { expectedVersion: '0.1.0' }).ok).toBe(false);
    } finally {
      fs.rmSync(tmpRoot, { recursive: true, force: true });
    }
  });
});
