import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);

// src/cli/index.ts
import { execFile as execFile4 } from "node:child_process";
import path9 from "node:path";
import { fileURLToPath } from "node:url";
import { promisify as promisify4 } from "node:util";

// src/core/agy-bridge.ts
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
var execFileAsync = promisify(execFile);
function resolveAgyBinary(platform = process.platform, env = process.env, existsSync = fs.existsSync, homedir = os.homedir()) {
  if (env.AGY_BIN && existsSync(env.AGY_BIN)) {
    return env.AGY_BIN;
  }
  const candidates = [];
  if (platform === "win32") {
    const localAppData = env.LOCALAPPDATA || path.win32.join(homedir, "AppData", "Local");
    const appData = env.APPDATA || path.win32.join(homedir, "AppData", "Roaming");
    candidates.push(
      path.win32.join(localAppData, "Programs", "Antigravity", "agy.exe"),
      path.win32.join(localAppData, "Programs", "antigravity", "agy.exe"),
      path.win32.join(localAppData, "Programs", "Antigravity", "bin", "agy.cmd"),
      path.win32.join(homedir, ".local", "bin", "agy.exe"),
      path.win32.join(appData, "npm", "agy.cmd"),
      path.win32.join(homedir, "scoop", "shims", "agy.exe")
    );
  } else {
    candidates.push(
      "/opt/homebrew/bin/agy",
      "/usr/local/bin/agy",
      path.posix.join(homedir, ".local", "bin", "agy"),
      path.posix.join(homedir, ".cargo", "bin", "agy")
    );
  }
  for (const candidate of candidates) {
    if (existsSync(candidate)) {
      return candidate;
    }
  }
  return "agy";
}
function buildExecEnv(platform = process.platform, env = process.env, homedir = os.homedir()) {
  const delimiter = platform === "win32" ? ";" : ":";
  const pathKey = Object.keys(env).find((k) => k.toLowerCase() === "path") || "PATH";
  const existingPath = env[pathKey] || "";
  const extraDirs = [];
  if (platform === "win32") {
    const localAppData = env.LOCALAPPDATA || path.win32.join(homedir, "AppData", "Local");
    const appData = env.APPDATA || path.win32.join(homedir, "AppData", "Roaming");
    extraDirs.push(
      path.win32.join(localAppData, "Programs", "Antigravity"),
      path.win32.join(localAppData, "Programs", "Antigravity", "bin"),
      path.win32.join(homedir, ".local", "bin"),
      path.win32.join(appData, "npm"),
      path.win32.join(homedir, "scoop", "shims")
    );
  } else {
    extraDirs.push(
      "/opt/homebrew/bin",
      "/usr/local/bin",
      path.posix.join(homedir, ".local", "bin"),
      path.posix.join(homedir, ".cargo", "bin")
    );
  }
  const segments = existingPath.split(delimiter).filter(Boolean);
  const normalizedExisting = new Set(
    platform === "win32" ? segments.map((s) => s.toLowerCase()) : segments
  );
  for (const dir of extraDirs) {
    const key = platform === "win32" ? dir.toLowerCase() : dir;
    if (!normalizedExisting.has(key)) {
      segments.push(dir);
      normalizedExisting.add(key);
    }
  }
  return {
    ...env,
    [pathKey]: segments.join(delimiter)
  };
}
function parseAgyPluginListJson(rawStdout) {
  const trimmed = rawStdout.trim();
  if (!trimmed) return [];
  const parsed = JSON.parse(trimmed);
  const items = Array.isArray(parsed) ? parsed : parsed && typeof parsed === "object" && Array.isArray(parsed.plugins) ? parsed.plugins : [];
  const result = [];
  for (const item of items) {
    if (!item || typeof item !== "object") continue;
    const rec = item;
    const name = typeof rec.name === "string" ? rec.name : "";
    const itemPath = typeof rec.path === "string" ? rec.path : void 0;
    const dir = typeof rec.dir === "string" ? rec.dir : itemPath ? path.basename(itemPath) : name;
    if (!name && !dir) continue;
    const enabled = typeof rec.enabled === "boolean" ? rec.enabled : typeof rec.disabled === "boolean" ? !rec.disabled : true;
    result.push({
      name: name || dir,
      dir: dir || name,
      path: itemPath,
      enabled,
      version: typeof rec.version === "string" ? rec.version : void 0,
      description: typeof rec.description === "string" ? rec.description : void 0
    });
  }
  return result;
}
var CliAgyBridge = class {
  agyBin;
  constructor(agyBin) {
    this.agyBin = agyBin || resolveAgyBinary();
  }
  getBinaryPath() {
    return this.agyBin;
  }
  async runAgy(args) {
    try {
      const isWin = process.platform === "win32";
      const needsCmd = isWin && (/\.(cmd|bat)$/i.test(this.agyBin) || !/\.exe$/i.test(this.agyBin));
      const file = needsCmd ? process.env.ComSpec || "cmd.exe" : this.agyBin;
      const execArgs = needsCmd ? ["/d", "/c", this.agyBin, ...args] : args;
      const { stdout, stderr } = await execFileAsync(file, execArgs, {
        env: buildExecEnv(),
        timeout: 6e4,
        windowsHide: true
      });
      return (stdout || stderr || "").trim();
    } catch (err) {
      const e = err;
      const detail = (e.stderr || e.stdout || e.message || String(err)).trim();
      throw new Error(`agy ${args.join(" ")} failed: ${detail}`);
    }
  }
  async getVersion() {
    try {
      const out = await this.runAgy(["--version"]);
      return out.split(/\r?\n/)[0]?.trim() || "available";
    } catch {
      try {
        await this.runAgy(["help"]);
        return "available";
      } catch {
        return null;
      }
    }
  }
  async listPlugins() {
    const out = await this.runAgy(["plugin", "list", "--json"]);
    try {
      return parseAgyPluginListJson(out);
    } catch {
      return [];
    }
  }
  async installPlugin(pluginDir) {
    return this.runAgy(["plugin", "install", pluginDir]);
  }
  async uninstallPlugin(name) {
    return this.runAgy(["plugin", "uninstall", name]);
  }
  async enablePlugin(name) {
    return this.runAgy(["plugin", "enable", name]);
  }
  async disablePlugin(name) {
    return this.runAgy(["plugin", "disable", name]);
  }
};

// src/core/manager.ts
import fs7 from "node:fs";
import path8 from "node:path";

// src/core/adapter.ts
import fs3 from "node:fs";
import os2 from "node:os";
import path3 from "node:path";

// src/core/fs-utils.ts
import fs2 from "node:fs";
import path2 from "node:path";
function copySymlinkOrTarget(srcPath, destPath) {
  const linkTarget = fs2.readlinkSync(srcPath);
  try {
    fs2.symlinkSync(linkTarget, destPath);
  } catch (err) {
    const code = err.code;
    if (code !== "EPERM" && code !== "ENOTSUP" && code !== "EACCES") {
      throw err;
    }
    const resolved = path2.resolve(path2.dirname(srcPath), linkTarget);
    if (!fs2.existsSync(resolved)) return;
    const stat = fs2.statSync(resolved);
    if (stat.isDirectory()) {
      copyDirSync(resolved, destPath);
    } else if (stat.isFile()) {
      fs2.copyFileSync(resolved, destPath);
    }
  }
}
function copyDirSync(src, dest, skipNames = /* @__PURE__ */ new Set()) {
  fs2.mkdirSync(dest, { recursive: true });
  for (const item of fs2.readdirSync(src, { withFileTypes: true })) {
    if (skipNames.has(item.name)) continue;
    const srcPath = path2.join(src, item.name);
    const destPath = path2.join(dest, item.name);
    if (item.isDirectory()) {
      copyDirSync(srcPath, destPath, skipNames);
    } else if (item.isFile()) {
      fs2.copyFileSync(srcPath, destPath);
    } else if (item.isSymbolicLink()) {
      copySymlinkOrTarget(srcPath, destPath);
    }
  }
}

// src/core/types.ts
var DIRECT_MARKETPLACE_ID = "direct";

// src/core/adapter.ts
var CLAUDE_TOOL_MAP = {
  read: ["read_file"],
  glob: ["read_file"],
  grep: ["read_file"],
  edit: ["edit_file"],
  multiedit: ["edit_file"],
  write: ["write_file"],
  bash: ["run_command", "manage_task"],
  websearch: ["search_web"],
  webfetch: ["search_web"]
};
var BUILTIN_AGENT_NAMES = /* @__PURE__ */ new Set([
  "self",
  "browser",
  "research",
  "deepagent",
  "review-agent",
  "image-generator"
]);
function readJsonIfExists(filePath) {
  try {
    if (!fs3.existsSync(filePath)) return null;
    const raw = fs3.readFileSync(filePath, "utf8");
    return JSON.parse(raw);
  } catch {
    return null;
  }
}
function parseFrontmatter(content) {
  const match = content.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
  if (!match) {
    return { hasFrontmatter: false, meta: {}, body: content };
  }
  const meta = {};
  for (const line of match[1].split(/\r?\n/)) {
    const kv = line.match(/^([A-Za-z0-9_-]+)\s*:\s*(.*)$/);
    if (kv) {
      meta[kv[1].trim()] = kv[2].trim().replace(/^["']|["']$/g, "");
    }
  }
  return { hasFrontmatter: true, meta, body: match[2] };
}
function deriveDescription(body, fallback) {
  for (const line of body.split(/\r?\n/)) {
    const cleaned = line.replace(/^#+\s*/, "").trim();
    if (cleaned && !cleaned.startsWith("```") && !cleaned.startsWith("---")) {
      return cleaned.slice(0, 180);
    }
  }
  return fallback;
}
function sanitizeSlug(name) {
  return name.trim().toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^-+|-+$/g, "") || "plugin";
}
function normalizeAuthor(author) {
  if (!author) return void 0;
  if (typeof author === "string") return author;
  if (typeof author === "object" && typeof author.name === "string") {
    const res = { name: author.name };
    if (typeof author.url === "string" && author.url.startsWith("https://")) {
      res.url = author.url;
    }
    return res;
  }
  return void 0;
}
function rewritePluginRootString(value) {
  return value.replace(/\$\{CLAUDE_PLUGIN_ROOT\}/g, "${PLUGIN_ROOT}");
}
function deepRewritePluginRoot(val) {
  if (typeof val === "string") return rewritePluginRootString(val);
  if (Array.isArray(val)) return val.map(deepRewritePluginRoot);
  if (val && typeof val === "object") {
    const out = {};
    for (const [k, v] of Object.entries(val)) {
      out[k] = deepRewritePluginRoot(v);
    }
    return out;
  }
  return val;
}
function extractEnvVariables(val, found) {
  if (typeof val === "string") {
    const matches = val.matchAll(/\$\{([A-Za-z_][A-Za-z0-9_]*)(?::-[^}]*)?\}/g);
    for (const m of matches) {
      const varName = m[1];
      if (varName !== "PLUGIN_ROOT" && varName !== "PLUGIN_DATA") {
        found.add(varName);
      }
    }
    return;
  }
  if (Array.isArray(val)) {
    for (const item of val) extractEnvVariables(item, found);
    return;
  }
  if (val && typeof val === "object") {
    for (const v of Object.values(val)) {
      extractEnvVariables(v, found);
    }
  }
}
function normalizePlaceholders(val) {
  if (typeof val === "string") {
    return val.replace(/\$\{env:([A-Za-z_][A-Za-z0-9_]*)\}/g, "${$1}").replace(/\$\{([A-Za-z_][A-Za-z0-9_]*):-[^}]*\}/g, "${$1}");
  }
  if (Array.isArray(val)) return val.map(normalizePlaceholders);
  if (val && typeof val === "object") {
    const out = {};
    for (const [k, v] of Object.entries(val)) {
      out[k] = normalizePlaceholders(v);
    }
    return out;
  }
  return val;
}
function yamlEscape(str) {
  if (/[:#"'[\]{}\n]/.test(str)) {
    return JSON.stringify(str);
  }
  return str;
}
function collectMarkdownFiles(dir, prefix = "") {
  const results = [];
  if (!fs3.existsSync(dir)) return results;
  for (const item of fs3.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path3.join(dir, item.name);
    const relPath = prefix ? `${prefix}/${item.name}` : item.name;
    if (item.isDirectory()) {
      results.push(...collectMarkdownFiles(fullPath, relPath));
    } else if (item.isFile() && item.name.endsWith(".md")) {
      results.push({ relPath, fullPath });
    }
  }
  return results;
}
function adaptClaudePlugin(options) {
  const {
    sourceDir,
    entry,
    marketplaceId,
    existingAgyPlugins,
    installedRecords,
    overrideName,
    autoPrefixOnCollision = true
  } = options;
  const issues = [];
  const components = {
    skills: [],
    commands: [],
    agents: [],
    rules: [],
    mcpServers: [],
    hasHooks: false,
    hasLsp: false
  };
  const variablesNeeded = [];
  const claudeManifest = readJsonIfExists(path3.join(sourceDir, ".claude-plugin", "plugin.json")) || readJsonIfExists(path3.join(sourceDir, "plugin.json")) || {};
  const baseName = sanitizeSlug(
    overrideName || typeof claudeManifest.name === "string" && claudeManifest.name || entry.name
  );
  const existingRecord = installedRecords.find(
    (r) => r.marketplaceId === marketplaceId && r.originalName === entry.name
  );
  const collidingAgy = existingAgyPlugins.find(
    (p) => p.name === baseName || p.dir === baseName
  );
  const managedByCpm = Boolean(
    existingRecord && (existingRecord.installedName === baseName || existingRecord.installedName === collidingAgy?.name)
  );
  let targetName = baseName;
  let collision;
  if (collidingAgy && !managedByCpm && !overrideName) {
    const suggestedName = `cc-${baseName}`;
    collision = {
      existingName: collidingAgy.name,
      suggestedName,
      managedByCpm: false
    };
    if (autoPrefixOnCollision) {
      targetName = suggestedName;
      issues.push({
        severity: "warning",
        component: "collision",
        message: `Plugin "${baseName}" already exists in Antigravity. Will install as "${suggestedName}" to avoid shadowing.`
      });
    } else {
      issues.push({
        severity: "error",
        component: "collision",
        message: `Plugin "${baseName}" already exists in Antigravity. Choose a different name (e.g. "${suggestedName}").`
      });
    }
  } else if (existingRecord && !overrideName) {
    targetName = existingRecord.installedName;
  }
  const tmpParent = fs3.mkdtempSync(path3.join(os2.tmpdir(), "agy-cpm-stage-"));
  const stagedDir = path3.join(tmpParent, targetName);
  fs3.mkdirSync(stagedDir, { recursive: true });
  const cleanup = () => fs3.rmSync(tmpParent, { recursive: true, force: true });
  try {
    const specialDirs = /* @__PURE__ */ new Set([
      ".git",
      ".claude-plugin",
      "skills",
      "commands",
      "agents",
      "hooks",
      "rules",
      "plugin.json",
      ".mcp.json",
      "mcp_config.json",
      "hooks.json",
      ".lsp.json"
    ]);
    copyDirSync(sourceDir, stagedDir, specialDirs);
    const agyManifest = {
      name: targetName
    };
    const displayName = typeof claudeManifest.displayName === "string" && claudeManifest.displayName || entry.displayName;
    if (displayName) agyManifest.displayName = displayName;
    const version = typeof claudeManifest.version === "string" && claudeManifest.version || entry.version;
    if (version) agyManifest.version = version;
    const description = typeof claudeManifest.description === "string" && claudeManifest.description || entry.description || (marketplaceId === DIRECT_MARKETPLACE_ID ? "Imported directly into Antigravity." : `Imported from Claude marketplace "${marketplaceId}".`);
    agyManifest.description = description;
    const author = normalizeAuthor(
      claudeManifest.author || entry.author
    );
    if (author) agyManifest.author = author;
    const homepage = typeof claudeManifest.homepage === "string" && claudeManifest.homepage || entry.homepage;
    if (homepage && homepage.startsWith("https://")) agyManifest.homepage = homepage;
    const repo = claudeManifest.repository || entry.repository;
    if (typeof repo === "string" && repo.startsWith("https://")) {
      agyManifest.repository = repo;
    } else if (repo && typeof repo === "object" && typeof repo.url === "string" && repo.url.startsWith("https://")) {
      agyManifest.repository = {
        type: "git",
        url: repo.url
      };
    }
    fs3.writeFileSync(
      path3.join(stagedDir, "plugin.json"),
      JSON.stringify(agyManifest, null, 2) + "\n",
      "utf8"
    );
    const skillsSrcDir = path3.join(sourceDir, "skills");
    const skillsDestDir = path3.join(stagedDir, "skills");
    if (fs3.existsSync(skillsSrcDir)) {
      for (const item of fs3.readdirSync(skillsSrcDir, { withFileTypes: true })) {
        if (!item.isDirectory()) continue;
        const skillSrc = path3.join(skillsSrcDir, item.name);
        const skillMd = path3.join(skillSrc, "SKILL.md");
        if (!fs3.existsSync(skillMd)) continue;
        const skillSlug = sanitizeSlug(item.name);
        const skillDest = path3.join(skillsDestDir, skillSlug);
        copyDirSync(skillSrc, skillDest);
        const raw = fs3.readFileSync(skillMd, "utf8");
        const parsed = parseFrontmatter(raw);
        const skillDesc = parsed.meta.description || deriveDescription(parsed.body, `Skill ${skillSlug}`);
        const needsFix = !parsed.hasFrontmatter || parsed.meta.name !== skillSlug || !parsed.meta.description;
        if (needsFix) {
          const rewritten = `---
name: ${yamlEscape(skillSlug)}
description: ${yamlEscape(skillDesc)}
---

${parsed.body.trimStart()}`;
          fs3.writeFileSync(path3.join(skillDest, "SKILL.md"), rewritten, "utf8");
          issues.push({
            severity: "info",
            component: "skills",
            message: `Normalized SKILL.md frontmatter for skill "${skillSlug}".`
          });
        }
        components.skills.push(skillSlug);
      }
    }
    const commandsSrcDir = path3.join(sourceDir, "commands");
    if (fs3.existsSync(commandsSrcDir)) {
      const cmdFiles = collectMarkdownFiles(commandsSrcDir);
      for (const file of cmdFiles) {
        const cmdSlug = sanitizeSlug(file.relPath.replace(/\.md$/i, "").replace(/\//g, "-"));
        const finalSlug = components.skills.includes(cmdSlug) ? `cmd-${cmdSlug}` : cmdSlug;
        const raw = fs3.readFileSync(file.fullPath, "utf8");
        const parsed = parseFrontmatter(raw);
        const desc = parsed.meta.description || deriveDescription(parsed.body, `Command /${finalSlug}`);
        const adaptedBody = parsed.body.replace(/\$ARGUMENTS\b/g, "the user-provided arguments").replace(/\$1\b/g, "the primary argument");
        const skillDir = path3.join(skillsDestDir, finalSlug);
        fs3.mkdirSync(skillDir, { recursive: true });
        const skillContent = `---
name: ${yamlEscape(finalSlug)}
description: ${yamlEscape(desc)}
---

${adaptedBody.trimStart()}`;
        fs3.writeFileSync(path3.join(skillDir, "SKILL.md"), skillContent, "utf8");
        components.commands.push(finalSlug);
      }
      if (cmdFiles.length > 0) {
        issues.push({
          severity: "info",
          component: "commands",
          message: `Converted ${cmdFiles.length} Claude slash command(s) into Antigravity skills.`
        });
      }
    }
    const agentsSrcDir = path3.join(sourceDir, "agents");
    const agentsDestDir = path3.join(stagedDir, "agents");
    if (fs3.existsSync(agentsSrcDir)) {
      const agentFiles = collectMarkdownFiles(agentsSrcDir);
      if (agentFiles.length > 0) {
        fs3.mkdirSync(agentsDestDir, { recursive: true });
      }
      for (const file of agentFiles) {
        const raw = fs3.readFileSync(file.fullPath, "utf8");
        const parsed = parseFrontmatter(raw);
        let agentName = sanitizeSlug(
          parsed.meta.name || path3.basename(file.relPath, ".md")
        );
        if (BUILTIN_AGENT_NAMES.has(agentName)) {
          agentName = `cc-${agentName}`;
        }
        const desc = parsed.meta.description || deriveDescription(parsed.body, `Subagent ${agentName}`);
        let agyTools = [
          "read_file",
          "edit_file",
          "write_file",
          "run_command",
          "manage_task",
          "search_web"
        ];
        if (parsed.meta.tools) {
          const mapped = /* @__PURE__ */ new Set();
          const rawTools = parsed.meta.tools.replace(/^\[|\]$/g, "").split(/[,\s]+/).map((t) => t.trim()).filter(Boolean);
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
          "---",
          `name: ${yamlEscape(agentName)}`,
          `description: ${yamlEscape(desc)}`,
          "subagent: true",
          "mainAgent: false",
          `tools: [${agyTools.join(", ")}]`,
          "---",
          "",
          parsed.body.trimStart()
        ].join("\n");
        fs3.writeFileSync(path3.join(agentsDestDir, `${agentName}.md`), adaptedAgent, "utf8");
        components.agents.push(agentName);
      }
      if (agentFiles.length > 0) {
        issues.push({
          severity: "info",
          component: "agents",
          message: `Adapted ${agentFiles.length} Claude subagent(s) to Antigravity tool grants.`
        });
      }
    }
    const rulesSrcDir = path3.join(sourceDir, "rules");
    const rulesDestDir = path3.join(stagedDir, "rules");
    if (fs3.existsSync(rulesSrcDir)) {
      copyDirSync(rulesSrcDir, rulesDestDir);
      for (const f of collectMarkdownFiles(rulesDestDir)) {
        components.rules.push(f.relPath);
      }
    }
    const claudeMdPath = path3.join(sourceDir, "CLAUDE.md");
    if (fs3.existsSync(claudeMdPath)) {
      fs3.mkdirSync(rulesDestDir, { recursive: true });
      const content = fs3.readFileSync(claudeMdPath, "utf8");
      const parsed = parseFrontmatter(content);
      const out = parsed.hasFrontmatter ? content : `---
trigger: always_on
---

${content}`;
      fs3.writeFileSync(path3.join(rulesDestDir, "claude.md"), out, "utf8");
      components.rules.push("claude.md");
    }
    const rawMcpFromFile = readJsonIfExists(path3.join(sourceDir, ".mcp.json")) || readJsonIfExists(path3.join(sourceDir, "mcp_config.json"));
    const rawMcpServers = {
      ...rawMcpFromFile?.mcpServers || (rawMcpFromFile && !rawMcpFromFile.mcpServers ? rawMcpFromFile : {}),
      ...claudeManifest.mcpServers || {},
      ...entry.mcpServers || {}
    };
    const agyMcpServers = {};
    for (const [serverName, rawDef] of Object.entries(rawMcpServers)) {
      if (!rawDef || typeof rawDef !== "object") continue;
      const def = normalizePlaceholders(deepRewritePluginRoot(rawDef));
      const converted = {};
      const isLegacySse = def.type === "sse" || typeof def.url === "string" && /\/sse(\?|$)/i.test(def.url);
      if (isLegacySse && typeof def.url === "string") {
        converted.command = "npx";
        converted.args = ["-y", "mcp-remote", def.url];
        issues.push({
          severity: "warning",
          component: "mcp",
          message: `MCP server "${serverName}" uses legacy SSE transport; wrapped via "npx -y mcp-remote" for Antigravity compatibility.`
        });
      } else {
        if (typeof def.command === "string") converted.command = def.command;
        if (Array.isArray(def.args)) converted.args = def.args;
        if (typeof def.cwd === "string") converted.cwd = def.cwd;
        if (typeof def.url === "string") converted.url = def.url;
        if (def.headers && typeof def.headers === "object") {
          converted.headers = def.headers;
        }
        if (def.env && typeof def.env === "object") {
          const cleanEnv = {};
          for (const [ek, ev] of Object.entries(def.env)) {
            if (ev === `\${${ek}}` || ev === `$${ek}`) continue;
            cleanEnv[ek] = ev;
          }
          if (Object.keys(cleanEnv).length > 0) {
            converted.env = cleanEnv;
          }
        }
      }
      if (typeof def.disabled === "boolean") converted.disabled = def.disabled;
      const varSet = /* @__PURE__ */ new Set();
      extractEnvVariables(converted, varSet);
      if (varSet.size > 0) {
        const existingVars = Array.isArray(def.variables) ? def.variables : [];
        const declared = new Set(existingVars.map((v) => String(v.name)));
        const mergedVars = [...existingVars];
        for (const varName of varSet) {
          if (!declared.has(varName)) {
            const varSpec = {
              name: varName,
              title: varName.replace(/_/g, " "),
              description: `Environment variable ${varName} required by MCP server ${serverName}.`
            };
            mergedVars.push(varSpec);
            variablesNeeded.push({ server: serverName, ...varSpec });
          }
        }
        converted.variables = mergedVars;
      }
      if (converted.command || converted.url) {
        const finalServerName = targetName !== baseName ? `${targetName}-${serverName}` : serverName;
        agyMcpServers[finalServerName] = converted;
        components.mcpServers.push(finalServerName);
      }
    }
    if (Object.keys(agyMcpServers).length > 0) {
      fs3.writeFileSync(
        path3.join(stagedDir, "mcp_config.json"),
        JSON.stringify({ mcpServers: agyMcpServers }, null, 2) + "\n",
        "utf8"
      );
    }
    const hooksPath = fs3.existsSync(path3.join(sourceDir, "hooks", "hooks.json")) ? path3.join(sourceDir, "hooks", "hooks.json") : fs3.existsSync(path3.join(sourceDir, "hooks.json")) ? path3.join(sourceDir, "hooks.json") : null;
    if (hooksPath) {
      components.hasHooks = true;
      const rawHooks = fs3.readFileSync(hooksPath, "utf8");
      const rewrittenHooks = rewritePluginRootString(rawHooks);
      fs3.writeFileSync(path3.join(stagedDir, "hooks.json"), rewrittenHooks, "utf8");
      if (/\b(Bash|Edit|Write|MultiEdit|Read|Glob|Grep)\b/.test(rewrittenHooks)) {
        issues.push({
          severity: "warning",
          component: "hooks",
          message: "Hooks reference Claude Code tool names (e.g. Bash/Edit/Write). They were staged to hooks.json, but tool matchers may need manual adjustment for Antigravity tool names."
        });
      } else {
        issues.push({
          severity: "info",
          component: "hooks",
          message: "Staged hooks/hooks.json to root hooks.json."
        });
      }
    }
    const hasLspFile = fs3.existsSync(path3.join(sourceDir, ".lsp.json"));
    const hasLspInline = Boolean(claudeManifest.lspServers || entry.lspServers);
    if (hasLspFile || hasLspInline) {
      components.hasLsp = true;
      issues.push({
        severity: "warning",
        component: "lsp",
        message: "This plugin defines LSP servers (.lsp.json / lspServers), which are Claude Code specific and not loaded by Antigravity."
      });
    }
    const totalUsable = components.skills.length + components.commands.length + components.agents.length + components.rules.length + components.mcpServers.length;
    let level = "native";
    const hasErrors = issues.some((i) => i.severity === "error");
    const hasWarnings = issues.some((i) => i.severity === "warning");
    const hasInfos = issues.some((i) => i.severity === "info");
    if (hasErrors || totalUsable === 0 && components.hasLsp && !components.hasHooks) {
      level = "unsupported";
    } else if (hasWarnings) {
      level = "partial";
    } else if (hasInfos) {
      level = "adapted";
    }
    return {
      stagedDir,
      targetName,
      report: {
        level,
        components,
        issues,
        collision,
        variablesNeeded: variablesNeeded.length > 0 ? variablesNeeded : void 0
      },
      cleanup
    };
  } catch (err) {
    cleanup();
    throw err;
  }
}

// src/core/fetcher.ts
import fs4 from "node:fs";
import os3 from "node:os";
import path4 from "node:path";
import { execFile as execFile2 } from "node:child_process";
import { promisify as promisify2 } from "node:util";
var execFileAsync2 = promisify2(execFile2);
function normalizeRelativeSubpath(raw, pluginRoot) {
  const cleaned = raw.replace(/\\/g, "/").replace(/^\.\//, "").replace(/^\/+/, "");
  if (!pluginRoot) return cleaned;
  const cleanedRoot = pluginRoot.replace(/\\/g, "/").replace(/^\.\//, "").replace(/^\/+|\/+$/g, "");
  if (!cleanedRoot || cleaned.startsWith(`${cleanedRoot}/`) || cleaned === cleanedRoot) {
    return cleaned;
  }
  return `${cleanedRoot}/${cleaned}`;
}
function assertSafeSubpath(subpath) {
  const normalized = path4.posix.normalize(subpath);
  if (normalized.startsWith("..") || path4.isAbsolute(normalized)) {
    throw new Error(`Unsafe plugin subpath: "${subpath}"`);
  }
}
async function gitSparseFetch(opts) {
  const tmpRoot = fs4.mkdtempSync(path4.join(os3.tmpdir(), "agy-cpm-src-"));
  const cleanup = () => fs4.rmSync(tmpRoot, { recursive: true, force: true });
  try {
    const cloneArgs = ["clone", "--depth", "1", "--filter=blob:none"];
    if (opts.subpath) cloneArgs.push("--sparse");
    if (opts.ref && !opts.sha) cloneArgs.push("--branch", opts.ref);
    cloneArgs.push(opts.repoUrl, tmpRoot);
    await execFileAsync2("git", cloneArgs, { timeout: 6e4, windowsHide: true });
    if (opts.subpath) {
      assertSafeSubpath(opts.subpath);
      await execFileAsync2("git", ["-C", tmpRoot, "sparse-checkout", "set", opts.subpath], {
        timeout: 3e4,
        windowsHide: true
      });
    }
    if (opts.sha) {
      await execFileAsync2("git", ["-C", tmpRoot, "fetch", "--depth", "1", "origin", opts.sha], {
        timeout: 6e4,
        windowsHide: true
      });
      await execFileAsync2("git", ["-C", tmpRoot, "checkout", opts.sha], {
        timeout: 3e4,
        windowsHide: true
      });
    }
    const targetDir = opts.subpath ? path4.join(tmpRoot, opts.subpath) : tmpRoot;
    if (!fs4.existsSync(targetDir)) {
      throw new Error(`Plugin path "${opts.subpath ?? "."}" not found in ${opts.repoUrl}`);
    }
    return { sourceDir: targetDir, cleanup };
  } catch (err) {
    cleanup();
    throw err;
  }
}
async function fetchPluginSource(marketplace, catalog, entry) {
  const source = entry.source;
  if (typeof source === "string") {
    const subpath = normalizeRelativeSubpath(source, catalog.metadata?.pluginRoot);
    assertSafeSubpath(subpath);
    if (marketplace.sourceType === "local") {
      const baseDir = fs4.statSync(marketplace.source).isDirectory() ? marketplace.source : path4.dirname(path4.dirname(marketplace.source));
      const fullPath = path4.join(baseDir, subpath);
      if (!fs4.existsSync(fullPath)) {
        if (entry.mcpServers) {
          const tmpRoot2 = fs4.mkdtempSync(path4.join(os3.tmpdir(), "agy-cpm-inline-"));
          return {
            sourceDir: tmpRoot2,
            cleanup: () => fs4.rmSync(tmpRoot2, { recursive: true, force: true })
          };
        }
        throw new Error(`Local plugin directory not found: ${fullPath}`);
      }
      const tmpRoot = fs4.mkdtempSync(path4.join(os3.tmpdir(), "agy-cpm-local-"));
      copyDirSync(fullPath, tmpRoot);
      return {
        sourceDir: tmpRoot,
        cleanup: () => fs4.rmSync(tmpRoot, { recursive: true, force: true })
      };
    }
    if (marketplace.sourceType === "github") {
      const repoUrl = `https://github.com/${marketplace.source}.git`;
      return gitSparseFetch({
        repoUrl,
        subpath,
        ref: marketplace.ref
      });
    }
    throw new Error(
      `Relative plugin source "${source}" is not supported for URL-only marketplace "${marketplace.id}".`
    );
  }
  if (source.source === "github" && typeof source.repo === "string") {
    const repoUrl = `https://github.com/${source.repo}.git`;
    return gitSparseFetch({
      repoUrl,
      subpath: typeof source.path === "string" ? normalizeRelativeSubpath(source.path) : void 0,
      ref: typeof source.ref === "string" ? source.ref : void 0,
      sha: typeof source.sha === "string" ? source.sha : void 0
    });
  }
  if (source.source === "git-subdir" && typeof source.url === "string" && typeof source.path === "string") {
    return gitSparseFetch({
      repoUrl: source.url,
      subpath: normalizeRelativeSubpath(source.path),
      ref: typeof source.ref === "string" ? source.ref : void 0,
      sha: typeof source.sha === "string" ? source.sha : void 0
    });
  }
  if (source.source === "url" && typeof source.url === "string") {
    return gitSparseFetch({
      repoUrl: source.url,
      subpath: typeof source.path === "string" ? normalizeRelativeSubpath(source.path) : void 0,
      ref: typeof source.ref === "string" ? source.ref : void 0,
      sha: typeof source.sha === "string" ? source.sha : void 0
    });
  }
  throw new Error(
    `Unsupported Claude plugin source type "${String(source.source)}" for plugin "${entry.name}".`
  );
}
async function fetchDirectPluginSource(spec) {
  if (spec.sourceType === "local") {
    const baseDir = spec.localPath;
    if (!baseDir) {
      throw new Error("Local plugin path is missing.");
    }
    let targetPath = baseDir;
    if (spec.subpath) {
      const subpath = normalizeRelativeSubpath(spec.subpath);
      assertSafeSubpath(subpath);
      targetPath = path4.join(baseDir, subpath);
    }
    if (!fs4.existsSync(targetPath)) {
      throw new Error(`Local plugin directory not found: ${targetPath}`);
    }
    const stat = fs4.statSync(targetPath);
    if (!stat.isDirectory()) {
      throw new Error(`Local plugin path must be a directory: ${targetPath}`);
    }
    const tmpRoot = fs4.mkdtempSync(path4.join(os3.tmpdir(), "agy-cpm-local-"));
    copyDirSync(targetPath, tmpRoot);
    return {
      sourceDir: tmpRoot,
      cleanup: () => fs4.rmSync(tmpRoot, { recursive: true, force: true })
    };
  }
  if (spec.sourceType === "github" && spec.repo) {
    const repoUrl = `https://github.com/${spec.repo}.git`;
    return gitSparseFetch({
      repoUrl,
      subpath: spec.subpath ? normalizeRelativeSubpath(spec.subpath) : void 0,
      ref: spec.ref,
      sha: spec.sha
    });
  }
  if (spec.sourceType === "url" && spec.repoUrl) {
    return gitSparseFetch({
      repoUrl: spec.repoUrl,
      subpath: spec.subpath ? normalizeRelativeSubpath(spec.subpath) : void 0,
      ref: spec.ref,
      sha: spec.sha
    });
  }
  throw new Error(`Unsupported direct plugin source type "${spec.sourceType}".`);
}

// src/core/marketplace.ts
import fs5 from "node:fs";
import os4 from "node:os";
import path5 from "node:path";
import { execFile as execFile3 } from "node:child_process";
import { promisify as promisify3 } from "node:util";
var execFileAsync3 = promisify3(execFile3);
function slugify(input) {
  return input.trim().toLowerCase().replace(/[^a-z0-9._-]+/g, "-").replace(/^-+|-+$/g, "") || "custom-marketplace";
}
function isLocalPathInput(input) {
  return input.startsWith("/") || input.startsWith("./") || input.startsWith("../") || input.startsWith("~/") || input === "~" || input.startsWith(".\\") || input.startsWith("..\\") || input.startsWith("~\\") || input.startsWith("\\\\") || /^[A-Za-z]:[\\/]/.test(input);
}
function parseMarketplaceInput(rawInput) {
  const input = rawInput.trim();
  if (!input) {
    throw new Error("Marketplace source cannot be empty.");
  }
  if (isLocalPathInput(input)) {
    const resolved = input === "~" ? os4.homedir() : input.startsWith("~/") || input.startsWith("~\\") ? path5.join(os4.homedir(), input.slice(2)) : path5.resolve(input);
    const baseName = resolved.split(/[\\/]/).filter(Boolean).pop() || "local-marketplace";
    const base = baseName.replace(/\.json$/i, "");
    return {
      sourceType: "local",
      source: resolved,
      fallbackId: slugify(base)
    };
  }
  if (/^https?:\/\/.+\.json(\?.*)?$/i.test(input)) {
    const urlObj = new URL(input);
    const segments = urlObj.pathname.split("/").filter(Boolean);
    const repoHint = segments.length >= 2 ? segments[1] : urlObj.hostname;
    return {
      sourceType: "url",
      source: input,
      fallbackId: slugify(repoHint)
    };
  }
  const ghUrlMatch = input.match(
    /^https?:\/\/github\.com\/([^/\s]+)\/([^/\s#?]+?)(?:\.git)?(?:\/tree\/([^/\s#?]+))?\/?$/i
  );
  if (ghUrlMatch) {
    const [, owner, repo, ref] = ghUrlMatch;
    return {
      sourceType: "github",
      source: `${owner}/${repo}`,
      ref: ref || void 0,
      fallbackId: slugify(repo)
    };
  }
  const shorthandMatch = input.match(/^([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+?)(?:\.git)?(?:#([^\s]+))?$/);
  if (shorthandMatch) {
    const [, owner, repo, ref] = shorthandMatch;
    return {
      sourceType: "github",
      source: `${owner}/${repo}`,
      ref: ref || void 0,
      fallbackId: slugify(repo)
    };
  }
  if (/^https?:\/\//i.test(input)) {
    const urlObj = new URL(input);
    const base = path5.basename(urlObj.pathname).replace(/\.git$/i, "") || urlObj.hostname;
    return {
      sourceType: "url",
      source: input,
      fallbackId: slugify(base)
    };
  }
  throw new Error(
    `Unsupported marketplace source "${input}". Expected GitHub "owner/repo", GitHub URL, marketplace.json URL, or local directory path.`
  );
}
function validateMarketplaceCatalog(raw, fallbackName = "marketplace") {
  if (!raw || typeof raw !== "object") {
    throw new Error("Invalid marketplace.json: expected a JSON object.");
  }
  const obj = raw;
  const pluginsRaw = obj.plugins;
  if (!Array.isArray(pluginsRaw)) {
    throw new Error('Invalid marketplace.json: missing "plugins" array.');
  }
  const plugins = [];
  for (const item of pluginsRaw) {
    if (!item || typeof item !== "object") continue;
    const rec = item;
    if (typeof rec.name !== "string" || !rec.name.trim()) continue;
    const source = rec.source ?? `./plugins/${rec.name}`;
    plugins.push({
      ...rec,
      name: rec.name.trim(),
      source
    });
  }
  const name = typeof obj.name === "string" && obj.name.trim() ? obj.name.trim() : fallbackName;
  const description = typeof obj.description === "string" ? obj.description : obj.metadata && typeof obj.metadata.description === "string" ? obj.metadata.description : void 0;
  return {
    name,
    description,
    owner: obj.owner,
    metadata: obj.metadata,
    renames: obj.renames,
    plugins
  };
}
async function fetchJson(url, timeoutMs = 15e3) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const headers = {
      "User-Agent": "agy-claude-plugins/0.1.0",
      Accept: "application/json"
    };
    if (process.env.GITHUB_TOKEN && url.includes("github")) {
      headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
    }
    const res = await fetch(url, { signal: controller.signal, headers });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} ${res.statusText} fetching ${url}`);
    }
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}
async function fetchMarketplaceViaGit(repoUrl, ref) {
  const tmpDir = fs5.mkdtempSync(path5.join(os4.tmpdir(), "agy-cpm-mp-"));
  try {
    const cloneArgs = ["clone", "--depth", "1", "--filter=blob:none", "--sparse"];
    if (ref) cloneArgs.push("--branch", ref);
    cloneArgs.push(repoUrl, tmpDir);
    await execFileAsync3("git", cloneArgs, { timeout: 3e4, windowsHide: true });
    await execFileAsync3("git", ["-C", tmpDir, "sparse-checkout", "set", ".claude-plugin"], {
      timeout: 15e3,
      windowsHide: true
    });
    const manifestPath = path5.join(tmpDir, ".claude-plugin", "marketplace.json");
    if (!fs5.existsSync(manifestPath)) {
      throw new Error(`No .claude-plugin/marketplace.json found in ${repoUrl}`);
    }
    return JSON.parse(fs5.readFileSync(manifestPath, "utf8"));
  } finally {
    fs5.rmSync(tmpDir, { recursive: true, force: true });
  }
}
async function fetchMarketplaceCatalog(config) {
  if (config.sourceType === "local") {
    const stat = fs5.statSync(config.source);
    const jsonPath = stat.isDirectory() ? path5.join(config.source, ".claude-plugin", "marketplace.json") : config.source;
    if (!fs5.existsSync(jsonPath)) {
      throw new Error(`Local marketplace.json not found at ${jsonPath}`);
    }
    const parsed = JSON.parse(fs5.readFileSync(jsonPath, "utf8"));
    return validateMarketplaceCatalog(parsed, config.id);
  }
  if (config.sourceType === "url") {
    if (/\.json(\?.*)?$/i.test(config.source)) {
      const parsed2 = await fetchJson(config.source);
      return validateMarketplaceCatalog(parsed2, config.id);
    }
    const parsed = await fetchMarketplaceViaGit(config.source, config.ref);
    return validateMarketplaceCatalog(parsed, config.id);
  }
  const refsToTry = config.ref ? [config.ref] : ["main", "master"];
  const errors = [];
  for (const branch of refsToTry) {
    const rawUrl = `https://raw.githubusercontent.com/${config.source}/${branch}/.claude-plugin/marketplace.json`;
    try {
      const parsed = await fetchJson(rawUrl);
      return validateMarketplaceCatalog(parsed, config.id);
    } catch (err) {
      errors.push(`${branch}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  try {
    const repoUrl = `https://github.com/${config.source}.git`;
    const parsed = await fetchMarketplaceViaGit(repoUrl, config.ref);
    return validateMarketplaceCatalog(parsed, config.id);
  } catch (err) {
    errors.push(`git fallback: ${err instanceof Error ? err.message : String(err)}`);
  }
  throw new Error(
    `Failed to fetch .claude-plugin/marketplace.json from "${config.source}": ${errors.join("; ")}`
  );
}

// src/core/plugin-source.ts
import os5 from "node:os";
import path6 from "node:path";
function cleanSubpath(subpath) {
  if (!subpath) return void 0;
  const trimmed = subpath.trim().replace(/\\/g, "/").replace(/^\.\//, "").replace(/^\/+|\/+$/g, "");
  return trimmed || void 0;
}
function leafNameFromPath(p) {
  const parts = p.split(/[\\/]/).map((s) => s.trim()).filter(Boolean);
  return parts.pop() || "plugin";
}
function normalizeRefAndSha(ref, sha) {
  const cleanSha = sha?.trim() || void 0;
  const cleanRef = ref?.trim() || void 0;
  if (cleanSha) {
    return { ref: cleanRef, sha: cleanSha };
  }
  if (cleanRef && /^[0-9a-f]{40}$/i.test(cleanRef)) {
    return { sha: cleanRef };
  }
  return { ref: cleanRef };
}
function resolveLocalPath(input) {
  if (input === "~") return os5.homedir();
  if (input.startsWith("~/") || input.startsWith("~\\")) {
    return path6.join(os5.homedir(), input.slice(2));
  }
  return path6.resolve(input);
}
function parseDirectPluginInput(rawInput, opts = {}) {
  const input = rawInput.trim();
  if (!input) {
    throw new Error("Plugin source cannot be empty.");
  }
  const explicitSubpath = cleanSubpath(opts.subpath);
  if (isLocalPathInput(input)) {
    const resolved = resolveLocalPath(input);
    const fallbackRaw = explicitSubpath ? leafNameFromPath(explicitSubpath) : leafNameFromPath(resolved);
    return {
      kind: "direct",
      sourceType: "local",
      localPath: resolved,
      subpath: explicitSubpath,
      fallbackName: slugify(fallbackRaw)
    };
  }
  if (/^git@[^:\s]+:.+/i.test(input) || /^ssh:\/\//i.test(input)) {
    const { ref, sha } = normalizeRefAndSha(opts.ref, opts.sha);
    const repoPart = input.replace(/\.git$/i, "");
    const fallbackRaw = explicitSubpath ? leafNameFromPath(explicitSubpath) : leafNameFromPath(repoPart);
    return {
      kind: "direct",
      sourceType: "url",
      repoUrl: input,
      ref,
      sha,
      subpath: explicitSubpath,
      fallbackName: slugify(fallbackRaw)
    };
  }
  const ghUrlMatch = input.match(
    /^https?:\/\/github\.com\/([^/\s]+)\/([^/\s#?]+?)(?:\.git)?(?:\/tree\/([^/\s#?]+)(?:\/([^#?]+?))?)?\/?$/i
  );
  if (ghUrlMatch) {
    const [, owner, repo, urlRef, urlSubpath] = ghUrlMatch;
    const subpath = explicitSubpath ?? cleanSubpath(urlSubpath);
    const { ref, sha } = normalizeRefAndSha(opts.ref?.trim() || urlRef, opts.sha);
    const fallbackRaw = subpath ? leafNameFromPath(subpath) : repo;
    return {
      kind: "direct",
      sourceType: "github",
      repo: `${owner}/${repo}`,
      ref,
      sha,
      subpath,
      fallbackName: slugify(fallbackRaw)
    };
  }
  if (/^https?:\/\//i.test(input)) {
    const urlObj = new URL(input);
    const base = path6.posix.basename(urlObj.pathname).replace(/\.git$/i, "") || urlObj.hostname;
    const { ref, sha } = normalizeRefAndSha(opts.ref, opts.sha);
    const fallbackRaw = explicitSubpath ? leafNameFromPath(explicitSubpath) : base;
    return {
      kind: "direct",
      sourceType: "url",
      repoUrl: input,
      ref,
      sha,
      subpath: explicitSubpath,
      fallbackName: slugify(fallbackRaw)
    };
  }
  const shorthandColonMatch = input.match(
    /^([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+?)(?:\.git)?(?:#([^\s:]+))?(?::([^\s]+))?$/
  );
  if (shorthandColonMatch) {
    const [, owner, repo, parsedRef, parsedSubpath] = shorthandColonMatch;
    const subpath = explicitSubpath ?? cleanSubpath(parsedSubpath);
    const { ref, sha } = normalizeRefAndSha(opts.ref?.trim() || parsedRef, opts.sha);
    const fallbackRaw = subpath ? leafNameFromPath(subpath) : repo;
    return {
      kind: "direct",
      sourceType: "github",
      repo: `${owner}/${repo}`,
      ref,
      sha,
      subpath,
      fallbackName: slugify(fallbackRaw)
    };
  }
  const shorthandSlashMatch = input.match(
    /^([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+?)(?:\.git)?\/([^\s#]+)(?:#([^\s]+))?$/
  );
  if (shorthandSlashMatch) {
    const [, owner, repo, parsedSubpath, parsedRef] = shorthandSlashMatch;
    const subpath = explicitSubpath ?? cleanSubpath(parsedSubpath);
    const { ref, sha } = normalizeRefAndSha(opts.ref?.trim() || parsedRef, opts.sha);
    const fallbackRaw = subpath ? leafNameFromPath(subpath) : repo;
    return {
      kind: "direct",
      sourceType: "github",
      repo: `${owner}/${repo}`,
      ref,
      sha,
      subpath,
      fallbackName: slugify(fallbackRaw)
    };
  }
  throw new Error(
    `Unsupported plugin source "${input}". Expected GitHub "owner/repo", GitHub URL, Git URL, or local directory path.`
  );
}
function parsePluginTargetInput(rawInput, opts = {}) {
  const input = rawInput.trim();
  if (!input) {
    throw new Error("Plugin target cannot be empty.");
  }
  if (isLocalPathInput(input) || /^git@[^:\s]+:.+/i.test(input) || /^ssh:\/\//i.test(input) || /^https?:\/\//i.test(input) || input.includes("/")) {
    return parseDirectPluginInput(input, {
      ref: opts.ref,
      sha: opts.sha,
      subpath: opts.subpath
    });
  }
  if (input.includes("@")) {
    const idx = input.lastIndexOf("@");
    const pluginName = input.slice(0, idx).trim();
    const marketplaceId = input.slice(idx + 1).trim();
    if (!pluginName || !marketplaceId) {
      throw new Error(`Invalid plugin target "${input}". Expected "<plugin>@<marketplace>".`);
    }
    return {
      kind: "marketplace",
      pluginName,
      marketplaceId
    };
  }
  return {
    kind: "marketplace",
    pluginName: input,
    marketplaceId: opts.marketplaceId?.trim() || "claude-plugins-official"
  };
}
function formatPluginSourceLabel(record) {
  if (record.marketplaceId !== DIRECT_MARKETPLACE_ID) {
    return `${record.originalName}@${record.marketplaceId}`;
  }
  const src = record.source;
  if (src && typeof src === "object") {
    if (src.source === "github" && typeof src.repo === "string") {
      return `github:${src.repo}${src.path ? `/${src.path}` : ""}`;
    }
    if (src.source === "url" && typeof src.url === "string") {
      return `${src.url}${src.path ? ` (${src.path})` : ""}`;
    }
    if (src.source === "local" && typeof src.path === "string") {
      return src.path;
    }
  }
  return `${record.originalName}@${record.marketplaceId}`;
}

// src/core/store.ts
import fs6 from "node:fs";
import os6 from "node:os";
import path7 from "node:path";
var DEFAULT_MARKETPLACES = [
  {
    id: "claude-plugins-official",
    displayName: "Claude Official",
    description: "Official Anthropic-maintained Claude Code plugins and verified partner integrations.",
    sourceType: "github",
    source: "anthropics/claude-plugins-official",
    builtin: true,
    addedAt: "2026-01-01T00:00:00.000Z"
  },
  {
    id: "claude-plugins-community",
    displayName: "Claude Community",
    description: "Community-contributed Claude Code plugin marketplace mirrored by Anthropic.",
    sourceType: "github",
    source: "anthropics/claude-plugins-community",
    builtin: true,
    addedAt: "2026-01-01T00:00:00.000Z"
  }
];
function resolveDataDir(override, platform = process.platform, env = process.env, homedir = os6.homedir()) {
  const p = platform === "win32" ? path7.win32 : path7.posix;
  if (override) return p.resolve(override);
  if (env.AGY_CPM_DATA_DIR) return p.resolve(env.AGY_CPM_DATA_DIR);
  if (env.XDG_CONFIG_HOME) return p.join(env.XDG_CONFIG_HOME, "agy-claude-plugins");
  if (platform === "win32") {
    const appData = env.APPDATA || path7.win32.join(homedir, "AppData", "Roaming");
    return path7.win32.join(appData, "agy-claude-plugins");
  }
  return path7.posix.join(homedir, ".config", "agy-claude-plugins");
}
function writeJsonAtomic(filePath, data) {
  const dir = path7.dirname(filePath);
  fs6.mkdirSync(dir, { recursive: true });
  const tmpPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  fs6.writeFileSync(tmpPath, JSON.stringify(data, null, 2) + "\n", "utf8");
  try {
    fs6.renameSync(tmpPath, filePath);
  } catch (err) {
    const code = err.code;
    if (code === "EPERM" || code === "EEXIST" || code === "EBUSY") {
      fs6.copyFileSync(tmpPath, filePath);
      fs6.rmSync(tmpPath, { force: true });
    } else {
      fs6.rmSync(tmpPath, { force: true });
      throw err;
    }
  }
}
function readJsonSafe(filePath) {
  try {
    const raw = fs6.readFileSync(filePath, "utf8");
    return JSON.parse(raw);
  } catch {
    return null;
  }
}
var StateStore = class {
  dataDir;
  marketplacesFile;
  installedFile;
  cacheDir;
  constructor(dataDir) {
    this.dataDir = resolveDataDir(dataDir);
    this.marketplacesFile = path7.join(this.dataDir, "marketplaces.json");
    this.installedFile = path7.join(this.dataDir, "installed.json");
    this.cacheDir = path7.join(this.dataDir, "cache");
  }
  listMarketplaces() {
    const stored = readJsonSafe(this.marketplacesFile);
    if (!stored || !Array.isArray(stored)) {
      const defaults = DEFAULT_MARKETPLACES.map((m) => ({ ...m }));
      try {
        writeJsonAtomic(this.marketplacesFile, defaults);
      } catch {
      }
      return defaults;
    }
    return stored;
  }
  getMarketplace(id) {
    return this.listMarketplaces().find((m) => m.id === id);
  }
  upsertMarketplace(config) {
    const list = this.listMarketplaces();
    const idx = list.findIndex((m) => m.id === config.id);
    if (idx >= 0) {
      list[idx] = { ...list[idx], ...config };
    } else {
      list.push(config);
    }
    writeJsonAtomic(this.marketplacesFile, list);
    return list;
  }
  removeMarketplace(id) {
    const list = this.listMarketplaces();
    const target = list.find((m) => m.id === id);
    if (!target) return false;
    if (target.builtin) {
      throw new Error(`Cannot remove built-in marketplace "${id}".`);
    }
    const next = list.filter((m) => m.id !== id);
    writeJsonAtomic(this.marketplacesFile, next);
    const cacheFile = this.getCacheFile(id);
    if (fs6.existsSync(cacheFile)) {
      fs6.rmSync(cacheFile, { force: true });
    }
    return true;
  }
  getCacheFile(marketplaceId) {
    const safeId = marketplaceId.replace(/[^a-zA-Z0-9._-]/g, "_");
    return path7.join(this.cacheDir, `${safeId}.json`);
  }
  readCatalogCache(marketplaceId) {
    return readJsonSafe(this.getCacheFile(marketplaceId));
  }
  writeCatalogCache(cache) {
    writeJsonAtomic(this.getCacheFile(cache.marketplaceId), cache);
    const mp = this.getMarketplace(cache.marketplaceId);
    if (mp) {
      this.upsertMarketplace({ ...mp, lastUpdatedAt: cache.fetchedAt });
    }
  }
  listInstalledRecords() {
    const stored = readJsonSafe(this.installedFile);
    return Array.isArray(stored) ? stored : [];
  }
  getInstalledRecordByName(installedName) {
    return this.listInstalledRecords().find((r) => r.installedName === installedName);
  }
  getInstalledRecordByOrigin(marketplaceId, originalName) {
    return this.listInstalledRecords().find(
      (r) => r.marketplaceId === marketplaceId && r.originalName === originalName
    );
  }
  upsertInstalledRecord(record) {
    const list = this.listInstalledRecords();
    const idx = list.findIndex((r) => r.installedName === record.installedName);
    if (idx >= 0) {
      list[idx] = record;
    } else {
      list.push(record);
    }
    writeJsonAtomic(this.installedFile, list);
  }
  removeInstalledRecord(installedName) {
    const list = this.listInstalledRecords();
    const next = list.filter((r) => r.installedName !== installedName);
    writeJsonAtomic(this.installedFile, next);
  }
};

// src/core/manager.ts
var DEFAULT_CACHE_TTL_MS = 15 * 60 * 1e3;
function readJsonIfExists2(filePath) {
  try {
    if (!fs7.existsSync(filePath)) return null;
    const raw = fs7.readFileSync(filePath, "utf8");
    return JSON.parse(raw);
  } catch {
    return null;
  }
}
function hasPluginComponents(sourceDir) {
  const candidates = [
    ".claude-plugin/plugin.json",
    "plugin.json",
    "skills",
    "commands",
    "agents",
    "rules",
    "CLAUDE.md",
    ".mcp.json",
    "mcp_config.json",
    "hooks",
    "hooks.json"
  ];
  return candidates.some((rel) => fs7.existsSync(path8.join(sourceDir, rel)));
}
function buildDirectPluginEntry(spec, sourceDir) {
  const hasMarketplaceManifest = fs7.existsSync(
    path8.join(sourceDir, ".claude-plugin", "marketplace.json")
  );
  if (hasMarketplaceManifest && !hasPluginComponents(sourceDir)) {
    throw new Error(
      `The source "${spec.repo || spec.repoUrl || spec.localPath}" appears to be a Claude marketplace (.claude-plugin/marketplace.json), not a single plugin. Add it via "Add Marketplace" instead, or specify a plugin subdirectory via subpath.`
    );
  }
  const manifest = readJsonIfExists2(path8.join(sourceDir, ".claude-plugin", "plugin.json")) || readJsonIfExists2(path8.join(sourceDir, "plugin.json")) || {};
  const name = typeof manifest.name === "string" && manifest.name.trim() ? manifest.name.trim() : spec.fallbackName;
  let source;
  if (spec.sourceType === "github" && spec.repo) {
    source = {
      source: "github",
      repo: spec.repo,
      ...spec.ref ? { ref: spec.ref } : {},
      ...spec.sha ? { sha: spec.sha } : {},
      ...spec.subpath ? { path: spec.subpath } : {}
    };
  } else if (spec.sourceType === "url" && spec.repoUrl) {
    source = {
      source: "url",
      url: spec.repoUrl,
      ...spec.ref ? { ref: spec.ref } : {},
      ...spec.sha ? { sha: spec.sha } : {},
      ...spec.subpath ? { path: spec.subpath } : {}
    };
  } else {
    const resolvedLocal = spec.subpath ? path8.join(spec.localPath || "", spec.subpath) : spec.localPath || "";
    source = {
      source: "local",
      path: resolvedLocal
    };
  }
  return {
    name,
    displayName: typeof manifest.displayName === "string" ? manifest.displayName : void 0,
    description: typeof manifest.description === "string" ? manifest.description : void 0,
    version: typeof manifest.version === "string" ? manifest.version : void 0,
    author: manifest.author,
    homepage: typeof manifest.homepage === "string" ? manifest.homepage : void 0,
    repository: manifest.repository,
    source,
    mcpServers: manifest.mcpServers,
    lspServers: manifest.lspServers
  };
}
function formatAuthor(author) {
  if (!author) return void 0;
  if (typeof author === "string") return author;
  return author.name;
}
var ClaudePluginManager = class {
  store;
  agy;
  cacheTtlMs;
  constructor(options = {}) {
    this.store = new StateStore(options.dataDir);
    this.agy = options.agyBridge || new CliAgyBridge();
    this.cacheTtlMs = options.cacheTtlMs ?? DEFAULT_CACHE_TTL_MS;
  }
  listMarketplaces() {
    return this.store.listMarketplaces();
  }
  async addMarketplace(rawInput, customId) {
    const parsed = parseMarketplaceInput(rawInput);
    const probeConfig = {
      id: customId ? slugify(customId) : parsed.fallbackId,
      sourceType: parsed.sourceType,
      source: parsed.source,
      ref: parsed.ref
    };
    const catalog = await fetchMarketplaceCatalog(probeConfig);
    const id = customId ? slugify(customId) : slugify(catalog.name || parsed.fallbackId);
    const existing = this.store.getMarketplace(id);
    const config = {
      id,
      displayName: catalog.name || id,
      description: catalog.description,
      sourceType: parsed.sourceType,
      source: parsed.source,
      ref: parsed.ref,
      builtin: existing?.builtin ?? false,
      addedAt: existing?.addedAt ?? (/* @__PURE__ */ new Date()).toISOString(),
      lastUpdatedAt: (/* @__PURE__ */ new Date()).toISOString()
    };
    this.store.upsertMarketplace(config);
    this.store.writeCatalogCache({
      marketplaceId: id,
      fetchedAt: config.lastUpdatedAt,
      catalog
    });
    return config;
  }
  removeMarketplace(id) {
    return this.store.removeMarketplace(id);
  }
  async loadRawCatalog(mp, refresh = false) {
    const cached = this.store.readCatalogCache(mp.id);
    if (!refresh && cached) {
      const age = Date.now() - Date.parse(cached.fetchedAt);
      if (Number.isFinite(age) && age < this.cacheTtlMs) {
        return { catalog: cached.catalog, fetchedAt: cached.fetchedAt, fromCache: true };
      }
    }
    try {
      const catalog = await fetchMarketplaceCatalog(mp);
      const fetchedAt = (/* @__PURE__ */ new Date()).toISOString();
      this.store.writeCatalogCache({ marketplaceId: mp.id, fetchedAt, catalog });
      return { catalog, fetchedAt, fromCache: false };
    } catch (err) {
      if (cached) {
        return { catalog: cached.catalog, fetchedAt: cached.fetchedAt, fromCache: true };
      }
      throw err;
    }
  }
  async getSafeAgyPlugins() {
    try {
      return await this.agy.listPlugins();
    } catch {
      return [];
    }
  }
  enrichEntries(marketplaceId, entries, agyPlugins, records) {
    const agyByName = /* @__PURE__ */ new Map();
    for (const p of agyPlugins) {
      agyByName.set(p.name, p);
      if (p.dir) agyByName.set(p.dir, p);
    }
    return entries.map((entry) => {
      const record = records.find(
        (r) => r.marketplaceId === marketplaceId && r.originalName === entry.name
      );
      const agyMatch = record ? agyByName.get(record.installedName) : agyByName.get(entry.name);
      const managedByCpm = Boolean(record && agyMatch);
      const hasCollision = Boolean(!record && agyMatch);
      const installed = managedByCpm;
      return {
        name: entry.name,
        displayName: entry.displayName,
        description: entry.description || "",
        version: entry.version,
        author: formatAuthor(entry.author),
        category: entry.category,
        tags: [...entry.tags || [], ...entry.keywords || []],
        homepage: entry.homepage,
        marketplaceId,
        source: entry.source,
        installed,
        enabled: installed ? Boolean(agyMatch?.enabled) : false,
        installedName: installed ? record?.installedName : void 0,
        installedAt: installed ? record?.installedAt : void 0,
        managedByCpm,
        hasCollision
      };
    });
  }
  async getMarketplaceCatalog(marketplaceId, opts = {}) {
    const mp = this.store.getMarketplace(marketplaceId);
    if (!mp) {
      throw new Error(`Marketplace "${marketplaceId}" is not registered.`);
    }
    const [{ catalog, fetchedAt, fromCache }, agyPlugins] = await Promise.all([
      this.loadRawCatalog(mp, Boolean(opts.refresh)),
      this.getSafeAgyPlugins()
    ]);
    const records = this.store.listInstalledRecords();
    const plugins = this.enrichEntries(mp.id, catalog.plugins, agyPlugins, records);
    const categories = Array.from(
      new Set(plugins.map((p) => p.category).filter((c) => Boolean(c)))
    ).sort();
    return {
      marketplace: this.store.getMarketplace(mp.id) || mp,
      fetchedAt,
      fromCache,
      plugins,
      categories
    };
  }
  async refreshMarketplaces(marketplaceId) {
    const targets = marketplaceId ? [this.store.getMarketplace(marketplaceId)].filter((m) => Boolean(m)) : this.store.listMarketplaces();
    if (marketplaceId && targets.length === 0) {
      throw new Error(`Marketplace "${marketplaceId}" is not registered.`);
    }
    const results = [];
    for (const mp of targets) {
      try {
        const view = await this.getMarketplaceCatalog(mp.id, { refresh: true });
        results.push({ id: mp.id, count: view.plugins.length });
      } catch (err) {
        results.push({
          id: mp.id,
          count: 0,
          error: err instanceof Error ? err.message : String(err)
        });
      }
    }
    return results;
  }
  async searchPlugins(query, marketplaceId) {
    const q = query.trim().toLowerCase();
    const targets = marketplaceId ? [this.store.getMarketplace(marketplaceId)].filter((m) => Boolean(m)) : this.store.listMarketplaces();
    const matches = [];
    for (const mp of targets) {
      try {
        const view = await this.getMarketplaceCatalog(mp.id);
        for (const p of view.plugins) {
          if (!q || p.name.toLowerCase().includes(q) || p.displayName && p.displayName.toLowerCase().includes(q) || p.description.toLowerCase().includes(q) || p.category && p.category.toLowerCase().includes(q) || p.tags.some((t) => t.toLowerCase().includes(q))) {
            matches.push(p);
          }
        }
      } catch {
      }
    }
    return matches;
  }
  async resolvePluginInMarketplace(pluginName, marketplaceId) {
    const mp = this.store.getMarketplace(marketplaceId);
    if (!mp) {
      throw new Error(
        `Marketplace "${marketplaceId}" is not registered. Registered: ${this.store.listMarketplaces().map((m) => m.id).join(", ")}`
      );
    }
    const { catalog } = await this.loadRawCatalog(mp, false);
    const resolvedName = catalog.renames && typeof catalog.renames[pluginName] === "string" ? catalog.renames[pluginName] : pluginName;
    const entry = catalog.plugins.find((p) => p.name === resolvedName);
    if (!entry) {
      throw new Error(
        `Plugin "${pluginName}" not found in marketplace "${marketplaceId}".`
      );
    }
    return { marketplace: mp, catalog, entry };
  }
  async inspectPlugin(pluginName, marketplaceId, overrideName, opts = {}) {
    const { marketplace, catalog, entry } = await this.resolvePluginInMarketplace(
      pluginName,
      marketplaceId
    );
    const [fetched, agyPlugins] = await Promise.all([
      fetchPluginSource(marketplace, catalog, entry),
      this.getSafeAgyPlugins()
    ]);
    try {
      const adapted = adaptClaudePlugin({
        sourceDir: fetched.sourceDir,
        entry,
        marketplaceId,
        existingAgyPlugins: agyPlugins,
        installedRecords: this.store.listInstalledRecords(),
        overrideName,
        autoPrefixOnCollision: opts.autoPrefixOnCollision ?? true
      });
      try {
        return {
          plugin: entry,
          marketplaceId,
          targetName: adapted.targetName,
          report: adapted.report,
          sourceLabel: `${entry.name}@${marketplaceId}`
        };
      } finally {
        adapted.cleanup();
      }
    } finally {
      fetched.cleanup();
    }
  }
  async installPlugin(pluginName, marketplaceId, opts = {}) {
    const { marketplace, catalog, entry } = await this.resolvePluginInMarketplace(
      pluginName,
      marketplaceId
    );
    const [fetched, agyPlugins] = await Promise.all([
      fetchPluginSource(marketplace, catalog, entry),
      this.getSafeAgyPlugins()
    ]);
    try {
      const adapted = adaptClaudePlugin({
        sourceDir: fetched.sourceDir,
        entry,
        marketplaceId,
        existingAgyPlugins: agyPlugins,
        installedRecords: this.store.listInstalledRecords(),
        overrideName: opts.targetName,
        autoPrefixOnCollision: opts.autoPrefixOnCollision ?? true
      });
      try {
        if (adapted.report.issues.some((i) => i.severity === "error")) {
          const msg = adapted.report.issues.filter((i) => i.severity === "error").map((i) => i.message).join("; ");
          throw new Error(msg);
        }
        const sourceLabel = `${entry.name}@${marketplaceId}`;
        if (opts.dryRun) {
          return {
            installedName: adapted.targetName,
            originalName: entry.name,
            marketplaceId,
            report: adapted.report,
            cliOutput: "[dry-run] Skipped agy plugin install.",
            dryRun: true,
            sourceLabel
          };
        }
        const cliOutput = await this.agy.installPlugin(adapted.stagedDir);
        this.store.upsertInstalledRecord({
          installedName: adapted.targetName,
          originalName: entry.name,
          marketplaceId,
          version: entry.version,
          installedAt: (/* @__PURE__ */ new Date()).toISOString(),
          source: entry.source,
          compatReport: adapted.report
        });
        return {
          installedName: adapted.targetName,
          originalName: entry.name,
          marketplaceId,
          report: adapted.report,
          cliOutput,
          dryRun: false,
          sourceLabel
        };
      } finally {
        adapted.cleanup();
      }
    } finally {
      fetched.cleanup();
    }
  }
  async inspectDirectPlugin(rawSource, opts = {}) {
    const spec = parseDirectPluginInput(rawSource, {
      ref: opts.ref,
      sha: opts.sha,
      subpath: opts.subpath
    });
    const [fetched, agyPlugins] = await Promise.all([
      fetchDirectPluginSource(spec),
      this.getSafeAgyPlugins()
    ]);
    try {
      const entry = buildDirectPluginEntry(spec, fetched.sourceDir);
      const adapted = adaptClaudePlugin({
        sourceDir: fetched.sourceDir,
        entry,
        marketplaceId: DIRECT_MARKETPLACE_ID,
        existingAgyPlugins: agyPlugins,
        installedRecords: this.store.listInstalledRecords(),
        overrideName: opts.targetName,
        autoPrefixOnCollision: opts.autoPrefixOnCollision ?? true
      });
      try {
        const sourceLabel = formatPluginSourceLabel({
          originalName: entry.name,
          marketplaceId: DIRECT_MARKETPLACE_ID,
          source: entry.source
        });
        return {
          plugin: entry,
          marketplaceId: DIRECT_MARKETPLACE_ID,
          targetName: adapted.targetName,
          report: adapted.report,
          sourceLabel
        };
      } finally {
        adapted.cleanup();
      }
    } finally {
      fetched.cleanup();
    }
  }
  async installDirectPlugin(rawSource, opts = {}) {
    const spec = parseDirectPluginInput(rawSource, {
      ref: opts.ref,
      sha: opts.sha,
      subpath: opts.subpath
    });
    const [fetched, agyPlugins] = await Promise.all([
      fetchDirectPluginSource(spec),
      this.getSafeAgyPlugins()
    ]);
    try {
      const entry = buildDirectPluginEntry(spec, fetched.sourceDir);
      const adapted = adaptClaudePlugin({
        sourceDir: fetched.sourceDir,
        entry,
        marketplaceId: DIRECT_MARKETPLACE_ID,
        existingAgyPlugins: agyPlugins,
        installedRecords: this.store.listInstalledRecords(),
        overrideName: opts.targetName,
        autoPrefixOnCollision: opts.autoPrefixOnCollision ?? true
      });
      try {
        if (adapted.report.issues.some((i) => i.severity === "error")) {
          const msg = adapted.report.issues.filter((i) => i.severity === "error").map((i) => i.message).join("; ");
          throw new Error(msg);
        }
        const sourceLabel = formatPluginSourceLabel({
          originalName: entry.name,
          marketplaceId: DIRECT_MARKETPLACE_ID,
          source: entry.source
        });
        if (opts.dryRun) {
          return {
            installedName: adapted.targetName,
            originalName: entry.name,
            marketplaceId: DIRECT_MARKETPLACE_ID,
            report: adapted.report,
            cliOutput: "[dry-run] Skipped agy plugin install.",
            dryRun: true,
            sourceLabel
          };
        }
        const cliOutput = await this.agy.installPlugin(adapted.stagedDir);
        this.store.upsertInstalledRecord({
          installedName: adapted.targetName,
          originalName: entry.name,
          marketplaceId: DIRECT_MARKETPLACE_ID,
          version: entry.version,
          installedAt: (/* @__PURE__ */ new Date()).toISOString(),
          source: entry.source,
          compatReport: adapted.report
        });
        return {
          installedName: adapted.targetName,
          originalName: entry.name,
          marketplaceId: DIRECT_MARKETPLACE_ID,
          report: adapted.report,
          cliOutput,
          dryRun: false,
          sourceLabel
        };
      } finally {
        adapted.cleanup();
      }
    } finally {
      fetched.cleanup();
    }
  }
  async inspectTarget(target, opts = {}) {
    const parsed = parsePluginTargetInput(target, {
      marketplaceId: opts.marketplaceId,
      ref: opts.ref,
      sha: opts.sha,
      subpath: opts.subpath
    });
    if (parsed.kind === "direct") {
      return this.inspectDirectPlugin(target, opts);
    }
    return this.inspectPlugin(parsed.pluginName, parsed.marketplaceId, opts.targetName, {
      autoPrefixOnCollision: opts.autoPrefixOnCollision
    });
  }
  async installTarget(target, opts = {}) {
    const parsed = parsePluginTargetInput(target, {
      marketplaceId: opts.marketplaceId,
      ref: opts.ref,
      sha: opts.sha,
      subpath: opts.subpath
    });
    if (parsed.kind === "direct") {
      return this.installDirectPlugin(target, opts);
    }
    return this.installPlugin(parsed.pluginName, parsed.marketplaceId, {
      targetName: opts.targetName,
      autoPrefixOnCollision: opts.autoPrefixOnCollision,
      dryRun: opts.dryRun
    });
  }
  async uninstallPlugin(nameOrOrigin) {
    const records = this.store.listInstalledRecords();
    const record = records.find((r) => r.installedName === nameOrOrigin) || records.find((r) => r.originalName === nameOrOrigin);
    const target = record?.installedName || nameOrOrigin;
    const cliOutput = await this.agy.uninstallPlugin(target);
    this.store.removeInstalledRecord(target);
    return { installedName: target, cliOutput };
  }
  async enablePlugin(nameOrOrigin) {
    const records = this.store.listInstalledRecords();
    const record = records.find((r) => r.installedName === nameOrOrigin) || records.find((r) => r.originalName === nameOrOrigin);
    const target = record?.installedName || nameOrOrigin;
    const cliOutput = await this.agy.enablePlugin(target);
    return { installedName: target, cliOutput };
  }
  async disablePlugin(nameOrOrigin) {
    const records = this.store.listInstalledRecords();
    const record = records.find((r) => r.installedName === nameOrOrigin) || records.find((r) => r.originalName === nameOrOrigin);
    const target = record?.installedName || nameOrOrigin;
    const cliOutput = await this.agy.disablePlugin(target);
    return { installedName: target, cliOutput };
  }
  async listInstalled() {
    const [agyPlugins, records] = await Promise.all([
      this.getSafeAgyPlugins(),
      Promise.resolve(this.store.listInstalledRecords())
    ]);
    const agyMap = /* @__PURE__ */ new Map();
    for (const p of agyPlugins) {
      agyMap.set(p.name, p);
      if (p.dir) agyMap.set(p.dir, p);
    }
    const active = [];
    for (const rec of records) {
      const agyItem = agyMap.get(rec.installedName);
      if (!agyItem) continue;
      active.push({
        installedName: rec.installedName,
        originalName: rec.originalName,
        marketplaceId: rec.marketplaceId,
        version: rec.version || agyItem.version,
        enabled: agyItem.enabled,
        installedAt: rec.installedAt,
        compatLevel: rec.compatReport?.level,
        sourceLabel: formatPluginSourceLabel(rec)
      });
    }
    return active;
  }
  isRegisteredClaudeMarketplace(marketplaceId) {
    if (marketplaceId === "antigravity-plugins-official" || marketplaceId === "antigravity-plugins-partners") {
      return false;
    }
    return Boolean(this.store.getMarketplace(marketplaceId));
  }
};

// src/cli/shell-init.ts
function detectDefaultShell(platform = process.platform, env = process.env) {
  if (platform === "win32") return "powershell";
  const shellPath = (env.SHELL || "").toLowerCase();
  if (shellPath.includes("fish")) return "fish";
  if (shellPath.includes("bash")) return "bash";
  return "zsh";
}
function normalizeShellName(input) {
  if (!input) return null;
  const s = input.trim().toLowerCase();
  if (s === "zsh" || s === "bash" || s === "fish") return s;
  if (s === "powershell" || s === "pwsh" || s === "ps1") return "powershell";
  return null;
}
function generateShellInit(shell = "zsh", agyCpmBin = "agy-cpm") {
  const escapedBin = agyCpmBin.replace(/"/g, '\\"');
  if (shell === "powershell") {
    const psBin = agyCpmBin.replace(/'/g, "''");
    return `# agy-claude-plugins shell integration (PowerShell)
# Add to your PowerShell $PROFILE:
#   Invoke-Expression (& '${psBin}' shell-init powershell | Out-String)

function agy {
    $realAgy = (Get-Command -CommandType Application agy -ErrorAction SilentlyContinue | Select-Object -First 1).Source
    if (-not $realAgy) {
        $realAgy = (Get-Command -CommandType ExternalScript agy -ErrorAction SilentlyContinue | Select-Object -First 1).Source
    }
    if ($args.Count -ge 2 -and ($args[0] -eq 'plugin' -or $args[0] -eq 'plugins')) {
        if ($args[1] -eq 'marketplace') {
            $rest = if ($args.Count -gt 2) { $args[2..($args.Count - 1)] } else { @() }
            & '${psBin}' marketplace @rest
            return
        }
        if ($args[1] -eq 'install' -and $args.Count -ge 3) {
            $target = [string]$args[2]
            if ($target -match '@([^@]+)$') {
                $mp = $Matches[1]
                & '${psBin}' --is-claude-marketplace $mp 2>$null | Out-Null
                if ($LASTEXITCODE -eq 0) {
                    $rest = $args[2..($args.Count - 1)]
                    & '${psBin}' install @rest
                    return
                }
            }
        }
    }
    if ($realAgy) {
        & $realAgy @args
    } else {
        Write-Error "agy executable not found in PATH."
    }
}
`;
  }
  if (shell === "fish") {
    return `# agy-claude-plugins shell integration (fish)
# Add to ~/.config/fish/config.fish:
#   agy-cpm shell-init fish | source

function agy --wraps=agy --description "Antigravity CLI with Claude plugin marketplace support"
    if test (count $argv) -ge 2
        if test "$argv[1]" = "plugin" -o "$argv[1]" = "plugins"
            if test "$argv[2]" = "marketplace"
                "${escapedBin}" marketplace $argv[3..-1]
                return $status
            end
            if test "$argv[2]" = "install" -a (count $argv) -ge 3
                set -l target "$argv[3]"
                if string match -q '*@*' -- "$target"
                    set -l mp (string split -r -m1 '@' -- "$target")[2]
                    if "${escapedBin}" --is-claude-marketplace "$mp" 2>/dev/null
                        "${escapedBin}" install $argv[3..-1]
                        return $status
                    end
                end
            end
        end
    end
    command agy $argv
end
`;
  }
  return `# agy-claude-plugins shell integration (${shell})
# Add to ~/.${shell}rc:
#   eval "$(agy-cpm shell-init ${shell})"

agy() {
  if [ "$1" = "plugin" ] || [ "$1" = "plugins" ]; then
    if [ "$2" = "marketplace" ]; then
      shift 2
      "${escapedBin}" marketplace "$@"
      return $?
    fi
    if [ "$2" = "install" ] && [ -n "$3" ]; then
      case "$3" in
        *@*)
          _agy_cpm_mp="\${3##*@}"
          if "${escapedBin}" --is-claude-marketplace "$_agy_cpm_mp" 2>/dev/null; then
            shift 2
            "${escapedBin}" install "$@"
            return $?
          fi
          ;;
      esac
    fi
  fi
  command agy "$@"
}
`;
}

// src/cli/index.ts
var execFileAsync4 = promisify4(execFile4);
var __filename = fileURLToPath(import.meta.url);
var __dirname = path9.dirname(__filename);
var HELP_TEXT = `agy-cpm \u2014 Claude Code Plugin Marketplace Manager for Antigravity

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
  agy-cpm doctor [--json]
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
function parseFlags(args) {
  const positional = [];
  const flags = {};
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg.startsWith("--")) {
      const key = arg.slice(2);
      const next = args[i + 1];
      if (next && !next.startsWith("--") && ["id", "marketplace", "name", "ref", "subpath", "data-dir"].includes(key)) {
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
function resolveBinEntryPath(platform = process.platform) {
  const binName = platform === "win32" ? "agy-cpm.cmd" : "agy-cpm";
  return path9.resolve(__dirname, "../bin", binName);
}
async function checkGitVersion() {
  const candidates = process.platform === "win32" ? ["git"] : ["/usr/bin/git", "/opt/homebrew/bin/git", "/usr/local/bin/git", "git"];
  const env = buildExecEnv();
  for (const gitBin of candidates) {
    try {
      const { stdout } = await execFileAsync4(gitBin, ["--version"], {
        env,
        timeout: 5e3,
        windowsHide: true
      });
      return stdout.trim() || "available";
    } catch {
    }
  }
  return null;
}
async function runCli(argv, managerOverride) {
  const { positional, flags } = parseFlags(argv);
  const cmd = positional[0];
  if (!flags["is-claude-marketplace"] && (!cmd || cmd === "help" || flags.help || cmd === "-h")) {
    return { exitCode: 0, stdout: HELP_TEXT, stderr: "" };
  }
  if (!flags["is-claude-marketplace"] && cmd === "shell-init") {
    const rawShell = positional[1];
    const shell = rawShell ? normalizeShellName(rawShell) : detectDefaultShell();
    if (!shell) {
      return {
        exitCode: 1,
        stdout: "",
        stderr: `Unsupported shell "${rawShell}". Supported: zsh, bash, fish, powershell (pwsh).
`
      };
    }
    const binPath = resolveBinEntryPath();
    return {
      exitCode: 0,
      stdout: generateShellInit(shell, binPath),
      stderr: ""
    };
  }
  const dataDir = typeof flags["data-dir"] === "string" ? flags["data-dir"] : void 0;
  const manager = managerOverride || new ClaudePluginManager({ dataDir });
  const asJson = Boolean(flags.json);
  if (flags["is-claude-marketplace"]) {
    const mpId = positional[0] || "";
    const ok = Boolean(mpId && manager.isRegisteredClaudeMarketplace(mpId));
    return { exitCode: ok ? 0 : 1, stdout: "", stderr: "" };
  }
  try {
    if (cmd === "doctor") {
      const bridge = manager.agy instanceof CliAgyBridge ? manager.agy : new CliAgyBridge();
      const [agyVersion, gitVersion] = await Promise.all([
        bridge.getVersion(),
        checkGitVersion()
      ]);
      const marketplaces = manager.listMarketplaces();
      const info = {
        platform: process.platform,
        arch: process.arch,
        nodeVersion: process.version,
        agyBinary: bridge.getBinaryPath(),
        agyReachable: Boolean(agyVersion),
        agyVersion,
        gitVersion,
        gitAvailable: Boolean(gitVersion),
        dataDir: manager.store.dataDir,
        marketplacesCount: marketplaces.length,
        cliBinPath: resolveBinEntryPath()
      };
      if (asJson) {
        return { exitCode: 0, stdout: JSON.stringify(info, null, 2) + "\n", stderr: "" };
      }
      const lines = [
        `Platform:      ${info.platform} (${info.arch})`,
        `Node.js:       ${info.nodeVersion}`,
        `agy CLI:       ${info.agyBinary} (${info.agyReachable ? info.agyVersion : "NOT FOUND / unreachable"})`,
        `git:           ${info.gitAvailable ? info.gitVersion : "NOT FOUND"}`,
        `Data Dir:      ${info.dataDir}`,
        `Marketplaces:  ${info.marketplacesCount} registered`,
        `agy-cpm Bin:   ${info.cliBinPath}`
      ];
      return { exitCode: 0, stdout: lines.join("\n") + "\n", stderr: "" };
    }
    if (cmd === "marketplace" || cmd === "mp") {
      const sub = positional[1] || "list";
      if (sub === "list") {
        const list = manager.listMarketplaces();
        if (asJson) {
          return { exitCode: 0, stdout: JSON.stringify(list, null, 2) + "\n", stderr: "" };
        }
        const lines = list.map(
          (m) => `${m.id}	${m.displayName}	${m.source}	${m.builtin ? "built-in" : "custom"}`
        );
        return { exitCode: 0, stdout: lines.join("\n") + "\n", stderr: "" };
      }
      if (sub === "add") {
        const source = positional[2];
        if (!source) {
          return {
            exitCode: 1,
            stdout: "",
            stderr: "Usage: agy-cpm marketplace add <owner/repo | url | path> [--id <slug>]\n"
          };
        }
        const customId = typeof flags.id === "string" ? flags.id : void 0;
        const added = await manager.addMarketplace(source, customId);
        if (asJson) {
          return { exitCode: 0, stdout: JSON.stringify(added, null, 2) + "\n", stderr: "" };
        }
        return {
          exitCode: 0,
          stdout: `Added marketplace "${added.id}" (${added.source})
`,
          stderr: ""
        };
      }
      if (sub === "remove" || sub === "rm") {
        const id = positional[2];
        if (!id) {
          return { exitCode: 1, stdout: "", stderr: "Usage: agy-cpm marketplace remove <id>\n" };
        }
        const removed = manager.removeMarketplace(id);
        if (!removed) {
          return { exitCode: 1, stdout: "", stderr: `Marketplace "${id}" not found.
` };
        }
        return { exitCode: 0, stdout: `Removed marketplace "${id}".
`, stderr: "" };
      }
      if (sub === "update" || sub === "refresh") {
        const id = positional[2];
        const results = await manager.refreshMarketplaces(id);
        if (asJson) {
          return { exitCode: 0, stdout: JSON.stringify(results, null, 2) + "\n", stderr: "" };
        }
        const lines = results.map(
          (r) => r.error ? `${r.id}: ERROR (${r.error})` : `${r.id}: ${r.count} plugins`
        );
        return { exitCode: 0, stdout: lines.join("\n") + "\n", stderr: "" };
      }
      return {
        exitCode: 1,
        stdout: "",
        stderr: `Unknown marketplace subcommand "${sub}". Use list, add, remove, or update.
`
      };
    }
    if (cmd === "search") {
      const query = positional[1] || "";
      const mpId = typeof flags.marketplace === "string" ? flags.marketplace : void 0;
      const results = await manager.searchPlugins(query, mpId);
      if (asJson) {
        return { exitCode: 0, stdout: JSON.stringify(results, null, 2) + "\n", stderr: "" };
      }
      if (results.length === 0) {
        return { exitCode: 0, stdout: "No matching Claude plugins found.\n", stderr: "" };
      }
      const lines = results.map((p) => {
        const status = p.installed ? p.enabled ? " [enabled]" : " [disabled]" : "";
        return `${p.name}@${p.marketplaceId}${status} \u2014 ${p.description}`;
      });
      return { exitCode: 0, stdout: lines.join("\n") + "\n", stderr: "" };
    }
    if (cmd === "inspect") {
      const target = positional[1];
      if (!target) {
        return {
          exitCode: 1,
          stdout: "",
          stderr: "Usage: agy-cpm inspect <plugin[@marketplace] | owner/repo | url | path> [--marketplace <id>] [--ref <ref>] [--subpath <dir>] [--name <target>] [--no-prefix] [--json]\n"
        };
      }
      const marketplaceId = typeof flags.marketplace === "string" ? flags.marketplace : void 0;
      const ref = typeof flags.ref === "string" ? flags.ref : void 0;
      const subpath = typeof flags.subpath === "string" ? flags.subpath : void 0;
      const targetName = typeof flags.name === "string" ? flags.name : void 0;
      const autoPrefixOnCollision = !flags["no-prefix"];
      const res = await manager.inspectTarget(target, {
        marketplaceId,
        ref,
        subpath,
        targetName,
        autoPrefixOnCollision
      });
      if (asJson) {
        return { exitCode: 0, stdout: JSON.stringify(res, null, 2) + "\n", stderr: "" };
      }
      const sourceLabel = res.sourceLabel || `${res.plugin.name}@${res.marketplaceId}`;
      const lines = [
        `Plugin:        ${res.plugin.name}`,
        `Source:        ${sourceLabel}`,
        `Install Name:  ${res.targetName}`,
        `Compatibility: ${res.report.level}`,
        `Components:    ${res.report.components.skills.length} skills, ${res.report.components.commands.length} commands, ${res.report.components.agents.length} agents, ${res.report.components.mcpServers.length} MCP servers`
      ];
      if (res.report.issues.length > 0) {
        lines.push("Notes:");
        for (const issue of res.report.issues) {
          lines.push(`  [${issue.severity.toUpperCase()}] (${issue.component}) ${issue.message}`);
        }
      }
      return { exitCode: 0, stdout: lines.join("\n") + "\n", stderr: "" };
    }
    if (cmd === "install") {
      const target = positional[1];
      if (!target) {
        return {
          exitCode: 1,
          stdout: "",
          stderr: "Usage: agy-cpm install <plugin[@marketplace] | owner/repo | url | path> [--marketplace <id>] [--ref <ref>] [--subpath <dir>] [--name <target>] [--no-prefix] [--dry-run]\n"
        };
      }
      const marketplaceId = typeof flags.marketplace === "string" ? flags.marketplace : void 0;
      const ref = typeof flags.ref === "string" ? flags.ref : void 0;
      const subpath = typeof flags.subpath === "string" ? flags.subpath : void 0;
      const targetName = typeof flags.name === "string" ? flags.name : void 0;
      const autoPrefixOnCollision = !flags["no-prefix"];
      const dryRun = Boolean(flags["dry-run"]);
      const res = await manager.installTarget(target, {
        marketplaceId,
        ref,
        subpath,
        targetName,
        autoPrefixOnCollision,
        dryRun
      });
      if (asJson) {
        return { exitCode: 0, stdout: JSON.stringify(res, null, 2) + "\n", stderr: "" };
      }
      const sourceLabel = res.sourceLabel || `${res.originalName}@${res.marketplaceId}`;
      const lines = [
        `${dryRun ? "[dry-run] Would install" : "Installed"} "${res.installedName}" from ${sourceLabel} (compatibility: ${res.report.level})`
      ];
      for (const issue of res.report.issues) {
        lines.push(`  [${issue.severity.toUpperCase()}] (${issue.component}) ${issue.message}`);
      }
      return { exitCode: 0, stdout: lines.join("\n") + "\n", stderr: "" };
    }
    if (cmd === "uninstall" || cmd === "remove") {
      const name = positional[1];
      if (!name) {
        return { exitCode: 1, stdout: "", stderr: "Usage: agy-cpm uninstall <name>\n" };
      }
      const res = await manager.uninstallPlugin(name);
      return { exitCode: 0, stdout: `Uninstalled "${res.installedName}".
`, stderr: "" };
    }
    if (cmd === "enable") {
      const name = positional[1];
      if (!name) {
        return { exitCode: 1, stdout: "", stderr: "Usage: agy-cpm enable <name>\n" };
      }
      const res = await manager.enablePlugin(name);
      return { exitCode: 0, stdout: `Enabled "${res.installedName}".
`, stderr: "" };
    }
    if (cmd === "disable") {
      const name = positional[1];
      if (!name) {
        return { exitCode: 1, stdout: "", stderr: "Usage: agy-cpm disable <name>\n" };
      }
      const res = await manager.disablePlugin(name);
      return { exitCode: 0, stdout: `Disabled "${res.installedName}".
`, stderr: "" };
    }
    if (cmd === "list") {
      const installed = await manager.listInstalled();
      if (asJson) {
        return { exitCode: 0, stdout: JSON.stringify(installed, null, 2) + "\n", stderr: "" };
      }
      if (installed.length === 0) {
        return { exitCode: 0, stdout: "No Claude plugins installed.\n", stderr: "" };
      }
      const lines = installed.map(
        (p) => `${p.installedName}	${p.sourceLabel || `${p.originalName}@${p.marketplaceId}`}	${p.enabled ? "enabled" : "disabled"}`
      );
      return { exitCode: 0, stdout: lines.join("\n") + "\n", stderr: "" };
    }
    return {
      exitCode: 1,
      stdout: "",
      stderr: `Unknown command "${cmd}". Run "agy-cpm help" for usage.
`
    };
  } catch (err) {
    return {
      exitCode: 1,
      stdout: "",
      stderr: `Error: ${err instanceof Error ? err.message : String(err)}
`
    };
  }
}
var isDirectRun = process.argv[1] && path9.resolve(process.argv[1]) === path9.resolve(__filename);
if (isDirectRun) {
  runCli(process.argv.slice(2)).then((res) => {
    if (res.stdout) process.stdout.write(res.stdout);
    if (res.stderr) process.stderr.write(res.stderr);
    process.exit(res.exitCode);
  }).catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
export {
  runCli
};
