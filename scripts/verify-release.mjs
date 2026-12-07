import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import {
  computeSha256File,
  parseSemver,
  verifyBundleDir,
} from './lib/release-utils.mjs';

function parseArgs(argv) {
  const opts = {};
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--tag' && argv[i + 1]) {
      opts.tag = argv[++i];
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
const errors = [];

if (typeof version !== 'string' || !parseSemver(version)) {
  errors.push(`Invalid package.json version "${version}"`);
}
if (pluginJson.version !== version) {
  errors.push(`Version mismatch: package.json="${version}", plugin.json="${pluginJson.version}"`);
}
if (opts.tag && opts.tag !== `v${version}`) {
  errors.push(`Tag mismatch: --tag="${opts.tag}", expected "v${version}"`);
}

const outDir = opts.outDir ? path.resolve(opts.outDir) : path.join(repoRoot, 'release');
const archiveName = `claude-plugins-v${version}.zip`;
const archivePath = path.join(outDir, archiveName);
const sumsPath = path.join(outDir, 'SHA256SUMS.txt');
const manifestPath = path.join(outDir, 'latest.json');

for (const filePath of [archivePath, sumsPath, manifestPath]) {
  if (!fs.existsSync(filePath)) {
    errors.push(`Missing release artifact: ${filePath}`);
  }
}

if (errors.length > 0) {
  for (const err of errors) console.error(`ERROR: ${err}`);
  process.exit(1);
}

const actualSha256 = computeSha256File(archivePath);
const actualSize = fs.statSync(archivePath).size;

const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
if (manifest.schemaVersion !== 1) {
  errors.push(`latest.json.schemaVersion must be 1 (got ${manifest.schemaVersion})`);
}
if (manifest.name !== 'claude-plugins') {
  errors.push(`latest.json.name must be "claude-plugins" (got "${manifest.name}")`);
}
if (manifest.version !== version) {
  errors.push(`latest.json.version "${manifest.version}" !== "${version}"`);
}
if (manifest.tag !== `v${version}`) {
  errors.push(`latest.json.tag "${manifest.tag}" !== "v${version}"`);
}
if (!manifest.asset || typeof manifest.asset !== 'object') {
  errors.push('latest.json.asset is missing');
} else {
  if (manifest.asset.name !== archiveName) {
    errors.push(`latest.json.asset.name "${manifest.asset.name}" !== "${archiveName}"`);
  }
  const expectedUrlSuffix = `/v${version}/${archiveName}`;
  if (typeof manifest.asset.url !== 'string' || !manifest.asset.url.endsWith(expectedUrlSuffix)) {
    errors.push(`latest.json.asset.url "${manifest.asset.url}" must end with "${expectedUrlSuffix}"`);
  }
  if (manifest.asset.sha256 !== actualSha256) {
    errors.push(`latest.json.asset.sha256 "${manifest.asset.sha256}" !== "${actualSha256}"`);
  }
  if (manifest.asset.size !== actualSize) {
    errors.push(`latest.json.asset.size ${manifest.asset.size} !== ${actualSize}`);
  }
}

const expectedAttestationName = `claude-plugins-v${version}.sigstore.json`;
const expectedAttestationUrlSuffix = `/v${version}/${expectedAttestationName}`;
if (!manifest.attestation || typeof manifest.attestation !== 'object') {
  errors.push('latest.json.attestation is missing');
} else {
  if (manifest.attestation.name !== expectedAttestationName) {
    errors.push(
      `latest.json.attestation.name "${manifest.attestation.name}" !== "${expectedAttestationName}"`
    );
  }
  if (
    typeof manifest.attestation.url !== 'string' ||
    !manifest.attestation.url.endsWith(expectedAttestationUrlSuffix)
  ) {
    errors.push(
      `latest.json.attestation.url "${manifest.attestation.url}" must end with "${expectedAttestationUrlSuffix}"`
    );
  }
}

const sumsContent = fs.readFileSync(sumsPath, 'utf8').trim();
const expectedSumLine = `${actualSha256}  ${archiveName}`;
if (sumsContent !== expectedSumLine) {
  errors.push(`SHA256SUMS.txt mismatch: expected "${expectedSumLine}", got "${sumsContent}"`);
}

const extractDir = fs.mkdtempSync(path.join(os.tmpdir(), 'agy-cpm-verify-zip-'));
try {
  if (process.platform === 'win32') {
    const escapedZip = archivePath.replace(/'/g, "''");
    const escapedDest = extractDir.replace(/'/g, "''");
    execFileSync(
      'powershell',
      [
        '-NoProfile',
        '-Command',
        `$ErrorActionPreference = 'Stop'; Add-Type -AssemblyName System.IO.Compression.FileSystem; [System.IO.Compression.ZipFile]::ExtractToDirectory('${escapedZip}', '${escapedDest}')`,
      ],
      { stdio: 'inherit', windowsHide: true }
    );
  } else {
    const unzipBin = fs.existsSync('/usr/bin/unzip') ? '/usr/bin/unzip' : 'unzip';
    execFileSync(unzipBin, ['-q', archivePath, '-d', extractDir], {
      stdio: 'inherit',
      windowsHide: true,
    });
  }

  const bundleCheck = verifyBundleDir(extractDir, { expectedVersion: version });
  if (!bundleCheck.ok) {
    errors.push(...bundleCheck.errors);
  }
} finally {
  fs.rmSync(extractDir, { recursive: true, force: true });
}

if (errors.length > 0) {
  console.error('Release verification failed:');
  for (const err of errors) {
    console.error(`  - ${err}`);
  }
  process.exit(1);
}

console.log(
  `Verified ${archiveName} (${actualSize} bytes, sha256: ${actualSha256}), SHA256SUMS.txt, and latest.json.`
);
