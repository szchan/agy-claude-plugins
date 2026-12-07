import os from 'node:os';
import path from 'node:path';
import { isLocalPathInput, slugify } from './marketplace.js';
import { DIRECT_MARKETPLACE_ID, type InstalledPluginRecord } from './types.js';

export type DirectPluginSourceType = 'github' | 'url' | 'local';

export interface ParsedDirectPluginSpec {
  kind: 'direct';
  sourceType: DirectPluginSourceType;
  repo?: string;
  repoUrl?: string;
  localPath?: string;
  ref?: string;
  sha?: string;
  subpath?: string;
  fallbackName: string;
}

export interface ParsedMarketplacePluginSpec {
  kind: 'marketplace';
  pluginName: string;
  marketplaceId: string;
}

export type ParsedPluginTarget = ParsedDirectPluginSpec | ParsedMarketplacePluginSpec;

function cleanSubpath(subpath?: string): string | undefined {
  if (!subpath) return undefined;
  const trimmed = subpath.trim().replace(/\\/g, '/').replace(/^\.\//, '').replace(/^\/+|\/+$/g, '');
  return trimmed || undefined;
}

function leafNameFromPath(p: string): string {
  const parts = p
    .split(/[\\/]/)
    .map((s) => s.trim())
    .filter(Boolean);
  return parts.pop() || 'plugin';
}

function normalizeRefAndSha(
  ref?: string,
  sha?: string
): { ref?: string; sha?: string } {
  const cleanSha = sha?.trim() || undefined;
  const cleanRef = ref?.trim() || undefined;
  if (cleanSha) {
    return { ref: cleanRef, sha: cleanSha };
  }
  if (cleanRef && /^[0-9a-f]{40}$/i.test(cleanRef)) {
    return { sha: cleanRef };
  }
  return { ref: cleanRef };
}

function resolveLocalPath(input: string): string {
  if (input === '~') return os.homedir();
  if (input.startsWith('~/') || input.startsWith('~\\')) {
    return path.join(os.homedir(), input.slice(2));
  }
  return path.resolve(input);
}

/**
 * Parse a direct standalone plugin source input:
 * - Local path (POSIX or Windows)
 * - SSH Git URL (git@host:owner/repo.git or ssh://...)
 * - GitHub URL (https://github.com/owner/repo[.git][/tree/<ref>[/<subpath>]])
 * - Generic HTTP(S) Git URL
 * - GitHub shorthand: owner/repo[#ref][:subpath] or owner/repo/subpath[#ref]
 */
export function parseDirectPluginInput(
  rawInput: string,
  opts: { ref?: string; sha?: string; subpath?: string } = {}
): ParsedDirectPluginSpec {
  const input = rawInput.trim();
  if (!input) {
    throw new Error('Plugin source cannot be empty.');
  }

  const explicitSubpath = cleanSubpath(opts.subpath);

  // 1. Local path (POSIX or Windows)
  if (isLocalPathInput(input)) {
    const resolved = resolveLocalPath(input);
    const fallbackRaw = explicitSubpath ? leafNameFromPath(explicitSubpath) : leafNameFromPath(resolved);
    return {
      kind: 'direct',
      sourceType: 'local',
      localPath: resolved,
      subpath: explicitSubpath,
      fallbackName: slugify(fallbackRaw),
    };
  }

  // 2. SSH Git URL: git@github.com:owner/repo.git or ssh://...
  if (/^git@[^:\s]+:.+/i.test(input) || /^ssh:\/\//i.test(input)) {
    const { ref, sha } = normalizeRefAndSha(opts.ref, opts.sha);
    const repoPart = input.replace(/\.git$/i, '');
    const fallbackRaw = explicitSubpath ? leafNameFromPath(explicitSubpath) : leafNameFromPath(repoPart);
    return {
      kind: 'direct',
      sourceType: 'url',
      repoUrl: input,
      ref,
      sha,
      subpath: explicitSubpath,
      fallbackName: slugify(fallbackRaw),
    };
  }

  // 3. GitHub URL: https://github.com/owner/repo(.git)?(/tree/ref(/subpath)?)?
  const ghUrlMatch = input.match(
    /^https?:\/\/github\.com\/([^/\s]+)\/([^/\s#?]+?)(?:\.git)?(?:\/tree\/([^/\s#?]+)(?:\/([^#?]+?))?)?\/?$/i
  );
  if (ghUrlMatch) {
    const [, owner, repo, urlRef, urlSubpath] = ghUrlMatch;
    const subpath = explicitSubpath ?? cleanSubpath(urlSubpath);
    const { ref, sha } = normalizeRefAndSha(opts.ref?.trim() || urlRef, opts.sha);
    const fallbackRaw = subpath ? leafNameFromPath(subpath) : repo;
    return {
      kind: 'direct',
      sourceType: 'github',
      repo: `${owner}/${repo}`,
      ref,
      sha,
      subpath,
      fallbackName: slugify(fallbackRaw),
    };
  }

  // 4. Generic HTTP(S) Git URL
  if (/^https?:\/\//i.test(input)) {
    const urlObj = new URL(input);
    const base = path.posix.basename(urlObj.pathname).replace(/\.git$/i, '') || urlObj.hostname;
    const { ref, sha } = normalizeRefAndSha(opts.ref, opts.sha);
    const fallbackRaw = explicitSubpath ? leafNameFromPath(explicitSubpath) : base;
    return {
      kind: 'direct',
      sourceType: 'url',
      repoUrl: input,
      ref,
      sha,
      subpath: explicitSubpath,
      fallbackName: slugify(fallbackRaw),
    };
  }

  // 5a. GitHub shorthand with optional #ref and :subpath -> owner/repo[#ref][:subpath]
  const shorthandColonMatch = input.match(
    /^([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+?)(?:\.git)?(?:#([^\s:]+))?(?::([^\s]+))?$/
  );
  if (shorthandColonMatch) {
    const [, owner, repo, parsedRef, parsedSubpath] = shorthandColonMatch;
    const subpath = explicitSubpath ?? cleanSubpath(parsedSubpath);
    const { ref, sha } = normalizeRefAndSha(opts.ref?.trim() || parsedRef, opts.sha);
    const fallbackRaw = subpath ? leafNameFromPath(subpath) : repo;
    return {
      kind: 'direct',
      sourceType: 'github',
      repo: `${owner}/${repo}`,
      ref,
      sha,
      subpath,
      fallbackName: slugify(fallbackRaw),
    };
  }

  // 5b. GitHub shorthand with path -> owner/repo/subpath[#ref]
  const shorthandSlashMatch = input.match(
    /^([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+?)(?:\.git)?\/([^\s#]+)(?:#([^\s]+))?$/
  );
  if (shorthandSlashMatch) {
    const [, owner, repo, parsedSubpath, parsedRef] = shorthandSlashMatch;
    const subpath = explicitSubpath ?? cleanSubpath(parsedSubpath);
    const { ref, sha } = normalizeRefAndSha(opts.ref?.trim() || parsedRef, opts.sha);
    const fallbackRaw = subpath ? leafNameFromPath(subpath) : repo;
    return {
      kind: 'direct',
      sourceType: 'github',
      repo: `${owner}/${repo}`,
      ref,
      sha,
      subpath,
      fallbackName: slugify(fallbackRaw),
    };
  }

  throw new Error(
    `Unsupported plugin source "${input}". Expected GitHub "owner/repo", GitHub URL, Git URL, or local directory path.`
  );
}

/**
 * Parse a plugin target that may be either:
 * - A direct plugin source (local path, SSH URL, HTTP(S) URL, or GitHub owner/repo[/subpath])
 * - A marketplace plugin reference (<plugin>@<marketplace> or bare <plugin>)
 */
export function parsePluginTargetInput(
  rawInput: string,
  opts: { marketplaceId?: string; ref?: string; sha?: string; subpath?: string } = {}
): ParsedPluginTarget {
  const input = rawInput.trim();
  if (!input) {
    throw new Error('Plugin target cannot be empty.');
  }

  if (
    isLocalPathInput(input) ||
    /^git@[^:\s]+:.+/i.test(input) ||
    /^ssh:\/\//i.test(input) ||
    /^https?:\/\//i.test(input) ||
    input.includes('/')
  ) {
    return parseDirectPluginInput(input, {
      ref: opts.ref,
      sha: opts.sha,
      subpath: opts.subpath,
    });
  }

  if (input.includes('@')) {
    const idx = input.lastIndexOf('@');
    const pluginName = input.slice(0, idx).trim();
    const marketplaceId = input.slice(idx + 1).trim();
    if (!pluginName || !marketplaceId) {
      throw new Error(`Invalid plugin target "${input}". Expected "<plugin>@<marketplace>".`);
    }
    return {
      kind: 'marketplace',
      pluginName,
      marketplaceId,
    };
  }

  return {
    kind: 'marketplace',
    pluginName: input,
    marketplaceId: opts.marketplaceId?.trim() || 'claude-plugins-official',
  };
}

export function formatPluginSourceLabel(
  record: Pick<InstalledPluginRecord, 'originalName' | 'marketplaceId' | 'source'>
): string {
  if (record.marketplaceId !== DIRECT_MARKETPLACE_ID) {
    return `${record.originalName}@${record.marketplaceId}`;
  }
  const src = record.source;
  if (src && typeof src === 'object') {
    if (src.source === 'github' && typeof src.repo === 'string') {
      return `github:${src.repo}${src.path ? `/${src.path}` : ''}`;
    }
    if (src.source === 'url' && typeof src.url === 'string') {
      return `${src.url}${src.path ? ` (${src.path})` : ''}`;
    }
    if (src.source === 'local' && typeof src.path === 'string') {
      return src.path;
    }
  }
  return `${record.originalName}@${record.marketplaceId}`;
}
