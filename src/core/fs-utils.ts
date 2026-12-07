import fs from 'node:fs';
import path from 'node:path';

/**
 * Copy a symlink safely, falling back to copying the resolved target when
 * symlinks are disallowed (e.g. Windows without Developer Mode).
 */
export function copySymlinkOrTarget(srcPath: string, destPath: string): void {
  const linkTarget = fs.readlinkSync(srcPath);
  try {
    fs.symlinkSync(linkTarget, destPath);
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    if (code !== 'EPERM' && code !== 'ENOTSUP' && code !== 'EACCES') {
      throw err;
    }
    const resolved = path.resolve(path.dirname(srcPath), linkTarget);
    if (!fs.existsSync(resolved)) return;
    const stat = fs.statSync(resolved);
    if (stat.isDirectory()) {
      copyDirSync(resolved, destPath);
    } else if (stat.isFile()) {
      fs.copyFileSync(resolved, destPath);
    }
  }
}

/**
 * Recursively copy a directory, optionally skipping specific entry names.
 */
export function copyDirSync(
  src: string,
  dest: string,
  skipNames: Set<string> = new Set()
): void {
  fs.mkdirSync(dest, { recursive: true });
  for (const item of fs.readdirSync(src, { withFileTypes: true })) {
    if (skipNames.has(item.name)) continue;
    const srcPath = path.join(src, item.name);
    const destPath = path.join(dest, item.name);
    if (item.isDirectory()) {
      copyDirSync(srcPath, destPath, skipNames);
    } else if (item.isFile()) {
      fs.copyFileSync(srcPath, destPath);
    } else if (item.isSymbolicLink()) {
      copySymlinkOrTarget(srcPath, destPath);
    }
  }
}
