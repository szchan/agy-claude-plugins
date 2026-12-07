import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useApp, useHostStyles } from '@modelcontextprotocol/ext-apps/react';
import type {
  CompatIssue,
  CompatReport,
  EnrichedPluginView,
  InstalledPluginSummary,
  MarketplaceConfig,
  PluginSettings,
  SelfUpdateApplyResult,
  SelfUpdateStatus,
} from '../core/types';
import { APP_VERSION } from '../core/version';
import { useI18n } from './i18n/useI18n';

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

function extractStructured<T>(
  result: unknown,
  fallbackError = 'Operation failed',
  emptyResponseError = 'Unexpected empty response from MCP server.'
): T {
  const res = result as {
    isError?: boolean;
    structuredContent?: T & { error?: string };
    content?: Array<{ type: string; text?: string }>;
  };
  if (res?.isError) {
    const msg =
      res.structuredContent?.error ||
      res.content?.[0]?.text ||
      fallbackError;
    throw new Error(msg);
  }
  if (res?.structuredContent) {
    return res.structuredContent;
  }
  throw new Error(emptyResponseError);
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

  // Settings & Self-Update
  const [settings, setSettings] = useState<PluginSettings>({
    autoCheckUpdates: true,
    autoUpdate: true,
    updateCheckIntervalHours: 6,
  });
  const [settingsFile, setSettingsFile] = useState('');
  const [selfUpdate, setSelfUpdate] = useState<SelfUpdateStatus | null>(null);
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [applyingUpdate, setApplyingUpdate] = useState(false);
  const [savingSettings, setSavingSettings] = useState(false);
  const [updateBannerDismissed, setUpdateBannerDismissed] = useState(false);

  const [toast, setToast] = useState<{ text: string; isError?: boolean } | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const hydratedRef = useRef(false);
  const autoUpdateRanRef = useRef(false);

  const showToast = useCallback((text: string, isError = false) => {
    setToast({ text, isError });
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 4000);
  }, []);

  const { app, isConnected, error: connectError } = useApp({
    appInfo: { name: 'Claude Plugins', version: APP_VERSION },
    capabilities: {},
    onAppCreated: (createdApp) => {
      createdApp.ontoolresult = (result) => {
        try {
          const data = extractStructured<{
            marketplaces?: MarketplaceConfig[];
            installed?: InstalledSummary[];
            initialMarketplaceId?: string;
            settings?: PluginSettings;
            settingsFile?: string;
            selfUpdate?: SelfUpdateStatus;
          }>(result);
          if (data.marketplaces) {
            hydratedRef.current = true;
            setMarketplaces(data.marketplaces);
            if (data.installed) setInstalled(data.installed);
            if (data.settings) setSettings(data.settings);
            if (data.settingsFile) setSettingsFile(data.settingsFile);
            if (data.selfUpdate) setSelfUpdate(data.selfUpdate);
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
  const { locale, t, tRich } = useI18n(app);

  const getMarketplaceLabel = useCallback(
    (mp: MarketplaceConfig): string => {
      if (mp.builtin && mp.id === 'claude-plugins-official' && mp.displayName === 'Claude Official') {
        return t('marketplace.builtin.official');
      }
      if (
        mp.builtin &&
        mp.id === 'claude-plugins-community' &&
        mp.displayName === 'Claude Community'
      ) {
        return t('marketplace.builtin.community');
      }
      return mp.displayName;
    },
    [t]
  );

  const compatLevelLabel = useCallback(
    (level: CompatReport['level']): string => {
      switch (level) {
        case 'native':
          return t('compat.level.native');
        case 'adapted':
          return t('compat.level.adapted');
        case 'partial':
          return t('compat.level.partial');
        case 'unsupported':
          return t('compat.level.unsupported');
      }
    },
    [t]
  );

  const compatComponentLabel = useCallback(
    (component: CompatIssue['component']): string => {
      switch (component) {
        case 'manifest':
          return t('compat.component.manifest');
        case 'skills':
          return t('compat.component.skills');
        case 'commands':
          return t('compat.component.commands');
        case 'agents':
          return t('compat.component.agents');
        case 'mcp':
          return t('compat.component.mcp');
        case 'hooks':
          return t('compat.component.hooks');
        case 'lsp':
          return t('compat.component.lsp');
        case 'collision':
          return t('compat.component.collision');
      }
    },
    [t]
  );

  const callTool = useCallback(
    async <T,>(name: string, args: Record<string, unknown> = {}): Promise<T> => {
      if (!app) throw new Error(t('app.notConnected'));
      const res = await app.callServerTool({ name, arguments: args });
      return extractStructured<T>(res, t('error.operationFailed'), t('error.emptyResponse'));
    },
    [app, t]
  );

  const loadState = useCallback(async () => {
    const data = await callTool<{
      marketplaces: MarketplaceConfig[];
      installed: InstalledSummary[];
      settings?: PluginSettings;
      settingsFile?: string;
      selfUpdate?: SelfUpdateStatus;
    }>('ui_get_state');
    setMarketplaces(data.marketplaces);
    setInstalled(data.installed);
    if (data.settings) setSettings(data.settings);
    if (data.settingsFile) setSettingsFile(data.settingsFile);
    if (data.selfUpdate) setSelfUpdate(data.selfUpdate);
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

  // Run interval-gated auto-check / auto-update cycle once on UI open
  useEffect(() => {
    if (!isConnected || !app || autoUpdateRanRef.current) return;
    autoUpdateRanRef.current = true;
    callTool<{ status: SelfUpdateStatus; settings: PluginSettings }>('ui_check_self_update', {
      autoApply: true,
    })
      .then((res) => {
        setSelfUpdate(res.status);
        if (res.settings) setSettings(res.settings);
        if (res.status.autoUpdated) {
          setUpdateBannerDismissed(false);
          showToast(
            t('toast.selfUpdated', {
              version: res.status.installedPendingVersion || res.status.latestVersion || '',
            })
          );
        }
      })
      .catch(() => {
        // Background check errors stay silent on open; visible when user checks manually
      });
  }, [isConnected, app, callTool, showToast, t]);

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
      showToast(t('toast.marketplaceAdded', { name: getMarketplaceLabel(data.marketplace) }));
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
      showToast(t('toast.marketplaceRemoved', { name: getMarketplaceLabel(mp) }));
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
      showToast(t('toast.pluginInstalled', { name: data.result.installedName }));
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
        if (!raw) throw new Error(t('addPlugin.validationMarketplaceRequired'));
        data = await callTool<InspectResponse>('ui_inspect_plugin', {
          pluginName: raw,
          marketplaceId: parsedAtMarketplace?.marketplaceId || addPluginMarketplaceId,
          targetName: targetOverride,
          autoPrefixOnCollision: addPluginAutoPrefix,
        });
      } else {
        const src = addPluginSource.trim();
        if (!src) throw new Error(t('addPlugin.validationDirectRequired'));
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
      showToast(t('toast.pluginInstalled', { name: data.result.installedName }));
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
      showToast(
        t(nextEnabled ? 'toast.pluginEnabled' : 'toast.pluginDisabled', { name: installedName })
      );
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
      showToast(t('toast.pluginUninstalled', { name: installedName }));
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
      showToast(t('toast.copyFailed'), true);
    }
  };

  const handleOpenLink = (url?: string) => {
    if (!url || !app) return;
    app.openLink({ url }).catch(() => {});
  };

  const handleOpenSettings = async () => {
    setShowSettingsModal(true);
    try {
      const data = await callTool<{
        settings: PluginSettings;
        settingsFile: string;
        selfUpdate: SelfUpdateStatus;
      }>('ui_get_settings');
      setSettings(data.settings);
      setSettingsFile(data.settingsFile);
      setSelfUpdate(data.selfUpdate);
    } catch {
      // Keep cached UI state if refresh fails
    }
  };

  const handleUpdateSettings = async (patch: Partial<PluginSettings>) => {
    setSavingSettings(true);
    try {
      const data = await callTool<{
        settings: PluginSettings;
        settingsFile: string;
        selfUpdate: SelfUpdateStatus;
      }>('ui_update_settings', patch as Record<string, unknown>);
      setSettings(data.settings);
      setSettingsFile(data.settingsFile);
      setSelfUpdate(data.selfUpdate);
      showToast(t('toast.settingsSaved'));
    } catch (err) {
      showToast(err instanceof Error ? err.message : String(err), true);
    } finally {
      setSavingSettings(false);
    }
  };

  const handleManualCheckUpdate = async () => {
    setCheckingUpdate(true);
    try {
      const data = await callTool<{ status: SelfUpdateStatus; settings: PluginSettings }>(
        'ui_check_self_update',
        { force: true }
      );
      setSelfUpdate(data.status);
      if (data.settings) setSettings(data.settings);
      if (data.status.state === 'error') {
        showToast(data.status.error || t('error.operationFailed'), true);
      } else if (data.status.updateAvailable && data.status.latestVersion) {
        setUpdateBannerDismissed(false);
        showToast(t('toast.selfUpdateFound', { version: data.status.latestVersion }));
      } else if (data.status.restartRequired && data.status.installedPendingVersion) {
        setUpdateBannerDismissed(false);
        showToast(t('toast.selfUpdated', { version: data.status.installedPendingVersion }));
      } else {
        showToast(t('toast.selfUpdateUpToDate', { version: data.status.currentVersion }));
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : String(err), true);
    } finally {
      setCheckingUpdate(false);
    }
  };

  const handleApplySelfUpdate = async () => {
    setApplyingUpdate(true);
    try {
      const data = await callTool<{
        result: SelfUpdateApplyResult;
        status: SelfUpdateStatus;
        settings: PluginSettings;
      }>('ui_apply_self_update', {});
      setSelfUpdate(data.status);
      if (data.settings) setSettings(data.settings);
      setUpdateBannerDismissed(false);
      if (data.result.updated) {
        showToast(t('toast.selfUpdated', { version: data.result.newVersion }));
      } else {
        showToast(t('toast.selfUpdateUpToDate', { version: data.result.newVersion }));
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : String(err), true);
    } finally {
      setApplyingUpdate(false);
    }
  };

  const selfUpdateBadgeClass = (state?: SelfUpdateStatus['state']): string => {
    switch (state) {
      case 'up_to_date':
      case 'updated_pending_restart':
        return 'badge badge-success';
      case 'update_available':
        return 'badge badge-info';
      case 'error':
        return 'badge badge-danger';
      default:
        return 'badge badge-neutral';
    }
  };

  const selfUpdateBadgeLabel = (status: SelfUpdateStatus | null): string => {
    if (!status) return t('settings.status.idle');
    switch (status.state) {
      case 'up_to_date':
        return t('settings.status.up_to_date');
      case 'update_available':
        return t('settings.status.update_available', { version: status.latestVersion || '' });
      case 'updated_pending_restart':
        return t('settings.status.updated_pending_restart', {
          version: status.installedPendingVersion || status.latestVersion || '',
        });
      case 'error':
        return t('settings.status.error');
      default:
        return t('settings.status.idle');
    }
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
        <span>{t('compat.label')}</span>
        <span className={compatBadgeClass(data.report.level)}>
          {compatLevelLabel(data.report.level)}
        </span>
      </div>

      <div className="components-grid">
        <div className="component-stat">
          <strong>{t('compat.skillsCommandsTitle')}</strong>
          {t('compat.skillsCommandsValue', {
            skills: data.report.components.skills.length,
            commands: data.report.components.commands.length,
          })}
        </div>
        <div className="component-stat">
          <strong>{t('compat.mcpServersTitle')}</strong>
          {data.report.components.mcpServers.length > 0
            ? data.report.components.mcpServers.join(', ')
            : t('compat.none')}
        </div>
        <div className="component-stat">
          <strong>{t('compat.subagentsRulesTitle')}</strong>
          {t('compat.subagentsRulesValue', {
            agents: data.report.components.agents.length,
            rules: data.report.components.rules.length,
          })}
        </div>
        <div className="component-stat">
          <strong>{t('compat.hooksLspTitle')}</strong>
          {data.report.components.hasHooks ? t('compat.hasHooks') : t('compat.noHooks')}
          {data.report.components.hasLsp ? t('compat.hasLspUnsupported') : ''}
        </div>
      </div>

      {data.report.variablesNeeded && data.report.variablesNeeded.length > 0 && (
        <div className="vars-box">
          <strong>{t('compat.requiredEnvVars')}</strong>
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
              <strong>[{compatComponentLabel(issue.component)}]</strong> {issue.message}
            </li>
          ))}
        </ul>
      )}

      <div className="form-field">
        <label>{t('compat.installNameLabel')}</label>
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
        <span>{t('compat.autoPrefixLabel')}</span>
      </label>
    </>
  );

  if (connectError) {
    return (
      <div className="state-box">
        <strong>{t('app.connectFailed')}</strong>
        <span>{connectError.message}</span>
      </div>
    );
  }

  if (!isConnected) {
    return (
      <div className="state-box">
        <div className="spinner" />
        <span>{t('app.connecting')}</span>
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
            <h1>{t('app.title')}</h1>
            <p className="header-subtitle">{t('app.subtitle')}</p>
          </div>
        </div>
        <div className="header-actions">
          {activeTab !== INSTALLED_TAB && (
            <button
              className="btn"
              onClick={() => loadCatalog(activeTab, true)}
              disabled={catalogLoading}
            >
              {catalogLoading ? t('action.refreshing') : t('action.refresh')}
            </button>
          )}
          <button className="btn" onClick={handleOpenCliSetup}>
            {t('action.cliSetup')}
          </button>
          <button className="btn" onClick={() => setShowAddModal(true)}>
            {t('action.addMarketplace')}
          </button>
          <button className="btn btn-primary" onClick={() => handleOpenAddPluginModal('marketplace')}>
            {t('action.addPlugin')}
          </button>
          <button
            className="btn settings-btn"
            onClick={handleOpenSettings}
            title={t('action.settings')}
          >
            <svg
              width="14"
              height="14"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <circle cx="12" cy="12" r="3" />
              <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
            </svg>
            <span>{t('action.settings')}</span>
            {(selfUpdate?.restartRequired || selfUpdate?.updateAvailable) && (
              <span
                className={`settings-dot ${
                  selfUpdate.restartRequired ? 'settings-dot-restart' : 'settings-dot-update'
                }`}
              />
            )}
          </button>
        </div>
      </header>

      {/* Lightweight Self-Update Banner */}
      {!updateBannerDismissed &&
        selfUpdate &&
        (selfUpdate.restartRequired || selfUpdate.updateAvailable) && (
          <div
            className={`update-banner ${
              selfUpdate.restartRequired ? 'update-banner-success' : 'update-banner-info'
            }`}
            role="status"
          >
            <span className="update-banner-text">
              {selfUpdate.restartRequired
                ? t('updateBanner.pendingRestart', {
                    version: selfUpdate.installedPendingVersion || selfUpdate.latestVersion || '',
                  })
                : t('updateBanner.available', {
                    latest: selfUpdate.latestVersion || '',
                    current: selfUpdate.currentVersion,
                  })}
            </span>
            <div className="update-banner-actions">
              {selfUpdate.updateAvailable && !selfUpdate.restartRequired && (
                <button
                  className="btn btn-primary btn-sm"
                  onClick={handleApplySelfUpdate}
                  disabled={applyingUpdate}
                >
                  {applyingUpdate ? t('action.updating') : t('action.updateNow')}
                </button>
              )}
              <button className="btn btn-sm" onClick={handleOpenSettings}>
                {selfUpdate.restartRequired ? t('action.settings') : t('action.details')}
              </button>
              <button
                className="btn btn-ghost btn-sm"
                onClick={() => setUpdateBannerDismissed(true)}
                title={t('action.dismiss')}
                aria-label={t('action.dismiss')}
              >
                ×
              </button>
            </div>
          </div>
        )}

      {/* Marketplace Switcher Tabs */}
      <nav className="tabs-bar" aria-label={t('tabs.ariaLabel')}>
        {marketplaces.map((mp) => {
          const count = catalogs[mp.id]?.plugins.length;
          const label = getMarketplaceLabel(mp);
          return (
            <button
              key={mp.id}
              className={`tab-btn ${activeTab === mp.id ? 'active' : ''}`}
              onClick={() => setActiveTab(mp.id)}
              title={`${label} (${mp.source})`}
            >
              <span>{label}</span>
              {typeof count === 'number' && <span className="tab-badge">{count}</span>}
              {!mp.builtin && (
                <span
                  className="tab-remove"
                  role="button"
                  title={t('tabs.removeMarketplaceTitle')}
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
          <span>{t('tabs.installed')}</span>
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
              ? t('toolbar.filterInstalledPlaceholder')
              : t('toolbar.searchPluginsPlaceholder', {
                  name: activeMarketplace ? getMarketplaceLabel(activeMarketplace) : activeTab,
                })
          }
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
        />
        {activeMarketplace && (
          <div className="marketplace-meta">
            <span className="marketplace-source-pill">{activeMarketplace.source}</span>
            {activeCatalog?.fetchedAt && (
              <span>
                {t('toolbar.updatedAt', {
                  time: new Date(activeCatalog.fetchedAt).toLocaleTimeString(locale),
                })}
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
            {t('category.all', { count: activeCatalog.plugins.length })}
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
              <strong>{t('empty.installedTitle')}</strong>
              <span>{t('empty.installedDesc')}</span>
              <button
                className="btn btn-primary"
                onClick={() => handleOpenAddPluginModal('marketplace')}
              >
                {t('action.addPlugin')}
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
                          {item.enabled ? t('status.enabled') : t('status.disabled')}
                        </span>
                      </div>
                      <p className="plugin-desc">
                        {isDirect
                          ? tRich('plugin.directSource', {
                              source: <code>{item.sourceLabel || item.originalName}</code>,
                            })
                          : tRich('plugin.fromMarketplace', {
                              source: (
                                <code>{`${item.originalName}@${item.marketplaceId}`}</code>
                              ),
                            })}
                      </p>
                      <div className="plugin-meta-row">
                        {isDirect && <span className="badge badge-info">{t('status.direct')}</span>}
                        {item.compatLevel && (
                          <span className={compatBadgeClass(item.compatLevel)}>
                            {compatLevelLabel(item.compatLevel)}
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="plugin-card-footer">
                      <span className="plugin-author">
                        {t('plugin.installedDate', {
                          date: new Date(item.installedAt).toLocaleDateString(locale),
                        })}
                      </span>
                      <div className="plugin-actions">
                        <label
                          className="toggle"
                          title={item.enabled ? t('action.disable') : t('action.enable')}
                        >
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
                          {t('action.uninstall')}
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
            <span>
              {t('catalog.loading', {
                name: activeMarketplace ? getMarketplaceLabel(activeMarketplace) : activeTab,
              })}
            </span>
          </div>
        ) : catalogError && !activeCatalog ? (
          <div className="state-box">
            <strong>{t('catalog.loadErrorTitle')}</strong>
            <span>{catalogError}</span>
            <button className="btn" onClick={() => loadCatalog(activeTab, true)}>
              {t('action.retry')}
            </button>
          </div>
        ) : displayedPlugins.length === 0 ? (
          <div className="state-box">
            <strong>{t('empty.noMatchesTitle')}</strong>
            <span>{t('empty.noMatchesDesc')}</span>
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
                          {plugin.enabled ? t('status.enabled') : t('status.disabled')}
                        </span>
                      ) : plugin.hasCollision ? (
                        <span
                          className="badge badge-warning"
                          title={t('status.nameExistsTitle')}
                        >
                          {t('status.nameExists')}
                        </span>
                      ) : null}
                    </div>

                    <p className="plugin-desc">
                      {plugin.description || t('plugin.noDescription')}
                    </p>

                    <div className="plugin-meta-row">
                      {plugin.category && (
                        <span className="badge badge-neutral">{plugin.category}</span>
                      )}
                      {plugin.installed &&
                        plugin.installedName &&
                        plugin.installedName !== plugin.name && (
                          <span className="badge badge-info">
                            {t('plugin.installedAs', { name: plugin.installedName })}
                          </span>
                        )}
                    </div>
                  </div>

                  <div className="plugin-card-footer">
                    <span className="plugin-author">
                      {plugin.author ? t('plugin.byAuthor', { author: plugin.author }) : plugin.name}
                    </span>
                    <div className="plugin-actions">
                      {plugin.homepage && (
                        <button
                          className="btn btn-sm btn-ghost"
                          onClick={() => handleOpenLink(plugin.homepage)}
                          title={t('action.openHomepage')}
                        >
                          {t('action.docs')}
                        </button>
                      )}
                      {plugin.installed ? (
                        <>
                          <label
                            className="toggle"
                            title={
                              plugin.enabled
                                ? t('action.disablePlugin')
                                : t('action.enablePlugin')
                            }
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
                            {t('action.uninstall')}
                          </button>
                        </>
                      ) : (
                        <button
                          className="btn btn-sm btn-primary"
                          onClick={() => handleOpenInstallModal(plugin)}
                        >
                          {t('action.install')}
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
                  {t('action.showMore', {
                    shown: Math.min(visibleCount, displayedPlugins.length),
                    total: displayedPlugins.length,
                  })}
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
            <h2>{t('addMarketplace.title')}</h2>
            <p className="modal-sub">{tRich('addMarketplace.subtitle')}</p>
            <form onSubmit={handleAddMarketplace}>
              <div className="form-field">
                <label>{t('addMarketplace.sourceLabel')}</label>
                <input
                  className="form-input"
                  placeholder={t('addMarketplace.sourcePlaceholder')}
                  value={addSource}
                  onChange={(e) => setAddSource(e.target.value)}
                  required
                  autoFocus
                />
              </div>
              <div className="form-field">
                <label>{t('addMarketplace.customIdLabel')}</label>
                <input
                  className="form-input"
                  placeholder={t('addMarketplace.customIdPlaceholder')}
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
                  {t('action.cancel')}
                </button>
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={addBusy || !addSource.trim()}
                >
                  {addBusy ? t('addMarketplace.submitting') : t('addMarketplace.submit')}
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
                <h2>{t('addPlugin.title')}</h2>
                <p className="modal-sub">{t('addPlugin.subtitle')}</p>

                <div className="os-tabs" role="tablist" aria-label={t('addPlugin.sourceTabsAriaLabel')}>
                  <button
                    type="button"
                    className={`tab-btn ${addPluginMode === 'marketplace' ? 'active' : ''}`}
                    onClick={() => {
                      setAddPluginMode('marketplace');
                      setAddPluginError(null);
                    }}
                  >
                    {t('addPlugin.tabMarketplace')}
                  </button>
                  <button
                    type="button"
                    className={`tab-btn ${addPluginMode === 'direct' ? 'active' : ''}`}
                    onClick={() => {
                      setAddPluginMode('direct');
                      setAddPluginError(null);
                    }}
                  >
                    {t('addPlugin.tabDirect')}
                  </button>
                </div>

                <form onSubmit={handleInspectAddPlugin}>
                  {addPluginMode === 'marketplace' ? (
                    <>
                      <div className="form-field">
                        <label>{t('addPlugin.nameInputLabel')}</label>
                        <div className="input-with-action">
                          <input
                            className="form-input"
                            placeholder={t('addPlugin.nameInputPlaceholder')}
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
                            {quickSearchLoading ? t('addPlugin.searching') : t('addPlugin.searchAll')}
                          </button>
                        </div>
                        <p className="form-hint">{t('addPlugin.searchHint')}</p>
                      </div>

                      {quickSearchError && (
                        <div className="issue-item issue-error" style={{ marginBottom: 10 }}>
                          {quickSearchError}
                        </div>
                      )}

                      {(quickSearchResults || localAddPluginSuggestions.length > 0) && (
                        <div
                          className="quick-results"
                          role="listbox"
                          aria-label={t('addPlugin.suggestionsAriaLabel')}
                        >
                          {quickSearchResults && quickSearchResults.length === 0 ? (
                            <div style={{ padding: '10px 12px', fontSize: 12, color: 'var(--text-secondary)' }}>
                              {t('addPlugin.noSearchResults')}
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
                                  {t('addPlugin.showingTopResults', {
                                    shown: quickSearchResults.length,
                                    total: quickSearchTotal,
                                  })}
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
                                      <span className="badge badge-success">
                                        {t('status.installed')}
                                      </span>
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
                        <label>{t('addPlugin.marketplaceLabel')}</label>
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
                              {getMarketplaceLabel(mp)} ({mp.id})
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
                            {tRich('addPlugin.usingMarketplaceHint', {
                              id: <code>{parsedAtMarketplace.marketplaceId}</code>,
                            })}
                          </p>
                        )}
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="form-field">
                        <label>{t('addPlugin.directSourceLabel')}</label>
                        <input
                          className="form-input"
                          placeholder={t('addPlugin.directSourcePlaceholder')}
                          value={addPluginSource}
                          onChange={(e) => setAddPluginSource(e.target.value)}
                          required
                          autoFocus
                        />
                      </div>

                      <div className="form-row">
                        <div className="form-field">
                          <label>{t('addPlugin.refLabel')}</label>
                          <input
                            className="form-input"
                            placeholder={t('addPlugin.refPlaceholder')}
                            value={addPluginRef}
                            onChange={(e) => setAddPluginRef(e.target.value)}
                          />
                        </div>
                        <div className="form-field">
                          <label>{t('addPlugin.subpathLabel')}</label>
                          <input
                            className="form-input"
                            placeholder={t('addPlugin.subpathPlaceholder')}
                            value={addPluginSubpath}
                            onChange={(e) => setAddPluginSubpath(e.target.value)}
                          />
                        </div>
                      </div>
                    </>
                  )}

                  <div className="form-field">
                    <label>{t('addPlugin.customNameLabel')}</label>
                    <input
                      className="form-input"
                      placeholder={t('addPlugin.customNamePlaceholder')}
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
                    <span>{t('addPlugin.autoPrefixLabel')}</span>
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
                      {t('action.cancel')}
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
                      {addPluginBusy ? t('addPlugin.inspecting') : t('addPlugin.inspectAndPreview')}
                    </button>
                  </div>
                </form>
              </>
            ) : addPluginInspectData ? (
              <>
                <h2>
                  {t('install.title', {
                    name: addPluginInspectData.plugin.displayName || addPluginInspectData.plugin.name,
                  })}
                </h2>
                <p className="modal-sub">
                  {tRich('install.sourceLabel', {
                    source: (
                      <code>
                        {addPluginInspectData.sourceLabel ||
                          `${addPluginInspectData.plugin.name}@${addPluginInspectData.marketplaceId}`}
                      </code>
                    ),
                  })}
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
                    {t('action.back')}
                  </button>
                  <button
                    type="button"
                    className="btn"
                    disabled={addPluginBusy}
                    onClick={() => setShowAddPluginModal(false)}
                  >
                    {t('action.cancel')}
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={addPluginBusy}
                    onClick={handleConfirmAddPlugin}
                  >
                    {addPluginBusy ? t('action.installing') : t('action.installPlugin')}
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
            <h2>
              {t('install.title', { name: installTarget.displayName || installTarget.name })}
            </h2>
            <p className="modal-sub">
              {tRich('install.sourceLabel', {
                source: <code>{`${installTarget.name}@${installTarget.marketplaceId}`}</code>,
              })}
            </p>

            {inspectLoading ? (
              <div className="state-box" style={{ padding: '24px 0' }}>
                <div className="spinner" />
                <span>{t('install.loading')}</span>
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
                {t('action.cancel')}
              </button>
              <button
                className="btn btn-primary"
                disabled={installing || inspectLoading || Boolean(inspectError)}
                onClick={handleConfirmInstall}
              >
                {installing ? t('action.installing') : t('action.installPlugin')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* CLI Setup Modal */}
      {showCliModal && (
        <div className="modal-backdrop" onClick={() => setShowCliModal(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <h2>{t('cliSetup.title')}</h2>
            <p className="modal-sub">{tRich('cliSetup.subtitle')}</p>
            {cliSetup ? (
              <>
                <div className="os-tabs" role="tablist" aria-label={t('cliSetup.osTabsAriaLabel')}>
                  <button
                    className={`tab-btn ${cliOsTab === 'maclinux' ? 'active' : ''}`}
                    onClick={() => setCliOsTab('maclinux')}
                  >
                    {t('cliSetup.tabMacLinux')}
                  </button>
                  <button
                    className={`tab-btn ${cliOsTab === 'windows' ? 'active' : ''}`}
                    onClick={() => setCliOsTab('windows')}
                  >
                    {t('cliSetup.tabWindows')}
                  </button>
                  <button
                    className={`tab-btn ${cliOsTab === 'fish' ? 'active' : ''}`}
                    onClick={() => setCliOsTab('fish')}
                  >
                    {t('cliSetup.tabFish')}
                  </button>
                </div>

                {cliOsTab === 'maclinux' && (
                  <>
                    <div className="form-field">
                      <label>{t('cliSetup.macPathLabel')}</label>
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
                          {copiedKey === 'mac-path' ? t('action.copied') : t('action.copy')}
                        </button>
                      </div>
                    </div>
                    <div className="form-field">
                      <label>{t('cliSetup.macZshShimLabel')}</label>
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
                          {copiedKey === 'zsh-shim' ? t('action.copied') : t('action.copy')}
                        </button>
                      </div>
                    </div>
                    <div className="form-field">
                      <label>{t('cliSetup.macBashShimLabel')}</label>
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
                          {copiedKey === 'bash-shim' ? t('action.copied') : t('action.copy')}
                        </button>
                      </div>
                    </div>
                  </>
                )}

                {cliOsTab === 'windows' && (
                  <>
                    <div className="form-field">
                      <label>{t('cliSetup.winPathLabel')}</label>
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
                          {copiedKey === 'win-path' ? t('action.copied') : t('action.copy')}
                        </button>
                      </div>
                    </div>
                    <div className="form-field">
                      <label>{t('cliSetup.winShimLabel')}</label>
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
                          {copiedKey === 'win-shim' ? t('action.copied') : t('action.copy')}
                        </button>
                      </div>
                    </div>
                  </>
                )}

                {cliOsTab === 'fish' && (
                  <>
                    <div className="form-field">
                      <label>{t('cliSetup.fishPathLabel')}</label>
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
                          {copiedKey === 'fish-path' ? t('action.copied') : t('action.copy')}
                        </button>
                      </div>
                    </div>
                    <div className="form-field">
                      <label>{t('cliSetup.fishShimLabel')}</label>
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
                          {copiedKey === 'fish-shim' ? t('action.copied') : t('action.copy')}
                        </button>
                      </div>
                    </div>
                  </>
                )}

                <div className="form-field">
                  <label>{t('cliSetup.dataDirLabel')}</label>
                  <div className="code-block-wrap">
                    <pre className="code-block">{cliSetup.dataDir}</pre>
                    <button
                      type="button"
                      className="copy-btn"
                      onClick={() => handleCopySnippet('data-dir', cliSetup.dataDir)}
                    >
                      {copiedKey === 'data-dir' ? t('action.copied') : t('action.copy')}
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
                {t('action.done')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Settings Modal */}
      {showSettingsModal && (
        <div className="modal-backdrop" onClick={() => setShowSettingsModal(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <h2>{t('settings.title')}</h2>
            <p className="modal-sub">{t('settings.subtitle')}</p>

            {/* Version & Self-Update */}
            <div className="settings-section">
              <h3 className="settings-section-title">{t('settings.updatesHeading')}</h3>
              <div className="settings-card">
                <div className="settings-card-header">
                  <div className="settings-version-row">
                    <span>{t('settings.currentVersionLabel', { version: APP_VERSION })}</span>
                    <span className={selfUpdateBadgeClass(selfUpdate?.state)}>
                      {selfUpdateBadgeLabel(selfUpdate)}
                    </span>
                  </div>
                </div>
                <p className="settings-meta">
                  {t('settings.lastChecked', {
                    time: selfUpdate?.checkedAt
                      ? new Date(selfUpdate.checkedAt).toLocaleString(locale)
                      : t('settings.neverChecked'),
                  })}
                </p>
                <p className="settings-security-note">{t('settings.slsaVerifiedNote')}</p>

                {selfUpdate?.restartRequired && (
                  <div className="issue-item issue-info" style={{ marginTop: 10 }}>
                    {t('settings.restartNotice', {
                      version: selfUpdate.installedPendingVersion || selfUpdate.latestVersion || '',
                    })}
                  </div>
                )}

                {selfUpdate?.state === 'error' && selfUpdate.error && (
                  <div className="issue-item issue-error" style={{ marginTop: 10 }}>
                    {selfUpdate.error}
                  </div>
                )}

                {selfUpdate?.updateAvailable && selfUpdate.manifest && (
                  <>
                    {selfUpdate.manifest.notes && (
                      <div className="release-notes-box">{selfUpdate.manifest.notes}</div>
                    )}
                    {selfUpdate.manifest.releaseUrl && (
                      <div style={{ marginTop: 6 }}>
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          onClick={() => handleOpenLink(selfUpdate.manifest?.releaseUrl)}
                        >
                          {t('settings.viewReleaseNotes')}
                        </button>
                      </div>
                    )}
                  </>
                )}

                <div className="settings-actions-row">
                  <button
                    type="button"
                    className="btn"
                    onClick={handleManualCheckUpdate}
                    disabled={checkingUpdate || applyingUpdate}
                  >
                    {checkingUpdate ? t('action.checkingUpdates') : t('action.checkForUpdates')}
                  </button>
                  {selfUpdate?.updateAvailable && selfUpdate.latestVersion && (
                    <button
                      type="button"
                      className="btn btn-primary"
                      onClick={handleApplySelfUpdate}
                      disabled={applyingUpdate || checkingUpdate}
                    >
                      {applyingUpdate
                        ? t('action.updating')
                        : t('settings.updateToVersion', { version: selfUpdate.latestVersion })}
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* Automatic Update Preferences */}
            <div className="settings-section">
              <h3 className="settings-section-title">{t('settings.preferencesHeading')}</h3>

              <div className="settings-row">
                <div className="settings-row-text">
                  <div className="settings-row-title">{t('settings.autoCheckTitle')}</div>
                  <div className="settings-row-desc">{t('settings.autoCheckDesc')}</div>
                </div>
                <label className="toggle">
                  <input
                    type="checkbox"
                    checked={settings.autoCheckUpdates}
                    disabled={savingSettings}
                    onChange={(e) =>
                      handleUpdateSettings({ autoCheckUpdates: e.target.checked })
                    }
                  />
                  <span className="toggle-slider" />
                </label>
              </div>

              <div
                className={`settings-row ${!settings.autoCheckUpdates ? 'settings-row-disabled' : ''}`}
              >
                <div className="settings-row-text">
                  <div className="settings-row-title">{t('settings.autoUpdateTitle')}</div>
                  <div className="settings-row-desc">
                    {settings.autoCheckUpdates
                      ? t('settings.autoUpdateDesc')
                      : t('settings.autoUpdateRequiresCheck')}
                  </div>
                </div>
                <label className="toggle">
                  <input
                    type="checkbox"
                    checked={settings.autoUpdate}
                    disabled={savingSettings || !settings.autoCheckUpdates}
                    onChange={(e) => handleUpdateSettings({ autoUpdate: e.target.checked })}
                  />
                  <span className="toggle-slider" />
                </label>
              </div>

              <div
                className={`settings-row ${!settings.autoCheckUpdates ? 'settings-row-disabled' : ''}`}
              >
                <div className="settings-row-text">
                  <div className="settings-row-title">{t('settings.intervalTitle')}</div>
                  <div className="settings-row-desc">{t('settings.intervalDesc')}</div>
                </div>
                <select
                  className="form-input settings-select"
                  value={settings.updateCheckIntervalHours}
                  disabled={savingSettings || !settings.autoCheckUpdates}
                  onChange={(e) =>
                    handleUpdateSettings({ updateCheckIntervalHours: Number(e.target.value) })
                  }
                >
                  {[1, 6, 12, 24, 72].map((hours) => (
                    <option key={hours} value={hours}>
                      {t(
                        hours === 1
                          ? 'settings.interval1h'
                          : hours === 6
                            ? 'settings.interval6h'
                            : hours === 12
                              ? 'settings.interval12h'
                              : hours === 24
                                ? 'settings.interval24h'
                                : 'settings.interval72h'
                      )}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Config File Path */}
            {settingsFile && (
              <div className="form-field">
                <label>{t('settings.configFileLabel')}</label>
                <div className="code-block-wrap">
                  <pre className="code-block">{settingsFile}</pre>
                  <button
                    type="button"
                    className="copy-btn"
                    onClick={() => handleCopySnippet('settings-file', settingsFile)}
                  >
                    {copiedKey === 'settings-file' ? t('action.copied') : t('action.copy')}
                  </button>
                </div>
              </div>
            )}

            <div className="modal-footer">
              <button className="btn btn-primary" onClick={() => setShowSettingsModal(false)}>
                {t('action.done')}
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
