import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { RUNTIME_ITEMS, verifyBundleDir } from './lib/release-utils.mjs';

const repoRoot = process.cwd();
const pkgJson = JSON.parse(fs.readFileSync(path.join(repoRoot, 'package.json'), 'utf8'));
const pluginJson = JSON.parse(fs.readFileSync(path.join(repoRoot, 'plugin.json'), 'utf8'));

if (pkgJson.version !== pluginJson.version) {
  console.error(
    `Version mismatch: package.json="${pkgJson.version}" vs plugin.json="${pluginJson.version}".`
  );
  process.exit(1);
}

for (const item of RUNTIME_ITEMS) {
  if (!fs.existsSync(path.join(repoRoot, item))) {
    console.error(`Missing "${item}". Run "npm run build" first.`);
    process.exit(1);
  }
}

function resolveAgyBin() {
  if (process.env.AGY_BIN && fs.existsSync(process.env.AGY_BIN)) {
    return process.env.AGY_BIN;
  }
  const homedir = os.homedir();
  const candidates =
    process.platform === 'win32'
      ? [
          path.win32.join(
            process.env.LOCALAPPDATA || path.win32.join(homedir, 'AppData', 'Local'),
            'Programs',
            'Antigravity',
            'agy.exe'
          ),
          path.win32.join(
            process.env.LOCALAPPDATA || path.win32.join(homedir, 'AppData', 'Local'),
            'Programs',
            'antigravity',
            'agy.exe'
          ),
          path.win32.join(
            process.env.LOCALAPPDATA || path.win32.join(homedir, 'AppData', 'Local'),
            'Programs',
            'Antigravity',
            'bin',
            'agy.cmd'
          ),
          path.win32.join(homedir, '.local', 'bin', 'agy.exe'),
          path.win32.join(
            process.env.APPDATA || path.win32.join(homedir, 'AppData', 'Roaming'),
            'npm',
            'agy.cmd'
          ),
          path.win32.join(homedir, 'scoop', 'shims', 'agy.exe'),
        ]
      : [
          '/opt/homebrew/bin/agy',
          '/usr/local/bin/agy',
          path.posix.join(homedir, '.local', 'bin', 'agy'),
          path.posix.join(homedir, '.cargo', 'bin', 'agy'),
        ];

  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) return candidate;
  }
  return 'agy';
}

const tmpParent = fs.mkdtempSync(path.join(os.tmpdir(), 'agy-cpm-validate-'));
const stagedDir = path.join(tmpParent, 'claude-plugins');
fs.mkdirSync(stagedDir, { recursive: true });

try {
  for (const item of RUNTIME_ITEMS) {
    fs.cpSync(path.join(repoRoot, item), path.join(stagedDir, item), { recursive: true });
  }
  if (process.platform !== 'win32') {
    fs.chmodSync(path.join(stagedDir, 'bin', 'agy-cpm'), 0o755);
  }

  const check = verifyBundleDir(stagedDir, { expectedVersion: pkgJson.version });
  if (!check.ok) {
    console.error('Staged bundle failed offline validation:');
    for (const err of check.errors) {
      console.error(`  - ${err}`);
    }
    process.exit(1);
  }

  const agyBin = resolveAgyBin();
  const isWin = process.platform === 'win32';
  const needsCmd = isWin && (/\.(cmd|bat)$/i.test(agyBin) || !/\.exe$/i.test(agyBin));
  const file = needsCmd ? process.env.ComSpec || 'cmd.exe' : agyBin;
  const args = ['plugin', 'validate', '--strict', stagedDir];
  const execArgs = needsCmd ? ['/d', '/c', agyBin, ...args] : args;

  execFileSync(file, execArgs, { stdio: 'inherit', windowsHide: true });
} finally {
  fs.rmSync(tmpParent, { recursive: true, force: true });
}
