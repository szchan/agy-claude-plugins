import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { bumpSemver, extractChangelogSection } from './lib/release-utils.mjs';

const args = process.argv.slice(2);
const dryRun = args.includes('--dry-run');
const allowDirty = args.includes('--allow-dirty');
const targetArg = args.find((a) => !a.startsWith('-'));

if (!targetArg) {
  console.error(
    'Usage: node scripts/release-prepare.mjs <patch|minor|major|x.y.z> [--dry-run] [--allow-dirty]'
  );
  process.exit(1);
}

const repoRoot = process.cwd();

function resolveGitBin() {
  if (process.platform === 'win32') return 'git';
  for (const candidate of ['/opt/homebrew/bin/git', '/usr/local/bin/git', '/usr/bin/git']) {
    if (fs.existsSync(candidate)) return candidate;
  }
  return 'git';
}

const gitBin = resolveGitBin();

function gitOutput(gitArgs) {
  return execFileSync(gitBin, gitArgs, {
    cwd: repoRoot,
    encoding: 'utf8',
    windowsHide: true,
  }).trim();
}

const status = gitOutput(['status', '--porcelain']);
if (status && !allowDirty) {
  console.error(
    'Working tree is not clean. Commit or stash changes first, or pass --allow-dirty.'
  );
  process.exit(1);
}

const currentBranch = gitOutput(['branch', '--show-current']);
if (currentBranch === 'main') {
  console.warn(
    'WARNING: You are currently on "main". Recommended workflow is to prepare releases on "develop" or a "release/*" branch and merge via PR.'
  );
}

const pkgPath = path.join(repoRoot, 'package.json');
const pluginPath = path.join(repoRoot, 'plugin.json');
const lockPath = path.join(repoRoot, 'package-lock.json');
const changelogPath = path.join(repoRoot, 'CHANGELOG.md');

const pkgJson = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
const pluginJson = JSON.parse(fs.readFileSync(pluginPath, 'utf8'));
const currentVersion = pkgJson.version;
const nextVersion = bumpSemver(currentVersion, targetArg);

if (nextVersion === currentVersion) {
  console.error(`Target version "${nextVersion}" is identical to current version "${currentVersion}".`);
  process.exit(1);
}

const today = new Date().toISOString().slice(0, 10);

function updateChangelog(raw) {
  if (extractChangelogSection(raw, nextVersion) !== null) {
    return { updated: raw, changed: false };
  }
  const unreleasedMatch = /^##\s+\[Unreleased\]\s*$/m.exec(raw);
  if (!unreleasedMatch) {
    return { updated: raw, changed: false };
  }
  const afterHeaderIdx = unreleasedMatch.index + unreleasedMatch[0].length;
  const rest = raw.slice(afterHeaderIdx);
  const nextSectionMatch = /\n##\s+\[/.exec(rest);
  const body = nextSectionMatch ? rest.slice(0, nextSectionMatch.index).trim() : rest.trim();
  const tail = nextSectionMatch ? rest.slice(nextSectionMatch.index + 1) : '';

  const releaseBody = body || '### Changed\n- Release preparation.';
  const prefix = raw.slice(0, afterHeaderIdx);
  const updated = `${prefix}\n\n## [${nextVersion}] - ${today}\n\n${releaseBody}\n\n${tail}`.replace(
    /\n{3,}/g,
    '\n\n'
  );
  return { updated, changed: true };
}

console.log(`Preparing release ${currentVersion} -> ${nextVersion}${dryRun ? ' (dry-run)' : ''}`);
console.log(`  Branch:       ${currentBranch || '(detached)'}`);
console.log(`  package.json: ${currentVersion} -> ${nextVersion}`);
console.log(`  plugin.json:  ${pluginJson.version} -> ${nextVersion}`);
if (fs.existsSync(lockPath)) {
  console.log(`  package-lock: ${currentVersion} -> ${nextVersion}`);
}

let nextChangelog = null;
if (fs.existsSync(changelogPath)) {
  const rawChangelog = fs.readFileSync(changelogPath, 'utf8');
  const res = updateChangelog(rawChangelog);
  if (res.changed) {
    nextChangelog = res.updated;
    console.log(`  CHANGELOG.md: move [Unreleased] -> [${nextVersion}] - ${today}`);
  } else {
    console.log(`  CHANGELOG.md: section [${nextVersion}] already present or [Unreleased] missing`);
  }
}

if (!dryRun) {
  pkgJson.version = nextVersion;
  fs.writeFileSync(pkgPath, JSON.stringify(pkgJson, null, 2) + '\n', 'utf8');

  pluginJson.version = nextVersion;
  fs.writeFileSync(pluginPath, JSON.stringify(pluginJson, null, 2) + '\n', 'utf8');

  if (fs.existsSync(lockPath)) {
    const lockJson = JSON.parse(fs.readFileSync(lockPath, 'utf8'));
    lockJson.version = nextVersion;
    if (lockJson.packages && lockJson.packages['']) {
      lockJson.packages[''].version = nextVersion;
    }
    fs.writeFileSync(lockPath, JSON.stringify(lockJson, null, 2) + '\n', 'utf8');
  }

  if (nextChangelog !== null) {
    fs.writeFileSync(changelogPath, nextChangelog, 'utf8');
  }
}

console.log('\nNext steps:');
console.log('  1. Review CHANGELOG.md');
console.log('  2. Run verification gates:');
console.log(
  '     npm run typecheck && npm run build && npm test && npm run validate && npm run package:zip && npm run verify:release'
);
console.log('  3. Commit on develop and open a PR to main:');
console.log(`     git add package.json plugin.json package-lock.json CHANGELOG.md`);
console.log(`     git commit -m "chore(release): prepare v${nextVersion}"`);
console.log('  4. After the PR is merged into main, tag the merge commit on main:');
console.log(`     git checkout main && git pull origin main && git tag v${nextVersion} && git push origin v${nextVersion}`);
console.log('     (GitHub Actions will build, attest with SLSA provenance, and publish the Release.)');
