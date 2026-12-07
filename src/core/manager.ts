import { adaptClaudePlugin } from './adapter.js';
import { CliAgyBridge, type AgyBridge } from './agy-bridge.js';
import { fetchPluginSource } from './fetcher.js';
import {
  fetchMarketplaceCatalog,
  parseMarketplaceInput,
  slugify,
} from './marketplace.js';
import { StateStore } from './store.js';
import type {
  AgyInstalledPlugin,
  ClaudeMarketplaceCatalog,
  ClaudeMarketplacePluginEntry,
  CompatReport,
  EnrichedPluginView,
  InstalledPluginRecord,
  MarketplaceConfig,
} from './types.js';

const DEFAULT_CACHE_TTL_MS = 15 * 60 * 1000; // 15 minutes

export interface ManagerOptions {
  dataDir?: string;
  agyBridge?: AgyBridge;
  cacheTtlMs?: number;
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
}

export interface InstallPluginResult {
  installedName: string;
  originalName: string;
  marketplaceId: string;
  report: CompatReport;
  cliOutput: string;
  dryRun: boolean;
}

function formatAuthor(author?: ClaudeMarketplacePluginEntry['author']): string | undefined {
  if (!author) return undefined;
  if (typeof author === 'string') return author;
  return author.name;
}

export class ClaudePluginManager {
  readonly store: StateStore;
  readonly agy: AgyBridge;
  private readonly cacheTtlMs: number;

  constructor(options: ManagerOptions = {}) {
    this.store = new StateStore(options.dataDir);
    this.agy = options.agyBridge || new CliAgyBridge();
    this.cacheTtlMs = options.cacheTtlMs ?? DEFAULT_CACHE_TTL_MS;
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
    overrideName?: string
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
        autoPrefixOnCollision: true,
      });
      try {
        return {
          plugin: entry,
          marketplaceId,
          targetName: adapted.targetName,
          report: adapted.report,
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

        if (opts.dryRun) {
          return {
            installedName: adapted.targetName,
            originalName: entry.name,
            marketplaceId,
            report: adapted.report,
            cliOutput: '[dry-run] Skipped agy plugin install.',
            dryRun: true,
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
        };
      } finally {
        adapted.cleanup();
      }
    } finally {
      fetched.cleanup();
    }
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

  async listInstalled(): Promise<
    Array<{
      installedName: string;
      originalName: string;
      marketplaceId: string;
      version?: string;
      enabled: boolean;
      installedAt: string;
      compatLevel?: CompatReport['level'];
    }>
  > {
    const [agyPlugins, records] = await Promise.all([
      this.getSafeAgyPlugins(),
      Promise.resolve(this.store.listInstalledRecords()),
    ]);
    const agyMap = new Map<string, AgyInstalledPlugin>();
    for (const p of agyPlugins) {
      agyMap.set(p.name, p);
      if (p.dir) agyMap.set(p.dir, p);
    }

    const active: Array<{
      installedName: string;
      originalName: string;
      marketplaceId: string;
      version?: string;
      enabled: boolean;
      installedAt: string;
      compatLevel?: CompatReport['level'];
    }> = [];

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
