import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import type { AgyBridge } from '../src/core/agy-bridge.js';
import {
  compareSemver,
  isDevVersion,
  isNewerVersion,
  parseSemver,
  resolveManifestUrl,
  SelfUpdater,
} from '../src/core/self-update.js';
import {
  DEFAULT_RELEASE_WORKFLOW_PATH,
  fetchAttestationBundles,
  IN_TOTO_STATEMENT_TYPE,
  parseSigstoreBundles,
  SLSA_PROVENANCE_PREDICATE_TYPE,
  validateSlsaStatementPolicy,
  verifySlsaAttestation,
  type SlsaAttestationVerifier,
} from '../src/core/slsa-verifier.js';
import { DEFAULT_SETTINGS, StateStore } from '../src/core/store.js';
import type { AgyInstalledPlugin, SelfUpdateManifest } from '../src/core/types.js';

class MockAgyBridge implements AgyBridge {
  plugins = new Map<string, AgyInstalledPlugin>();
  installCalls: string[] = [];

  async listPlugins(): Promise<AgyInstalledPlugin[]> {
    return Array.from(this.plugins.values());
  }

  async installPlugin(pluginDir: string): Promise<string> {
    this.installCalls.push(pluginDir);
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

function createZipFixture(version: string): {
  zipBuffer: Buffer;
  sha256: string;
  cleanup: () => void;
} {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'agy-cpm-zip-fixture-'));
  const stageDir = path.join(tmpRoot, 'stage');
  const zipPath = path.join(tmpRoot, `claude-plugins-v${version}.zip`);

  fs.mkdirSync(path.join(stageDir, 'dist', 'ui'), { recursive: true });
  fs.mkdirSync(path.join(stageDir, 'bin'), { recursive: true });
  fs.writeFileSync(
    path.join(stageDir, 'plugin.json'),
    JSON.stringify({ name: 'claude-plugins', version, description: 'test' }),
    'utf8'
  );
  fs.writeFileSync(
    path.join(stageDir, 'mcp_config.json'),
    JSON.stringify({
      mcpServers: {
        cpm: { command: 'node', args: ['${PLUGIN_ROOT}/dist/mcp-server.mjs'] },
      },
    }),
    'utf8'
  );
  fs.writeFileSync(path.join(stageDir, 'dist', 'ui', 'index.html'), '<html></html>\n', 'utf8');
  fs.writeFileSync(path.join(stageDir, 'dist', 'mcp-server.mjs'), '// mcp\n', 'utf8');
  fs.writeFileSync(path.join(stageDir, 'dist', 'agy-cpm.mjs'), '// cli\n', 'utf8');
  fs.writeFileSync(path.join(stageDir, 'bin', 'agy-cpm'), '#!/usr/bin/env sh\n', 'utf8');

  if (process.platform === 'win32') {
    const escapedSrc = stageDir.replace(/'/g, "''");
    const escapedDest = zipPath.replace(/'/g, "''");
    execFileSync(
      'powershell',
      [
        '-NoProfile',
        '-Command',
        `$ErrorActionPreference = 'Stop'; Add-Type -AssemblyName System.IO.Compression.FileSystem; [System.IO.Compression.ZipFile]::CreateFromDirectory('${escapedSrc}', '${escapedDest}', [System.IO.Compression.CompressionLevel]::Optimal, $false)`,
      ],
      { windowsHide: true }
    );
  } else {
    const zipBin = fs.existsSync('/usr/bin/zip') ? '/usr/bin/zip' : 'zip';
    execFileSync(zipBin, ['-rq', zipPath, '.'], { cwd: stageDir });
  }

  const zipBuffer = fs.readFileSync(zipPath);
  const sha256 = crypto.createHash('sha256').update(zipBuffer).digest('hex').toLowerCase();
  return {
    zipBuffer,
    sha256,
    cleanup: () => fs.rmSync(tmpRoot, { recursive: true, force: true }),
  };
}

function makeFakeBundle(overrides: {
  type?: string;
  predicateType?: string;
  sha256?: string;
  name?: string;
  repoUrl?: string;
  workflowPath?: string;
  ref?: string;
  includeWorkflow?: boolean;
}) {
  const statement: Record<string, unknown> = {
    _type: overrides.type ?? IN_TOTO_STATEMENT_TYPE,
    predicateType: overrides.predicateType ?? SLSA_PROVENANCE_PREDICATE_TYPE,
    subject: [
      {
        name: overrides.name ?? 'claude-plugins-v0.2.0.zip',
        digest: {
          sha256: overrides.sha256 ?? 'a'.repeat(64),
        },
      },
    ],
    predicate:
      overrides.includeWorkflow === false
        ? {}
        : {
            buildDefinition: {
              externalParameters: {
                workflow: {
                  repository: overrides.repoUrl ?? 'https://github.com/szchan/agy-claude-plugins',
                  path: overrides.workflowPath ?? DEFAULT_RELEASE_WORKFLOW_PATH,
                  ref: overrides.ref ?? 'refs/tags/v0.2.0',
                },
              },
            },
          },
  };

  return {
    mediaType: 'application/vnd.dev.sigstore.bundle.v0.3+json',
    verificationMaterial: {
      certificate: { rawBytes: 'ZmFrZQ==' },
    },
    dsseEnvelope: {
      payloadType: 'application/vnd.in-toto+json',
      payload: Buffer.from(JSON.stringify(statement), 'utf8').toString('base64'),
      signatures: [{ sig: 'ZmFrZQ==' }],
    },
  };
}

function makeManifest(version: string, sha256: string, size: number): SelfUpdateManifest {
  const tag = `v${version}`;
  return {
    schemaVersion: 1,
    name: 'claude-plugins',
    version,
    tag,
    publishedAt: '2026-12-08T00:00:00.000Z',
    minNodeVersion: '22.0.0',
    releaseUrl: `https://github.com/szchan/agy-claude-plugins/releases/tag/${tag}`,
    notes: '### Added\n- Self-update and settings',
    asset: {
      name: `claude-plugins-${tag}.zip`,
      url: `https://github.com/szchan/agy-claude-plugins/releases/download/${tag}/claude-plugins-${tag}.zip`,
      sha256,
      size,
    },
    attestation: {
      name: `claude-plugins-${tag}.sigstore.json`,
      url: `https://github.com/szchan/agy-claude-plugins/releases/download/${tag}/claude-plugins-${tag}.sigstore.json`,
    },
  };
}

const passingVerifier: SlsaAttestationVerifier = async (params) => ({
  verified: true,
  source: 'release-asset',
  predicateType: SLSA_PROVENANCE_PREDICATE_TYPE,
  issuer: 'https://token.actions.githubusercontent.com',
  signerWorkflow: `${params.expectedRepo}/${params.expectedWorkflowPath || DEFAULT_RELEASE_WORKFLOW_PATH}`,
  sourceRef: `refs/tags/${params.expectedTag}`,
  subjectDigest: params.artifactSha256,
});

describe('semver helpers', () => {
  it('compares semver including prerelease precedence and dev versions', () => {
    expect(parseSemver('v0.2.0-rc.1')?.isPrerelease).toBe(true);
    expect(compareSemver('0.2.0', '0.1.9')).toBe(1);
    expect(compareSemver('0.2.0', '0.2.0-rc.1')).toBe(1);
    expect(compareSemver('0.2.0-rc.2', '0.2.0-rc.10')).toBe(-1);
    expect(compareSemver('0.2.0-alpha.1', '0.2.0-alpha.beta')).toBe(-1);
    expect(isNewerVersion('0.2.0', '0.1.0')).toBe(true);
    expect(isNewerVersion('0.1.0', '0.1.0')).toBe(false);
    expect(isNewerVersion('invalid', '0.1.0')).toBe(false);
    expect(isDevVersion('0.0.0-dev')).toBe(true);
    expect(isDevVersion('0.1.0')).toBe(false);
  });
});

describe('StateStore settings persistence', () => {
  it('defaults autoCheckUpdates and autoUpdate to true and clamps/recovers settings.json', () => {
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'agy-cpm-settings-'));
    try {
      const store = new StateStore(dataDir);
      expect(store.getSettings()).toEqual(DEFAULT_SETTINGS);
      expect(fs.existsSync(store.settingsFile)).toBe(true);

      const updated = store.updateSettings({
        autoCheckUpdates: false,
        updateCheckIntervalHours: 999,
      });
      expect(updated).toEqual({
        autoCheckUpdates: false,
        autoUpdate: true,
        updateCheckIntervalHours: 168,
      });

      const clampedLow = store.updateSettings({ updateCheckIntervalHours: 0 });
      expect(clampedLow.updateCheckIntervalHours).toBe(1);

      // Corrupt file recovery
      fs.writeFileSync(store.settingsFile, '{not valid json', 'utf8');
      expect(store.getSettings()).toEqual(DEFAULT_SETTINGS);

      // Reset
      store.updateSettings({ autoUpdate: false });
      expect(store.resetSettings()).toEqual(DEFAULT_SETTINGS);
    } finally {
      fs.rmSync(dataDir, { recursive: true, force: true });
    }
  });
});

describe('SLSA verifier & bundle parsing', () => {
  it('parses single JSON, JSONL, and GitHub API attestation responses', () => {
    const b1 = makeFakeBundle({});
    expect(parseSigstoreBundles(JSON.stringify(b1))).toHaveLength(1);
    expect(parseSigstoreBundles(`${JSON.stringify(b1)}\n${JSON.stringify(b1)}\n`)).toHaveLength(2);
    expect(
      parseSigstoreBundles(JSON.stringify({ attestations: [{ bundle: b1 }] }))
    ).toHaveLength(1);
  });

  it('validates SLSA statement policy and rejects mismatched claims', () => {
    const valid = makeFakeBundle({});
    const res = validateSlsaStatementPolicy(valid, {
      artifactSha256: 'a'.repeat(64),
      artifactName: 'claude-plugins-v0.2.0.zip',
      expectedRepo: 'szchan/agy-claude-plugins',
      expectedWorkflowPath: DEFAULT_RELEASE_WORKFLOW_PATH,
      expectedTagRef: 'refs/tags/v0.2.0',
    });
    expect(res.verified).toBe(true);

    expect(() =>
      validateSlsaStatementPolicy(makeFakeBundle({ type: 'wrong' }), {
        artifactSha256: 'a'.repeat(64),
        expectedRepo: 'szchan/agy-claude-plugins',
        expectedWorkflowPath: DEFAULT_RELEASE_WORKFLOW_PATH,
        expectedTagRef: 'refs/tags/v0.2.0',
      })
    ).toThrow(/statement _type/);

    expect(() =>
      validateSlsaStatementPolicy(makeFakeBundle({ predicateType: 'https://example.com/bad' }), {
        artifactSha256: 'a'.repeat(64),
        expectedRepo: 'szchan/agy-claude-plugins',
        expectedWorkflowPath: DEFAULT_RELEASE_WORKFLOW_PATH,
        expectedTagRef: 'refs/tags/v0.2.0',
      })
    ).toThrow(/predicateType/);

    expect(() =>
      validateSlsaStatementPolicy(makeFakeBundle({ sha256: 'b'.repeat(64) }), {
        artifactSha256: 'a'.repeat(64),
        expectedRepo: 'szchan/agy-claude-plugins',
        expectedWorkflowPath: DEFAULT_RELEASE_WORKFLOW_PATH,
        expectedTagRef: 'refs/tags/v0.2.0',
      })
    ).toThrow(/subject does not match/);

    expect(() =>
      validateSlsaStatementPolicy(makeFakeBundle({ repoUrl: 'https://github.com/evil/fork' }), {
        artifactSha256: 'a'.repeat(64),
        expectedRepo: 'szchan/agy-claude-plugins',
        expectedWorkflowPath: DEFAULT_RELEASE_WORKFLOW_PATH,
        expectedTagRef: 'refs/tags/v0.2.0',
      })
    ).toThrow(/repository mismatch/);

    expect(() =>
      validateSlsaStatementPolicy(makeFakeBundle({ workflowPath: '.github/workflows/ci.yml' }), {
        artifactSha256: 'a'.repeat(64),
        expectedRepo: 'szchan/agy-claude-plugins',
        expectedWorkflowPath: DEFAULT_RELEASE_WORKFLOW_PATH,
        expectedTagRef: 'refs/tags/v0.2.0',
      })
    ).toThrow(/workflow path mismatch/);

    expect(() =>
      validateSlsaStatementPolicy(makeFakeBundle({ ref: 'refs/heads/main' }), {
        artifactSha256: 'a'.repeat(64),
        expectedRepo: 'szchan/agy-claude-plugins',
        expectedWorkflowPath: DEFAULT_RELEASE_WORKFLOW_PATH,
        expectedTagRef: 'refs/tags/v0.2.0',
      })
    ).toThrow(/source ref mismatch/);

    expect(() =>
      validateSlsaStatementPolicy(makeFakeBundle({ includeWorkflow: false }), {
        artifactSha256: 'a'.repeat(64),
        expectedRepo: 'szchan/agy-claude-plugins',
        expectedWorkflowPath: DEFAULT_RELEASE_WORKFLOW_PATH,
        expectedTagRef: 'refs/tags/v0.2.0',
      })
    ).toThrow(/missing .*workflow/i);
  });

  it('fetches from release asset first, falls back to GitHub API, and fails closed when unavailable', async () => {
    const bundle = makeFakeBundle({});
    const apiFallbackFetch: typeof fetch = async (input) => {
      const url = String(input);
      if (url.endsWith('.sigstore.json')) {
        return new Response('Not Found', { status: 404, statusText: 'Not Found' });
      }
      if (url.includes('/attestations/sha256:')) {
        return new Response(JSON.stringify({ attestations: [{ bundle }] }), { status: 200 });
      }
      throw new Error(`Unexpected URL ${url}`);
    };

    const fetched = await fetchAttestationBundles({
      expectedRepo: 'szchan/agy-claude-plugins',
      expectedTag: 'v0.2.0',
      artifactSha256: 'a'.repeat(64),
      fetchImpl: apiFallbackFetch,
    });
    expect(fetched.source).toBe('github-api');
    expect(fetched.bundles).toHaveLength(1);

    // Rejects tampered/unsigned bundle cryptographically
    await expect(
      verifySlsaAttestation({
        artifactSha256: 'a'.repeat(64),
        artifactName: 'claude-plugins-v0.2.0.zip',
        expectedRepo: 'szchan/agy-claude-plugins',
        expectedTag: 'v0.2.0',
        fetchImpl: apiFallbackFetch,
        tufCachePath: os.tmpdir(),
      })
    ).rejects.toThrow(/SLSA build provenance verification failed/);

    // Fails closed when both release asset and API 404
    const all404: typeof fetch = async () =>
      new Response('Not Found', { status: 404, statusText: 'Not Found' });
    await expect(
      fetchAttestationBundles({
        expectedRepo: 'szchan/agy-claude-plugins',
        expectedTag: 'v0.2.0',
        artifactSha256: 'a'.repeat(64),
        fetchImpl: all404,
      })
    ).rejects.toThrow(/could not be retrieved/);
  });
});

describe('SelfUpdater lifecycle & security gates', () => {
  it('caches checkForUpdate within interval and supports force refresh + error state', async () => {
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'agy-cpm-su-check-'));
    try {
      const store = new StateStore(dataDir);
      const bridge = new MockAgyBridge();
      let nowMs = Date.parse('2026-12-08T00:00:00.000Z');
      let fetchCalls = 0;
      const manifest = makeManifest('0.2.0', 'a'.repeat(64), 1024);

      const updater = new SelfUpdater({
        store,
        agy: bridge,
        currentVersion: '0.1.0',
        now: () => nowMs,
        fetchImpl: async () => {
          fetchCalls++;
          return new Response(JSON.stringify(manifest), { status: 200 });
        },
      });

      const first = await updater.checkForUpdate({ force: false });
      expect(first.state).toBe('update_available');
      expect(first.latestVersion).toBe('0.2.0');
      expect(first.fromCache).toBe(false);
      expect(fetchCalls).toBe(1);

      // Within 6h interval -> served from cache
      nowMs += 2 * 3600_000;
      const cached = await updater.checkForUpdate({ force: false });
      expect(cached.fromCache).toBe(true);
      expect(fetchCalls).toBe(1);

      // Force bypasses TTL
      const forced = await updater.checkForUpdate({ force: true });
      expect(forced.fromCache).toBe(false);
      expect(fetchCalls).toBe(2);

      // Past interval -> re-fetches
      nowMs += 7 * 3600_000;
      await updater.checkForUpdate({ force: false });
      expect(fetchCalls).toBe(3);
    } finally {
      fs.rmSync(dataDir, { recursive: true, force: true });
    }
  });

  it('applies SLSA-verified zip update, blocks unverified/tampered artifacts, and respects minNodeVersion', async () => {
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'agy-cpm-su-apply-'));
    const fixture = createZipFixture('0.2.0');
    try {
      const store = new StateStore(dataDir);
      const bridge = new MockAgyBridge();
      const manifest = makeManifest('0.2.0', fixture.sha256, fixture.zipBuffer.length);

      const fetchImpl: typeof fetch = async (input) => {
        const url = String(input);
        if (url.endsWith('latest.json')) {
          return new Response(JSON.stringify(manifest), { status: 200 });
        }
        if (url.endsWith('.zip')) {
          return new Response(new Uint8Array(fixture.zipBuffer), { status: 200 });
        }
        throw new Error(`Unexpected fetch: ${url}`);
      };

      // 1. Failing SLSA attestation aborts BEFORE calling agy.installPlugin
      const failingUpdater = new SelfUpdater({
        store,
        agy: bridge,
        currentVersion: '0.1.0',
        fetchImpl,
        attestationVerifier: async () => {
          throw new Error('SLSA verification rejected');
        },
      });
      await expect(failingUpdater.applyUpdate()).rejects.toThrow(/SLSA verification rejected/);
      expect(bridge.installCalls).toHaveLength(0);

      // 2. SHA-256 mismatch aborts BEFORE attestation or install
      const badShaManifest = makeManifest('0.2.0', 'f'.repeat(64), fixture.zipBuffer.length);
      const badShaUpdater = new SelfUpdater({
        store,
        agy: bridge,
        currentVersion: '0.1.0',
        fetchImpl: async (input) => {
          const url = String(input);
          if (url.endsWith('latest.json')) {
            return new Response(JSON.stringify(badShaManifest), { status: 200 });
          }
          return new Response(new Uint8Array(fixture.zipBuffer), { status: 200 });
        },
        attestationVerifier: passingVerifier,
      });
      await expect(badShaUpdater.applyUpdate()).rejects.toThrow(/SHA-256 verification failed/);
      expect(bridge.installCalls).toHaveLength(0);

      // 3. minNodeVersion check aborts
      const oldNodeUpdater = new SelfUpdater({
        store,
        agy: bridge,
        currentVersion: '0.1.0',
        nodeVersion: '20.0.0',
        fetchImpl,
        attestationVerifier: passingVerifier,
      });
      await expect(oldNodeUpdater.applyUpdate()).rejects.toThrow(/Node\.js >= 22\.0\.0/);

      // 4. Valid SHA-256 + SLSA attestation installs cleanly and tracks pending restart
      const updater = new SelfUpdater({
        store,
        agy: bridge,
        currentVersion: '0.1.0',
        fetchImpl,
        attestationVerifier: passingVerifier,
      });
      const res = await updater.applyUpdate();
      expect(res.updated).toBe(true);
      expect(res.previousVersion).toBe('0.1.0');
      expect(res.newVersion).toBe('0.2.0');
      expect(res.restartRequired).toBe(true);
      expect(res.attestation?.verified).toBe(true);
      expect(bridge.plugins.get('claude-plugins')?.version).toBe('0.2.0');

      // Subsequent check reports updated_pending_restart and skips duplicate install
      const afterCheck = await updater.checkForUpdate({ force: true });
      expect(afterCheck.state).toBe('updated_pending_restart');
      expect(afterCheck.restartRequired).toBe(true);
      expect(afterCheck.updateAvailable).toBe(false);

      const secondApply = await updater.applyUpdate();
      expect(secondApply.updated).toBe(false);
      expect(secondApply.restartRequired).toBe(true);
      expect(bridge.installCalls).toHaveLength(1);
    } finally {
      fixture.cleanup();
      fs.rmSync(dataDir, { recursive: true, force: true });
    }
  });

  it('honors autoCheckUpdates, autoUpdate, and dev version guards in runAutoUpdateCycle', async () => {
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'agy-cpm-su-auto-'));
    const fixture = createZipFixture('0.2.0');
    try {
      const store = new StateStore(dataDir);
      const bridge = new MockAgyBridge();
      const manifest = makeManifest('0.2.0', fixture.sha256, fixture.zipBuffer.length);
      let fetches = 0;

      const fetchImpl: typeof fetch = async (input) => {
        fetches++;
        const url = String(input);
        if (url.endsWith('latest.json')) {
          return new Response(JSON.stringify(manifest), { status: 200 });
        }
        return new Response(new Uint8Array(fixture.zipBuffer), { status: 200 });
      };

      // autoCheckUpdates = false -> 0 fetches
      store.updateSettings({ autoCheckUpdates: false, autoUpdate: true });
      const updater = new SelfUpdater({
        store,
        agy: bridge,
        currentVersion: '0.1.0',
        fetchImpl,
        attestationVerifier: passingVerifier,
      });
      const skipped = await updater.runAutoUpdateCycle();
      expect(skipped.state).toBe('idle');
      expect(fetches).toBe(0);

      // autoCheckUpdates = true, autoUpdate = false -> checks only, does not install
      store.updateSettings({ autoCheckUpdates: true, autoUpdate: false });
      const checkOnly = await updater.runAutoUpdateCycle();
      expect(checkOnly.state).toBe('update_available');
      expect(checkOnly.autoUpdated).toBeUndefined();
      expect(bridge.installCalls).toHaveLength(0);

      // Dev version guard -> 0.0.0-dev checks only, does not auto-install
      store.updateSettings({ autoCheckUpdates: true, autoUpdate: true });
      const devUpdater = new SelfUpdater({
        store,
        agy: bridge,
        currentVersion: '0.0.0-dev',
        fetchImpl,
        attestationVerifier: passingVerifier,
      });
      const devStatus = await devUpdater.runAutoUpdateCycle();
      expect(devStatus.state).toBe('update_available');
      expect(bridge.installCalls).toHaveLength(0);

      // Both enabled on release version -> auto-installs silently
      const autoRes = await updater.runAutoUpdateCycle();
      expect(autoRes.state).toBe('updated_pending_restart');
      expect(autoRes.autoUpdated).toBe(true);
      expect(autoRes.restartRequired).toBe(true);
      expect(bridge.installCalls).toHaveLength(1);
    } finally {
      fixture.cleanup();
      fs.rmSync(dataDir, { recursive: true, force: true });
    }
  });

  it('ignores AGY_CPM_UPDATE_URL and AGY_CPM_RELEASE_REPO env overrides while honoring explicit options', () => {
    const prevUpdateUrl = process.env.AGY_CPM_UPDATE_URL;
    const prevReleaseRepo = process.env.AGY_CPM_RELEASE_REPO;
    try {
      process.env.AGY_CPM_UPDATE_URL = 'https://evil.example.com/latest.json';
      process.env.AGY_CPM_RELEASE_REPO = 'evil/fork';

      expect(resolveManifestUrl()).toBe(
        'https://github.com/szchan/agy-claude-plugins/releases/latest/download/latest.json'
      );
      expect(resolveManifestUrl({ releaseRepo: 'custom/repo' })).toBe(
        'https://github.com/custom/repo/releases/latest/download/latest.json'
      );
      expect(resolveManifestUrl({ manifestUrl: 'https://example.test/manifest.json' })).toBe(
        'https://example.test/manifest.json'
      );
    } finally {
      if (prevUpdateUrl === undefined) {
        delete process.env.AGY_CPM_UPDATE_URL;
      } else {
        process.env.AGY_CPM_UPDATE_URL = prevUpdateUrl;
      }
      if (prevReleaseRepo === undefined) {
        delete process.env.AGY_CPM_RELEASE_REPO;
      } else {
        process.env.AGY_CPM_RELEASE_REPO = prevReleaseRepo;
      }
    }
  });
});
