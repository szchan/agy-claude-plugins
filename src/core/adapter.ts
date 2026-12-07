import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { copyDirSync } from './fs-utils.js';
import {
  DIRECT_MARKETPLACE_ID,
  type AgyInstalledPlugin,
  type ClaudeAuthor,
  type ClaudeMarketplacePluginEntry,
  type CompatIssue,
  type CompatLevel,
  type CompatReport,
  type InstalledPluginRecord,
  type PluginComponentSummary,
} from './types.js';

export interface AdaptPluginOptions {
  sourceDir: string;
  entry: ClaudeMarketplacePluginEntry;
  marketplaceId: string;
  existingAgyPlugins: AgyInstalledPlugin[];
  installedRecords: InstalledPluginRecord[];
  overrideName?: string;
  autoPrefixOnCollision?: boolean;
}

export interface AdaptedPluginResult {
  stagedDir: string;
  targetName: string;
  report: CompatReport;
  cleanup: () => void;
}

const CLAUDE_TOOL_MAP: Record<string, string[]> = {
  read: ['read_file'],
  glob: ['read_file'],
  grep: ['read_file'],
  edit: ['edit_file'],
  multiedit: ['edit_file'],
  write: ['write_file'],
  bash: ['run_command', 'manage_task'],
  websearch: ['search_web'],
  webfetch: ['search_web'],
};

const BUILTIN_AGENT_NAMES = new Set([
  'self',
  'browser',
  'research',
  'deepagent',
  'review-agent',
  'image-generator',
]);

function readJsonIfExists(filePath: string): Record<string, unknown> | null {
  try {
    if (!fs.existsSync(filePath)) return null;
    const raw = fs.readFileSync(filePath, 'utf8');
    return JSON.parse(raw) as Record<string, unknown>;
  } catch {
    return null;
  }
}

function parseFrontmatter(content: string): {
  hasFrontmatter: boolean;
  meta: Record<string, string>;
  body: string;
} {
  const match = content.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
  if (!match) {
    return { hasFrontmatter: false, meta: {}, body: content };
  }
  const meta: Record<string, string> = {};
  for (const line of match[1].split(/\r?\n/)) {
    const kv = line.match(/^([A-Za-z0-9_-]+)\s*:\s*(.*)$/);
    if (kv) {
      meta[kv[1].trim()] = kv[2].trim().replace(/^["']|["']$/g, '');
    }
  }
  return { hasFrontmatter: true, meta, body: match[2] };
}

function deriveDescription(body: string, fallback: string): string {
  for (const line of body.split(/\r?\n/)) {
    const cleaned = line.replace(/^#+\s*/, '').trim();
    if (cleaned && !cleaned.startsWith('```') && !cleaned.startsWith('---')) {
      return cleaned.slice(0, 180);
    }
  }
  return fallback;
}

function sanitizeSlug(name: string): string {
  return (
    name
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9-]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'plugin'
  );
}

function normalizeAuthor(
  author?: string | ClaudeAuthor
): string | { name: string; url?: string } | undefined {
  if (!author) return undefined;
  if (typeof author === 'string') return author;
  if (typeof author === 'object' && typeof author.name === 'string') {
    const res: { name: string; url?: string } = { name: author.name };
    if (typeof author.url === 'string' && author.url.startsWith('https://')) {
      res.url = author.url;
    }
    return res;
  }
  return undefined;
}

function rewritePluginRootString(value: string): string {
  return value.replace(/\$\{CLAUDE_PLUGIN_ROOT\}/g, '${PLUGIN_ROOT}');
}

function deepRewritePluginRoot(val: unknown): unknown {
  if (typeof val === 'string') return rewritePluginRootString(val);
  if (Array.isArray(val)) return val.map(deepRewritePluginRoot);
  if (val && typeof val === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
      out[k] = deepRewritePluginRoot(v);
    }
    return out;
  }
  return val;
}

function extractEnvVariables(val: unknown, found: Set<string>): void {
  if (typeof val === 'string') {
    const matches = val.matchAll(/\$\{([A-Za-z_][A-Za-z0-9_]*)(?::-[^}]*)?\}/g);
    for (const m of matches) {
      const varName = m[1];
      if (varName !== 'PLUGIN_ROOT' && varName !== 'PLUGIN_DATA') {
        found.add(varName);
      }
    }
    return;
  }
  if (Array.isArray(val)) {
    for (const item of val) extractEnvVariables(item, found);
    return;
  }
  if (val && typeof val === 'object') {
    for (const v of Object.values(val as Record<string, unknown>)) {
      extractEnvVariables(v, found);
    }
  }
}

function normalizePlaceholders(val: unknown): unknown {
  if (typeof val === 'string') {
    return val
      .replace(/\$\{env:([A-Za-z_][A-Za-z0-9_]*)\}/g, '${$1}')
      .replace(/\$\{([A-Za-z_][A-Za-z0-9_]*):-[^}]*\}/g, '${$1}');
  }
  if (Array.isArray(val)) return val.map(normalizePlaceholders);
  if (val && typeof val === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
      out[k] = normalizePlaceholders(v);
    }
    return out;
  }
  return val;
}

function yamlEscape(str: string): string {
  if (/[:#"'[\]{}\n]/.test(str)) {
    return JSON.stringify(str);
  }
  return str;
}

function collectMarkdownFiles(dir: string, prefix = ''): Array<{ relPath: string; fullPath: string }> {
  const results: Array<{ relPath: string; fullPath: string }> = [];
  if (!fs.existsSync(dir)) return results;
  for (const item of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, item.name);
    const relPath = prefix ? `${prefix}/${item.name}` : item.name;
    if (item.isDirectory()) {
      results.push(...collectMarkdownFiles(fullPath, relPath));
    } else if (item.isFile() && item.name.endsWith('.md')) {
      results.push({ relPath, fullPath });
    }
  }
  return results;
}

export function adaptClaudePlugin(options: AdaptPluginOptions): AdaptedPluginResult {
  const {
    sourceDir,
    entry,
    marketplaceId,
    existingAgyPlugins,
    installedRecords,
    overrideName,
    autoPrefixOnCollision = true,
  } = options;

  const issues: CompatIssue[] = [];
  const components: PluginComponentSummary = {
    skills: [],
    commands: [],
    agents: [],
    rules: [],
    mcpServers: [],
    hasHooks: false,
    hasLsp: false,
  };
  const variablesNeeded: Array<{
    server: string;
    name: string;
    title: string;
    description: string;
  }> = [];

  const claudeManifest =
    readJsonIfExists(path.join(sourceDir, '.claude-plugin', 'plugin.json')) ||
    readJsonIfExists(path.join(sourceDir, 'plugin.json')) ||
    {};

  const baseName = sanitizeSlug(
    overrideName ||
      (typeof claudeManifest.name === 'string' && claudeManifest.name) ||
      entry.name
  );

  // Detect name collision with existing AGY plugins
  const existingRecord = installedRecords.find(
    (r) => r.marketplaceId === marketplaceId && r.originalName === entry.name
  );
  const collidingAgy = existingAgyPlugins.find(
    (p) => p.name === baseName || p.dir === baseName
  );
  const managedByCpm = Boolean(
    existingRecord &&
      (existingRecord.installedName === baseName ||
        existingRecord.installedName === collidingAgy?.name)
  );

  let targetName = baseName;
  let collision: CompatReport['collision'];

  if (collidingAgy && !managedByCpm && !overrideName) {
    const suggestedName = `cc-${baseName}`;
    collision = {
      existingName: collidingAgy.name,
      suggestedName,
      managedByCpm: false,
    };
    if (autoPrefixOnCollision) {
      targetName = suggestedName;
      issues.push({
        severity: 'warning',
        component: 'collision',
        message: `Plugin "${baseName}" already exists in Antigravity. Will install as "${suggestedName}" to avoid shadowing.`,
      });
    } else {
      issues.push({
        severity: 'error',
        component: 'collision',
        message: `Plugin "${baseName}" already exists in Antigravity. Choose a different name (e.g. "${suggestedName}").`,
      });
    }
  } else if (existingRecord && !overrideName) {
    targetName = existingRecord.installedName;
  }

  // Create staging directory named after targetName so `agy plugin install` uses it
  const tmpParent = fs.mkdtempSync(path.join(os.tmpdir(), 'agy-cpm-stage-'));
  const stagedDir = path.join(tmpParent, targetName);
  fs.mkdirSync(stagedDir, { recursive: true });
  const cleanup = () => fs.rmSync(tmpParent, { recursive: true, force: true });

  try {
    // 1. Copy supporting files/directories (scripts, bin, dist, src, assets, etc.)
    // Skip folders we transform specially to avoid duplicate/broken layouts.
    const specialDirs = new Set([
      '.git',
      '.claude-plugin',
      'skills',
      'commands',
      'agents',
      'hooks',
      'rules',
      'plugin.json',
      '.mcp.json',
      'mcp_config.json',
      'hooks.json',
      '.lsp.json',
    ]);
    copyDirSync(sourceDir, stagedDir, specialDirs);

    // 2. Write AGY plugin.json (strictly allowed top-level fields only)
    const agyManifest: Record<string, unknown> = {
      name: targetName,
    };
    const displayName =
      (typeof claudeManifest.displayName === 'string' && claudeManifest.displayName) ||
      entry.displayName;
    if (displayName) agyManifest.displayName = displayName;

    const version =
      (typeof claudeManifest.version === 'string' && claudeManifest.version) || entry.version;
    if (version) agyManifest.version = version;

    const description =
      (typeof claudeManifest.description === 'string' && claudeManifest.description) ||
      entry.description ||
      (marketplaceId === DIRECT_MARKETPLACE_ID
        ? 'Imported directly into Antigravity.'
        : `Imported from Claude marketplace "${marketplaceId}".`);
    agyManifest.description = description;

    const author = normalizeAuthor(
      (claudeManifest.author as string | ClaudeAuthor | undefined) || entry.author
    );
    if (author) agyManifest.author = author;

    const homepage =
      (typeof claudeManifest.homepage === 'string' && claudeManifest.homepage) || entry.homepage;
    if (homepage && homepage.startsWith('https://')) agyManifest.homepage = homepage;

    const repo = claudeManifest.repository || entry.repository;
    if (typeof repo === 'string' && repo.startsWith('https://')) {
      agyManifest.repository = repo;
    } else if (
      repo &&
      typeof repo === 'object' &&
      typeof (repo as { url?: unknown }).url === 'string' &&
      ((repo as { url: string }).url.startsWith('https://'))
    ) {
      agyManifest.repository = {
        type: 'git',
        url: (repo as { url: string }).url,
      };
    }

    fs.writeFileSync(
      path.join(stagedDir, 'plugin.json'),
      JSON.stringify(agyManifest, null, 2) + '\n',
      'utf8'
    );

    // 3. Adapt Skills (`skills/<name>/SKILL.md`)
    const skillsSrcDir = path.join(sourceDir, 'skills');
    const skillsDestDir = path.join(stagedDir, 'skills');
    if (fs.existsSync(skillsSrcDir)) {
      for (const item of fs.readdirSync(skillsSrcDir, { withFileTypes: true })) {
        if (!item.isDirectory()) continue;
        const skillSrc = path.join(skillsSrcDir, item.name);
        const skillMd = path.join(skillSrc, 'SKILL.md');
        if (!fs.existsSync(skillMd)) continue;

        const skillSlug = sanitizeSlug(item.name);
        const skillDest = path.join(skillsDestDir, skillSlug);
        copyDirSync(skillSrc, skillDest);

        const raw = fs.readFileSync(skillMd, 'utf8');
        const parsed = parseFrontmatter(raw);
        const skillDesc =
          parsed.meta.description || deriveDescription(parsed.body, `Skill ${skillSlug}`);
        const needsFix =
          !parsed.hasFrontmatter || parsed.meta.name !== skillSlug || !parsed.meta.description;
        if (needsFix) {
          const rewritten = `---\nname: ${yamlEscape(skillSlug)}\ndescription: ${yamlEscape(skillDesc)}\n---\n\n${parsed.body.trimStart()}`;
          fs.writeFileSync(path.join(skillDest, 'SKILL.md'), rewritten, 'utf8');
          issues.push({
            severity: 'info',
            component: 'skills',
            message: `Normalized SKILL.md frontmatter for skill "${skillSlug}".`,
          });
        }
        components.skills.push(skillSlug);
      }
    }

    // 4. Convert Claude Slash Commands (`commands/**/*.md`) -> AGY Skills (`skills/<cmd>/SKILL.md`)
    const commandsSrcDir = path.join(sourceDir, 'commands');
    if (fs.existsSync(commandsSrcDir)) {
      const cmdFiles = collectMarkdownFiles(commandsSrcDir);
      for (const file of cmdFiles) {
        const cmdSlug = sanitizeSlug(file.relPath.replace(/\.md$/i, '').replace(/\//g, '-'));
        const finalSlug = components.skills.includes(cmdSlug) ? `cmd-${cmdSlug}` : cmdSlug;
        const raw = fs.readFileSync(file.fullPath, 'utf8');
        const parsed = parseFrontmatter(raw);
        const desc =
          parsed.meta.description || deriveDescription(parsed.body, `Command /${finalSlug}`);
        const adaptedBody = parsed.body
          .replace(/\$ARGUMENTS\b/g, 'the user-provided arguments')
          .replace(/\$1\b/g, 'the primary argument');

        const skillDir = path.join(skillsDestDir, finalSlug);
        fs.mkdirSync(skillDir, { recursive: true });
        const skillContent = `---\nname: ${yamlEscape(finalSlug)}\ndescription: ${yamlEscape(desc)}\n---\n\n${adaptedBody.trimStart()}`;
        fs.writeFileSync(path.join(skillDir, 'SKILL.md'), skillContent, 'utf8');
        components.commands.push(finalSlug);
      }
      if (cmdFiles.length > 0) {
        issues.push({
          severity: 'info',
          component: 'commands',
          message: `Converted ${cmdFiles.length} Claude slash command(s) into Antigravity skills.`,
        });
      }
    }

    // 5. Adapt Subagents (`agents/*.md`)
    const agentsSrcDir = path.join(sourceDir, 'agents');
    const agentsDestDir = path.join(stagedDir, 'agents');
    if (fs.existsSync(agentsSrcDir)) {
      const agentFiles = collectMarkdownFiles(agentsSrcDir);
      if (agentFiles.length > 0) {
        fs.mkdirSync(agentsDestDir, { recursive: true });
      }
      for (const file of agentFiles) {
        const raw = fs.readFileSync(file.fullPath, 'utf8');
        const parsed = parseFrontmatter(raw);
        let agentName = sanitizeSlug(
          parsed.meta.name || path.basename(file.relPath, '.md')
        );
        if (BUILTIN_AGENT_NAMES.has(agentName)) {
          agentName = `cc-${agentName}`;
        }
        const desc =
          parsed.meta.description || deriveDescription(parsed.body, `Subagent ${agentName}`);

        let agyTools: string[] = [
          'read_file',
          'edit_file',
          'write_file',
          'run_command',
          'manage_task',
          'search_web',
        ];
        if (parsed.meta.tools) {
          const mapped = new Set<string>();
          const rawTools = parsed.meta.tools
            .replace(/^\[|\]$/g, '')
            .split(/[,\s]+/)
            .map((t) => t.trim())
            .filter(Boolean);
          for (const t of rawTools) {
            const equivalents = CLAUDE_TOOL_MAP[t.toLowerCase()];
            if (equivalents) {
              for (const eq of equivalents) mapped.add(eq);
            }
          }
          if (mapped.size > 0) {
            agyTools = Array.from(mapped);
          }
        }

        const adaptedAgent = [
          '---',
          `name: ${yamlEscape(agentName)}`,
          `description: ${yamlEscape(desc)}`,
          'subagent: true',
          'mainAgent: false',
          `tools: [${agyTools.join(', ')}]`,
          '---',
          '',
          parsed.body.trimStart(),
        ].join('\n');

        fs.writeFileSync(path.join(agentsDestDir, `${agentName}.md`), adaptedAgent, 'utf8');
        components.agents.push(agentName);
      }
      if (agentFiles.length > 0) {
        issues.push({
          severity: 'info',
          component: 'agents',
          message: `Adapted ${agentFiles.length} Claude subagent(s) to Antigravity tool grants.`,
        });
      }
    }

    // 6. Adapt Rules (`rules/` or root `CLAUDE.md`)
    const rulesSrcDir = path.join(sourceDir, 'rules');
    const rulesDestDir = path.join(stagedDir, 'rules');
    if (fs.existsSync(rulesSrcDir)) {
      copyDirSync(rulesSrcDir, rulesDestDir);
      for (const f of collectMarkdownFiles(rulesDestDir)) {
        components.rules.push(f.relPath);
      }
    }
    const claudeMdPath = path.join(sourceDir, 'CLAUDE.md');
    if (fs.existsSync(claudeMdPath)) {
      fs.mkdirSync(rulesDestDir, { recursive: true });
      const content = fs.readFileSync(claudeMdPath, 'utf8');
      const parsed = parseFrontmatter(content);
      const out = parsed.hasFrontmatter
        ? content
        : `---\ntrigger: always_on\n---\n\n${content}`;
      fs.writeFileSync(path.join(rulesDestDir, 'claude.md'), out, 'utf8');
      components.rules.push('claude.md');
    }

    // 7. Adapt MCP Servers (`.mcp.json`, `mcp_config.json`, or inline `mcpServers`)
    const rawMcpFromFile =
      readJsonIfExists(path.join(sourceDir, '.mcp.json')) ||
      readJsonIfExists(path.join(sourceDir, 'mcp_config.json'));
    const rawMcpServers: Record<string, unknown> = {
      ...((rawMcpFromFile?.mcpServers as Record<string, unknown>) ||
        (rawMcpFromFile && !rawMcpFromFile.mcpServers ? rawMcpFromFile : {})),
      ...((claudeManifest.mcpServers as Record<string, unknown>) || {}),
      ...(entry.mcpServers || {}),
    };

    const agyMcpServers: Record<string, Record<string, unknown>> = {};
    for (const [serverName, rawDef] of Object.entries(rawMcpServers)) {
      if (!rawDef || typeof rawDef !== 'object') continue;
      const def = normalizePlaceholders(deepRewritePluginRoot(rawDef)) as Record<string, unknown>;
      const converted: Record<string, unknown> = {};

      const isLegacySse =
        def.type === 'sse' ||
        (typeof def.url === 'string' && /\/sse(\?|$)/i.test(def.url));

      if (isLegacySse && typeof def.url === 'string') {
        converted.command = 'npx';
        converted.args = ['-y', 'mcp-remote', def.url];
        issues.push({
          severity: 'warning',
          component: 'mcp',
          message: `MCP server "${serverName}" uses legacy SSE transport; wrapped via "npx -y mcp-remote" for Antigravity compatibility.`,
        });
      } else {
        if (typeof def.command === 'string') converted.command = def.command;
        if (Array.isArray(def.args)) converted.args = def.args;
        if (typeof def.cwd === 'string') converted.cwd = def.cwd;
        if (typeof def.url === 'string') converted.url = def.url;
        if (def.headers && typeof def.headers === 'object') {
          converted.headers = def.headers;
        }
        if (def.env && typeof def.env === 'object') {
          const cleanEnv: Record<string, unknown> = {};
          for (const [ek, ev] of Object.entries(def.env as Record<string, unknown>)) {
            // Strip redundant pass-through env entries like `"FOO": "${FOO}"`
            if (ev === `\${${ek}}` || ev === `$${ek}`) continue;
            cleanEnv[ek] = ev;
          }
          if (Object.keys(cleanEnv).length > 0) {
            converted.env = cleanEnv;
          }
        }
      }

      if (typeof def.disabled === 'boolean') converted.disabled = def.disabled;

      // Extract variables for `${VAR}` placeholders
      const varSet = new Set<string>();
      extractEnvVariables(converted, varSet);
      if (varSet.size > 0) {
        const existingVars = Array.isArray(def.variables)
          ? (def.variables as Array<Record<string, unknown>>)
          : [];
        const declared = new Set(existingVars.map((v) => String(v.name)));
        const mergedVars = [...existingVars];
        for (const varName of varSet) {
          if (!declared.has(varName)) {
            const varSpec = {
              name: varName,
              title: varName.replace(/_/g, ' '),
              description: `Environment variable ${varName} required by MCP server ${serverName}.`,
            };
            mergedVars.push(varSpec);
            variablesNeeded.push({ server: serverName, ...varSpec });
          }
        }
        converted.variables = mergedVars;
      }

      if (converted.command || converted.url) {
        // Prefix server name if plugin itself was prefixed to prevent MCP name collision
        const finalServerName =
          targetName !== baseName ? `${targetName}-${serverName}` : serverName;
        agyMcpServers[finalServerName] = converted;
        components.mcpServers.push(finalServerName);
      }
    }

    if (Object.keys(agyMcpServers).length > 0) {
      fs.writeFileSync(
        path.join(stagedDir, 'mcp_config.json'),
        JSON.stringify({ mcpServers: agyMcpServers }, null, 2) + '\n',
        'utf8'
      );
    }

    // 8. Adapt Hooks (`hooks/hooks.json` or `hooks.json`)
    const hooksPath = fs.existsSync(path.join(sourceDir, 'hooks', 'hooks.json'))
      ? path.join(sourceDir, 'hooks', 'hooks.json')
      : fs.existsSync(path.join(sourceDir, 'hooks.json'))
        ? path.join(sourceDir, 'hooks.json')
        : null;

    if (hooksPath) {
      components.hasHooks = true;
      const rawHooks = fs.readFileSync(hooksPath, 'utf8');
      const rewrittenHooks = rewritePluginRootString(rawHooks);
      fs.writeFileSync(path.join(stagedDir, 'hooks.json'), rewrittenHooks, 'utf8');

      if (/\b(Bash|Edit|Write|MultiEdit|Read|Glob|Grep)\b/.test(rewrittenHooks)) {
        issues.push({
          severity: 'warning',
          component: 'hooks',
          message:
            'Hooks reference Claude Code tool names (e.g. Bash/Edit/Write). They were staged to hooks.json, but tool matchers may need manual adjustment for Antigravity tool names.',
        });
      } else {
        issues.push({
          severity: 'info',
          component: 'hooks',
          message: 'Staged hooks/hooks.json to root hooks.json.',
        });
      }
    }

    // 9. Detect LSP / Claude-only features
    const hasLspFile = fs.existsSync(path.join(sourceDir, '.lsp.json'));
    const hasLspInline = Boolean(claudeManifest.lspServers || entry.lspServers);
    if (hasLspFile || hasLspInline) {
      components.hasLsp = true;
      issues.push({
        severity: 'warning',
        component: 'lsp',
        message:
          'This plugin defines LSP servers (.lsp.json / lspServers), which are Claude Code specific and not loaded by Antigravity.',
      });
    }

    // Compute overall compatibility level
    const totalUsable =
      components.skills.length +
      components.commands.length +
      components.agents.length +
      components.rules.length +
      components.mcpServers.length;

    let level: CompatLevel = 'native';
    const hasErrors = issues.some((i) => i.severity === 'error');
    const hasWarnings = issues.some((i) => i.severity === 'warning');
    const hasInfos = issues.some((i) => i.severity === 'info');

    if (hasErrors || (totalUsable === 0 && components.hasLsp && !components.hasHooks)) {
      level = 'unsupported';
    } else if (hasWarnings) {
      level = 'partial';
    } else if (hasInfos) {
      level = 'adapted';
    }

    return {
      stagedDir,
      targetName,
      report: {
        level,
        components,
        issues,
        collision,
        variablesNeeded: variablesNeeded.length > 0 ? variablesNeeded : undefined,
      },
      cleanup,
    };
  } catch (err) {
    cleanup();
    throw err;
  }
}
