import { describe, expect, it } from 'vitest';
import { buildExecEnv, resolveAgyBinary } from '../src/core/agy-bridge.js';
import { resolveDataDir } from '../src/core/store.js';
import { detectDefaultShell, normalizeShellName } from '../src/cli/shell-init.js';

describe('cross-platform path & environment resolution', () => {
  it('resolves shared dataDir across macOS, Linux, and Windows', () => {
    expect(resolveDataDir('/custom/dir', 'linux', {})).toMatch(/custom[\\/]dir$/);

    expect(
      resolveDataDir(undefined, 'linux', { AGY_CPM_DATA_DIR: '/env/cpm' })
    ).toMatch(/env[\\/]cpm$/);

    expect(
      resolveDataDir(undefined, 'linux', { XDG_CONFIG_HOME: '/xdg/cfg' })
    ).toBe('/xdg/cfg/agy-claude-plugins');

    expect(resolveDataDir(undefined, 'darwin', {}, '/Users/alice')).toBe(
      '/Users/alice/.config/agy-claude-plugins'
    );

    expect(
      resolveDataDir(
        undefined,
        'win32',
        { APPDATA: 'C:\\Users\\alice\\AppData\\Roaming' },
        'C:\\Users\\alice'
      )
    ).toBe('C:\\Users\\alice\\AppData\\Roaming\\agy-claude-plugins');

    expect(resolveDataDir(undefined, 'win32', {}, 'C:\\Users\\alice')).toBe(
      'C:\\Users\\alice\\AppData\\Roaming\\agy-claude-plugins'
    );
  });

  it('builds child process env with OS-specific delimiter and preserves Windows Path casing', () => {
    const winEnv = buildExecEnv(
      'win32',
      { Path: 'C:\\Windows\\System32', LOCALAPPDATA: 'C:\\Users\\alice\\AppData\\Local' },
      'C:\\Users\\alice'
    );
    expect(winEnv.PATH).toBeUndefined();
    expect(winEnv.Path).toContain('C:\\Windows\\System32;');
    expect(winEnv.Path).toContain('C:\\Users\\alice\\AppData\\Local\\Programs\\Antigravity');

    const macEnv = buildExecEnv('darwin', { PATH: '/usr/bin:/bin' }, '/Users/alice');
    expect(macEnv.PATH).toContain('/usr/bin:/bin:/opt/homebrew/bin:/usr/local/bin:/Users/alice/.local/bin');
  });

  it('resolves agy binary across platforms', () => {
    expect(
      resolveAgyBinary(
        'win32',
        { AGY_BIN: 'D:\\Custom\\agy.exe' },
        (p) => p === 'D:\\Custom\\agy.exe',
        'C:\\Users\\alice'
      )
    ).toBe('D:\\Custom\\agy.exe');

    expect(
      resolveAgyBinary(
        'win32',
        { LOCALAPPDATA: 'C:\\Users\\alice\\AppData\\Local' },
        (p) => p === 'C:\\Users\\alice\\AppData\\Local\\Programs\\Antigravity\\agy.exe',
        'C:\\Users\\alice'
      )
    ).toBe('C:\\Users\\alice\\AppData\\Local\\Programs\\Antigravity\\agy.exe');

    expect(
      resolveAgyBinary(
        'linux',
        {},
        (p) => p === '/home/alice/.local/bin/agy',
        '/home/alice'
      )
    ).toBe('/home/alice/.local/bin/agy');
  });

  it('detects default shell and normalizes shell aliases', () => {
    expect(detectDefaultShell('win32', { SHELL: '/bin/bash' })).toBe('powershell');
    expect(detectDefaultShell('darwin', { SHELL: '/bin/zsh' })).toBe('zsh');
    expect(detectDefaultShell('linux', { SHELL: '/usr/bin/bash' })).toBe('bash');
    expect(detectDefaultShell('linux', { SHELL: '/usr/bin/fish' })).toBe('fish');

    expect(normalizeShellName('pwsh')).toBe('powershell');
    expect(normalizeShellName('ps1')).toBe('powershell');
    expect(normalizeShellName('PowerShell')).toBe('powershell');
    expect(normalizeShellName('unknown')).toBeNull();
  });
});
