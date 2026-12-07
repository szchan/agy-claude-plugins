import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useApp, useHostStyles } from '@modelcontextprotocol/ext-apps/react';
import type {
  CompatReport,
  EnrichedPluginView,
  InstalledPluginSummary,
  MarketplaceConfig,
} from '../core/types';

type InstalledSummary = InstalledPluginSummary;

interface CatalogResponse {
  marketplace: MarketplaceConfig;
  fetchedAt: string;
  fromCache: boolean;
  plugins: EnrichedPluginView[];
  categories: string[];
  error?: string;
}

interface InspectResponse {
  plugin: { name: string; displayName?: string; description?: string; version?: string };
  marketplaceId: string;
  targetName: string;
  report: CompatReport;
  sourceLabel?: string;
  error?: string;
}

interface SearchPluginsResponse {
  total: number;
  plugins: EnrichedPluginView[];
  error?: string;
}

const DIRECT_MARKETPLACE_ID = 'direct';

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
  const [installAutoPrefix, setInstallAutoPrefix] = useState(true);
  const [installing, setInstalling] = useState(false);

  // Add Plugin Modal
  const [showAddPluginModal, setShowAddPluginModal] = useState(false);
  const [addPluginMode, setAddPluginMode] = useState<'marketplace' | 'direct'>('marketplace');
  const [addPluginStep, setAddPluginStep] = useState<'form' | 'preview'>('form');
  const [addPluginInput, setAddPluginInput] = useState('');
  const [addPluginMarketplaceId, setAddPluginMarketplaceId] = useState('claude-plugins-official');
  const [addPluginSource, setAddPluginSource] = useState('');
  const [addPluginRef, setAddPluginRef] = useState('');
  const [addPluginSubpath, setAddPluginSubpath] = useState('');
  const [addPluginTargetName, setAddPluginTargetName] = useState('');
  const [addPluginPreviewName, setAddPluginPreviewName] = useState('');
  const [addPluginAutoPrefix, setAddPluginAutoPrefix] = useState(true);
  const [addPluginBusy, setAddPluginBusy] = useState(false);
  const [addPluginError, setAddPluginError] = useState<string | null>(null);
  const [addPluginInspectData, setAddPluginInspectData] = useState<InspectResponse | null>(null);
  const [quickSearchLoading, setQuickSearchLoading] = useState(false);
  const [quickSearchResults, setQuickSearchResults] = useState<EnrichedPluginView[] | null>(null);
  const [quickSearchTotal, setQuickSearchTotal] = useState<number>(0);
  const [quickSearchError, setQuickSearchError] = useState<string | null>(null);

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
        item.marketplaceId.toLowerCase().includes(q) ||
        (item.sourceLabel && item.sourceLabel.toLowerCase().includes(q))
      );
    });
  }, [installed, searchQuery]);

  // Client-side instant suggestions from already-loaded catalogs for Add Plugin modal
  const localAddPluginSuggestions = useMemo(() => {
    const raw = addPluginInput.trim();
    if (!raw || addPluginMode !== 'marketplace') return [];
    const atIdx = raw.lastIndexOf('@');
    const q = (atIdx > 0 ? raw.slice(0, atIdx) : raw).trim().toLowerCase();
    const mpHint = atIdx > 0 ? raw.slice(atIdx + 1).trim().toLowerCase() : '';
    if (!q) return [];

    const installedByOrigin = new Map<string, InstalledSummary>();
    for (const item of installed) {
      installedByOrigin.set(`${item.marketplaceId}::${item.originalName}`, item);
    }

    const hits: EnrichedPluginView[] = [];
    for (const cat of Object.values(catalogs)) {
      if (mpHint && !cat.marketplace.id.toLowerCase().includes(mpHint)) continue;
      for (const p of cat.plugins) {
        if (
          p.name.toLowerCase().includes(q) ||
          (p.displayName && p.displayName.toLowerCase().includes(q)) ||
          p.description.toLowerCase().includes(q)
        ) {
          const live = installedByOrigin.get(`${p.marketplaceId}::${p.name}`);
          hits.push(
            live
              ? {
                  ...p,
                  installed: true,
                  managedByCpm: true,
                  enabled: live.enabled,
                  installedName: live.installedName,
                }
              : p
          );
          if (hits.length >= 8) return hits;
        }
      }
    }
    return hits;
  }, [addPluginInput, addPluginMode, catalogs, installed]);

  const parsedAtMarketplace = useMemo(() => {
    const raw = addPluginInput.trim();
    if (!raw.includes('@')) return null;
    const idx = raw.lastIndexOf('@');
    const namePart = raw.slice(0, idx).trim();
    const mpPart = raw.slice(idx + 1).trim();
    if (!namePart || !mpPart) return null;
    return { pluginName: namePart, marketplaceId: mpPart };
  }, [addPluginInput]);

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
    setInstallAutoPrefix(true);
    setCustomInstallName(plugin.hasCollision ? `cc-${plugin.name}` : plugin.name);
    try {
      const data = await callTool<InspectResponse>('ui_inspect_plugin', {
        pluginName: plugin.name,
        marketplaceId: plugin.marketplaceId,
        autoPrefixOnCollision: true,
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
      const trimmed = customInstallName.trim();
      const hasCustomOverride =
        Boolean(trimmed) &&
        trimmed !== inspectData?.targetName &&
        trimmed !== inspectData?.report.collision?.existingName &&
        trimmed !== inspectData?.report.collision?.suggestedName;
      const data = await callTool<{
        result: { installedName: string };
        installed: InstalledSummary[];
      }>('ui_install_plugin', {
        pluginName: installTarget.name,
        marketplaceId: installTarget.marketplaceId,
        targetName: hasCustomOverride ? trimmed : undefined,
        autoPrefixOnCollision: installAutoPrefix,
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

  const handleOpenAddPluginModal = (initialMode: 'marketplace' | 'direct' = 'marketplace') => {
    setShowAddPluginModal(true);
    setAddPluginMode(initialMode);
    setAddPluginStep('form');
    setAddPluginInput('');
    setAddPluginMarketplaceId(
      activeTab !== INSTALLED_TAB && marketplaces.some((m) => m.id === activeTab)
        ? activeTab
        : marketplaces[0]?.id || 'claude-plugins-official'
    );
    setAddPluginSource('');
    setAddPluginRef('');
    setAddPluginSubpath('');
    setAddPluginTargetName('');
    setAddPluginPreviewName('');
    setAddPluginAutoPrefix(true);
    setAddPluginBusy(false);
    setAddPluginError(null);
    setAddPluginInspectData(null);
    setQuickSearchLoading(false);
    setQuickSearchResults(null);
    setQuickSearchTotal(0);
    setQuickSearchError(null);
  };

  const handleQuickSearchPlugins = async () => {
    const raw = addPluginInput.trim();
    const atIdx = raw.lastIndexOf('@');
    const query = atIdx > 0 ? raw.slice(0, atIdx).trim() : raw;
    const mpFilter =
      atIdx > 0 && raw.slice(atIdx + 1).trim() ? raw.slice(atIdx + 1).trim() : undefined;
    setQuickSearchLoading(true);
    setQuickSearchError(null);
    try {
      const data = await callTool<SearchPluginsResponse>('ui_search_plugins', {
        query,
        marketplaceId: mpFilter,
        limit: 25,
      });
      setQuickSearchResults(data.plugins);
      setQuickSearchTotal(data.total);
    } catch (err) {
      setQuickSearchError(err instanceof Error ? err.message : String(err));
    } finally {
      setQuickSearchLoading(false);
    }
  };

  const handleSelectQuickPlugin = (plugin: EnrichedPluginView) => {
    setAddPluginInput(`${plugin.name}@${plugin.marketplaceId}`);
    setAddPluginMarketplaceId(plugin.marketplaceId);
    setQuickSearchResults(null);
    setQuickSearchError(null);
  };

  const handleInspectAddPlugin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAddPluginBusy(true);
    setAddPluginError(null);
    try {
      const targetOverride = addPluginTargetName.trim() || undefined;
      let data: InspectResponse;
      if (addPluginMode === 'marketplace') {
        const raw = addPluginInput.trim();
        if (!raw) throw new Error('Enter a plugin name or <plugin>@<marketplace>.');
        data = await callTool<InspectResponse>('ui_inspect_plugin', {
          pluginName: raw,
          marketplaceId: parsedAtMarketplace?.marketplaceId || addPluginMarketplaceId,
          targetName: targetOverride,
          autoPrefixOnCollision: addPluginAutoPrefix,
        });
      } else {
        const src = addPluginSource.trim();
        if (!src) throw new Error('Enter a GitHub repo, Git URL, or local directory.');
        data = await callTool<InspectResponse>('ui_inspect_plugin', {
          source: src,
          ref: addPluginRef.trim() || undefined,
          subpath: addPluginSubpath.trim() || undefined,
          targetName: targetOverride,
          autoPrefixOnCollision: addPluginAutoPrefix,
        });
      }
      setAddPluginInspectData(data);
      setAddPluginPreviewName(targetOverride || data.targetName);
      setAddPluginStep('preview');
    } catch (err) {
      setAddPluginError(err instanceof Error ? err.message : String(err));
    } finally {
      setAddPluginBusy(false);
    }
  };

  const handleConfirmAddPlugin = async () => {
    if (!addPluginInspectData) return;
    setAddPluginBusy(true);
    setAddPluginError(null);
    try {
      const trimmedPreview = addPluginPreviewName.trim();
      const hasCustomOverride =
        Boolean(addPluginTargetName.trim()) ||
        (Boolean(trimmedPreview) &&
          trimmedPreview !== addPluginInspectData.targetName &&
          trimmedPreview !== addPluginInspectData.report.collision?.existingName &&
          trimmedPreview !== addPluginInspectData.report.collision?.suggestedName);
      const targetOverride = hasCustomOverride ? trimmedPreview || undefined : undefined;
      const args: Record<string, unknown> =
        addPluginMode === 'marketplace'
          ? {
              pluginName: addPluginInput.trim(),
              marketplaceId: parsedAtMarketplace?.marketplaceId || addPluginMarketplaceId,
              targetName: targetOverride,
              autoPrefixOnCollision: addPluginAutoPrefix,
            }
          : {
              source: addPluginSource.trim(),
              ref: addPluginRef.trim() || undefined,
              subpath: addPluginSubpath.trim() || undefined,
              targetName: targetOverride,
              autoPrefixOnCollision: addPluginAutoPrefix,
            };

      const data = await callTool<{
        result: { installedName: string; marketplaceId: string };
        installed: InstalledSummary[];
      }>('ui_install_plugin', args);

      setInstalled(data.installed);
      showToast(`Installed "${data.result.installedName}"`);
      setShowAddPluginModal(false);
      setAddPluginInspectData(null);
      if (data.result.marketplaceId === DIRECT_MARKETPLACE_ID) {
        setActiveTab(INSTALLED_TAB);
      }
    } catch (err) {
      setAddPluginError(err instanceof Error ? err.message : String(err));
    } finally {
      setAddPluginBusy(false);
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

  const renderCompatReport = (
    data: InspectResponse,
    nameValue: string,
    onNameChange: (v: string) => void,
    autoPrefixValue: boolean,
    onAutoPrefixChange: (v: boolean) => void
  ) => (
    <>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
        <span>Compatibility:</span>
        <span className={compatBadgeClass(data.report.level)}>{data.report.level}</span>
      </div>

      <div className="components-grid">
        <div className="component-stat">
          <strong>Skills &amp; Commands</strong>
          {data.report.components.skills.length} skills,{' '}
          {data.report.components.commands.length} commands
        </div>
        <div className="component-stat">
          <strong>MCP Servers</strong>
          {data.report.components.mcpServers.length > 0
            ? data.report.components.mcpServers.join(', ')
            : 'None'}
        </div>
        <div className="component-stat">
          <strong>Subagents &amp; Rules</strong>
          {data.report.components.agents.length} agents,{' '}
          {data.report.components.rules.length} rules
        </div>
        <div className="component-stat">
          <strong>Hooks &amp; LSP</strong>
          {data.report.components.hasHooks ? 'Has hooks' : 'No hooks'}
          {data.report.components.hasLsp ? ' • Has LSP (unsupported)' : ''}
        </div>
      </div>

      {data.report.variablesNeeded && data.report.variablesNeeded.length > 0 && (
        <div className="vars-box">
          <strong>Required MCP Environment Variables</strong>
          <ul>
            {data.report.variablesNeeded.map((v, idx) => (
              <li key={`${v.server}-${v.name}-${idx}`}>
                <code>{v.name}</code> ({v.server})
              </li>
            ))}
          </ul>
        </div>
      )}

      {data.report.issues.length > 0 && (
        <ul className="issue-list">
          {data.report.issues.map((issue, idx) => (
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
          value={nameValue}
          onChange={(e) => onNameChange(e.target.value)}
        />
      </div>

      <label className="checkbox-row">
        <input
          type="checkbox"
          checked={autoPrefixValue}
          onChange={(e) => onAutoPrefixChange(e.target.checked)}
        />
        <span>Auto-prefix with &quot;cc-&quot; on name collision</span>
      </label>
    </>
  );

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
          <button className="btn" onClick={() => setShowAddModal(true)}>
            + Add Marketplace
          </button>
          <button className="btn btn-primary" onClick={() => handleOpenAddPluginModal('marketplace')}>
            + Add Plugin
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
                Switch to a marketplace tab or use + Add Plugin to install from a marketplace, Git repo, or local directory.
              </span>
              <button
                className="btn btn-primary"
                onClick={() => handleOpenAddPluginModal('marketplace')}
              >
                + Add Plugin
              </button>
            </div>
          ) : (
            <div className="plugin-grid">
              {filteredInstalled.map((item) => {
                const isBusy = busyPluginKey === item.installedName;
                const isDirect = item.marketplaceId === DIRECT_MARKETPLACE_ID;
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
                        {isDirect ? (
                          <>
                            Direct source: <code>{item.sourceLabel || item.originalName}</code>
                          </>
                        ) : (
                          <>
                            From <code>{item.originalName}@{item.marketplaceId}</code>
                          </>
                        )}
                      </p>
                      <div className="plugin-meta-row">
                        {isDirect && <span className="badge badge-info">Direct</span>}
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

      {/* Add Plugin Modal */}
      {showAddPluginModal && (
        <div
          className="modal-backdrop"
          onClick={() => !addPluginBusy && setShowAddPluginModal(false)}
        >
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            {addPluginStep === 'form' ? (
              <>
                <h2>Add Claude Plugin</h2>
                <p className="modal-sub">
                  Install a plugin from any registered marketplace or directly from a Git repo or local directory.
                </p>

                <div className="os-tabs" role="tablist" aria-label="Install Source">
                  <button
                    type="button"
                    className={`tab-btn ${addPluginMode === 'marketplace' ? 'active' : ''}`}
                    onClick={() => {
                      setAddPluginMode('marketplace');
                      setAddPluginError(null);
                    }}
                  >
                    From Marketplace
                  </button>
                  <button
                    type="button"
                    className={`tab-btn ${addPluginMode === 'direct' ? 'active' : ''}`}
                    onClick={() => {
                      setAddPluginMode('direct');
                      setAddPluginError(null);
                    }}
                  >
                    Direct Source (Git / Local)
                  </button>
                </div>

                <form onSubmit={handleInspectAddPlugin}>
                  {addPluginMode === 'marketplace' ? (
                    <>
                      <div className="form-field">
                        <label>Plugin name or &lt;plugin&gt;@&lt;marketplace&gt;</label>
                        <div className="input-with-action">
                          <input
                            className="form-input"
                            placeholder="e.g. code-review or code-review@claude-plugins-official"
                            value={addPluginInput}
                            onChange={(e) => {
                              setAddPluginInput(e.target.value);
                              setQuickSearchError(null);
                            }}
                            required
                            autoFocus
                          />
                          <button
                            type="button"
                            className="btn"
                            disabled={quickSearchLoading}
                            onClick={handleQuickSearchPlugins}
                          >
                            {quickSearchLoading ? 'Searching...' : 'Search All'}
                          </button>
                        </div>
                        <p className="form-hint">
                          Type a keyword and click Search All to find plugins across all marketplaces.
                        </p>
                      </div>

                      {quickSearchError && (
                        <div className="issue-item issue-error" style={{ marginBottom: 10 }}>
                          {quickSearchError}
                        </div>
                      )}

                      {(quickSearchResults || localAddPluginSuggestions.length > 0) && (
                        <div className="quick-results" role="listbox" aria-label="Plugin suggestions">
                          {quickSearchResults && quickSearchResults.length === 0 ? (
                            <div style={{ padding: '10px 12px', fontSize: 12, color: 'var(--text-secondary)' }}>
                              No matching plugins found across registered marketplaces.
                            </div>
                          ) : (
                            <>
                              {quickSearchResults && quickSearchTotal > quickSearchResults.length && (
                                <div
                                  style={{
                                    padding: '6px 10px',
                                    fontSize: 11,
                                    color: 'var(--text-tertiary)',
                                    borderBottom: '1px solid var(--border-secondary)',
                                  }}
                                >
                                  Showing top {quickSearchResults.length} of {quickSearchTotal} results
                                </div>
                              )}
                              {(quickSearchResults || localAddPluginSuggestions).map((p) => (
                                <button
                                  type="button"
                                  key={`${p.marketplaceId}:${p.name}`}
                                  className="quick-result-item"
                                  onClick={() => handleSelectQuickPlugin(p)}
                                >
                                  <div className="quick-result-meta">
                                    <span>
                                      <strong>{p.name}</strong>
                                      <span style={{ color: 'var(--text-tertiary)' }}>
                                        @{p.marketplaceId}
                                      </span>
                                    </span>
                                    {p.installed && (
                                      <span className="badge badge-success">Installed</span>
                                    )}
                                  </div>
                                  {p.description && (
                                    <span className="quick-result-desc">{p.description}</span>
                                  )}
                                </button>
                              ))}
                            </>
                          )}
                        </div>
                      )}

                      <div className="form-field">
                        <label>Marketplace</label>
                        <select
                          className="form-input"
                          value={parsedAtMarketplace?.marketplaceId || addPluginMarketplaceId}
                          onChange={(e) => {
                            const nextMp = e.target.value;
                            setAddPluginMarketplaceId(nextMp);
                            if (parsedAtMarketplace) {
                              setAddPluginInput(`${parsedAtMarketplace.pluginName}@${nextMp}`);
                            }
                          }}
                        >
                          {marketplaces.map((mp) => (
                            <option key={mp.id} value={mp.id}>
                              {mp.displayName} ({mp.id})
                            </option>
                          ))}
                          {parsedAtMarketplace &&
                            !marketplaces.some(
                              (mp) => mp.id === parsedAtMarketplace.marketplaceId
                            ) && (
                              <option value={parsedAtMarketplace.marketplaceId}>
                                {parsedAtMarketplace.marketplaceId}
                              </option>
                            )}
                        </select>
                        {parsedAtMarketplace && (
                          <p className="form-hint">
                            Using marketplace <code>{parsedAtMarketplace.marketplaceId}</code> from input.
                          </p>
                        )}
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="form-field">
                        <label>Source (GitHub owner/repo, GitHub URL, Git URL, or local directory)</label>
                        <input
                          className="form-input"
                          placeholder="e.g. owner/my-claude-plugin, https://github.com/org/repo, or ~/plugins/my-plugin"
                          value={addPluginSource}
                          onChange={(e) => setAddPluginSource(e.target.value)}
                          required
                          autoFocus
                        />
                      </div>

                      <div className="form-row">
                        <div className="form-field">
                          <label>Branch / Tag / Commit SHA (optional)</label>
                          <input
                            className="form-input"
                            placeholder="e.g. main or v1.2.0"
                            value={addPluginRef}
                            onChange={(e) => setAddPluginRef(e.target.value)}
                          />
                        </div>
                        <div className="form-field">
                          <label>Subdirectory Path (optional)</label>
                          <input
                            className="form-input"
                            placeholder="e.g. plugins/my-plugin"
                            value={addPluginSubpath}
                            onChange={(e) => setAddPluginSubpath(e.target.value)}
                          />
                        </div>
                      </div>
                    </>
                  )}

                  <div className="form-field">
                    <label>Custom Install Name (optional)</label>
                    <input
                      className="form-input"
                      placeholder="Leave blank to use plugin manifest name"
                      value={addPluginTargetName}
                      onChange={(e) => setAddPluginTargetName(e.target.value)}
                    />
                  </div>

                  <label className="checkbox-row">
                    <input
                      type="checkbox"
                      checked={addPluginAutoPrefix}
                      onChange={(e) => setAddPluginAutoPrefix(e.target.checked)}
                    />
                    <span>Auto-prefix with &quot;cc-&quot; if a plugin with this name already exists</span>
                  </label>

                  {addPluginError && (
                    <div className="issue-item issue-error">{addPluginError}</div>
                  )}

                  <div className="modal-footer">
                    <button
                      type="button"
                      className="btn"
                      disabled={addPluginBusy}
                      onClick={() => setShowAddPluginModal(false)}
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      className="btn btn-primary"
                      disabled={
                        addPluginBusy ||
                        (addPluginMode === 'marketplace'
                          ? !addPluginInput.trim()
                          : !addPluginSource.trim())
                      }
                    >
                      {addPluginBusy ? 'Inspecting...' : 'Inspect & Preview'}
                    </button>
                  </div>
                </form>
              </>
            ) : addPluginInspectData ? (
              <>
                <h2>
                  Install {addPluginInspectData.plugin.displayName || addPluginInspectData.plugin.name}
                </h2>
                <p className="modal-sub">
                  Source:{' '}
                  <code>
                    {addPluginInspectData.sourceLabel ||
                      `${addPluginInspectData.plugin.name}@${addPluginInspectData.marketplaceId}`}
                  </code>
                </p>

                {renderCompatReport(
                  addPluginInspectData,
                  addPluginPreviewName,
                  setAddPluginPreviewName,
                  addPluginAutoPrefix,
                  (next) => {
                    setAddPluginAutoPrefix(next);
                    const col = addPluginInspectData.report.collision;
                    if (col && !addPluginTargetName.trim()) {
                      setAddPluginPreviewName(next ? col.suggestedName : col.existingName);
                    }
                  }
                )}

                {addPluginError && (
                  <div className="issue-item issue-error">{addPluginError}</div>
                )}

                <div className="modal-footer">
                  <button
                    type="button"
                    className="btn"
                    disabled={addPluginBusy}
                    onClick={() => {
                      setAddPluginStep('form');
                      setAddPluginError(null);
                    }}
                  >
                    ← Back
                  </button>
                  <button
                    type="button"
                    className="btn"
                    disabled={addPluginBusy}
                    onClick={() => setShowAddPluginModal(false)}
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={addPluginBusy}
                    onClick={handleConfirmAddPlugin}
                  >
                    {addPluginBusy ? 'Installing...' : 'Install Plugin'}
                  </button>
                </div>
              </>
            ) : null}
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
              renderCompatReport(
                inspectData,
                customInstallName,
                setCustomInstallName,
                installAutoPrefix,
                (next) => {
                  setInstallAutoPrefix(next);
                  const col = inspectData.report.collision;
                  if (col) {
                    setCustomInstallName(next ? col.suggestedName : col.existingName);
                  }
                }
              )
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
