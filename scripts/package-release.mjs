import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import {
  RUNTIME_ITEMS,
  buildReleaseManifest,
  computeSha256File,
  extractChangelogSection,
  formatSha256Sums,
  parseMinNodeVersion,
  parseRepoSlug,
  parseSemver,
  verifyBundleDir,
} from './lib/release-utils.mjs';

function parseArgs(argv) {
  const opts = {};
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--repo' && argv[i + 1]) {
      opts.repo = argv[++i];
    } else if (arg === '--tag' && argv[i + 1]) {
      opts.tag = argv[++i];
    } else if (arg === '--published-at' && argv[i + 1]) {
      opts.publishedAt = argv[++i];
    } else if (arg === '--out-dir' && argv[i + 1]) {
      opts.outDir = argv[++i];
    }
  }
  return opts;
}

const opts = parseArgs(process.argv.slice(2));
const repoRoot = process.cwd();
const pkgJson = JSON.parse(fs.readFileSync(path.join(repoRoot, 'package.json'), 'utf8'));
const pluginJson = JSON.parse(fs.readFileSync(path.join(repoRoot, 'plugin.json'), 'utf8'));

const version = pkgJson.version;
if (typeof version !== 'string' || !parseSemver(version)) {
  console.error(`Invalid version in package.json: "${version}"`);
  process.exit(1);
}
if (pluginJson.version !== version) {
  console.error(
    `Version mismatch: package.json has "${version}" but plugin.json has "${pluginJson.version}".`
  );
  process.exit(1);
}
if (opts.tag && opts.tag !== `v${version}`) {
  console.error(`Tag mismatch: --tag "${opts.tag}" does not match "v${version}".`);
  process.exit(1);
}

for (const item of RUNTIME_ITEMS) {
  if (!fs.existsSync(path.join(repoRoot, item))) {
    console.error(`Missing "${item}". Run "npm run build" before packaging.`);
    process.exit(1);
  }
}

const releaseDir = opts.outDir ? path.resolve(opts.outDir) : path.join(repoRoot, 'release');
fs.mkdirSync(releaseDir, { recursive: true });

const archiveName = `claude-plugins-v${version}.zip`;
const archivePath = path.join(releaseDir, archiveName);
const sumsPath = path.join(releaseDir, 'SHA256SUMS.txt');
const manifestPath = path.join(releaseDir, 'latest.json');
const notesPath = path.join(releaseDir, 'RELEASE_NOTES.md');

fs.rmSync(archivePath, { force: true });
fs.rmSync(sumsPath, { force: true });
fs.rmSync(manifestPath, { force: true });
fs.rmSync(notesPath, { force: true });

const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'agy-cpm-release-'));

try {
  // Stage files directly at the zip root so `agy plugin validate <zip>` and `agy plugin install <zip>` work out of the box.
  for (const item of RUNTIME_ITEMS) {
    fs.cpSync(path.join(repoRoot, item), path.join(tmpRoot, item), { recursive: true });
  }
  if (process.platform !== 'win32') {
    fs.chmodSync(path.join(tmpRoot, 'bin', 'agy-cpm'), 0o755);
  }

  const check = verifyBundleDir(tmpRoot, { expectedVersion: version });
  if (!check.ok) {
    console.error('Staged bundle failed verification:');
    for (const err of check.errors) {
      console.error(`  - ${err}`);
    }
    process.exit(1);
  }

  if (process.platform === 'win32') {
    const escapedSrc = tmpRoot.replace(/'/g, "''");
    const escapedDest = archivePath.replace(/'/g, "''");
    execFileSync(
      'powershell',
      [
        '-NoProfile',
        '-Command',
        `$ErrorActionPreference = 'Stop'; Add-Type -AssemblyName System.IO.Compression.FileSystem; [System.IO.Compression.ZipFile]::CreateFromDirectory('${escapedSrc}', '${escapedDest}', [System.IO.Compression.CompressionLevel]::Optimal, $false)`,
      ],
      { stdio: 'inherit', windowsHide: true }
    );
  } else {
    const zipBin = fs.existsSync('/usr/bin/zip') ? '/usr/bin/zip' : 'zip';
    execFileSync(zipBin, ['-rq', archivePath, '.'], { cwd: tmpRoot, stdio: 'inherit' });
  }

  const stat = fs.statSync(archivePath);
  const sha256 = computeSha256File(archivePath);
  const repo = opts.repo || parseRepoSlug(pkgJson.repository);
  const minNodeVersion = parseMinNodeVersion(pkgJson.engines?.node);

  const changelogPath = path.join(repoRoot, 'CHANGELOG.md');
  let notes = '';
  if (fs.existsSync(changelogPath)) {
    const section = extractChangelogSection(fs.readFileSync(changelogPath, 'utf8'), version);
    if (section) {
      notes = section;
    }
  }

  fs.writeFileSync(sumsPath, formatSha256Sums([{ name: archiveName, sha256 }]), 'utf8');

  const manifest = buildReleaseManifest({
    version,
    repo,
    assetName: archiveName,
    sha256,
    size: stat.size,
    publishedAt: opts.publishedAt,
    minNodeVersion,
    notes,
  });
  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n', 'utf8');

  if (notes) {
    fs.writeFileSync(notesPath, notes + '\n', 'utf8');
  }

  console.log(`Created ${archivePath} (${stat.size} bytes, sha256: ${sha256})`);
  console.log(`Created ${sumsPath}`);
  console.log(`Created ${manifestPath}`);
  if (notes) {
    console.log(`Created ${notesPath}`);
  }
} finally {
  fs.rmSync(tmpRoot, { recursive: true, force: true });
}
