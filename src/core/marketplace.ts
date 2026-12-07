import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import type {
  ClaudeMarketplaceCatalog,
  ClaudeMarketplacePluginEntry,
  MarketplaceConfig,
  MarketplaceSourceType,
} from './types.js';
import { APP_VERSION } from './version.js';

const execFileAsync = promisify(execFile);

export interface ParsedMarketplaceSpec {
  sourceType: MarketplaceSourceType;
  source: string;
  ref?: string;
  fallbackId: string;
}

export function slugify(input: string): string {
  return input
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'custom-marketplace';
}

export function isLocalPathInput(input: string): boolean {
  return (
    input.startsWith('/') ||
    input.startsWith('./') ||
    input.startsWith('../') ||
    input.startsWith('~/') ||
    input === '~' ||
    input.startsWith('.\\') ||
    input.startsWith('..\\') ||
    input.startsWith('~\\') ||
    input.startsWith('\\\\') ||
    /^[A-Za-z]:[\\/]/.test(input)
  );
}

export function parseMarketplaceInput(rawInput: string): ParsedMarketplaceSpec {
  const input = rawInput.trim();
  if (!input) {
    throw new Error('Marketplace source cannot be empty.');
  }

  // Local path (POSIX or Windows)
  if (isLocalPathInput(input)) {
    const resolved =
      input === '~'
        ? os.homedir()
        : input.startsWith('~/') || input.startsWith('~\\')
          ? path.join(os.homedir(), input.slice(2))
          : path.resolve(input);
    const baseName =
      resolved
        .split(/[\\/]/)
        .filter(Boolean)
        .pop() || 'local-marketplace';
    const base = baseName.replace(/\.json$/i, '');
    return {
      sourceType: 'local',
      source: resolved,
      fallbackId: slugify(base),
    };
  }

  // Direct JSON URL
  if (/^https?:\/\/.+\.json(\?.*)?$/i.test(input)) {
    const urlObj = new URL(input);
    const segments = urlObj.pathname.split('/').filter(Boolean);
    const repoHint = segments.length >= 2 ? segments[1] : urlObj.hostname;
    return {
      sourceType: 'url',
      source: input,
      fallbackId: slugify(repoHint),
    };
  }

  // Full GitHub URL: https://github.com/owner/repo(.git)?(/tree/branch)?
  const ghUrlMatch = input.match(
    /^https?:\/\/github\.com\/([^/\s]+)\/([^/\s#?]+?)(?:\.git)?(?:\/tree\/([^/\s#?]+))?\/?$/i
  );
  if (ghUrlMatch) {
    const [, owner, repo, ref] = ghUrlMatch;
    return {
      sourceType: 'github',
      source: `${owner}/${repo}`,
      ref: ref || undefined,
      fallbackId: slugify(repo),
    };
  }

  // GitHub shorthand: owner/repo or owner/repo#ref
  const shorthandMatch = input.match(/^([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+?)(?:\.git)?(?:#([^\s]+))?$/);
  if (shorthandMatch) {
    const [, owner, repo, ref] = shorthandMatch;
    return {
      sourceType: 'github',
      source: `${owner}/${repo}`,
      ref: ref || undefined,
      fallbackId: slugify(repo),
    };
  }

  // Any other HTTP(S) URL (assume git repo or raw marketplace endpoint)
  if (/^https?:\/\//i.test(input)) {
    const urlObj = new URL(input);
    const base = path.basename(urlObj.pathname).replace(/\.git$/i, '') || urlObj.hostname;
    return {
      sourceType: 'url',
      source: input,
      fallbackId: slugify(base),
    };
  }

  throw new Error(
    `Unsupported marketplace source "${input}". Expected GitHub "owner/repo", GitHub URL, marketplace.json URL, or local directory path.`
  );
}

export function validateMarketplaceCatalog(raw: unknown, fallbackName = 'marketplace'): ClaudeMarketplaceCatalog {
  if (!raw || typeof raw !== 'object') {
    throw new Error('Invalid marketplace.json: expected a JSON object.');
  }
  const obj = raw as Record<string, unknown>;
  const pluginsRaw = obj.plugins;
  if (!Array.isArray(pluginsRaw)) {
    throw new Error('Invalid marketplace.json: missing "plugins" array.');
  }

  const plugins: ClaudeMarketplacePluginEntry[] = [];
  for (const item of pluginsRaw) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    if (typeof rec.name !== 'string' || !rec.name.trim()) continue;
    const source = (rec.source ?? `./plugins/${rec.name}`) as ClaudeMarketplacePluginEntry['source'];
    plugins.push({
      ...(rec as unknown as ClaudeMarketplacePluginEntry),
      name: rec.name.trim(),
      source,
    });
  }

  const name = typeof obj.name === 'string' && obj.name.trim() ? obj.name.trim() : fallbackName;
  const description =
    typeof obj.description === 'string'
      ? obj.description
      : obj.metadata && typeof (obj.metadata as Record<string, unknown>).description === 'string'
        ? ((obj.metadata as Record<string, unknown>).description as string)
        : undefined;

  return {
    name,
    description,
    owner: obj.owner as ClaudeMarketplaceCatalog['owner'],
    metadata: obj.metadata as ClaudeMarketplaceCatalog['metadata'],
    renames: obj.renames as Record<string, string | null> | undefined,
    plugins,
  };
}

async function fetchJson(url: string, timeoutMs = 15000): Promise<unknown> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const headers: Record<string, string> = {
      'User-Agent': `agy-claude-plugins/${APP_VERSION}`,
      Accept: 'application/json',
    };
    if (process.env.GITHUB_TOKEN && url.includes('github')) {
      headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
    }
    const res = await fetch(url, { signal: controller.signal, headers });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} ${res.statusText} fetching ${url}`);
    }
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

async function fetchMarketplaceViaGit(repoUrl: string, ref?: string): Promise<unknown> {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'agy-cpm-mp-'));
  try {
    const cloneArgs = ['clone', '--depth', '1', '--filter=blob:none', '--sparse'];
    if (ref) cloneArgs.push('--branch', ref);
    cloneArgs.push(repoUrl, tmpDir);
    await execFileAsync('git', cloneArgs, { timeout: 30000, windowsHide: true });
    await execFileAsync('git', ['-C', tmpDir, 'sparse-checkout', 'set', '.claude-plugin'], {
      timeout: 15000,
      windowsHide: true,
    });
    const manifestPath = path.join(tmpDir, '.claude-plugin', 'marketplace.json');
    if (!fs.existsSync(manifestPath)) {
      throw new Error(`No .claude-plugin/marketplace.json found in ${repoUrl}`);
    }
    return JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

export async function fetchMarketplaceCatalog(
  config: Pick<MarketplaceConfig, 'id' | 'sourceType' | 'source' | 'ref'>
): Promise<ClaudeMarketplaceCatalog> {
  if (config.sourceType === 'local') {
    const stat = fs.statSync(config.source);
    const jsonPath = stat.isDirectory()
      ? path.join(config.source, '.claude-plugin', 'marketplace.json')
      : config.source;
    if (!fs.existsSync(jsonPath)) {
      throw new Error(`Local marketplace.json not found at ${jsonPath}`);
    }
    const parsed = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
    return validateMarketplaceCatalog(parsed, config.id);
  }

  if (config.sourceType === 'url') {
    if (/\.json(\?.*)?$/i.test(config.source)) {
      const parsed = await fetchJson(config.source);
      return validateMarketplaceCatalog(parsed, config.id);
    }
    const parsed = await fetchMarketplaceViaGit(config.source, config.ref);
    return validateMarketplaceCatalog(parsed, config.id);
  }

  // GitHub source: try raw.githubusercontent.com first, then git fallback (supports private repos)
  const refsToTry = config.ref ? [config.ref] : ['main', 'master'];
  const errors: string[] = [];

  for (const branch of refsToTry) {
    const rawUrl = `https://raw.githubusercontent.com/${config.source}/${branch}/.claude-plugin/marketplace.json`;
    try {
      const parsed = await fetchJson(rawUrl);
      return validateMarketplaceCatalog(parsed, config.id);
    } catch (err) {
      errors.push(`${branch}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  // Fallback to git sparse clone (handles private GitHub repos with local SSH/credential helper)
  try {
    const repoUrl = `https://github.com/${config.source}.git`;
    const parsed = await fetchMarketplaceViaGit(repoUrl, config.ref);
    return validateMarketplaceCatalog(parsed, config.id);
  } catch (err) {
    errors.push(`git fallback: ${err instanceof Error ? err.message : String(err)}`);
  }

  throw new Error(
    `Failed to fetch .claude-plugin/marketplace.json from "${config.source}": ${errors.join('; ')}`
  );
}
