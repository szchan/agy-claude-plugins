import { execFile } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { buildExecEnv, CliAgyBridge } from '../core/agy-bridge.js';
import { ClaudePluginManager } from '../core/manager.js';
import {
  MAX_UPDATE_CHECK_INTERVAL_HOURS,
  MIN_UPDATE_CHECK_INTERVAL_HOURS,
} from '../core/store.js';
import type { PluginSettings } from '../core/types.js';
import { APP_VERSION } from '../core/version.js';
import {
  detectDefaultShell,
  generateShellInit,
  normalizeShellName,
} from './shell-init.js';

const execFileAsync = promisify(execFile);

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const HELP_TEXT = `agy-cpm — Claude Code Plugin Marketplace Manager for Antigravity

Usage:
  agy-cpm marketplace list [--json]
  agy-cpm marketplace add <owner/repo | url | path> [--id <slug>]
  agy-cpm marketplace remove <id>
  agy-cpm marketplace update [id]

  agy-cpm search [query] [--marketplace <id>] [--json]
  agy-cpm inspect <plugin[@marketplace] | owner/repo | url | path> [--marketplace <id>] [--ref <ref>] [--subpath <dir>] [--name <target>] [--no-prefix] [--json]
  agy-cpm install <plugin[@marketplace] | owner/repo | url | path> [--marketplace <id>] [--ref <ref>] [--subpath <dir>] [--name <target>] [--no-prefix] [--dry-run]
  agy-cpm uninstall <name>
  agy-cpm enable <name>
  agy-cpm disable <name>
  agy-cpm list [--json]

  agy-cpm shell-init [zsh|bash|fish|powershell]
  agy-cpm self-update [--check] [--force] [--json]
  agy-cpm config [list | get <key> | set <key> <value> | reset] [--json]
  agy-cpm doctor [--json]
  agy-cpm --version
  agy-cpm help

Examples:
  agy-cpm marketplace add anthropics/skills
  agy-cpm search review --marketplace claude-plugins-official
  agy-cpm install code-review@claude-plugins-official
  agy-cpm install owner/claude-plugin --ref main
  agy-cpm install ./my-local-plugin --name custom-plugin
  eval "$(agy-cpm shell-init zsh)"                             # macOS / Linux
  Invoke-Expression (& agy-cpm shell-init powershell | Out-String)  # Windows
`;

export interface CliRunResult {
  exitCode: number;
  stdout: string;
  stderr: string;
}

function parseFlags(args: string[]): { positional: string[]; flags: Record<string, string | boolean> } {
  const positional: string[] = [];
  const flags: Record<string, string | boolean> = {};
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg.startsWith('--')) {
      const key = arg.slice(2);
      const next = args[i + 1];
      if (
        next &&
        !next.startsWith('--') &&
        ['id', 'marketplace', 'name', 'ref', 'subpath', 'data-dir'].includes(key)
      ) {
        flags[key] = next;
        i++;
      } else {
        flags[key] = true;
      }
    } else {
      positional.push(arg);
    }
  }
  return { positional, flags };
}

function resolveBinEntryPath(platform: NodeJS.Platform = process.platform): string {
  const binName = platform === 'win32' ? 'agy-cpm.cmd' : 'agy-cpm';
  return path.resolve(__dirname, '../bin', binName);
}

function resolveConfigKey(rawKey: string): keyof PluginSettings | null {
  const normalized = rawKey.trim().toLowerCase().replace(/[_-]/g, '');
  if (normalized === 'autocheckupdates') return 'autoCheckUpdates';
  if (normalized === 'autoupdate') return 'autoUpdate';
  if (normalized === 'updatecheckintervalhours' || normalized === 'interval') {
    return 'updateCheckIntervalHours';
  }
  return null;
}

function parseBooleanConfigValue(raw: string): boolean | null {
  const normalized = raw.trim().toLowerCase();
  if (['true', '1', 'yes', 'on'].includes(normalized)) return true;
  if (['false', '0', 'no', 'off'].includes(normalized)) return false;
  return null;
}

function parseIntervalConfigValue(raw: string): number | null {
  if (!/^\d+$/.test(raw.trim())) return null;
  const num = Number(raw.trim());
  if (
    !Number.isInteger(num) ||
    num < MIN_UPDATE_CHECK_INTERVAL_HOURS ||
    num > MAX_UPDATE_CHECK_INTERVAL_HOURS
  ) {
    return null;
  }
  return num;
}

async function checkGitVersion(): Promise<string | null> {
  const candidates =
    process.platform === 'win32'
      ? ['git']
      : ['/usr/bin/git', '/opt/homebrew/bin/git', '/usr/local/bin/git', 'git'];
  const env = buildExecEnv();
  for (const gitBin of candidates) {
    try {
      const { stdout } = await execFileAsync(gitBin, ['--version'], {
        env,
        timeout: 5000,
        windowsHide: true,
      });
      return stdout.trim() || 'available';
    } catch {
      // try next candidate
    }
  }
  return null;
}

export async function runCli(
  argv: string[],
  managerOverride?: ClaudePluginManager
): Promise<CliRunResult> {
  const { positional, flags } = parseFlags(argv);
  const cmd = positional[0];

  if (!flags['is-claude-marketplace'] && (cmd === 'version' || cmd === '-v' || flags.version)) {
    return { exitCode: 0, stdout: `${APP_VERSION}\n`, stderr: '' };
  }

  if (!flags['is-claude-marketplace'] && (!cmd || cmd === 'help' || flags.help || cmd === '-h')) {
    return { exitCode: 0, stdout: HELP_TEXT, stderr: '' };
  }

  if (!flags['is-claude-marketplace'] && cmd === 'shell-init') {
    const rawShell = positional[1];
    const shell = rawShell ? normalizeShellName(rawShell) : detectDefaultShell();
    if (!shell) {
      return {
        exitCode: 1,
        stdout: '',
        stderr: `Unsupported shell "${rawShell}". Supported: zsh, bash, fish, powershell (pwsh).\n`,
      };
    }
    const binPath = resolveBinEntryPath();
    return {
      exitCode: 0,
      stdout: generateShellInit(shell, binPath),
      stderr: '',
    };
  }

  const dataDir = typeof flags['data-dir'] === 'string' ? flags['data-dir'] : undefined;
  const manager = managerOverride || new ClaudePluginManager({ dataDir });
  const asJson = Boolean(flags.json);

  // Fast internal check for shell shim
  if (flags['is-claude-marketplace']) {
    const mpId = positional[0] || '';
    const ok = Boolean(mpId && manager.isRegisteredClaudeMarketplace(mpId));
    return { exitCode: ok ? 0 : 1, stdout: '', stderr: '' };
  }

  try {
    if (cmd === 'doctor') {
      const bridge = manager.agy instanceof CliAgyBridge ? manager.agy : new CliAgyBridge();
      const [agyVersion, gitVersion] = await Promise.all([
        bridge.getVersion(),
        checkGitVersion(),
      ]);
      const marketplaces = manager.listMarketplaces();
      const settings = manager.getSettings();
      const info = {
        pluginVersion: APP_VERSION,
        platform: process.platform,
        arch: process.arch,
        nodeVersion: process.version,
        agyBinary: bridge.getBinaryPath(),
        agyReachable: Boolean(agyVersion),
        agyVersion,
        gitVersion,
        gitAvailable: Boolean(gitVersion),
        dataDir: manager.store.dataDir,
        settingsFile: manager.store.settingsFile,
        settings,
        marketplacesCount: marketplaces.length,
        cliBinPath: resolveBinEntryPath(),
      };

      if (asJson) {
        return { exitCode: 0, stdout: JSON.stringify(info, null, 2) + '\n', stderr: '' };
      }

      const lines = [
        `Plugin:        claude-plugins v${info.pluginVersion}`,
        `Platform:      ${info.platform} (${info.arch})`,
        `Node.js:       ${info.nodeVersion}`,
        `agy CLI:       ${info.agyBinary} (${info.agyReachable ? info.agyVersion : 'NOT FOUND / unreachable'})`,
        `git:           ${info.gitAvailable ? info.gitVersion : 'NOT FOUND'}`,
        `Data Dir:      ${info.dataDir}`,
        `Config File:   ${info.settingsFile}`,
        `Auto Updates:  check=${settings.autoCheckUpdates}, install=${settings.autoUpdate}, interval=${settings.updateCheckIntervalHours}h`,
        `Marketplaces:  ${info.marketplacesCount} registered`,
        `agy-cpm Bin:   ${info.cliBinPath}`,
      ];
      return { exitCode: 0, stdout: lines.join('\n') + '\n', stderr: '' };
    }

    if (cmd === 'self-update') {
      const checkOnly = Boolean(flags.check);
      const force = Boolean(flags.force);

      if (checkOnly) {
        const status = await manager.checkSelfUpdate({ force: true });
        if (asJson) {
          return {
            exitCode: status.state === 'error' ? 1 : 0,
            stdout: JSON.stringify(status, null, 2) + '\n',
            stderr: '',
          };
        }
        if (status.state === 'error') {
          return {
            exitCode: 1,
            stdout: '',
            stderr: `Error: ${status.error || 'Failed to check for updates.'}\n`,
          };
        }
        if (status.updateAvailable && status.manifest) {
          const lines = [
            `Update available: v${status.currentVersion} -> v${status.manifest.version}`,
            `Release: ${status.manifest.releaseUrl}`,
          ];
          if (status.manifest.notes) {
            lines.push('', status.manifest.notes);
          }
          lines.push('', 'Run "agy-cpm self-update" to install with SLSA + SHA-256 verification.');
          return { exitCode: 0, stdout: lines.join('\n') + '\n', stderr: '' };
        }
        if (status.restartRequired && status.installedPendingVersion) {
          return {
            exitCode: 0,
            stdout: `Update v${status.installedPendingVersion} is already installed. Restart Antigravity to load it (running v${status.currentVersion}).\n`,
            stderr: '',
          };
        }
        return {
          exitCode: 0,
          stdout: `claude-plugins v${status.currentVersion} is up to date.\n`,
          stderr: '',
        };
      }

      const result = await manager.applySelfUpdate({ force });
      if (asJson) {
        return { exitCode: 0, stdout: JSON.stringify(result, null, 2) + '\n', stderr: '' };
      }
      if (!result.updated) {
        if (result.restartRequired) {
          return {
            exitCode: 0,
            stdout: `Update v${result.newVersion} is already installed. Restart Antigravity to load it (running v${result.previousVersion}).\n`,
            stderr: '',
          };
        }
        return {
          exitCode: 0,
          stdout: `claude-plugins v${result.previousVersion} is already up to date.\n`,
          stderr: '',
        };
      }
      const slsaLine = result.attestation
        ? `SLSA provenance verified (${result.attestation.signerWorkflow} @ ${result.attestation.sourceRef}).`
        : 'SHA-256 verified.';
      return {
        exitCode: 0,
        stdout: `Updated claude-plugins v${result.previousVersion} -> v${result.newVersion}. ${slsaLine}\nRestart Antigravity Desktop / reload MCP server to activate the new version.\n`,
        stderr: '',
      };
    }

    if (cmd === 'config' || cmd === 'settings') {
      const sub = positional[1] || 'list';

      if (sub === 'list') {
        const settings = manager.getSettings();
        if (asJson) {
          return {
            exitCode: 0,
            stdout: JSON.stringify({ settingsFile: manager.store.settingsFile, settings }, null, 2) + '\n',
            stderr: '',
          };
        }
        const lines = [
          `Config File: ${manager.store.settingsFile}`,
          `autoCheckUpdates: ${settings.autoCheckUpdates}`,
          `autoUpdate: ${settings.autoUpdate}`,
          `updateCheckIntervalHours: ${settings.updateCheckIntervalHours}`,
        ];
        return { exitCode: 0, stdout: lines.join('\n') + '\n', stderr: '' };
      }

      if (sub === 'get') {
        const rawKey = positional[2];
        if (!rawKey) {
          return { exitCode: 1, stdout: '', stderr: 'Usage: agy-cpm config get <key>\n' };
        }
        const key = resolveConfigKey(rawKey);
        if (!key) {
          return {
            exitCode: 1,
            stdout: '',
            stderr: `Unknown config key "${rawKey}". Valid keys: autoCheckUpdates, autoUpdate, updateCheckIntervalHours.\n`,
          };
        }
        const settings = manager.getSettings();
        const value = settings[key];
        if (asJson) {
          return { exitCode: 0, stdout: JSON.stringify({ key, value }, null, 2) + '\n', stderr: '' };
        }
        return { exitCode: 0, stdout: `${value}\n`, stderr: '' };
      }

      if (sub === 'set') {
        const rawKey = positional[2];
        const rawVal = positional[3];
        if (!rawKey || rawVal === undefined) {
          return {
            exitCode: 1,
            stdout: '',
            stderr: 'Usage: agy-cpm config set <key> <value>\n',
          };
        }
        const key = resolveConfigKey(rawKey);
        if (!key) {
          return {
            exitCode: 1,
            stdout: '',
            stderr: `Unknown config key "${rawKey}". Valid keys: autoCheckUpdates, autoUpdate, updateCheckIntervalHours.\n`,
          };
        }
        let patch: Partial<PluginSettings>;
        if (key === 'updateCheckIntervalHours') {
          const parsed = parseIntervalConfigValue(rawVal);
          if (parsed === null) {
            return {
              exitCode: 1,
              stdout: '',
              stderr: `Invalid interval "${rawVal}". Expected an integer between ${MIN_UPDATE_CHECK_INTERVAL_HOURS} and ${MAX_UPDATE_CHECK_INTERVAL_HOURS}.\n`,
            };
          }
          patch = { updateCheckIntervalHours: parsed };
        } else {
          const parsed = parseBooleanConfigValue(rawVal);
          if (parsed === null) {
            return {
              exitCode: 1,
              stdout: '',
              stderr: `Invalid boolean value "${rawVal}" for ${key}. Use true or false.\n`,
            };
          }
          patch = key === 'autoCheckUpdates' ? { autoCheckUpdates: parsed } : { autoUpdate: parsed };
        }
        const updated = manager.updateSettings(patch);
        if (asJson) {
          return {
            exitCode: 0,
            stdout: JSON.stringify({ settingsFile: manager.store.settingsFile, settings: updated }, null, 2) + '\n',
            stderr: '',
          };
        }
        return { exitCode: 0, stdout: `Set ${key} = ${updated[key]}\n`, stderr: '' };
      }

      if (sub === 'reset') {
        const settings = manager.resetSettings();
        if (asJson) {
          return {
            exitCode: 0,
            stdout: JSON.stringify({ settingsFile: manager.store.settingsFile, settings }, null, 2) + '\n',
            stderr: '',
          };
        }
        return { exitCode: 0, stdout: 'Reset settings to defaults.\n', stderr: '' };
      }

      return {
        exitCode: 1,
        stdout: '',
        stderr: `Unknown config subcommand "${sub}". Use list, get, set, or reset.\n`,
      };
    }

    if (cmd === 'marketplace' || cmd === 'mp') {
      const sub = positional[1] || 'list';

      if (sub === 'list') {
        const list = manager.listMarketplaces();
        if (asJson) {
          return { exitCode: 0, stdout: JSON.stringify(list, null, 2) + '\n', stderr: '' };
        }
        const lines = list.map(
          (m) =>
            `${m.id}\t${m.displayName}\t${m.source}\t${m.builtin ? 'built-in' : 'custom'}`
        );
        return { exitCode: 0, stdout: lines.join('\n') + '\n', stderr: '' };
      }

      if (sub === 'add') {
        const source = positional[2];
        if (!source) {
          return {
            exitCode: 1,
            stdout: '',
            stderr: 'Usage: agy-cpm marketplace add <owner/repo | url | path> [--id <slug>]\n',
          };
        }
        const customId = typeof flags.id === 'string' ? flags.id : undefined;
        const added = await manager.addMarketplace(source, customId);
        if (asJson) {
          return { exitCode: 0, stdout: JSON.stringify(added, null, 2) + '\n', stderr: '' };
        }
        return {
          exitCode: 0,
          stdout: `Added marketplace "${added.id}" (${added.source})\n`,
          stderr: '',
        };
      }

      if (sub === 'remove' || sub === 'rm') {
        const id = positional[2];
        if (!id) {
          return { exitCode: 1, stdout: '', stderr: 'Usage: agy-cpm marketplace remove <id>\n' };
        }
        const removed = manager.removeMarketplace(id);
        if (!removed) {
          return { exitCode: 1, stdout: '', stderr: `Marketplace "${id}" not found.\n` };
        }
        return { exitCode: 0, stdout: `Removed marketplace "${id}".\n`, stderr: '' };
      }

      if (sub === 'update' || sub === 'refresh') {
        const id = positional[2];
        const results = await manager.refreshMarketplaces(id);
        if (asJson) {
          return { exitCode: 0, stdout: JSON.stringify(results, null, 2) + '\n', stderr: '' };
        }
        const lines = results.map((r) =>
          r.error ? `${r.id}: ERROR (${r.error})` : `${r.id}: ${r.count} plugins`
        );
        return { exitCode: 0, stdout: lines.join('\n') + '\n', stderr: '' };
      }

      return {
        exitCode: 1,
        stdout: '',
        stderr: `Unknown marketplace subcommand "${sub}". Use list, add, remove, or update.\n`,
      };
    }

    if (cmd === 'search') {
      const query = positional[1] || '';
      const mpId = typeof flags.marketplace === 'string' ? flags.marketplace : undefined;
      const results = await manager.searchPlugins(query, mpId);
      if (asJson) {
        return { exitCode: 0, stdout: JSON.stringify(results, null, 2) + '\n', stderr: '' };
      }
      if (results.length === 0) {
        return { exitCode: 0, stdout: 'No matching Claude plugins found.\n', stderr: '' };
      }
      const lines = results.map((p) => {
        const status = p.installed ? (p.enabled ? ' [enabled]' : ' [disabled]') : '';
        return `${p.name}@${p.marketplaceId}${status} — ${p.description}`;
      });
      return { exitCode: 0, stdout: lines.join('\n') + '\n', stderr: '' };
    }

    if (cmd === 'inspect') {
      const target = positional[1];
      if (!target) {
        return {
          exitCode: 1,
          stdout: '',
          stderr:
            'Usage: agy-cpm inspect <plugin[@marketplace] | owner/repo | url | path> [--marketplace <id>] [--ref <ref>] [--subpath <dir>] [--name <target>] [--no-prefix] [--json]\n',
        };
      }
      const marketplaceId =
        typeof flags.marketplace === 'string' ? flags.marketplace : undefined;
      const ref = typeof flags.ref === 'string' ? flags.ref : undefined;
      const subpath = typeof flags.subpath === 'string' ? flags.subpath : undefined;
      const targetName = typeof flags.name === 'string' ? flags.name : undefined;
      const autoPrefixOnCollision = !flags['no-prefix'];

      const res = await manager.inspectTarget(target, {
        marketplaceId,
        ref,
        subpath,
        targetName,
        autoPrefixOnCollision,
      });
      if (asJson) {
        return { exitCode: 0, stdout: JSON.stringify(res, null, 2) + '\n', stderr: '' };
      }
      const sourceLabel = res.sourceLabel || `${res.plugin.name}@${res.marketplaceId}`;
      const lines = [
        `Plugin:        ${res.plugin.name}`,
        `Source:        ${sourceLabel}`,
        `Install Name:  ${res.targetName}`,
        `Compatibility: ${res.report.level}`,
        `Components:    ${res.report.components.skills.length} skills, ${res.report.components.commands.length} commands, ${res.report.components.agents.length} agents, ${res.report.components.mcpServers.length} MCP servers`,
      ];
      if (res.report.issues.length > 0) {
        lines.push('Notes:');
        for (const issue of res.report.issues) {
          lines.push(`  [${issue.severity.toUpperCase()}] (${issue.component}) ${issue.message}`);
        }
      }
      return { exitCode: 0, stdout: lines.join('\n') + '\n', stderr: '' };
    }

    if (cmd === 'install') {
      const target = positional[1];
      if (!target) {
        return {
          exitCode: 1,
          stdout: '',
          stderr:
            'Usage: agy-cpm install <plugin[@marketplace] | owner/repo | url | path> [--marketplace <id>] [--ref <ref>] [--subpath <dir>] [--name <target>] [--no-prefix] [--dry-run]\n',
        };
      }
      const marketplaceId =
        typeof flags.marketplace === 'string' ? flags.marketplace : undefined;
      const ref = typeof flags.ref === 'string' ? flags.ref : undefined;
      const subpath = typeof flags.subpath === 'string' ? flags.subpath : undefined;
      const targetName = typeof flags.name === 'string' ? flags.name : undefined;
      const autoPrefixOnCollision = !flags['no-prefix'];
      const dryRun = Boolean(flags['dry-run']);

      const res = await manager.installTarget(target, {
        marketplaceId,
        ref,
        subpath,
        targetName,
        autoPrefixOnCollision,
        dryRun,
      });
      if (asJson) {
        return { exitCode: 0, stdout: JSON.stringify(res, null, 2) + '\n', stderr: '' };
      }
      const sourceLabel = res.sourceLabel || `${res.originalName}@${res.marketplaceId}`;
      const lines = [
        `${dryRun ? '[dry-run] Would install' : 'Installed'} "${res.installedName}" from ${sourceLabel} (compatibility: ${res.report.level})`,
      ];
      for (const issue of res.report.issues) {
        lines.push(`  [${issue.severity.toUpperCase()}] (${issue.component}) ${issue.message}`);
      }
      return { exitCode: 0, stdout: lines.join('\n') + '\n', stderr: '' };
    }

    if (cmd === 'uninstall' || cmd === 'remove') {
      const name = positional[1];
      if (!name) {
        return { exitCode: 1, stdout: '', stderr: 'Usage: agy-cpm uninstall <name>\n' };
      }
      const res = await manager.uninstallPlugin(name);
      return { exitCode: 0, stdout: `Uninstalled "${res.installedName}".\n`, stderr: '' };
    }

    if (cmd === 'enable') {
      const name = positional[1];
      if (!name) {
        return { exitCode: 1, stdout: '', stderr: 'Usage: agy-cpm enable <name>\n' };
      }
      const res = await manager.enablePlugin(name);
      return { exitCode: 0, stdout: `Enabled "${res.installedName}".\n`, stderr: '' };
    }

    if (cmd === 'disable') {
      const name = positional[1];
      if (!name) {
        return { exitCode: 1, stdout: '', stderr: 'Usage: agy-cpm disable <name>\n' };
      }
      const res = await manager.disablePlugin(name);
      return { exitCode: 0, stdout: `Disabled "${res.installedName}".\n`, stderr: '' };
    }

    if (cmd === 'list') {
      const installed = await manager.listInstalled();
      if (asJson) {
        return { exitCode: 0, stdout: JSON.stringify(installed, null, 2) + '\n', stderr: '' };
      }
      if (installed.length === 0) {
        return { exitCode: 0, stdout: 'No Claude plugins installed.\n', stderr: '' };
      }
      const lines = installed.map(
        (p) =>
          `${p.installedName}\t${p.sourceLabel || `${p.originalName}@${p.marketplaceId}`}\t${p.enabled ? 'enabled' : 'disabled'}`
      );
      return { exitCode: 0, stdout: lines.join('\n') + '\n', stderr: '' };
    }

    return {
      exitCode: 1,
      stdout: '',
      stderr: `Unknown command "${cmd}". Run "agy-cpm help" for usage.\n`,
    };
  } catch (err) {
    return {
      exitCode: 1,
      stdout: '',
      stderr: `Error: ${err instanceof Error ? err.message : String(err)}\n`,
    };
  }
}

const isDirectRun =
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(__filename);

if (isDirectRun) {
  runCli(process.argv.slice(2))
    .then((res) => {
      if (res.stdout) process.stdout.write(res.stdout);
      if (res.stderr) process.stderr.write(res.stderr);
      process.exit(res.exitCode);
    })
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
