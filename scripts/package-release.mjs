import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const repoRoot = process.cwd();
const pkgJson = JSON.parse(fs.readFileSync(path.join(repoRoot, 'package.json'), 'utf8'));
const version = pkgJson.version || '0.1.0';

const runtimeItems = [
  'plugin.json',
  'mcp_config.json',
  'README.md',
  'LICENSE',
  'assets',
  'skills',
  'bin',
  'dist',
];

for (const item of runtimeItems) {
  if (!fs.existsSync(path.join(repoRoot, item))) {
    console.error(`Missing "${item}". Run "npm run build" before packaging.`);
    process.exit(1);
  }
}

const releaseDir = path.join(repoRoot, 'release');
fs.mkdirSync(releaseDir, { recursive: true });

const archiveName = `claude-plugins-v${version}.zip`;
const archivePath = path.join(releaseDir, archiveName);
fs.rmSync(archivePath, { force: true });

const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'agy-cpm-release-'));

try {
  // Stage files directly at the zip root so `agy plugin validate <zip>` and `agy plugin install <zip>` work out of the box.
  for (const item of runtimeItems) {
    fs.cpSync(path.join(repoRoot, item), path.join(tmpRoot, item), { recursive: true });
  }
  if (process.platform !== 'win32') {
    fs.chmodSync(path.join(tmpRoot, 'bin', 'agy-cpm'), 0o755);
  }

  if (process.platform === 'win32') {
    const srcGlob = path.join(tmpRoot, '*');
    const escapedSrc = srcGlob.replace(/'/g, "''");
    const escapedDest = archivePath.replace(/'/g, "''");
    execFileSync(
      'powershell',
      [
        '-NoProfile',
        '-Command',
        `Compress-Archive -Path '${escapedSrc}' -DestinationPath '${escapedDest}' -Force`,
      ],
      { stdio: 'inherit', windowsHide: true }
    );
  } else {
    const zipBin = fs.existsSync('/usr/bin/zip') ? '/usr/bin/zip' : 'zip';
    execFileSync(zipBin, ['-rq', archivePath, '.'], { cwd: tmpRoot, stdio: 'inherit' });
  }

  const stat = fs.statSync(archivePath);
  console.log(`Created ${archivePath} (${stat.size} bytes)`);
} finally {
  fs.rmSync(tmpRoot, { recursive: true, force: true });
}
