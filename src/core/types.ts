export type MarketplaceSourceType = 'github' | 'url' | 'local';

export const DIRECT_MARKETPLACE_ID = 'direct';

export interface MarketplaceConfig {
  id: string;
  displayName: string;
  description?: string;
  sourceType: MarketplaceSourceType;
  source: string;
  ref?: string;
  builtin: boolean;
  addedAt: string;
  lastUpdatedAt?: string;
}

export type ClaudePluginSource =
  | string
  | {
      source: 'github';
      repo: string;
      ref?: string;
      sha?: string;
      path?: string;
    }
  | {
      source: 'git-subdir';
      url: string;
      path: string;
      ref?: string;
      sha?: string;
    }
  | {
      source: 'url';
      url: string;
      ref?: string;
      sha?: string;
      path?: string;
    }
  | {
      source: 'local';
      path: string;
    }
  | {
      source: string;
      [key: string]: unknown;
    };

export interface ClaudeAuthor {
  name: string;
  email?: string;
  url?: string;
}

export interface ClaudeMarketplacePluginEntry {
  name: string;
  displayName?: string;
  description?: string;
  version?: string;
  author?: string | ClaudeAuthor;
  category?: string;
  tags?: string[];
  keywords?: string[];
  homepage?: string;
  repository?: string | { type?: string; url: string };
  license?: string;
  source: ClaudePluginSource;
  strict?: boolean;
  mcpServers?: Record<string, unknown>;
  lspServers?: Record<string, unknown>;
  commands?: string | string[];
  agents?: string | string[];
  hooks?: string | Record<string, unknown>;
}

export interface ClaudeMarketplaceCatalog {
  name: string;
  description?: string;
  owner?: {
    name?: string;
    email?: string;
    url?: string;
  };
  metadata?: {
    description?: string;
    version?: string;
    pluginRoot?: string;
  };
  renames?: Record<string, string | null>;
  plugins: ClaudeMarketplacePluginEntry[];
}

export interface CachedCatalog {
  marketplaceId: string;
  fetchedAt: string;
  catalog: ClaudeMarketplaceCatalog;
}

export type CompatLevel = 'native' | 'adapted' | 'partial' | 'unsupported';

export interface CompatIssue {
  severity: 'info' | 'warning' | 'error';
  component: 'manifest' | 'skills' | 'commands' | 'agents' | 'mcp' | 'hooks' | 'lsp' | 'collision';
  message: string;
}

export interface PluginComponentSummary {
  skills: string[];
  commands: string[];
  agents: string[];
  rules: string[];
  mcpServers: string[];
  hasHooks: boolean;
  hasLsp: boolean;
}

export interface CollisionInfo {
  existingName: string;
  suggestedName: string;
  managedByCpm: boolean;
}

export interface CompatReport {
  level: CompatLevel;
  components: PluginComponentSummary;
  issues: CompatIssue[];
  collision?: CollisionInfo;
  variablesNeeded?: Array<{ server: string; name: string; title: string; description: string }>;
}

export interface InstalledPluginRecord {
  installedName: string;
  originalName: string;
  marketplaceId: string;
  version?: string;
  installedAt: string;
  source: ClaudePluginSource;
  compatReport?: CompatReport;
}

export interface InstalledPluginSummary {
  installedName: string;
  originalName: string;
  marketplaceId: string;
  version?: string;
  enabled: boolean;
  installedAt: string;
  compatLevel?: CompatLevel;
  sourceLabel?: string;
}

export interface AgyInstalledPlugin {
  name: string;
  dir: string;
  path?: string;
  enabled: boolean;
  version?: string;
  description?: string;
}

export interface EnrichedPluginView {
  name: string;
  displayName?: string;
  description: string;
  version?: string;
  author?: string;
  category?: string;
  tags: string[];
  homepage?: string;
  marketplaceId: string;
  source: ClaudePluginSource;
  installed: boolean;
  enabled: boolean;
  installedName?: string;
  installedAt?: string;
  managedByCpm: boolean;
  hasCollision: boolean;
}

export interface PluginSettings {
  autoCheckUpdates: boolean;
  autoUpdate: boolean;
  updateCheckIntervalHours: number;
}

export const MIN_UPDATE_CHECK_INTERVAL_HOURS = 1;
export const MAX_UPDATE_CHECK_INTERVAL_HOURS = 168;

export const DEFAULT_SETTINGS: PluginSettings = {
  autoCheckUpdates: true,
  autoUpdate: true,
  updateCheckIntervalHours: 6,
};

export interface SelfUpdateAsset {
  name: string;
  url: string;
  sha256: string;
  size: number;
}

export interface SelfUpdateAttestationRef {
  name: string;
  url: string;
}

export interface SelfUpdateManifest {
  schemaVersion: 1;
  name: string;
  version: string;
  tag: string;
  publishedAt: string;
  minNodeVersion: string;
  releaseUrl: string;
  notes: string;
  asset: SelfUpdateAsset;
  attestation?: SelfUpdateAttestationRef;
}

export interface SlsaVerificationResult {
  verified: true;
  source: 'release-asset' | 'github-api';
  predicateType: string;
  issuer: string;
  signerWorkflow: string;
  sourceRef: string;
  subjectDigest: string;
}

export interface SelfUpdateCache {
  checkedAt: string;
  manifest?: SelfUpdateManifest;
  installedPendingVersion?: string;
  installedAt?: string;
  lastError?: string;
}

export type SelfUpdateState =
  | 'idle'
  | 'up_to_date'
  | 'update_available'
  | 'updated_pending_restart'
  | 'error';

export interface SelfUpdateStatus {
  state: SelfUpdateState;
  currentVersion: string;
  latestVersion?: string;
  installedPendingVersion?: string;
  updateAvailable: boolean;
  restartRequired: boolean;
  checkedAt?: string;
  fromCache: boolean;
  manifest?: SelfUpdateManifest;
  error?: string;
  autoUpdated?: boolean;
}

export interface SelfUpdateApplyResult {
  updated: boolean;
  previousVersion: string;
  newVersion: string;
  restartRequired: boolean;
  cliOutput: string;
  status: SelfUpdateStatus;
  attestation?: SlsaVerificationResult;
}
