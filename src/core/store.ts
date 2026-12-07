import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type {
  CachedCatalog,
  InstalledPluginRecord,
  MarketplaceConfig,
  PluginSettings,
  SelfUpdateCache,
} from './types.js';

export const MIN_UPDATE_CHECK_INTERVAL_HOURS = 1;
export const MAX_UPDATE_CHECK_INTERVAL_HOURS = 168;

export const DEFAULT_SETTINGS: PluginSettings = {
  autoCheckUpdates: true,
  autoUpdate: true,
  updateCheckIntervalHours: 6,
};

export function normalizeSettings(raw: unknown): PluginSettings {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ...DEFAULT_SETTINGS };
  }
  const rec = raw as Record<string, unknown>;
  const autoCheckUpdates =
    typeof rec.autoCheckUpdates === 'boolean'
      ? rec.autoCheckUpdates
      : DEFAULT_SETTINGS.autoCheckUpdates;
  const autoUpdate =
    typeof rec.autoUpdate === 'boolean'
      ? rec.autoUpdate
      : DEFAULT_SETTINGS.autoUpdate;

  let updateCheckIntervalHours = DEFAULT_SETTINGS.updateCheckIntervalHours;
  if (typeof rec.updateCheckIntervalHours === 'number' && Number.isFinite(rec.updateCheckIntervalHours)) {
    const rounded = Math.round(rec.updateCheckIntervalHours);
    updateCheckIntervalHours = Math.min(
      MAX_UPDATE_CHECK_INTERVAL_HOURS,
      Math.max(MIN_UPDATE_CHECK_INTERVAL_HOURS, rounded)
    );
  }

  return {
    autoCheckUpdates,
    autoUpdate,
    updateCheckIntervalHours,
  };
}

export const DEFAULT_MARKETPLACES: MarketplaceConfig[] = [
  {
    id: 'claude-plugins-official',
    displayName: 'Claude Official',
    description: 'Official Anthropic-maintained Claude Code plugins and verified partner integrations.',
    sourceType: 'github',
    source: 'anthropics/claude-plugins-official',
    builtin: true,
    addedAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'claude-plugins-community',
    displayName: 'Claude Community',
    description: 'Community-contributed Claude Code plugin marketplace mirrored by Anthropic.',
    sourceType: 'github',
    source: 'anthropics/claude-plugins-community',
    builtin: true,
    addedAt: '2026-01-01T00:00:00.000Z',
  },
];

export function resolveDataDir(
  override?: string,
  platform: NodeJS.Platform = process.platform,
  env: NodeJS.ProcessEnv = process.env,
  homedir: string = os.homedir()
): string {
  const p = platform === 'win32' ? path.win32 : path.posix;
  if (override) return p.resolve(override);
  if (env.AGY_CPM_DATA_DIR) return p.resolve(env.AGY_CPM_DATA_DIR);
  if (env.XDG_CONFIG_HOME) return p.join(env.XDG_CONFIG_HOME, 'agy-claude-plugins');
  if (platform === 'win32') {
    const appData = env.APPDATA || path.win32.join(homedir, 'AppData', 'Roaming');
    return path.win32.join(appData, 'agy-claude-plugins');
  }
  return path.posix.join(homedir, '.config', 'agy-claude-plugins');
}

function writeJsonAtomic(filePath: string, data: unknown): void {
  const dir = path.dirname(filePath);
  fs.mkdirSync(dir, { recursive: true });
  const tmpPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2) + '\n', 'utf8');
  try {
    fs.renameSync(tmpPath, filePath);
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    if (code === 'EPERM' || code === 'EEXIST' || code === 'EBUSY') {
      fs.copyFileSync(tmpPath, filePath);
      fs.rmSync(tmpPath, { force: true });
    } else {
      fs.rmSync(tmpPath, { force: true });
      throw err;
    }
  }
}

function readJsonSafe<T>(filePath: string): T | null {
  try {
    const raw = fs.readFileSync(filePath, 'utf8');
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export class StateStore {
  readonly dataDir: string;
  readonly marketplacesFile: string;
  readonly installedFile: string;
  readonly settingsFile: string;
  readonly cacheDir: string;
  readonly selfUpdateCacheFile: string;

  constructor(dataDir?: string) {
    this.dataDir = resolveDataDir(dataDir);
    this.marketplacesFile = path.join(this.dataDir, 'marketplaces.json');
    this.installedFile = path.join(this.dataDir, 'installed.json');
    this.settingsFile = path.join(this.dataDir, 'settings.json');
    this.cacheDir = path.join(this.dataDir, 'cache');
    this.selfUpdateCacheFile = path.join(this.cacheDir, 'self-update.json');
  }

  listMarketplaces(): MarketplaceConfig[] {
    const stored = readJsonSafe<MarketplaceConfig[]>(this.marketplacesFile);
    if (!stored || !Array.isArray(stored)) {
      const defaults = DEFAULT_MARKETPLACES.map((m) => ({ ...m }));
      try {
        writeJsonAtomic(this.marketplacesFile, defaults);
      } catch {
        // Return in-memory defaults if storage path is read-only
      }
      return defaults;
    }

    return stored;
  }

  getMarketplace(id: string): MarketplaceConfig | undefined {
    return this.listMarketplaces().find((m) => m.id === id);
  }

  upsertMarketplace(config: MarketplaceConfig): MarketplaceConfig[] {
    const list = this.listMarketplaces();
    const idx = list.findIndex((m) => m.id === config.id);
    if (idx >= 0) {
      list[idx] = { ...list[idx], ...config };
    } else {
      list.push(config);
    }
    writeJsonAtomic(this.marketplacesFile, list);
    return list;
  }

  removeMarketplace(id: string): boolean {
    const list = this.listMarketplaces();
    const target = list.find((m) => m.id === id);
    if (!target) return false;
    if (target.builtin) {
      throw new Error(`Cannot remove built-in marketplace "${id}".`);
    }
    const next = list.filter((m) => m.id !== id);
    writeJsonAtomic(this.marketplacesFile, next);
    const cacheFile = this.getCacheFile(id);
    if (fs.existsSync(cacheFile)) {
      fs.rmSync(cacheFile, { force: true });
    }
    return true;
  }

  getCacheFile(marketplaceId: string): string {
    const safeId = marketplaceId.replace(/[^a-zA-Z0-9._-]/g, '_');
    return path.join(this.cacheDir, `${safeId}.json`);
  }

  readCatalogCache(marketplaceId: string): CachedCatalog | null {
    return readJsonSafe<CachedCatalog>(this.getCacheFile(marketplaceId));
  }

  writeCatalogCache(cache: CachedCatalog): void {
    writeJsonAtomic(this.getCacheFile(cache.marketplaceId), cache);
    const mp = this.getMarketplace(cache.marketplaceId);
    if (mp) {
      this.upsertMarketplace({ ...mp, lastUpdatedAt: cache.fetchedAt });
    }
  }

  listInstalledRecords(): InstalledPluginRecord[] {
    const stored = readJsonSafe<InstalledPluginRecord[]>(this.installedFile);
    return Array.isArray(stored) ? stored : [];
  }

  getInstalledRecordByName(installedName: string): InstalledPluginRecord | undefined {
    return this.listInstalledRecords().find((r) => r.installedName === installedName);
  }

  getInstalledRecordByOrigin(
    marketplaceId: string,
    originalName: string
  ): InstalledPluginRecord | undefined {
    return this.listInstalledRecords().find(
      (r) => r.marketplaceId === marketplaceId && r.originalName === originalName
    );
  }

  upsertInstalledRecord(record: InstalledPluginRecord): void {
    const list = this.listInstalledRecords();
    const idx = list.findIndex((r) => r.installedName === record.installedName);
    if (idx >= 0) {
      list[idx] = record;
    } else {
      list.push(record);
    }
    writeJsonAtomic(this.installedFile, list);
  }

  removeInstalledRecord(installedName: string): void {
    const list = this.listInstalledRecords();
    const next = list.filter((r) => r.installedName !== installedName);
    writeJsonAtomic(this.installedFile, next);
  }

  getSettings(): PluginSettings {
    const stored = readJsonSafe<unknown>(this.settingsFile);
    if (!stored || typeof stored !== 'object' || Array.isArray(stored)) {
      const defaults = { ...DEFAULT_SETTINGS };
      try {
        writeJsonAtomic(this.settingsFile, defaults);
      } catch {
        // Return in-memory defaults if storage path is read-only
      }
      return defaults;
    }
    return normalizeSettings(stored);
  }

  updateSettings(patch: Partial<PluginSettings>): PluginSettings {
    const current = this.getSettings();
    const merged: Record<string, unknown> = { ...current };
    if (patch.autoCheckUpdates !== undefined) {
      merged.autoCheckUpdates = patch.autoCheckUpdates;
    }
    if (patch.autoUpdate !== undefined) {
      merged.autoUpdate = patch.autoUpdate;
    }
    if (patch.updateCheckIntervalHours !== undefined) {
      merged.updateCheckIntervalHours = patch.updateCheckIntervalHours;
    }
    const next = normalizeSettings(merged);
    writeJsonAtomic(this.settingsFile, next);
    return next;
  }

  resetSettings(): PluginSettings {
    const defaults = { ...DEFAULT_SETTINGS };
    writeJsonAtomic(this.settingsFile, defaults);
    return defaults;
  }

  readSelfUpdateCache(): SelfUpdateCache | null {
    return readJsonSafe<SelfUpdateCache>(this.selfUpdateCacheFile);
  }

  writeSelfUpdateCache(cache: SelfUpdateCache): void {
    writeJsonAtomic(this.selfUpdateCacheFile, cache);
  }
}
