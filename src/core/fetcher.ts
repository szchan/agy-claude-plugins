import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { copyDirSync } from './fs-utils.js';
import type { ParsedDirectPluginSpec } from './plugin-source.js';
import type {
  ClaudeMarketplaceCatalog,
  ClaudeMarketplacePluginEntry,
  MarketplaceConfig,
} from './types.js';

const execFileAsync = promisify(execFile);

export interface FetchedPluginSource {
  sourceDir: string;
  cleanup: () => void;
}

function normalizeRelativeSubpath(raw: string, pluginRoot?: string): string {
  const cleaned = raw.replace(/\\/g, '/').replace(/^\.\//, '').replace(/^\/+/, '');
  if (!pluginRoot) return cleaned;
  const cleanedRoot = pluginRoot
    .replace(/\\/g, '/')
    .replace(/^\.\//, '')
    .replace(/^\/+|\/+$/g, '');
  if (!cleanedRoot || cleaned.startsWith(`${cleanedRoot}/`) || cleaned === cleanedRoot) {
    return cleaned;
  }
  return `${cleanedRoot}/${cleaned}`;
}

function assertSafeSubpath(subpath: string): void {
  const normalized = path.posix.normalize(subpath);
  if (normalized.startsWith('..') || path.isAbsolute(normalized)) {
    throw new Error(`Unsafe plugin subpath: "${subpath}"`);
  }
}

async function gitSparseFetch(opts: {
  repoUrl: string;
  subpath?: string;
  ref?: string;
  sha?: string;
}): Promise<FetchedPluginSource> {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'agy-cpm-src-'));
  const cleanup = () => fs.rmSync(tmpRoot, { recursive: true, force: true });

  try {
    const cloneArgs = ['clone', '--depth', '1', '--filter=blob:none'];
    if (opts.subpath) cloneArgs.push('--sparse');
    if (opts.ref && !opts.sha) cloneArgs.push('--branch', opts.ref);
    cloneArgs.push(opts.repoUrl, tmpRoot);

    await execFileAsync('git', cloneArgs, { timeout: 60000, windowsHide: true });

    if (opts.subpath) {
      assertSafeSubpath(opts.subpath);
      await execFileAsync('git', ['-C', tmpRoot, 'sparse-checkout', 'set', opts.subpath], {
        timeout: 30000,
        windowsHide: true,
      });
    }

    if (opts.sha) {
      await execFileAsync('git', ['-C', tmpRoot, 'fetch', '--depth', '1', 'origin', opts.sha], {
        timeout: 60000,
        windowsHide: true,
      });
      await execFileAsync('git', ['-C', tmpRoot, 'checkout', opts.sha], {
        timeout: 30000,
        windowsHide: true,
      });
    }

    const targetDir = opts.subpath ? path.join(tmpRoot, opts.subpath) : tmpRoot;
    if (!fs.existsSync(targetDir)) {
      throw new Error(`Plugin path "${opts.subpath ?? '.'}" not found in ${opts.repoUrl}`);
    }

    return { sourceDir: targetDir, cleanup };
  } catch (err) {
    cleanup();
    throw err;
  }
}

export async function fetchPluginSource(
  marketplace: MarketplaceConfig,
  catalog: ClaudeMarketplaceCatalog,
  entry: ClaudeMarketplacePluginEntry
): Promise<FetchedPluginSource> {
  const source = entry.source;

  // Case 1: Relative path inside marketplace repo
  if (typeof source === 'string') {
    const subpath = normalizeRelativeSubpath(source, catalog.metadata?.pluginRoot);
    assertSafeSubpath(subpath);

    if (marketplace.sourceType === 'local') {
      const baseDir = fs.statSync(marketplace.source).isDirectory()
        ? marketplace.source
        : path.dirname(path.dirname(marketplace.source));
      const fullPath = path.join(baseDir, subpath);
      if (!fs.existsSync(fullPath)) {
        // Handle inline-only marketplace entries (e.g., only mcpServers defined in marketplace.json)
        if (entry.mcpServers) {
          const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'agy-cpm-inline-'));
          return {
            sourceDir: tmpRoot,
            cleanup: () => fs.rmSync(tmpRoot, { recursive: true, force: true }),
          };
        }
        throw new Error(`Local plugin directory not found: ${fullPath}`);
      }
      const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'agy-cpm-local-'));
      copyDirSync(fullPath, tmpRoot);
      return {
        sourceDir: tmpRoot,
        cleanup: () => fs.rmSync(tmpRoot, { recursive: true, force: true }),
      };
    }

    if (marketplace.sourceType === 'github') {
      const repoUrl = `https://github.com/${marketplace.source}.git`;
      return gitSparseFetch({
        repoUrl,
        subpath,
        ref: marketplace.ref,
      });
    }

    throw new Error(
      `Relative plugin source "${source}" is not supported for URL-only marketplace "${marketplace.id}".`
    );
  }

  // Case 2: GitHub object source
  if (source.source === 'github' && typeof source.repo === 'string') {
    const repoUrl = `https://github.com/${source.repo}.git`;
    return gitSparseFetch({
      repoUrl,
      subpath: typeof source.path === 'string' ? normalizeRelativeSubpath(source.path) : undefined,
      ref: typeof source.ref === 'string' ? source.ref : undefined,
      sha: typeof source.sha === 'string' ? source.sha : undefined,
    });
  }

  // Case 3: git-subdir object source (very common in claude-plugins-official)
  if (source.source === 'git-subdir' && typeof source.url === 'string' && typeof source.path === 'string') {
    return gitSparseFetch({
      repoUrl: source.url,
      subpath: normalizeRelativeSubpath(source.path),
      ref: typeof source.ref === 'string' ? source.ref : undefined,
      sha: typeof source.sha === 'string' ? source.sha : undefined,
    });
  }

  // Case 4: Generic git URL source
  if (source.source === 'url' && typeof source.url === 'string') {
    return gitSparseFetch({
      repoUrl: source.url,
      subpath: typeof source.path === 'string' ? normalizeRelativeSubpath(source.path) : undefined,
      ref: typeof source.ref === 'string' ? source.ref : undefined,
      sha: typeof source.sha === 'string' ? source.sha : undefined,
    });
  }

  throw new Error(
    `Unsupported Claude plugin source type "${String(source.source)}" for plugin "${entry.name}".`
  );
}

export async function fetchDirectPluginSource(
  spec: ParsedDirectPluginSpec
): Promise<FetchedPluginSource> {
  if (spec.sourceType === 'local') {
    const baseDir = spec.localPath;
    if (!baseDir) {
      throw new Error('Local plugin path is missing.');
    }
    let targetPath = baseDir;
    if (spec.subpath) {
      const subpath = normalizeRelativeSubpath(spec.subpath);
      assertSafeSubpath(subpath);
      targetPath = path.join(baseDir, subpath);
    }
    if (!fs.existsSync(targetPath)) {
      throw new Error(`Local plugin directory not found: ${targetPath}`);
    }
    const stat = fs.statSync(targetPath);
    if (!stat.isDirectory()) {
      throw new Error(`Local plugin path must be a directory: ${targetPath}`);
    }
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'agy-cpm-local-'));
    copyDirSync(targetPath, tmpRoot);
    return {
      sourceDir: tmpRoot,
      cleanup: () => fs.rmSync(tmpRoot, { recursive: true, force: true }),
    };
  }

  if (spec.sourceType === 'github' && spec.repo) {
    const repoUrl = `https://github.com/${spec.repo}.git`;
    return gitSparseFetch({
      repoUrl,
      subpath: spec.subpath ? normalizeRelativeSubpath(spec.subpath) : undefined,
      ref: spec.ref,
      sha: spec.sha,
    });
  }

  if (spec.sourceType === 'url' && spec.repoUrl) {
    return gitSparseFetch({
      repoUrl: spec.repoUrl,
      subpath: spec.subpath ? normalizeRelativeSubpath(spec.subpath) : undefined,
      ref: spec.ref,
      sha: spec.sha,
    });
  }

  throw new Error(`Unsupported direct plugin source type "${spec.sourceType}".`);
}
