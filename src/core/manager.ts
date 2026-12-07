import fs from 'node:fs';
import path from 'node:path';
import { adaptClaudePlugin } from './adapter.js';
import { CliAgyBridge, type AgyBridge } from './agy-bridge.js';
import { fetchDirectPluginSource, fetchPluginSource } from './fetcher.js';
import {
  fetchMarketplaceCatalog,
  parseMarketplaceInput,
  slugify,
} from './marketplace.js';
import {
  formatPluginSourceLabel,
  parseDirectPluginInput,
  parsePluginTargetInput,
  type ParsedDirectPluginSpec,
} from './plugin-source.js';
import { SelfUpdater, type SelfUpdaterOptions } from './self-update.js';
import { StateStore } from './store.js';
import {
  DIRECT_MARKETPLACE_ID,
  type AgyInstalledPlugin,
  type ClaudeMarketplaceCatalog,
  type ClaudeMarketplacePluginEntry,
  type ClaudePluginSource,
  type CompatReport,
  type EnrichedPluginView,
  type InstalledPluginRecord,
  type InstalledPluginSummary,
  type MarketplaceConfig,
  type PluginSettings,
  type SelfUpdateApplyResult,
  type SelfUpdateStatus,
} from './types.js';

const DEFAULT_CACHE_TTL_MS = 15 * 60 * 1000; // 15 minutes

export interface ManagerOptions {
  dataDir?: string;
  agyBridge?: AgyBridge;
  cacheTtlMs?: number;
  selfUpdater?: Omit<SelfUpdaterOptions, 'store' | 'agy'>;
}

export interface MarketplaceCatalogView {
  marketplace: MarketplaceConfig;
  fetchedAt: string;
  fromCache: boolean;
  plugins: EnrichedPluginView[];
  categories: string[];
  error?: string;
}

export interface InspectPluginResult {
  plugin: ClaudeMarketplacePluginEntry;
  marketplaceId: string;
  targetName: string;
  report: CompatReport;
  sourceLabel?: string;
}

export interface InstallPluginResult {
  installedName: string;
  originalName: string;
  marketplaceId: string;
  report: CompatReport;
  cliOutput: string;
  dryRun: boolean;
  sourceLabel?: string;
}

function readJsonIfExists(filePath: string): Record<string, unknown> | null {
  try {
    if (!fs.existsSync(filePath)) return null;
    const raw = fs.readFileSync(filePath, 'utf8');
    return JSON.parse(raw) as Record<string, unknown>;
  } catch {
    return null;
  }
}

function hasPluginComponents(sourceDir: string): boolean {
  const candidates = [
    '.claude-plugin/plugin.json',
    'plugin.json',
    'skills',
    'commands',
    'agents',
    'rules',
    'CLAUDE.md',
    '.mcp.json',
    'mcp_config.json',
    'hooks',
    'hooks.json',
  ];
  return candidates.some((rel) => fs.existsSync(path.join(sourceDir, rel)));
}

function buildDirectPluginEntry(
  spec: ParsedDirectPluginSpec,
  sourceDir: string
): ClaudeMarketplacePluginEntry {
  const hasMarketplaceManifest = fs.existsSync(
    path.join(sourceDir, '.claude-plugin', 'marketplace.json')
  );
  if (hasMarketplaceManifest && !hasPluginComponents(sourceDir)) {
    throw new Error(
      `The source "${spec.repo || spec.repoUrl || spec.localPath}" appears to be a Claude marketplace (.claude-plugin/marketplace.json), not a single plugin. Add it via "Add Marketplace" instead, or specify a plugin subdirectory via subpath.`
    );
  }

  const manifest =
    readJsonIfExists(path.join(sourceDir, '.claude-plugin', 'plugin.json')) ||
    readJsonIfExists(path.join(sourceDir, 'plugin.json')) ||
    {};

  const name =
    typeof manifest.name === 'string' && manifest.name.trim()
      ? manifest.name.trim()
      : spec.fallbackName;

  let source: ClaudePluginSource;
  if (spec.sourceType === 'github' && spec.repo) {
    source = {
      source: 'github',
      repo: spec.repo,
      ...(spec.ref ? { ref: spec.ref } : {}),
      ...(spec.sha ? { sha: spec.sha } : {}),
      ...(spec.subpath ? { path: spec.subpath } : {}),
    };
  } else if (spec.sourceType === 'url' && spec.repoUrl) {
    source = {
      source: 'url',
      url: spec.repoUrl,
      ...(spec.ref ? { ref: spec.ref } : {}),
      ...(spec.sha ? { sha: spec.sha } : {}),
      ...(spec.subpath ? { path: spec.subpath } : {}),
    };
  } else {
    const resolvedLocal = spec.subpath
      ? path.join(spec.localPath || '', spec.subpath)
      : spec.localPath || '';
    source = {
      source: 'local',
      path: resolvedLocal,
    };
  }

  return {
    name,
    displayName:
      typeof manifest.displayName === 'string' ? manifest.displayName : undefined,
    description:
      typeof manifest.description === 'string' ? manifest.description : undefined,
    version: typeof manifest.version === 'string' ? manifest.version : undefined,
    author: manifest.author as ClaudeMarketplacePluginEntry['author'],
    homepage: typeof manifest.homepage === 'string' ? manifest.homepage : undefined,
    repository: manifest.repository as ClaudeMarketplacePluginEntry['repository'],
    source,
    mcpServers: manifest.mcpServers as Record<string, unknown> | undefined,
    lspServers: manifest.lspServers as Record<string, unknown> | undefined,
  };
}

function formatAuthor(author?: ClaudeMarketplacePluginEntry['author']): string | undefined {
  if (!author) return undefined;
  if (typeof author === 'string') return author;
  return author.name;
}

export class ClaudePluginManager {
  readonly store: StateStore;
  readonly agy: AgyBridge;
  readonly selfUpdater: SelfUpdater;
  private readonly cacheTtlMs: number;

  constructor(options: ManagerOptions = {}) {
    this.store = new StateStore(options.dataDir);
    this.agy = options.agyBridge || new CliAgyBridge();
    this.cacheTtlMs = options.cacheTtlMs ?? DEFAULT_CACHE_TTL_MS;
    this.selfUpdater = new SelfUpdater({
      store: this.store,
      agy: this.agy,
      ...(options.selfUpdater || {}),
    });
  }

  getSettings(): PluginSettings {
    return this.store.getSettings();
  }

  updateSettings(patch: Partial<PluginSettings>): PluginSettings {
    return this.store.updateSettings(patch);
  }

  resetSettings(): PluginSettings {
    return this.store.resetSettings();
  }

  getSelfUpdateStatus(): SelfUpdateStatus {
    return this.selfUpdater.getCachedStatus();
  }

  checkSelfUpdate(opts?: { force?: boolean }): Promise<SelfUpdateStatus> {
    return this.selfUpdater.checkForUpdate(opts);
  }

  applySelfUpdate(opts?: { force?: boolean }): Promise<SelfUpdateApplyResult> {
    return this.selfUpdater.applyUpdate(opts);
  }

  runAutoUpdateCycle(): Promise<SelfUpdateStatus> {
    return this.selfUpdater.runAutoUpdateCycle();
  }

  listMarketplaces(): MarketplaceConfig[] {
    return this.store.listMarketplaces();
  }

  async addMarketplace(rawInput: string, customId?: string): Promise<MarketplaceConfig> {
    const parsed = parseMarketplaceInput(rawInput);
    const probeConfig = {
      id: customId ? slugify(customId) : parsed.fallbackId,
      sourceType: parsed.sourceType,
      source: parsed.source,
      ref: parsed.ref,
    };

    const catalog = await fetchMarketplaceCatalog(probeConfig);
    const id = customId ? slugify(customId) : slugify(catalog.name || parsed.fallbackId);
    const existing = this.store.getMarketplace(id);

    const config: MarketplaceConfig = {
      id,
      displayName: catalog.name || id,
      description: catalog.description,
      sourceType: parsed.sourceType,
      source: parsed.source,
      ref: parsed.ref,
      builtin: existing?.builtin ?? false,
      addedAt: existing?.addedAt ?? new Date().toISOString(),
      lastUpdatedAt: new Date().toISOString(),
    };

    this.store.upsertMarketplace(config);
    this.store.writeCatalogCache({
      marketplaceId: id,
      fetchedAt: config.lastUpdatedAt!,
      catalog,
    });
    return config;
  }

  removeMarketplace(id: string): boolean {
    return this.store.removeMarketplace(id);
  }

  private async loadRawCatalog(
    mp: MarketplaceConfig,
    refresh = false
  ): Promise<{ catalog: ClaudeMarketplaceCatalog; fetchedAt: string; fromCache: boolean }> {
    const cached = this.store.readCatalogCache(mp.id);
    if (!refresh && cached) {
      const age = Date.now() - Date.parse(cached.fetchedAt);
      if (Number.isFinite(age) && age < this.cacheTtlMs) {
        return { catalog: cached.catalog, fetchedAt: cached.fetchedAt, fromCache: true };
      }
    }

    try {
      const catalog = await fetchMarketplaceCatalog(mp);
      const fetchedAt = new Date().toISOString();
      this.store.writeCatalogCache({ marketplaceId: mp.id, fetchedAt, catalog });
      return { catalog, fetchedAt, fromCache: false };
    } catch (err) {
      // Fall back to stale cache if offline
      if (cached) {
        return { catalog: cached.catalog, fetchedAt: cached.fetchedAt, fromCache: true };
      }
      throw err;
    }
  }

  private async getSafeAgyPlugins(): Promise<AgyInstalledPlugin[]> {
    try {
      return await this.agy.listPlugins();
    } catch {
      return [];
    }
  }

  private enrichEntries(
    marketplaceId: string,
    entries: ClaudeMarketplacePluginEntry[],
    agyPlugins: AgyInstalledPlugin[],
    records: InstalledPluginRecord[]
  ): EnrichedPluginView[] {
    const agyByName = new Map<string, AgyInstalledPlugin>();
    for (const p of agyPlugins) {
      agyByName.set(p.name, p);
      if (p.dir) agyByName.set(p.dir, p);
    }

    return entries.map((entry) => {
      const record = records.find(
        (r) => r.marketplaceId === marketplaceId && r.originalName === entry.name
      );
      const agyMatch = record
        ? agyByName.get(record.installedName)
        : agyByName.get(entry.name);

      const managedByCpm = Boolean(record && agyMatch);
      const hasCollision = Boolean(!record && agyMatch);
      const installed = managedByCpm;

      return {
        name: entry.name,
        displayName: entry.displayName,
        description: entry.description || '',
        version: entry.version,
        author: formatAuthor(entry.author),
        category: entry.category,
        tags: [...(entry.tags || []), ...(entry.keywords || [])],
        homepage: entry.homepage,
        marketplaceId,
        source: entry.source,
        installed,
        enabled: installed ? Boolean(agyMatch?.enabled) : false,
        installedName: installed ? record?.installedName : undefined,
        installedAt: installed ? record?.installedAt : undefined,
        managedByCpm,
        hasCollision,
      };
    });
  }

  async getMarketplaceCatalog(
    marketplaceId: string,
    opts: { refresh?: boolean } = {}
  ): Promise<MarketplaceCatalogView> {
    const mp = this.store.getMarketplace(marketplaceId);
    if (!mp) {
      throw new Error(`Marketplace "${marketplaceId}" is not registered.`);
    }

    const [{ catalog, fetchedAt, fromCache }, agyPlugins] = await Promise.all([
      this.loadRawCatalog(mp, Boolean(opts.refresh)),
      this.getSafeAgyPlugins(),
    ]);

    const records = this.store.listInstalledRecords();
    const plugins = this.enrichEntries(mp.id, catalog.plugins, agyPlugins, records);
    const categories = Array.from(
      new Set(plugins.map((p) => p.category).filter((c): c is string => Boolean(c)))
    ).sort();

    return {
      marketplace: this.store.getMarketplace(mp.id) || mp,
      fetchedAt,
      fromCache,
      plugins,
      categories,
    };
  }

  async refreshMarketplaces(marketplaceId?: string): Promise<Array<{ id: string; count: number; error?: string }>> {
    const targets = marketplaceId
      ? [this.store.getMarketplace(marketplaceId)].filter((m): m is MarketplaceConfig => Boolean(m))
      : this.store.listMarketplaces();

    if (marketplaceId && targets.length === 0) {
      throw new Error(`Marketplace "${marketplaceId}" is not registered.`);
    }

    const results: Array<{ id: string; count: number; error?: string }> = [];
    for (const mp of targets) {
      try {
        const view = await this.getMarketplaceCatalog(mp.id, { refresh: true });
        results.push({ id: mp.id, count: view.plugins.length });
      } catch (err) {
        results.push({
          id: mp.id,
          count: 0,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }
    return results;
  }

  async searchPlugins(query: string, marketplaceId?: string): Promise<EnrichedPluginView[]> {
    const q = query.trim().toLowerCase();
    const targets = marketplaceId
      ? [this.store.getMarketplace(marketplaceId)].filter((m): m is MarketplaceConfig => Boolean(m))
      : this.store.listMarketplaces();

    const matches: EnrichedPluginView[] = [];
    for (const mp of targets) {
      try {
        const view = await this.getMarketplaceCatalog(mp.id);
        for (const p of view.plugins) {
          if (
            !q ||
            p.name.toLowerCase().includes(q) ||
            (p.displayName && p.displayName.toLowerCase().includes(q)) ||
            p.description.toLowerCase().includes(q) ||
            (p.category && p.category.toLowerCase().includes(q)) ||
            p.tags.some((t) => t.toLowerCase().includes(q))
          ) {
            matches.push(p);
          }
        }
      } catch {
        // Ignore unreachable marketplace during broad search
      }
    }
    return matches;
  }

  private async resolvePluginInMarketplace(
    pluginName: string,
    marketplaceId: string
  ): Promise<{
    marketplace: MarketplaceConfig;
    catalog: ClaudeMarketplaceCatalog;
    entry: ClaudeMarketplacePluginEntry;
  }> {
    const mp = this.store.getMarketplace(marketplaceId);
    if (!mp) {
      throw new Error(
        `Marketplace "${marketplaceId}" is not registered. Registered: ${this.store
          .listMarketplaces()
          .map((m) => m.id)
          .join(', ')}`
      );
    }

    const { catalog } = await this.loadRawCatalog(mp, false);
    const resolvedName =
      catalog.renames && typeof catalog.renames[pluginName] === 'string'
        ? (catalog.renames[pluginName] as string)
        : pluginName;

    const entry = catalog.plugins.find((p) => p.name === resolvedName);
    if (!entry) {
      throw new Error(
        `Plugin "${pluginName}" not found in marketplace "${marketplaceId}".`
      );
    }
    return { marketplace: mp, catalog, entry };
  }

  async inspectPlugin(
    pluginName: string,
    marketplaceId: string,
    overrideName?: string,
    opts: { autoPrefixOnCollision?: boolean } = {}
  ): Promise<InspectPluginResult> {
    const { marketplace, catalog, entry } = await this.resolvePluginInMarketplace(
      pluginName,
      marketplaceId
    );
    const [fetched, agyPlugins] = await Promise.all([
      fetchPluginSource(marketplace, catalog, entry),
      this.getSafeAgyPlugins(),
    ]);

    try {
      const adapted = adaptClaudePlugin({
        sourceDir: fetched.sourceDir,
        entry,
        marketplaceId,
        existingAgyPlugins: agyPlugins,
        installedRecords: this.store.listInstalledRecords(),
        overrideName,
        autoPrefixOnCollision: opts.autoPrefixOnCollision ?? true,
      });
      try {
        return {
          plugin: entry,
          marketplaceId,
          targetName: adapted.targetName,
          report: adapted.report,
          sourceLabel: `${entry.name}@${marketplaceId}`,
        };
      } finally {
        adapted.cleanup();
      }
    } finally {
      fetched.cleanup();
    }
  }

  async installPlugin(
    pluginName: string,
    marketplaceId: string,
    opts: { targetName?: string; autoPrefixOnCollision?: boolean; dryRun?: boolean } = {}
  ): Promise<InstallPluginResult> {
    const { marketplace, catalog, entry } = await this.resolvePluginInMarketplace(
      pluginName,
      marketplaceId
    );
    const [fetched, agyPlugins] = await Promise.all([
      fetchPluginSource(marketplace, catalog, entry),
      this.getSafeAgyPlugins(),
    ]);

    try {
      const adapted = adaptClaudePlugin({
        sourceDir: fetched.sourceDir,
        entry,
        marketplaceId,
        existingAgyPlugins: agyPlugins,
        installedRecords: this.store.listInstalledRecords(),
        overrideName: opts.targetName,
        autoPrefixOnCollision: opts.autoPrefixOnCollision ?? true,
      });

      try {
        if (adapted.report.issues.some((i) => i.severity === 'error')) {
          const msg = adapted.report.issues
            .filter((i) => i.severity === 'error')
            .map((i) => i.message)
            .join('; ');
          throw new Error(msg);
        }

        const sourceLabel = `${entry.name}@${marketplaceId}`;

        if (opts.dryRun) {
          return {
            installedName: adapted.targetName,
            originalName: entry.name,
            marketplaceId,
            report: adapted.report,
            cliOutput: '[dry-run] Skipped agy plugin install.',
            dryRun: true,
            sourceLabel,
          };
        }

        const cliOutput = await this.agy.installPlugin(adapted.stagedDir);
        this.store.upsertInstalledRecord({
          installedName: adapted.targetName,
          originalName: entry.name,
          marketplaceId,
          version: entry.version,
          installedAt: new Date().toISOString(),
          source: entry.source,
          compatReport: adapted.report,
        });

        return {
          installedName: adapted.targetName,
          originalName: entry.name,
          marketplaceId,
          report: adapted.report,
          cliOutput,
          dryRun: false,
          sourceLabel,
        };
      } finally {
        adapted.cleanup();
      }
    } finally {
      fetched.cleanup();
    }
  }

  async inspectDirectPlugin(
    rawSource: string,
    opts: {
      ref?: string;
      sha?: string;
      subpath?: string;
      targetName?: string;
      autoPrefixOnCollision?: boolean;
    } = {}
  ): Promise<InspectPluginResult> {
    const spec = parseDirectPluginInput(rawSource, {
      ref: opts.ref,
      sha: opts.sha,
      subpath: opts.subpath,
    });
    const [fetched, agyPlugins] = await Promise.all([
      fetchDirectPluginSource(spec),
      this.getSafeAgyPlugins(),
    ]);

    try {
      const entry = buildDirectPluginEntry(spec, fetched.sourceDir);
      const adapted = adaptClaudePlugin({
        sourceDir: fetched.sourceDir,
        entry,
        marketplaceId: DIRECT_MARKETPLACE_ID,
        existingAgyPlugins: agyPlugins,
        installedRecords: this.store.listInstalledRecords(),
        overrideName: opts.targetName,
        autoPrefixOnCollision: opts.autoPrefixOnCollision ?? true,
      });
      try {
        const sourceLabel = formatPluginSourceLabel({
          originalName: entry.name,
          marketplaceId: DIRECT_MARKETPLACE_ID,
          source: entry.source,
        });
        return {
          plugin: entry,
          marketplaceId: DIRECT_MARKETPLACE_ID,
          targetName: adapted.targetName,
          report: adapted.report,
          sourceLabel,
        };
      } finally {
        adapted.cleanup();
      }
    } finally {
      fetched.cleanup();
    }
  }

  async installDirectPlugin(
    rawSource: string,
    opts: {
      ref?: string;
      sha?: string;
      subpath?: string;
      targetName?: string;
      autoPrefixOnCollision?: boolean;
      dryRun?: boolean;
    } = {}
  ): Promise<InstallPluginResult> {
    const spec = parseDirectPluginInput(rawSource, {
      ref: opts.ref,
      sha: opts.sha,
      subpath: opts.subpath,
    });
    const [fetched, agyPlugins] = await Promise.all([
      fetchDirectPluginSource(spec),
      this.getSafeAgyPlugins(),
    ]);

    try {
      const entry = buildDirectPluginEntry(spec, fetched.sourceDir);
      const adapted = adaptClaudePlugin({
        sourceDir: fetched.sourceDir,
        entry,
        marketplaceId: DIRECT_MARKETPLACE_ID,
        existingAgyPlugins: agyPlugins,
        installedRecords: this.store.listInstalledRecords(),
        overrideName: opts.targetName,
        autoPrefixOnCollision: opts.autoPrefixOnCollision ?? true,
      });

      try {
        if (adapted.report.issues.some((i) => i.severity === 'error')) {
          const msg = adapted.report.issues
            .filter((i) => i.severity === 'error')
            .map((i) => i.message)
            .join('; ');
          throw new Error(msg);
        }

        const sourceLabel = formatPluginSourceLabel({
          originalName: entry.name,
          marketplaceId: DIRECT_MARKETPLACE_ID,
          source: entry.source,
        });

        if (opts.dryRun) {
          return {
            installedName: adapted.targetName,
            originalName: entry.name,
            marketplaceId: DIRECT_MARKETPLACE_ID,
            report: adapted.report,
            cliOutput: '[dry-run] Skipped agy plugin install.',
            dryRun: true,
            sourceLabel,
          };
        }

        const cliOutput = await this.agy.installPlugin(adapted.stagedDir);
        this.store.upsertInstalledRecord({
          installedName: adapted.targetName,
          originalName: entry.name,
          marketplaceId: DIRECT_MARKETPLACE_ID,
          version: entry.version,
          installedAt: new Date().toISOString(),
          source: entry.source,
          compatReport: adapted.report,
        });

        return {
          installedName: adapted.targetName,
          originalName: entry.name,
          marketplaceId: DIRECT_MARKETPLACE_ID,
          report: adapted.report,
          cliOutput,
          dryRun: false,
          sourceLabel,
        };
      } finally {
        adapted.cleanup();
      }
    } finally {
      fetched.cleanup();
    }
  }

  async inspectTarget(
    target: string,
    opts: {
      marketplaceId?: string;
      ref?: string;
      sha?: string;
      subpath?: string;
      targetName?: string;
      autoPrefixOnCollision?: boolean;
    } = {}
  ): Promise<InspectPluginResult> {
    const parsed = parsePluginTargetInput(target, {
      marketplaceId: opts.marketplaceId,
      ref: opts.ref,
      sha: opts.sha,
      subpath: opts.subpath,
    });
    if (parsed.kind === 'direct') {
      return this.inspectDirectPlugin(target, opts);
    }
    return this.inspectPlugin(parsed.pluginName, parsed.marketplaceId, opts.targetName, {
      autoPrefixOnCollision: opts.autoPrefixOnCollision,
    });
  }

  async installTarget(
    target: string,
    opts: {
      marketplaceId?: string;
      ref?: string;
      sha?: string;
      subpath?: string;
      targetName?: string;
      autoPrefixOnCollision?: boolean;
      dryRun?: boolean;
    } = {}
  ): Promise<InstallPluginResult> {
    const parsed = parsePluginTargetInput(target, {
      marketplaceId: opts.marketplaceId,
      ref: opts.ref,
      sha: opts.sha,
      subpath: opts.subpath,
    });
    if (parsed.kind === 'direct') {
      return this.installDirectPlugin(target, opts);
    }
    return this.installPlugin(parsed.pluginName, parsed.marketplaceId, {
      targetName: opts.targetName,
      autoPrefixOnCollision: opts.autoPrefixOnCollision,
      dryRun: opts.dryRun,
    });
  }

  async uninstallPlugin(nameOrOrigin: string): Promise<{ installedName: string; cliOutput: string }> {
    const records = this.store.listInstalledRecords();
    const record =
      records.find((r) => r.installedName === nameOrOrigin) ||
      records.find((r) => r.originalName === nameOrOrigin);
    const target = record?.installedName || nameOrOrigin;
    const cliOutput = await this.agy.uninstallPlugin(target);
    this.store.removeInstalledRecord(target);
    return { installedName: target, cliOutput };
  }

  async enablePlugin(nameOrOrigin: string): Promise<{ installedName: string; cliOutput: string }> {
    const records = this.store.listInstalledRecords();
    const record =
      records.find((r) => r.installedName === nameOrOrigin) ||
      records.find((r) => r.originalName === nameOrOrigin);
    const target = record?.installedName || nameOrOrigin;
    const cliOutput = await this.agy.enablePlugin(target);
    return { installedName: target, cliOutput };
  }

  async disablePlugin(nameOrOrigin: string): Promise<{ installedName: string; cliOutput: string }> {
    const records = this.store.listInstalledRecords();
    const record =
      records.find((r) => r.installedName === nameOrOrigin) ||
      records.find((r) => r.originalName === nameOrOrigin);
    const target = record?.installedName || nameOrOrigin;
    const cliOutput = await this.agy.disablePlugin(target);
    return { installedName: target, cliOutput };
  }

  async listInstalled(): Promise<InstalledPluginSummary[]> {
    const [agyPlugins, records] = await Promise.all([
      this.getSafeAgyPlugins(),
      Promise.resolve(this.store.listInstalledRecords()),
    ]);
    const agyMap = new Map<string, AgyInstalledPlugin>();
    for (const p of agyPlugins) {
      agyMap.set(p.name, p);
      if (p.dir) agyMap.set(p.dir, p);
    }

    const active: InstalledPluginSummary[] = [];

    for (const rec of records) {
      const agyItem = agyMap.get(rec.installedName);
      if (!agyItem) continue;
      active.push({
        installedName: rec.installedName,
        originalName: rec.originalName,
        marketplaceId: rec.marketplaceId,
        version: rec.version || agyItem.version,
        enabled: agyItem.enabled,
        installedAt: rec.installedAt,
        compatLevel: rec.compatReport?.level,
        sourceLabel: formatPluginSourceLabel(rec),
      });
    }
    return active;
  }

  isRegisteredClaudeMarketplace(marketplaceId: string): boolean {
    if (
      marketplaceId === 'antigravity-plugins-official' ||
      marketplaceId === 'antigravity-plugins-partners'
    ) {
      return false;
    }
    return Boolean(this.store.getMarketplace(marketplaceId));
  }
}
