import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import type { AgyInstalledPlugin } from './types.js';

const execFileAsync = promisify(execFile);

export interface AgyBridge {
  listPlugins(): Promise<AgyInstalledPlugin[]>;
  installPlugin(pluginDir: string): Promise<string>;
  uninstallPlugin(name: string): Promise<string>;
  enablePlugin(name: string): Promise<string>;
  disablePlugin(name: string): Promise<string>;
}

/**
 * Resolve the path to the Antigravity CLI (`agy`) across macOS, Linux, and Windows.
 */
export function resolveAgyBinary(
  platform: NodeJS.Platform = process.platform,
  env: NodeJS.ProcessEnv = process.env,
  existsSync: (p: string) => boolean = fs.existsSync,
  homedir: string = os.homedir()
): string {
  if (env.AGY_BIN && existsSync(env.AGY_BIN)) {
    return env.AGY_BIN;
  }

  const candidates: string[] = [];
  if (platform === 'win32') {
    const localAppData = env.LOCALAPPDATA || path.win32.join(homedir, 'AppData', 'Local');
    const appData = env.APPDATA || path.win32.join(homedir, 'AppData', 'Roaming');
    candidates.push(
      path.win32.join(localAppData, 'Programs', 'Antigravity', 'agy.exe'),
      path.win32.join(localAppData, 'Programs', 'antigravity', 'agy.exe'),
      path.win32.join(localAppData, 'Programs', 'Antigravity', 'bin', 'agy.cmd'),
      path.win32.join(homedir, '.local', 'bin', 'agy.exe'),
      path.win32.join(appData, 'npm', 'agy.cmd'),
      path.win32.join(homedir, 'scoop', 'shims', 'agy.exe')
    );
  } else {
    candidates.push(
      '/opt/homebrew/bin/agy',
      '/usr/local/bin/agy',
      path.posix.join(homedir, '.local', 'bin', 'agy'),
      path.posix.join(homedir, '.cargo', 'bin', 'agy')
    );
  }

  for (const candidate of candidates) {
    if (existsSync(candidate)) {
      return candidate;
    }
  }
  return 'agy';
}

/**
 * Build a child-process environment with platform-appropriate PATH delimiter
 * and extra user binary locations, preserving Windows `Path` key casing.
 */
export function buildExecEnv(
  platform: NodeJS.Platform = process.platform,
  env: NodeJS.ProcessEnv = process.env,
  homedir: string = os.homedir()
): NodeJS.ProcessEnv {
  const delimiter = platform === 'win32' ? ';' : ':';
  const pathKey =
    Object.keys(env).find((k) => k.toLowerCase() === 'path') || 'PATH';
  const existingPath = env[pathKey] || '';

  const extraDirs: string[] = [];
  if (platform === 'win32') {
    const localAppData = env.LOCALAPPDATA || path.win32.join(homedir, 'AppData', 'Local');
    const appData = env.APPDATA || path.win32.join(homedir, 'AppData', 'Roaming');
    extraDirs.push(
      path.win32.join(localAppData, 'Programs', 'Antigravity'),
      path.win32.join(localAppData, 'Programs', 'Antigravity', 'bin'),
      path.win32.join(homedir, '.local', 'bin'),
      path.win32.join(appData, 'npm'),
      path.win32.join(homedir, 'scoop', 'shims')
    );
  } else {
    extraDirs.push(
      '/opt/homebrew/bin',
      '/usr/local/bin',
      path.posix.join(homedir, '.local', 'bin'),
      path.posix.join(homedir, '.cargo', 'bin')
    );
  }

  const segments = existingPath.split(delimiter).filter(Boolean);
  const normalizedExisting = new Set(
    platform === 'win32' ? segments.map((s) => s.toLowerCase()) : segments
  );
  for (const dir of extraDirs) {
    const key = platform === 'win32' ? dir.toLowerCase() : dir;
    if (!normalizedExisting.has(key)) {
      segments.push(dir);
      normalizedExisting.add(key);
    }
  }

  return {
    ...env,
    [pathKey]: segments.join(delimiter),
  };
}

export function parseAgyPluginListJson(rawStdout: string): AgyInstalledPlugin[] {
  const trimmed = rawStdout.trim();
  if (!trimmed) return [];
  const parsed = JSON.parse(trimmed) as unknown;
  const items = Array.isArray(parsed)
    ? parsed
    : parsed && typeof parsed === 'object' && Array.isArray((parsed as { plugins?: unknown }).plugins)
      ? ((parsed as { plugins: unknown[] }).plugins)
      : [];

  const result: AgyInstalledPlugin[] = [];
  for (const item of items) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const name = typeof rec.name === 'string' ? rec.name : '';
    const itemPath = typeof rec.path === 'string' ? rec.path : undefined;
    const dir =
      typeof rec.dir === 'string'
        ? rec.dir
        : itemPath
          ? path.basename(itemPath)
          : name;
    if (!name && !dir) continue;
    const enabled =
      typeof rec.enabled === 'boolean'
        ? rec.enabled
        : typeof rec.disabled === 'boolean'
          ? !rec.disabled
          : true;
    result.push({
      name: name || dir,
      dir: dir || name,
      path: itemPath,
      enabled,
      version: typeof rec.version === 'string' ? rec.version : undefined,
      description: typeof rec.description === 'string' ? rec.description : undefined,
    });
  }
  return result;
}

export class CliAgyBridge implements AgyBridge {
  private readonly agyBin: string;

  constructor(agyBin?: string) {
    this.agyBin = agyBin || resolveAgyBinary();
  }

  getBinaryPath(): string {
    return this.agyBin;
  }

  private async runAgy(args: string[]): Promise<string> {
    try {
      const isWin = process.platform === 'win32';
      const needsCmd =
        isWin &&
        (/\.(cmd|bat)$/i.test(this.agyBin) || !/\.exe$/i.test(this.agyBin));
      const file = needsCmd ? process.env.ComSpec || 'cmd.exe' : this.agyBin;
      const execArgs = needsCmd ? ['/d', '/c', this.agyBin, ...args] : args;

      const { stdout, stderr } = await execFileAsync(file, execArgs, {
        env: buildExecEnv(),
        timeout: 60000,
        windowsHide: true,
      });
      return (stdout || stderr || '').trim();
    } catch (err) {
      const e = err as { stderr?: string; stdout?: string; message?: string };
      const detail = (e.stderr || e.stdout || e.message || String(err)).trim();
      throw new Error(`agy ${args.join(' ')} failed: ${detail}`);
    }
  }

  async getVersion(): Promise<string | null> {
    try {
      const out = await this.runAgy(['--version']);
      return out.split(/\r?\n/)[0]?.trim() || 'available';
    } catch {
      try {
        await this.runAgy(['help']);
        return 'available';
      } catch {
        return null;
      }
    }
  }

  async listPlugins(): Promise<AgyInstalledPlugin[]> {
    const out = await this.runAgy(['plugin', 'list', '--json']);
    try {
      return parseAgyPluginListJson(out);
    } catch {
      // Fallback: if `agy plugin list --json` prints an error string on stdout or non-JSON
      return [];
    }
  }

  async installPlugin(pluginDir: string): Promise<string> {
    return this.runAgy(['plugin', 'install', pluginDir]);
  }

  async uninstallPlugin(name: string): Promise<string> {
    return this.runAgy(['plugin', 'uninstall', name]);
  }

  async enablePlugin(name: string): Promise<string> {
    return this.runAgy(['plugin', 'enable', name]);
  }

  async disablePlugin(name: string): Promise<string> {
    return this.runAgy(['plugin', 'disable', name]);
  }
}
