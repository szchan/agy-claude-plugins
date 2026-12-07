import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { buildExecEnv, type AgyBridge } from './agy-bridge.js';
import {
  DEFAULT_RELEASE_WORKFLOW_PATH,
  verifySlsaAttestation,
  type SlsaAttestationVerifier,
} from './slsa-verifier.js';
import type { StateStore } from './store.js';
import type {
  SelfUpdateApplyResult,
  SelfUpdateCache,
  SelfUpdateManifest,
  SelfUpdateStatus,
} from './types.js';
import { APP_VERSION } from './version.js';

const execFileAsync = promisify(execFile);

export const DEFAULT_RELEASE_REPO = 'szchan/agy-claude-plugins';
const SEMVER_RE =
  /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+([0-9A-Za-z.-]+))?$/;
const SHA256_RE = /^[0-9a-f]{64}$/i;

const REQUIRED_UPDATE_FILES = [
  'plugin.json',
  'mcp_config.json',
  'dist/mcp-server.mjs',
  'dist/agy-cpm.mjs',
  'dist/ui/index.html',
];

export interface ParsedSemver {
  major: number;
  minor: number;
  patch: number;
  prerelease: string[];
  build: string | null;
  isPrerelease: boolean;
}

export function parseSemver(version: string): ParsedSemver | null {
  if (typeof version !== 'string') return null;
  const trimmed = version.trim().replace(/^v/, '');
  const match = SEMVER_RE.exec(trimmed);
  if (!match) return null;
  const prereleaseRaw = match[4];
  return {
    major: Number(match[1]),
    minor: Number(match[2]),
    patch: Number(match[3]),
    prerelease: prereleaseRaw ? prereleaseRaw.split('.') : [],
    build: match[5] ?? null,
    isPrerelease: Boolean(prereleaseRaw),
  };
}

function comparePrereleaseIdentifiers(a: string, b: string): number {
  const aNum = /^\d+$/.test(a);
  const bNum = /^\d+$/.test(b);
  if (aNum && bNum) {
    const diff = Number(a) - Number(b);
    return diff === 0 ? 0 : diff > 0 ? 1 : -1;
  }
  if (aNum && !bNum) return -1;
  if (!aNum && bNum) return 1;
  if (a === b) return 0;
  return a < b ? -1 : 1;
}

export function compareSemver(a: string, b: string): number {
  const pa = parseSemver(a);
  const pb = parseSemver(b);
  if (!pa || !pb) {
    throw new Error(`Invalid semver comparison: "${a}" vs "${b}"`);
  }

  if (pa.major !== pb.major) return pa.major > pb.major ? 1 : -1;
  if (pa.minor !== pb.minor) return pa.minor > pb.minor ? 1 : -1;
  if (pa.patch !== pb.patch) return pa.patch > pb.patch ? 1 : -1;

  // Release > prerelease
  if (!pa.isPrerelease && !pb.isPrerelease) return 0;
  if (!pa.isPrerelease && pb.isPrerelease) return 1;
  if (pa.isPrerelease && !pb.isPrerelease) return -1;

  const len = Math.max(pa.prerelease.length, pb.prerelease.length);
  for (let i = 0; i < len; i++) {
    const ia = pa.prerelease[i];
    const ib = pb.prerelease[i];
    if (ia === undefined) return -1;
    if (ib === undefined) return 1;
    const cmp = comparePrereleaseIdentifiers(ia, ib);
    if (cmp !== 0) return cmp;
  }
  return 0;
}

export function isNewerVersion(candidate: string, current: string): boolean {
  try {
    return compareSemver(candidate, current) > 0;
  } catch {
    return false;
  }
}

export function isDevVersion(version: string): boolean {
  const parsed = parseSemver(version);
  if (!parsed) return true;
  return (
    parsed.major === 0 &&
    parsed.minor === 0 &&
    parsed.patch === 0 &&
    parsed.prerelease.length === 1 &&
    parsed.prerelease[0] === 'dev'
  );
}

export function resolveManifestUrl(opts?: {
  manifestUrl?: string;
  releaseRepo?: string;
}): string {
  if (opts?.manifestUrl?.trim()) {
    return opts.manifestUrl.trim();
  }
  if (process.env.AGY_CPM_UPDATE_URL?.trim()) {
    return process.env.AGY_CPM_UPDATE_URL.trim();
  }
  const repo =
    opts?.releaseRepo?.trim() ||
    process.env.AGY_CPM_RELEASE_REPO?.trim() ||
    DEFAULT_RELEASE_REPO;
  return `https://github.com/${repo}/releases/latest/download/latest.json`;
}

export function validateSelfUpdateManifest(raw: unknown): SelfUpdateManifest {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('Invalid release manifest: expected a JSON object.');
  }
  const rec = raw as Record<string, unknown>;
  if (rec.schemaVersion !== 1) {
    throw new Error(`Unsupported release manifest schemaVersion: ${String(rec.schemaVersion)}`);
  }
  if (rec.name !== 'claude-plugins') {
    throw new Error(`Unexpected release manifest plugin name: "${String(rec.name)}"`);
  }
  if (typeof rec.version !== 'string' || !parseSemver(rec.version)) {
    throw new Error(`Invalid release manifest version: "${String(rec.version)}"`);
  }
  const version = rec.version.trim().replace(/^v/, '');
  const tag = typeof rec.tag === 'string' && rec.tag.trim() ? rec.tag.trim() : `v${version}`;
  const publishedAt =
    typeof rec.publishedAt === 'string' && rec.publishedAt.trim()
      ? rec.publishedAt.trim()
      : new Date().toISOString();
  const minNodeVersion =
    typeof rec.minNodeVersion === 'string' && parseSemver(rec.minNodeVersion)
      ? rec.minNodeVersion.trim().replace(/^v/, '')
      : '22.0.0';
  const releaseUrl =
    typeof rec.releaseUrl === 'string' && /^https?:\/\//i.test(rec.releaseUrl)
      ? rec.releaseUrl.trim()
      : `https://github.com/${DEFAULT_RELEASE_REPO}/releases/tag/${tag}`;
  const notes = typeof rec.notes === 'string' ? rec.notes : '';

  const assetRaw = rec.asset;
  if (!assetRaw || typeof assetRaw !== 'object' || Array.isArray(assetRaw)) {
    throw new Error('Invalid release manifest: missing asset object.');
  }
  const asset = assetRaw as Record<string, unknown>;
  if (typeof asset.name !== 'string' || !asset.name.trim()) {
    throw new Error('Invalid release manifest: missing asset.name.');
  }
  if (typeof asset.url !== 'string' || !/^https?:\/\//i.test(asset.url)) {
    throw new Error('Invalid release manifest: invalid asset.url.');
  }
  if (typeof asset.sha256 !== 'string' || !SHA256_RE.test(asset.sha256.trim())) {
    throw new Error('Invalid release manifest: invalid asset.sha256.');
  }
  if (typeof asset.size !== 'number' || !Number.isFinite(asset.size) || asset.size <= 0) {
    throw new Error('Invalid release manifest: invalid asset.size.');
  }

  let attestation: SelfUpdateManifest['attestation'];
  if (rec.attestation && typeof rec.attestation === 'object' && !Array.isArray(rec.attestation)) {
    const att = rec.attestation as Record<string, unknown>;
    if (
      typeof att.name === 'string' &&
      att.name.trim() &&
      typeof att.url === 'string' &&
      /^https?:\/\//i.test(att.url)
    ) {
      attestation = {
        name: path.basename(att.name.trim()),
        url: att.url.trim(),
      };
    }
  }

  return {
    schemaVersion: 1,
    name: 'claude-plugins',
    version,
    tag,
    publishedAt,
    minNodeVersion,
    releaseUrl,
    notes,
    asset: {
      name: path.basename(asset.name.trim()),
      url: asset.url.trim(),
      sha256: asset.sha256.trim().toLowerCase(),
      size: asset.size,
    },
    ...(attestation ? { attestation } : {}),
  };
}

export async function extractZipArchive(zipPath: string, destDir: string): Promise<void> {
  fs.mkdirSync(destDir, { recursive: true });
  const env = buildExecEnv();

  if (process.platform === 'win32') {
    const escapedZip = zipPath.replace(/'/g, "''");
    const escapedDest = destDir.replace(/'/g, "''");
    await execFileAsync(
      'powershell',
      [
        '-NoProfile',
        '-Command',
        `$ErrorActionPreference = 'Stop'; Add-Type -AssemblyName System.IO.Compression.FileSystem; [System.IO.Compression.ZipFile]::ExtractToDirectory('${escapedZip}', '${escapedDest}')`,
      ],
      { env, timeout: 60000, windowsHide: true }
    );
    return;
  }

  const attempts: Array<{ cmd: string; args: string[] }> = [
    {
      cmd: fs.existsSync('/usr/bin/unzip') ? '/usr/bin/unzip' : 'unzip',
      args: ['-q', zipPath, '-d', destDir],
    },
    { cmd: 'python3', args: ['-m', 'zipfile', '-e', zipPath, destDir] },
    { cmd: 'bsdtar', args: ['-xf', zipPath, '-C', destDir] },
  ];

  let lastErr: unknown;
  for (const attempt of attempts) {
    try {
      await execFileAsync(attempt.cmd, attempt.args, {
        env,
        timeout: 60000,
        windowsHide: true,
      });
      return;
    } catch (err) {
      lastErr = err;
    }
  }
  throw new Error(
    `Failed to extract update archive (unzip, python3, or bsdtar required): ${
      lastErr instanceof Error ? lastErr.message : String(lastErr)
    }`
  );
}

function validateExtractedBundle(stagedDir: string, expectedVersion: string): void {
  for (const relPath of REQUIRED_UPDATE_FILES) {
    const full = path.join(stagedDir, ...relPath.split('/'));
    if (!fs.existsSync(full)) {
      throw new Error(`Extracted update archive is missing required file "${relPath}".`);
    }
  }
  const rawManifest = fs.readFileSync(path.join(stagedDir, 'plugin.json'), 'utf8');
  const manifest = JSON.parse(rawManifest) as { name?: string; version?: string };
  if (manifest.name !== 'claude-plugins') {
    throw new Error(`Extracted plugin.json has unexpected name "${String(manifest.name)}".`);
  }
  if (manifest.version !== expectedVersion) {
    throw new Error(
      `Extracted plugin.json version "${String(manifest.version)}" does not match expected "${expectedVersion}".`
    );
  }
}

export interface SelfUpdaterOptions {
  store: StateStore;
  agy: AgyBridge;
  currentVersion?: string;
  nodeVersion?: string;
  releaseRepo?: string;
  manifestUrl?: string;
  workflowPath?: string;
  attestationVerifier?: SlsaAttestationVerifier;
  fetchImpl?: typeof fetch;
  now?: () => number;
}

export class SelfUpdater {
  private readonly store: StateStore;
  private readonly agy: AgyBridge;
  private readonly currentVersion: string;
  private readonly nodeVersion: string;
  private readonly releaseRepo?: string;
  private readonly manifestUrlOverride?: string;
  private readonly workflowPath: string;
  private readonly attestationVerifier: SlsaAttestationVerifier;
  private readonly fetchImpl: typeof fetch;
  private readonly now: () => number;

  private inFlightCheck: Promise<SelfUpdateStatus> | null = null;
  private inFlightApply: Promise<SelfUpdateApplyResult> | null = null;

  constructor(options: SelfUpdaterOptions) {
    this.store = options.store;
    this.agy = options.agy;
    this.currentVersion = options.currentVersion || APP_VERSION;
    this.nodeVersion = (options.nodeVersion || process.version).replace(/^v/, '');
    this.releaseRepo = options.releaseRepo;
    this.manifestUrlOverride = options.manifestUrl;
    this.workflowPath = options.workflowPath || DEFAULT_RELEASE_WORKFLOW_PATH;
    this.attestationVerifier = options.attestationVerifier || verifySlsaAttestation;
    this.fetchImpl = options.fetchImpl || globalThis.fetch;
    this.now = options.now || (() => Date.now());
  }

  private resolveRepoSlug(): string {
    return (
      this.releaseRepo?.trim() ||
      process.env.AGY_CPM_RELEASE_REPO?.trim() ||
      DEFAULT_RELEASE_REPO
    );
  }

  private resolveEffectivePendingVersion(cache: SelfUpdateCache | null): string | undefined {
    const pending = cache?.installedPendingVersion;
    if (!pending) return undefined;
    if (isNewerVersion(pending, this.currentVersion)) {
      return pending;
    }
    return undefined;
  }

  private buildStatusFromCache(cache: SelfUpdateCache | null, fromCache: boolean): SelfUpdateStatus {
    const pending = this.resolveEffectivePendingVersion(cache);
    const effectiveVersion = pending || this.currentVersion;
    const manifest = cache?.manifest;

    if (cache?.lastError && !manifest && !pending) {
      return {
        state: 'error',
        currentVersion: this.currentVersion,
        updateAvailable: false,
        restartRequired: false,
        checkedAt: cache.checkedAt,
        fromCache,
        error: cache.lastError,
      };
    }

    if (manifest) {
      const updateAvailable = isNewerVersion(manifest.version, effectiveVersion);
      if (updateAvailable) {
        return {
          state: 'update_available',
          currentVersion: this.currentVersion,
          latestVersion: manifest.version,
          installedPendingVersion: pending,
          updateAvailable: true,
          restartRequired: Boolean(pending),
          checkedAt: cache?.checkedAt,
          fromCache,
          manifest,
        };
      }
      if (pending) {
        return {
          state: 'updated_pending_restart',
          currentVersion: this.currentVersion,
          latestVersion: manifest.version,
          installedPendingVersion: pending,
          updateAvailable: false,
          restartRequired: true,
          checkedAt: cache?.checkedAt,
          fromCache,
          manifest,
        };
      }
      return {
        state: 'up_to_date',
        currentVersion: this.currentVersion,
        latestVersion: manifest.version,
        updateAvailable: false,
        restartRequired: false,
        checkedAt: cache?.checkedAt,
        fromCache,
        manifest,
      };
    }

    if (pending) {
      return {
        state: 'updated_pending_restart',
        currentVersion: this.currentVersion,
        latestVersion: pending,
        installedPendingVersion: pending,
        updateAvailable: false,
        restartRequired: true,
        checkedAt: cache?.checkedAt,
        fromCache,
      };
    }

    return {
      state: 'idle',
      currentVersion: this.currentVersion,
      updateAvailable: false,
      restartRequired: false,
      checkedAt: cache?.checkedAt,
      fromCache,
    };
  }

  getCachedStatus(): SelfUpdateStatus {
    const cache = this.store.readSelfUpdateCache();
    return this.buildStatusFromCache(cache, true);
  }

  async checkForUpdate(opts: { force?: boolean } = {}): Promise<SelfUpdateStatus> {
    if (this.inFlightCheck) {
      return this.inFlightCheck;
    }
    const task = this.performCheckForUpdate(opts).finally(() => {
      if (this.inFlightCheck === task) {
        this.inFlightCheck = null;
      }
    });
    this.inFlightCheck = task;
    return task;
  }

  private async performCheckForUpdate(opts: { force?: boolean }): Promise<SelfUpdateStatus> {
    const settings = this.store.getSettings();
    const cache = this.store.readSelfUpdateCache();

    if (!opts.force && cache?.checkedAt && !cache.lastError) {
      const checkedMs = Date.parse(cache.checkedAt);
      const ttlMs = settings.updateCheckIntervalHours * 3600_000;
      const age = this.now() - checkedMs;
      if (Number.isFinite(age) && age >= 0 && age < ttlMs) {
        return this.buildStatusFromCache(cache, true);
      }
    }

    const url = resolveManifestUrl({
      manifestUrl: this.manifestUrlOverride,
      releaseRepo: this.releaseRepo,
    });
    const checkedAt = new Date(this.now()).toISOString();
    const priorPending = this.resolveEffectivePendingVersion(cache);

    try {
      const res = await this.fetchImpl(url, {
        headers: {
          'User-Agent': `agy-claude-plugins/${this.currentVersion}`,
          Accept: 'application/json',
        },
        signal: AbortSignal.timeout(15000),
      });

      if (!res.ok) {
        if (res.status === 404) {
          throw new Error(`No published release manifest found at ${url}`);
        }
        throw new Error(`HTTP ${res.status} ${res.statusText} from ${url}`);
      }

      const raw = (await res.json()) as unknown;
      const manifest = validateSelfUpdateManifest(raw);

      const nextCache: SelfUpdateCache = {
        checkedAt,
        manifest,
        ...(priorPending
          ? {
              installedPendingVersion: priorPending,
              installedAt: cache?.installedAt,
            }
          : {}),
      };
      this.store.writeSelfUpdateCache(nextCache);
      return this.buildStatusFromCache(nextCache, false);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      const nextCache: SelfUpdateCache = {
        checkedAt,
        ...(cache?.manifest ? { manifest: cache.manifest } : {}),
        ...(priorPending
          ? {
              installedPendingVersion: priorPending,
              installedAt: cache?.installedAt,
            }
          : {}),
        lastError: message,
      };
      try {
        this.store.writeSelfUpdateCache(nextCache);
      } catch {
        // Ignore cache write errors on read-only paths
      }
      const fallback = this.buildStatusFromCache(nextCache, false);
      return {
        ...fallback,
        state: 'error',
        error: message,
        fromCache: false,
      };
    }
  }

  async applyUpdate(
    opts: { force?: boolean; manifest?: SelfUpdateManifest } = {}
  ): Promise<SelfUpdateApplyResult> {
    if (this.inFlightApply) {
      return this.inFlightApply;
    }
    const task = this.performApplyUpdate(opts).finally(() => {
      if (this.inFlightApply === task) {
        this.inFlightApply = null;
      }
    });
    this.inFlightApply = task;
    return task;
  }

  private async performApplyUpdate(opts: {
    force?: boolean;
    manifest?: SelfUpdateManifest;
  }): Promise<SelfUpdateApplyResult> {
    let manifest = opts.manifest;
    if (!manifest) {
      const checked = await this.checkForUpdate({ force: true });
      if (checked.state === 'error' || !checked.manifest) {
        throw new Error(checked.error || 'Could not resolve release manifest for update.');
      }
      manifest = checked.manifest;
    }

    if (manifest.minNodeVersion && parseSemver(this.nodeVersion)) {
      if (compareSemver(this.nodeVersion, manifest.minNodeVersion) < 0) {
        throw new Error(
          `Update v${manifest.version} requires Node.js >= ${manifest.minNodeVersion} (current: ${this.nodeVersion}).`
        );
      }
    }

    const existingCache = this.store.readSelfUpdateCache();
    const priorPending = this.resolveEffectivePendingVersion(existingCache);
    const effectiveVersion = priorPending || this.currentVersion;

    if (!opts.force && !isNewerVersion(manifest.version, effectiveVersion)) {
      const status = this.getCachedStatus();
      return {
        updated: false,
        previousVersion: this.currentVersion,
        newVersion: effectiveVersion,
        restartRequired: Boolean(priorPending),
        cliOutput: '',
        status,
      };
    }

    const expectedRepo = this.resolveRepoSlug();
    const expectedTag = `v${manifest.version}`;
    const hasCustomManifestUrl = Boolean(
      this.manifestUrlOverride?.trim() || process.env.AGY_CPM_UPDATE_URL?.trim()
    );
    if (!hasCustomManifestUrl) {
      const expectedPrefix =
        `https://github.com/${expectedRepo}/releases/download/${expectedTag}/`.toLowerCase();
      if (!manifest.asset.url.trim().toLowerCase().startsWith(expectedPrefix)) {
        throw new Error(
          `Untrusted release asset URL "${manifest.asset.url}" (expected prefix ${expectedPrefix}).`
        );
      }
    }

    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'agy-cpm-self-update-'));
    try {
      const zipPath = path.join(tmpRoot, manifest.asset.name);
      const res = await this.fetchImpl(manifest.asset.url, {
        headers: {
          'User-Agent': `agy-claude-plugins/${this.currentVersion}`,
        },
        signal: AbortSignal.timeout(120000),
      });
      if (!res.ok) {
        throw new Error(
          `Failed to download ${manifest.asset.name}: HTTP ${res.status} ${res.statusText}`
        );
      }
      const buffer = Buffer.from(await res.arrayBuffer());
      const actualSha256 = crypto.createHash('sha256').update(buffer).digest('hex').toLowerCase();
      if (actualSha256 !== manifest.asset.sha256.toLowerCase()) {
        throw new Error(
          `SHA-256 verification failed for ${manifest.asset.name}: expected ${manifest.asset.sha256}, got ${actualSha256}`
        );
      }
      fs.writeFileSync(zipPath, buffer);

      // Fail-closed SLSA build provenance attestation verification before extracting or installing
      const attestation = await this.attestationVerifier({
        artifactSha256: actualSha256,
        artifactName: manifest.asset.name,
        expectedRepo,
        expectedTag,
        expectedWorkflowPath: this.workflowPath,
        bundleUrl: manifest.attestation?.url,
        allowCustomBundleUrl: hasCustomManifestUrl,
        tufCachePath: path.join(this.store.cacheDir, 'sigstore-tuf'),
        fetchImpl: this.fetchImpl,
        userAgent: `agy-claude-plugins/${this.currentVersion}`,
      });

      const stagedDir = path.join(tmpRoot, 'claude-plugins');
      await extractZipArchive(zipPath, stagedDir);
      validateExtractedBundle(stagedDir, manifest.version);

      const posixBin = path.join(stagedDir, 'bin', 'agy-cpm');
      if (process.platform !== 'win32' && fs.existsSync(posixBin)) {
        fs.chmodSync(posixBin, 0o755);
      }

      const cliOutput = await this.agy.installPlugin(stagedDir);
      const nowIso = new Date(this.now()).toISOString();
      const nextCache: SelfUpdateCache = {
        checkedAt: existingCache?.checkedAt || nowIso,
        manifest,
        installedPendingVersion: manifest.version,
        installedAt: nowIso,
      };
      this.store.writeSelfUpdateCache(nextCache);

      const status = this.buildStatusFromCache(nextCache, false);
      return {
        updated: true,
        previousVersion: this.currentVersion,
        newVersion: manifest.version,
        restartRequired: true,
        cliOutput,
        status,
        attestation,
      };
    } finally {
      fs.rmSync(tmpRoot, { recursive: true, force: true });
    }
  }

  async runAutoUpdateCycle(): Promise<SelfUpdateStatus> {
    const settings = this.store.getSettings();
    if (!settings.autoCheckUpdates) {
      return this.getCachedStatus();
    }

    const status = await this.checkForUpdate({ force: false });
    if (
      settings.autoUpdate &&
      status.updateAvailable &&
      status.manifest &&
      !isDevVersion(this.currentVersion)
    ) {
      try {
        const applied = await this.applyUpdate({ manifest: status.manifest });
        if (applied.updated) {
          return {
            ...applied.status,
            autoUpdated: true,
          };
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        const cache = this.store.readSelfUpdateCache();
        if (cache) {
          try {
            this.store.writeSelfUpdateCache({ ...cache, lastError: message });
          } catch {
            // ignore
          }
        }
        return {
          ...status,
          state: 'error',
          error: message,
        };
      }
    }

    return status;
  }
}
