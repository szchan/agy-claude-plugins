import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useApp, useHostStyles } from '@modelcontextprotocol/ext-apps/react';
import type {
  CompatReport,
  EnrichedPluginView,
  MarketplaceConfig,
} from '../core/types';

interface InstalledSummary {
  installedName: string;
  originalName: string;
  marketplaceId: string;
  version?: string;
  enabled: boolean;
  installedAt: string;
  compatLevel?: CompatReport['level'];
}

interface CatalogResponse {
  marketplace: MarketplaceConfig;
  fetchedAt: string;
  fromCache: boolean;
  plugins: EnrichedPluginView[];
  categories: string[];
  error?: string;
}

interface InspectResponse {
  plugin: { name: string; description?: string; version?: string };
  marketplaceId: string;
  targetName: string;
  report: CompatReport;
  error?: string;
}

interface CliSetupResponse {
  platform?: string;
  pluginRoot: string;
  binDir?: string;
  binPath: string;
  dataDir: string;
  symlinkCmd: string;
  pathExportCmd: string;
  shellShimCmd: string;
  macLinux?: {
    pathExportCmd: string;
    symlinkCmd: string;
    zshShimCmd: string;
    bashShimCmd: string;
    fishPathCmd: string;
    fishShimCmd: string;
  };
  windows?: {
    cmdBinPath: string;
    pathAddCmd: string;
    persistPathCmd: string;
    powershellShimCmd: string;
  };
}

type CliOsTab = 'maclinux' | 'windows' | 'fish';

const INSTALLED_TAB = '__installed__';

function extractStructured<T>(result: unknown): T {
  const res = result as {
    isError?: boolean;
    structuredContent?: T & { error?: string };
    content?: Array<{ type: string; text?: string }>;
  };
  if (res?.isError) {
    const msg =
      res.structuredContent?.error ||
      res.content?.[0]?.text ||
      'Operation failed';
    throw new Error(msg);
  }
  if (res?.structuredContent) {
    return res.structuredContent;
  }
  throw new Error('Unexpected empty response from MCP server.');
}

function compatBadgeClass(level?: CompatReport['level']): string {
  switch (level) {
    case 'native':
      return 'badge badge-success';
    case 'adapted':
      return 'badge badge-info';
    case 'partial':
      return 'badge badge-warning';
    case 'unsupported':
      return 'badge badge-danger';
    default:
      return 'badge badge-neutral';
  }
}

export function App() {
  const [marketplaces, setMarketplaces] = useState<MarketplaceConfig[]>([]);
  const [installed, setInstalled] = useState<InstalledSummary[]>([]);
  const [activeTab, setActiveTab] = useState<string>('claude-plugins-official');
  const [catalogs, setCatalogs] = useState<Record<string, CatalogResponse>>({});
  const [catalogLoading, setCatalogLoading] = useState<boolean>(false);
  const [catalogError, setCatalogError] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [visibleCount, setVisibleCount] = useState<number>(60);
  const [busyPluginKey, setBusyPluginKey] = useState<string | null>(null);

  // Modals
  const [showAddModal, setShowAddModal] = useState(false);
  const [addSource, setAddSource] = useState('');
  const [addCustomId, setAddCustomId] = useState('');
  const [addBusy, setAddBusy] = useState(false);
  const [addError, setAddError] = useState<string | null>(null);

  const [installTarget, setInstallTarget] = useState<EnrichedPluginView | null>(null);
  const [inspectLoading, setInspectLoading] = useState(false);
  const [inspectData, setInspectData] = useState<InspectResponse | null>(null);
  const [inspectError, setInspectError] = useState<string | null>(null);
  const [customInstallName, setCustomInstallName] = useState('');
  const [installing, setInstalling] = useState(false);

  const [showCliModal, setShowCliModal] = useState(false);
  const [cliSetup, setCliSetup] = useState<CliSetupResponse | null>(null);
  const [cliOsTab, setCliOsTab] = useState<CliOsTab>('maclinux');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const [toast, setToast] = useState<{ text: string; isError?: boolean } | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const hydratedRef = useRef(false);

  const showToast = useCallback((text: string, isError = false) => {
    setToast({ text, isError });
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 4000);
  }, []);

  const { app, isConnected, error: connectError } = useApp({
    appInfo: { name: 'Claude Plugins', version: '0.1.0' },
    capabilities: {},
    onAppCreated: (createdApp) => {
      createdApp.ontoolresult = (result) => {
        try {
          const data = extractStructured<{
            marketplaces?: MarketplaceConfig[];
            installed?: InstalledSummary[];
            initialMarketplaceId?: string;
          }>(result);
          if (data.marketplaces) {
            hydratedRef.current = true;
            setMarketplaces(data.marketplaces);
            if (data.installed) setInstalled(data.installed);
            if (data.initialMarketplaceId) {
              setActiveTab(data.initialMarketplaceId);
            }
          }
        } catch {
          // Ignore non-initial tool results
        }
      };
    },
  });

  useHostStyles(app, app?.getHostContext());

  const callTool = useCallback(
    async <T,>(name: string, args: Record<string, unknown> = {}): Promise<T> => {
      if (!app) throw new Error('App is not connected to host.');
      const res = await app.callServerTool({ name, arguments: args });
      return extractStructured<T>(res);
    },
    [app]
  );

  const loadState = useCallback(async () => {
    const data = await callTool<{
      marketplaces: MarketplaceConfig[];
      installed: InstalledSummary[];
    }>('ui_get_state');
    setMarketplaces(data.marketplaces);
    setInstalled(data.installed);
    if (data.marketplaces.length > 0) {
      setActiveTab((prev) =>
        prev === INSTALLED_TAB || data.marketplaces.some((m) => m.id === prev)
          ? prev
          : data.marketplaces[0].id
      );
    }
  }, [callTool]);

  const loadCatalog = useCallback(
    async (marketplaceId: string, refresh = false) => {
      if (!marketplaceId || marketplaceId === INSTALLED_TAB) return;
      setCatalogLoading(true);
      setCatalogError(null);
      try {
        const data = await callTool<CatalogResponse>('ui_get_marketplace_catalog', {
          marketplaceId,
          refresh,
        });
        setCatalogs((prev) => ({ ...prev, [marketplaceId]: data }));
      } catch (err) {
        setCatalogError(err instanceof Error ? err.message : String(err));
      } finally {
        setCatalogLoading(false);
      }
    },
    [callTool]
  );

  // Initial hydration once connected
  useEffect(() => {
    if (!isConnected || !app) return;
    if (!hydratedRef.current) {
      loadState().catch((err) => showToast(String(err), true));
    }
  }, [isConnected, app, loadState, showToast]);

  // Reset pagination when tab, search, or category changes
  useEffect(() => {
    setVisibleCount(60);
  }, [activeTab, searchQuery, selectedCategory]);

  // Load catalog when activeTab changes
  useEffect(() => {
    if (!isConnected || !app || activeTab === INSTALLED_TAB) return;
    if (marketplaces.length === 0) return;
    if (!marketplaces.some((m) => m.id === activeTab)) return;
    setSelectedCategory('all');
    if (!catalogs[activeTab]) {
      loadCatalog(activeTab, false);
    } else {
      setCatalogError(null);
    }
  }, [isConnected, app, activeTab, marketplaces, catalogs, loadCatalog]);

  const activeCatalog = activeTab !== INSTALLED_TAB ? catalogs[activeTab] : undefined;
  const activeMarketplace = marketplaces.find((m) => m.id === activeTab);

  // Merge live installed status into cached catalog views
  const displayedPlugins = useMemo(() => {
    if (!activeCatalog) return [];
    const installedByOrigin = new Map<string, InstalledSummary>();
    for (const item of installed) {
      installedByOrigin.set(`${item.marketplaceId}::${item.originalName}`, item);
    }
    const q = searchQuery.trim().toLowerCase();

    return activeCatalog.plugins
      .map((p) => {
        const live = installedByOrigin.get(`${p.marketplaceId}::${p.name}`);
        if (live) {
          return {
            ...p,
            installed: true,
            managedByCpm: true,
            enabled: live.enabled,
            installedName: live.installedName,
            installedAt: live.installedAt,
          };
        }
        return {
          ...p,
          installed: false,
          managedByCpm: false,
          enabled: false,
          installedName: undefined,
        };
      })
      .filter((p) => {
        if (selectedCategory !== 'all' && p.category !== selectedCategory) {
          return false;
        }
        if (!q) return true;
        return (
          p.name.toLowerCase().includes(q) ||
          (p.displayName && p.displayName.toLowerCase().includes(q)) ||
          p.description.toLowerCase().includes(q) ||
          (p.author && p.author.toLowerCase().includes(q)) ||
          p.tags.some((t) => t.toLowerCase().includes(q))
        );
      });
  }, [activeCatalog, installed, searchQuery, selectedCategory]);

  const filteredInstalled = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return installed.filter((item) => {
      if (!q) return true;
      return (
        item.installedName.toLowerCase().includes(q) ||
        item.originalName.toLowerCase().includes(q) ||
        item.marketplaceId.toLowerCase().includes(q)
      );
    });
  }, [installed, searchQuery]);

  // Handlers
  const handleAddMarketplace = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!addSource.trim()) return;
    setAddBusy(true);
    setAddError(null);
    try {
      const data = await callTool<{
        marketplace: MarketplaceConfig;
        marketplaces: MarketplaceConfig[];
      }>('ui_add_marketplace', {
        source: addSource.trim(),
        id: addCustomId.trim() || undefined,
      });
      setMarketplaces(data.marketplaces);
      setShowAddModal(false);
      setAddSource('');
      setAddCustomId('');
      setActiveTab(data.marketplace.id);
      await loadCatalog(data.marketplace.id, false);
      showToast(`Added marketplace "${data.marketplace.displayName}"`);
    } catch (err) {
      setAddError(err instanceof Error ? err.message : String(err));
    } finally {
      setAddBusy(false);
    }
  };

  const handleRemoveMarketplace = async (mp: MarketplaceConfig, e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      const data = await callTool<{ marketplaces: MarketplaceConfig[] }>(
        'ui_remove_marketplace',
        { id: mp.id }
      );
      setMarketplaces(data.marketplaces);
      setCatalogs((prev) => {
        const next = { ...prev };
        delete next[mp.id];
        return next;
      });
      if (activeTab === mp.id) {
        setActiveTab(data.marketplaces[0]?.id || INSTALLED_TAB);
      }
      showToast(`Removed marketplace "${mp.displayName}"`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : String(err), true);
    }
  };

  const handleOpenInstallModal = async (plugin: EnrichedPluginView) => {
    setInstallTarget(plugin);
    setInspectLoading(true);
    setInspectData(null);
    setInspectError(null);
    setCustomInstallName(plugin.hasCollision ? `cc-${plugin.name}` : plugin.name);
    try {
      const data = await callTool<InspectResponse>('ui_inspect_plugin', {
        pluginName: plugin.name,
        marketplaceId: plugin.marketplaceId,
      });
      setInspectData(data);
      setCustomInstallName(data.targetName);
    } catch (err) {
      setInspectError(err instanceof Error ? err.message : String(err));
    } finally {
      setInspectLoading(false);
    }
  };

  const handleConfirmInstall = async () => {
    if (!installTarget) return;
    setInstalling(true);
    try {
      const data = await callTool<{
        result: { installedName: string };
        installed: InstalledSummary[];
      }>('ui_install_plugin', {
        pluginName: installTarget.name,
        marketplaceId: installTarget.marketplaceId,
        targetName: customInstallName.trim() || undefined,
        autoPrefixOnCollision: true,
      });
      setInstalled(data.installed);
      showToast(`Installed "${data.result.installedName}"`);
      setInstallTarget(null);
      setInspectData(null);
    } catch (err) {
      showToast(err instanceof Error ? err.message : String(err), true);
    } finally {
      setInstalling(false);
    }
  };

  const handleTogglePlugin = async (installedName: string, nextEnabled: boolean) => {
    setBusyPluginKey(installedName);
    try {
      const toolName = nextEnabled ? 'ui_enable_plugin' : 'ui_disable_plugin';
      const data = await callTool<{ installed: InstalledSummary[] }>(toolName, {
        name: installedName,
      });
      setInstalled(data.installed);
      showToast(`${nextEnabled ? 'Enabled' : 'Disabled'} "${installedName}"`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : String(err), true);
    } finally {
      setBusyPluginKey(null);
    }
  };

  const handleUninstallPlugin = async (installedName: string) => {
    setBusyPluginKey(installedName);
    try {
      const data = await callTool<{ installed: InstalledSummary[] }>(
        'ui_uninstall_plugin',
        { name: installedName }
      );
      setInstalled(data.installed);
      showToast(`Uninstalled "${installedName}"`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : String(err), true);
    } finally {
      setBusyPluginKey(null);
    }
  };

  const handleOpenCliSetup = async () => {
    setShowCliModal(true);
    if (!cliSetup) {
      try {
        const data = await callTool<CliSetupResponse>('ui_get_cli_setup');
        setCliSetup(data);
        if (data.platform === 'win32') {
          setCliOsTab('windows');
        } else {
          setCliOsTab('maclinux');
        }
      } catch (err) {
        showToast(err instanceof Error ? err.message : String(err), true);
      }
    }
  };

  const handleCopySnippet = async (key: string, value: string) => {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(value);
      } else {
        const ta = document.createElement('textarea');
        ta.value = value;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      setCopiedKey(key);
      window.setTimeout(() => {
        setCopiedKey((prev) => (prev === key ? null : prev));
      }, 1800);
    } catch {
      showToast('Could not copy automatically — please select and copy the text.', true);
    }
  };

  const handleOpenLink = (url?: string) => {
    if (!url || !app) return;
    app.openLink({ url }).catch(() => {});
  };

  if (connectError) {
    return (
      <div className="state-box">
        <strong>Failed to connect to Antigravity host</strong>
        <span>{connectError.message}</span>
      </div>
    );
  }

  if (!isConnected) {
    return (
      <div className="state-box">
        <div className="spinner" />
        <span>Connecting to Claude Plugins server...</span>
      </div>
    );
  }

  return (
    <div className="app-shell">
      {/* Header */}
      <header className="header">
        <div className="header-title-group">
          <div className="brand-icon">C</div>
          <div>
            <h1>Claude Plugins</h1>
            <p className="header-subtitle">
              Browse Claude Code official, community, and custom marketplaces in Antigravity
            </p>
          </div>
        </div>
        <div className="header-actions">
          {activeTab !== INSTALLED_TAB && (
            <button
              className="btn"
              onClick={() => loadCatalog(activeTab, true)}
              disabled={catalogLoading}
            >
              {catalogLoading ? 'Refreshing...' : 'Refresh'}
            </button>
          )}
          <button className="btn" onClick={handleOpenCliSetup}>
            CLI Setup
          </button>
          <button className="btn btn-primary" onClick={() => setShowAddModal(true)}>
            + Add Marketplace
          </button>
        </div>
      </header>

      {/* Marketplace Switcher Tabs */}
      <nav className="tabs-bar" aria-label="Marketplaces">
        {marketplaces.map((mp) => {
          const count = catalogs[mp.id]?.plugins.length;
          return (
            <button
              key={mp.id}
              className={`tab-btn ${activeTab === mp.id ? 'active' : ''}`}
              onClick={() => setActiveTab(mp.id)}
              title={`${mp.displayName} (${mp.source})`}
            >
              <span>{mp.displayName}</span>
              {typeof count === 'number' && <span className="tab-badge">{count}</span>}
              {!mp.builtin && (
                <span
                  className="tab-remove"
                  role="button"
                  title="Remove custom marketplace"
                  onClick={(e) => handleRemoveMarketplace(mp, e)}
                >
                  ×
                </span>
              )}
            </button>
          );
        })}

        <button
          className={`tab-btn ${activeTab === INSTALLED_TAB ? 'active' : ''}`}
          onClick={() => {
            setActiveTab(INSTALLED_TAB);
            loadState().catch(() => {});
          }}
        >
          <span>Installed</span>
          <span className="tab-badge">{installed.length}</span>
        </button>
      </nav>

      {/* Search & Marketplace Metadata */}
      <div className="toolbar">
        <input
          className="search-input"
          type="search"
          placeholder={
            activeTab === INSTALLED_TAB
              ? 'Filter installed Claude plugins...'
              : `Search plugins in ${activeMarketplace?.displayName || activeTab}...`
          }
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
        />
        {activeMarketplace && (
          <div className="marketplace-meta">
            <span className="marketplace-source-pill">{activeMarketplace.source}</span>
            {activeCatalog?.fetchedAt && (
              <span>
                Updated {new Date(activeCatalog.fetchedAt).toLocaleTimeString()}
              </span>
            )}
          </div>
        )}
      </div>

      {/* Category Filter Chips */}
      {activeCatalog && activeCatalog.categories.length > 0 && (
        <div className="categories-row">
          <button
            className={`chip ${selectedCategory === 'all' ? 'active' : ''}`}
            onClick={() => setSelectedCategory('all')}
          >
            All ({activeCatalog.plugins.length})
          </button>
          {activeCatalog.categories.map((cat) => (
            <button
              key={cat}
              className={`chip ${selectedCategory === cat ? 'active' : ''}`}
              onClick={() => setSelectedCategory(cat)}
            >
              {cat}
            </button>
          ))}
        </div>
      )}

      {/* Main Content */}
      <main className="content-scroll">
        {activeTab === INSTALLED_TAB ? (
          filteredInstalled.length === 0 ? (
            <div className="state-box">
              <strong>No Claude plugins installed yet</strong>
              <span>
                Switch to Claude Official or Claude Community to browse and install plugins.
              </span>
            </div>
          ) : (
            <div className="plugin-grid">
              {filteredInstalled.map((item) => {
                const isBusy = busyPluginKey === item.installedName;
                return (
                  <article key={item.installedName} className="plugin-card">
                    <div>
                      <div className="plugin-card-header">
                        <div>
                          <span className="plugin-name">{item.installedName}</span>
                          {item.version && (
                            <span className="plugin-version">v{item.version}</span>
                          )}
                        </div>
                        <span
                          className={
                            item.enabled ? 'badge badge-success' : 'badge badge-neutral'
                          }
                        >
                          {item.enabled ? 'Enabled' : 'Disabled'}
                        </span>
                      </div>
                      <p className="plugin-desc">
                        From <code>{item.originalName}@{item.marketplaceId}</code>
                      </p>
                      <div className="plugin-meta-row">
                        {item.compatLevel && (
                          <span className={compatBadgeClass(item.compatLevel)}>
                            {item.compatLevel}
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="plugin-card-footer">
                      <span className="plugin-author">
                        Installed {new Date(item.installedAt).toLocaleDateString()}
                      </span>
                      <div className="plugin-actions">
                        <label className="toggle" title={item.enabled ? 'Disable' : 'Enable'}>
                          <input
                            type="checkbox"
                            checked={item.enabled}
                            disabled={isBusy}
                            onChange={(e) =>
                              handleTogglePlugin(item.installedName, e.target.checked)
                            }
                          />
                          <span className="toggle-slider" />
                        </label>
                        <button
                          className="btn btn-sm btn-danger"
                          disabled={isBusy}
                          onClick={() => handleUninstallPlugin(item.installedName)}
                        >
                          Uninstall
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )
        ) : catalogLoading && !activeCatalog ? (
          <div className="state-box">
            <div className="spinner" />
            <span>Loading {activeMarketplace?.displayName || activeTab} catalog...</span>
          </div>
        ) : catalogError && !activeCatalog ? (
          <div className="state-box">
            <strong>Could not load marketplace catalog</strong>
            <span>{catalogError}</span>
            <button className="btn" onClick={() => loadCatalog(activeTab, true)}>
              Retry
            </button>
          </div>
        ) : displayedPlugins.length === 0 ? (
          <div className="state-box">
            <strong>No matching plugins found</strong>
            <span>Try clearing your search or selecting a different category.</span>
          </div>
        ) : (
          <>
            <div className="plugin-grid">
              {displayedPlugins.slice(0, visibleCount).map((plugin) => {
              const targetInstalledName = plugin.installedName || plugin.name;
              const isBusy = busyPluginKey === targetInstalledName;
              return (
                <article
                  key={`${plugin.marketplaceId}:${plugin.name}`}
                  className="plugin-card"
                >
                  <div>
                    <div className="plugin-card-header">
                      <div>
                        <span className="plugin-name">
                          {plugin.displayName || plugin.name}
                        </span>
                        {plugin.version && (
                          <span className="plugin-version">v{plugin.version}</span>
                        )}
                      </div>
                      {plugin.installed ? (
                        <span
                          className={
                            plugin.enabled ? 'badge badge-success' : 'badge badge-neutral'
                          }
                        >
                          {plugin.enabled ? 'Enabled' : 'Disabled'}
                        </span>
                      ) : plugin.hasCollision ? (
                        <span
                          className="badge badge-warning"
                          title="A plugin with this name already exists in Antigravity; will install as cc-prefixed"
                        >
                          Name Exists
                        </span>
                      ) : null}
                    </div>

                    <p className="plugin-desc">
                      {plugin.description || 'No description provided.'}
                    </p>

                    <div className="plugin-meta-row">
                      {plugin.category && (
                        <span className="badge badge-neutral">{plugin.category}</span>
                      )}
                      {plugin.installed &&
                        plugin.installedName &&
                        plugin.installedName !== plugin.name && (
                          <span className="badge badge-info">
                            as {plugin.installedName}
                          </span>
                        )}
                    </div>
                  </div>

                  <div className="plugin-card-footer">
                    <span className="plugin-author">
                      {plugin.author ? `by ${plugin.author}` : plugin.name}
                    </span>
                    <div className="plugin-actions">
                      {plugin.homepage && (
                        <button
                          className="btn btn-sm btn-ghost"
                          onClick={() => handleOpenLink(plugin.homepage)}
                          title="Open homepage"
                        >
                          Docs ↗
                        </button>
                      )}
                      {plugin.installed ? (
                        <>
                          <label
                            className="toggle"
                            title={plugin.enabled ? 'Disable plugin' : 'Enable plugin'}
                          >
                            <input
                              type="checkbox"
                              checked={plugin.enabled}
                              disabled={isBusy}
                              onChange={(e) =>
                                handleTogglePlugin(targetInstalledName, e.target.checked)
                              }
                            />
                            <span className="toggle-slider" />
                          </label>
                          <button
                            className="btn btn-sm btn-danger"
                            disabled={isBusy}
                            onClick={() => handleUninstallPlugin(targetInstalledName)}
                          >
                            Uninstall
                          </button>
                        </>
                      ) : (
                        <button
                          className="btn btn-sm btn-primary"
                          onClick={() => handleOpenInstallModal(plugin)}
                        >
                          Install
                        </button>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
            </div>
            {displayedPlugins.length > visibleCount && (
              <div style={{ display: 'flex', justifyContent: 'center', padding: '4px 0 24px' }}>
                <button
                  className="btn"
                  onClick={() => setVisibleCount((c) => c + 60)}
                >
                  Show more ({Math.min(visibleCount, displayedPlugins.length)} of{' '}
                  {displayedPlugins.length})
                </button>
              </div>
            )}
          </>
        )}
      </main>

      {/* Add Marketplace Modal */}
      {showAddModal && (
        <div className="modal-backdrop" onClick={() => !addBusy && setShowAddModal(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <h2>Add Claude Marketplace</h2>
            <p className="modal-sub">
              Add any repository containing <code>.claude-plugin/marketplace.json</code>.
            </p>
            <form onSubmit={handleAddMarketplace}>
              <div className="form-field">
                <label>Source (GitHub owner/repo, URL, or local directory)</label>
                <input
                  className="form-input"
                  placeholder="e.g. anthropics/skills or https://github.com/org/claude-marketplace"
                  value={addSource}
                  onChange={(e) => setAddSource(e.target.value)}
                  required
                  autoFocus
                />
              </div>
              <div className="form-field">
                <label>Custom ID (optional, defaults to marketplace.json name)</label>
                <input
                  className="form-input"
                  placeholder="e.g. my-team-plugins"
                  value={addCustomId}
                  onChange={(e) => setAddCustomId(e.target.value)}
                />
              </div>
              {addError && <div className="issue-item issue-error">{addError}</div>}
              <div className="modal-footer">
                <button
                  type="button"
                  className="btn"
                  disabled={addBusy}
                  onClick={() => setShowAddModal(false)}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={addBusy || !addSource.trim()}
                >
                  {addBusy ? 'Validating...' : 'Add Marketplace'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Install Inspection & Confirmation Modal */}
      {installTarget && (
        <div
          className="modal-backdrop"
          onClick={() => !installing && setInstallTarget(null)}
        >
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <h2>Install {installTarget.displayName || installTarget.name}</h2>
            <p className="modal-sub">
              Source: <code>{installTarget.name}@{installTarget.marketplaceId}</code>
            </p>

            {inspectLoading ? (
              <div className="state-box" style={{ padding: '24px 0' }}>
                <div className="spinner" />
                <span>Downloading & inspecting plugin compatibility...</span>
              </div>
            ) : inspectError ? (
              <div className="issue-item issue-error">{inspectError}</div>
            ) : inspectData ? (
              <>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
                  <span>Compatibility:</span>
                  <span className={compatBadgeClass(inspectData.report.level)}>
                    {inspectData.report.level}
                  </span>
                </div>

                <div className="components-grid">
                  <div className="component-stat">
                    <strong>Skills & Commands</strong>
                    {inspectData.report.components.skills.length} skills,{' '}
                    {inspectData.report.components.commands.length} commands
                  </div>
                  <div className="component-stat">
                    <strong>MCP Servers</strong>
                    {inspectData.report.components.mcpServers.length > 0
                      ? inspectData.report.components.mcpServers.join(', ')
                      : 'None'}
                  </div>
                  <div className="component-stat">
                    <strong>Subagents & Rules</strong>
                    {inspectData.report.components.agents.length} agents,{' '}
                    {inspectData.report.components.rules.length} rules
                  </div>
                  <div className="component-stat">
                    <strong>Hooks & LSP</strong>
                    {inspectData.report.components.hasHooks ? 'Has hooks' : 'No hooks'}
                    {inspectData.report.components.hasLsp ? ' • Has LSP (unsupported)' : ''}
                  </div>
                </div>

                {inspectData.report.issues.length > 0 && (
                  <ul className="issue-list">
                    {inspectData.report.issues.map((issue, idx) => (
                      <li key={idx} className={`issue-item issue-${issue.severity}`}>
                        <strong>[{issue.component}]</strong> {issue.message}
                      </li>
                    ))}
                  </ul>
                )}

                <div className="form-field">
                  <label>Antigravity Install Name</label>
                  <input
                    className="form-input"
                    value={customInstallName}
                    onChange={(e) => setCustomInstallName(e.target.value)}
                  />
                </div>
              </>
            ) : null}

            <div className="modal-footer">
              <button
                className="btn"
                disabled={installing}
                onClick={() => setInstallTarget(null)}
              >
                Cancel
              </button>
              <button
                className="btn btn-primary"
                disabled={installing || inspectLoading || Boolean(inspectError)}
                onClick={handleConfirmInstall}
              >
                {installing ? 'Installing...' : 'Install Plugin'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* CLI Setup Modal */}
      {showCliModal && (
        <div className="modal-backdrop" onClick={() => setShowCliModal(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <h2>Terminal CLI & Shell Integration</h2>
            <p className="modal-sub">
              Use standalone <code>agy-cpm</code> or enable the optional shell shim for native{' '}
              <code>agy plugin marketplace add</code> and{' '}
              <code>agy plugin install &lt;plugin&gt;@&lt;marketplace&gt;</code> commands.
            </p>
            {cliSetup ? (
              <>
                <div className="os-tabs" role="tablist" aria-label="Operating System">
                  <button
                    className={`tab-btn ${cliOsTab === 'maclinux' ? 'active' : ''}`}
                    onClick={() => setCliOsTab('maclinux')}
                  >
                    macOS / Linux (zsh / bash)
                  </button>
                  <button
                    className={`tab-btn ${cliOsTab === 'windows' ? 'active' : ''}`}
                    onClick={() => setCliOsTab('windows')}
                  >
                    Windows (PowerShell)
                  </button>
                  <button
                    className={`tab-btn ${cliOsTab === 'fish' ? 'active' : ''}`}
                    onClick={() => setCliOsTab('fish')}
                  >
                    Fish
                  </button>
                </div>

                {cliOsTab === 'maclinux' && (
                  <>
                    <div className="form-field">
                      <label>1. Add agy-cpm to PATH (add to ~/.zshrc or ~/.bashrc)</label>
                      <div className="code-block-wrap">
                        <pre className="code-block">
                          {cliSetup.macLinux?.pathExportCmd || cliSetup.pathExportCmd}
                        </pre>
                        <button
                          type="button"
                          className="copy-btn"
                          onClick={() =>
                            handleCopySnippet(
                              'mac-path',
                              cliSetup.macLinux?.pathExportCmd || cliSetup.pathExportCmd
                            )
                          }
                        >
                          {copiedKey === 'mac-path' ? 'Copied' : 'Copy'}
                        </button>
                      </div>
                    </div>
                    <div className="form-field">
                      <label>2. (Optional) Enable agy shell shim for zsh (~/.zshrc)</label>
                      <div className="code-block-wrap">
                        <pre className="code-block">
                          {cliSetup.macLinux?.zshShimCmd || cliSetup.shellShimCmd}
                        </pre>
                        <button
                          type="button"
                          className="copy-btn"
                          onClick={() =>
                            handleCopySnippet(
                              'zsh-shim',
                              cliSetup.macLinux?.zshShimCmd || cliSetup.shellShimCmd
                            )
                          }
                        >
                          {copiedKey === 'zsh-shim' ? 'Copied' : 'Copy'}
                        </button>
                      </div>
                    </div>
                    <div className="form-field">
                      <label>Or for bash (~/.bashrc)</label>
                      <div className="code-block-wrap">
                        <pre className="code-block">
                          {cliSetup.macLinux?.bashShimCmd || 'eval "$(agy-cpm shell-init bash)"'}
                        </pre>
                        <button
                          type="button"
                          className="copy-btn"
                          onClick={() =>
                            handleCopySnippet(
                              'bash-shim',
                              cliSetup.macLinux?.bashShimCmd || 'eval "$(agy-cpm shell-init bash)"'
                            )
                          }
                        >
                          {copiedKey === 'bash-shim' ? 'Copied' : 'Copy'}
                        </button>
                      </div>
                    </div>
                  </>
                )}

                {cliOsTab === 'windows' && (
                  <>
                    <div className="form-field">
                      <label>1. Add agy-cpm to your User PATH (PowerShell)</label>
                      <div className="code-block-wrap">
                        <pre className="code-block">
                          {cliSetup.windows?.persistPathCmd || ''}
                        </pre>
                        <button
                          type="button"
                          className="copy-btn"
                          onClick={() =>
                            handleCopySnippet(
                              'win-path',
                              cliSetup.windows?.persistPathCmd || ''
                            )
                          }
                        >
                          {copiedKey === 'win-path' ? 'Copied' : 'Copy'}
                        </button>
                      </div>
                    </div>
                    <div className="form-field">
                      <label>2. (Optional) Enable agy PowerShell shim (add to $PROFILE)</label>
                      <div className="code-block-wrap">
                        <pre className="code-block">
                          {cliSetup.windows?.powershellShimCmd || ''}
                        </pre>
                        <button
                          type="button"
                          className="copy-btn"
                          onClick={() =>
                            handleCopySnippet(
                              'win-shim',
                              cliSetup.windows?.powershellShimCmd || ''
                            )
                          }
                        >
                          {copiedKey === 'win-shim' ? 'Copied' : 'Copy'}
                        </button>
                      </div>
                    </div>
                  </>
                )}

                {cliOsTab === 'fish' && (
                  <>
                    <div className="form-field">
                      <label>1. Add agy-cpm to PATH (Fish)</label>
                      <div className="code-block-wrap">
                        <pre className="code-block">
                          {cliSetup.macLinux?.fishPathCmd || ''}
                        </pre>
                        <button
                          type="button"
                          className="copy-btn"
                          onClick={() =>
                            handleCopySnippet('fish-path', cliSetup.macLinux?.fishPathCmd || '')
                          }
                        >
                          {copiedKey === 'fish-path' ? 'Copied' : 'Copy'}
                        </button>
                      </div>
                    </div>
                    <div className="form-field">
                      <label>2. (Optional) Enable agy shim (~/.config/fish/config.fish)</label>
                      <div className="code-block-wrap">
                        <pre className="code-block">
                          {cliSetup.macLinux?.fishShimCmd || 'agy-cpm shell-init fish | source'}
                        </pre>
                        <button
                          type="button"
                          className="copy-btn"
                          onClick={() =>
                            handleCopySnippet(
                              'fish-shim',
                              cliSetup.macLinux?.fishShimCmd || 'agy-cpm shell-init fish | source'
                            )
                          }
                        >
                          {copiedKey === 'fish-shim' ? 'Copied' : 'Copy'}
                        </button>
                      </div>
                    </div>
                  </>
                )}

                <div className="form-field">
                  <label>Shared State Directory (verify with: agy-cpm doctor)</label>
                  <div className="code-block-wrap">
                    <pre className="code-block">{cliSetup.dataDir}</pre>
                    <button
                      type="button"
                      className="copy-btn"
                      onClick={() => handleCopySnippet('data-dir', cliSetup.dataDir)}
                    >
                      {copiedKey === 'data-dir' ? 'Copied' : 'Copy'}
                    </button>
                  </div>
                </div>
              </>
            ) : (
              <div className="state-box" style={{ padding: '20px 0' }}>
                <div className="spinner" />
              </div>
            )}
            <div className="modal-footer">
              <button className="btn btn-primary" onClick={() => setShowCliModal(false)}>
                Done
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Toast */}
      {toast && (
        <div className={`toast ${toast.isError ? 'toast-error' : ''}`}>{toast.text}</div>
      )}
    </div>
  );
}
