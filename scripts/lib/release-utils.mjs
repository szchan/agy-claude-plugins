import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export const ALLOWED_PLUGIN_JSON_KEYS = [
  'name',
  'displayName',
  'version',
  'description',
  'logo',
  'suggestedPrompts',
  'author',
  'homepage',
  'repository',
  'disabled',
];

export const RUNTIME_ITEMS = [
  'plugin.json',
  'mcp_config.json',
  'README.md',
  'LICENSE',
  'assets',
  'skills',
  'bin',
  'dist',
];

export const FORBIDDEN_BUNDLE_ITEMS = [
  'AGENTS.md',
  'CONTRIBUTE.md',
  'CHANGELOG.md',
  'docs',
  'src',
  'test',
  'scripts',
  'node_modules',
  '.git',
  '.github',
  'package.json',
  'package-lock.json',
  'release',
];

const REQUIRED_RUNTIME_FILES = [
  'plugin.json',
  'mcp_config.json',
  'README.md',
  'LICENSE',
  'dist/ui/index.html',
  'dist/mcp-server.mjs',
  'dist/agy-cpm.mjs',
  'bin/agy-cpm',
  'bin/agy-cpm.cmd',
  'bin/agy-cpm.ps1',
  'assets/logo.svg',
  'skills/claude-marketplace/SKILL.md',
  'skills/claude-plugin/SKILL.md',
];

const SEMVER_RE =
  /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+([0-9A-Za-z.-]+))?$/;

export function parseSemver(version) {
  if (typeof version !== 'string') return null;
  const trimmed = version.trim().replace(/^v/, '');
  const match = SEMVER_RE.exec(trimmed);
  if (!match) return null;
  return {
    major: Number(match[1]),
    minor: Number(match[2]),
    patch: Number(match[3]),
    prerelease: match[4] ?? null,
    build: match[5] ?? null,
    isPrerelease: Boolean(match[4]),
  };
}

export function bumpSemver(current, target) {
  const parsed = parseSemver(current);
  if (!parsed) {
    throw new Error(`Invalid current semver "${current}"`);
  }
  if (typeof target !== 'string' || !target.trim()) {
    throw new Error('Target version or bump type is required');
  }
  const normalized = target.trim();
  if (normalized === 'patch') {
    return `${parsed.major}.${parsed.minor}.${parsed.patch + 1}`;
  }
  if (normalized === 'minor') {
    return `${parsed.major}.${parsed.minor + 1}.0`;
  }
  if (normalized === 'major') {
    return `${parsed.major + 1}.0.0`;
  }
  const explicit = normalized.replace(/^v/, '');
  if (!parseSemver(explicit)) {
    throw new Error(
      `Invalid target "${target}". Expected patch, minor, major, or semver (e.g. 0.2.0).`
    );
  }
  return explicit;
}

export function parseRepoSlug(repoField) {
  const fallback = 'szchan/agy-claude-plugins';
  const raw =
    typeof repoField === 'string'
      ? repoField
      : repoField && typeof repoField === 'object' && typeof repoField.url === 'string'
        ? repoField.url
        : '';
  if (!raw) return fallback;

  const trimmed = raw.trim().replace(/^git\+/, '').replace(/\.git$/, '');
  const ghMatch = /github\.com[:/]([^/]+\/[^/]+?)$/.exec(trimmed);
  if (ghMatch) {
    return ghMatch[1];
  }
  if (/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(trimmed)) {
    return trimmed;
  }
  return fallback;
}

export function parseMinNodeVersion(enginesNode) {
  if (typeof enginesNode !== 'string') return '22.0.0';
  const match = /(\d+\.\d+\.\d+|\d+)/.exec(enginesNode);
  if (!match) return '22.0.0';
  const ver = match[1];
  return ver.includes('.') ? ver : `${ver}.0.0`;
}

function escapeRegExp(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function extractChangelogSection(markdown, version) {
  if (typeof markdown !== 'string' || typeof version !== 'string') return null;
  const cleanVersion = version.trim().replace(/^v/, '');
  const lines = markdown.split(/\r?\n/);
  const headerRe = new RegExp(
    `^##\\s+\\[${escapeRegExp(cleanVersion)}\\](?:\\s+-\\s+.*)?\\s*$`
  );

  let startIdx = -1;
  for (let i = 0; i < lines.length; i++) {
    if (headerRe.test(lines[i])) {
      startIdx = i + 1;
      break;
    }
  }
  if (startIdx === -1) return null;

  const collected = [];
  for (let i = startIdx; i < lines.length; i++) {
    const line = lines[i];
    if (/^##\s+\[/.test(line) || /^\[[^\]]+\]:\s+https?:\/\//.test(line)) {
      break;
    }
    collected.push(line);
  }
  return collected.join('\n').trim();
}

export function computeSha256File(filePath) {
  const hash = crypto.createHash('sha256');
  hash.update(fs.readFileSync(filePath));
  return hash.digest('hex');
}

export function formatSha256Sums(entries) {
  return entries.map((e) => `${e.sha256}  ${e.name}`).join('\n') + '\n';
}

export function buildReleaseManifest({
  version,
  repo,
  assetName,
  sha256,
  size,
  publishedAt,
  minNodeVersion = '22.0.0',
  notes = '',
}) {
  const cleanVersion = version.replace(/^v/, '');
  const tag = `v${cleanVersion}`;
  const attestationName = `claude-plugins-${tag}.sigstore.json`;
  return {
    schemaVersion: 1,
    name: 'claude-plugins',
    version: cleanVersion,
    tag,
    publishedAt: publishedAt || new Date().toISOString(),
    minNodeVersion,
    releaseUrl: `https://github.com/${repo}/releases/tag/${tag}`,
    notes,
    asset: {
      name: assetName,
      url: `https://github.com/${repo}/releases/download/${tag}/${assetName}`,
      sha256,
      size,
    },
    attestation: {
      name: attestationName,
      url: `https://github.com/${repo}/releases/download/${tag}/${attestationName}`,
    },
  };
}

export function verifyBundleDir(bundleDir, options = {}) {
  const errors = [];

  for (const forbidden of FORBIDDEN_BUNDLE_ITEMS) {
    if (fs.existsSync(path.join(bundleDir, forbidden))) {
      errors.push(`Forbidden non-runtime item found in bundle: "${forbidden}"`);
    }
  }

  for (const relPath of REQUIRED_RUNTIME_FILES) {
    const fullPath = path.join(bundleDir, ...relPath.split('/'));
    if (!fs.existsSync(fullPath)) {
      errors.push(`Missing required runtime file: "${relPath}"`);
    }
  }

  const pluginJsonPath = path.join(bundleDir, 'plugin.json');
  if (fs.existsSync(pluginJsonPath)) {
    try {
      const manifest = JSON.parse(fs.readFileSync(pluginJsonPath, 'utf8'));
      if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest)) {
        errors.push('plugin.json must be a JSON object');
      } else {
        for (const key of Object.keys(manifest)) {
          if (!ALLOWED_PLUGIN_JSON_KEYS.includes(key)) {
            errors.push(`plugin.json contains disallowed top-level key: "${key}"`);
          }
        }
        if (manifest.name !== 'claude-plugins') {
          errors.push(`plugin.json.name must be "claude-plugins" (got "${manifest.name}")`);
        }
        if (typeof manifest.version !== 'string' || !parseSemver(manifest.version)) {
          errors.push(`plugin.json.version must be a valid semver string (got "${manifest.version}")`);
        } else if (options.expectedVersion && manifest.version !== options.expectedVersion) {
          errors.push(
            `plugin.json.version "${manifest.version}" does not match expected "${options.expectedVersion}"`
          );
        }
      }
    } catch (err) {
      errors.push(
        `Invalid JSON in plugin.json: ${err instanceof Error ? err.message : String(err)}`
      );
    }
  }

  const mcpConfigPath = path.join(bundleDir, 'mcp_config.json');
  if (fs.existsSync(mcpConfigPath)) {
    try {
      const mcpConfig = JSON.parse(fs.readFileSync(mcpConfigPath, 'utf8'));
      const cpm = mcpConfig?.mcpServers?.cpm;
      if (!cpm || typeof cpm !== 'object') {
        errors.push('mcp_config.json must define mcpServers.cpm');
      } else if (
        !Array.isArray(cpm.args) ||
        !cpm.args.some(
          (arg) => typeof arg === 'string' && arg.includes('${PLUGIN_ROOT}/dist/mcp-server.mjs')
        )
      ) {
        errors.push('mcp_config.json mcpServers.cpm.args must reference "${PLUGIN_ROOT}/dist/mcp-server.mjs"');
      }
    } catch (err) {
      errors.push(
        `Invalid JSON in mcp_config.json: ${err instanceof Error ? err.message : String(err)}`
      );
    }
  }

  const posixBinPath = path.join(bundleDir, 'bin', 'agy-cpm');
  if (fs.existsSync(posixBinPath)) {
    const posixRaw = fs.readFileSync(posixBinPath, 'utf8');
    if (posixRaw.includes('\r\n')) {
      errors.push('bin/agy-cpm must use LF line endings (found CRLF)');
    }
    if (process.platform !== 'win32' && !options.skipExecBitCheck) {
      const stat = fs.statSync(posixBinPath);
      if ((stat.mode & 0o111) === 0) {
        errors.push('bin/agy-cpm must have executable permission bit set');
      }
    }
  }

  const cmdBinPath = path.join(bundleDir, 'bin', 'agy-cpm.cmd');
  if (fs.existsSync(cmdBinPath)) {
    const cmdRaw = fs.readFileSync(cmdBinPath, 'utf8');
    if (!cmdRaw.includes('\r\n')) {
      errors.push('bin/agy-cpm.cmd must use CRLF line endings');
    }
  }

  return { ok: errors.length === 0, errors };
}
