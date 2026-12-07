import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { adaptClaudePlugin } from '../src/core/adapter.js';

function createFixtureClaudePlugin(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agy-cpm-fixture-'));

  // .claude-plugin/plugin.json
  fs.mkdirSync(path.join(dir, '.claude-plugin'), { recursive: true });
  fs.writeFileSync(
    path.join(dir, '.claude-plugin', 'plugin.json'),
    JSON.stringify({
      name: 'demo-suite',
      version: '1.2.0',
      description: 'Demo Claude plugin with all components',
      author: { name: 'Demo Team', url: 'https://example.com' },
      unknownClaudeField: true,
    })
  );

  // skills/ without frontmatter
  fs.mkdirSync(path.join(dir, 'skills', 'code-audit'), { recursive: true });
  fs.writeFileSync(
    path.join(dir, 'skills', 'code-audit', 'SKILL.md'),
    '# Code Audit\n\nAudit the repository for common security issues.\n'
  );

  // commands/
  fs.mkdirSync(path.join(dir, 'commands'), { recursive: true });
  fs.writeFileSync(
    path.join(dir, 'commands', 'quick-fix.md'),
    '---\ndescription: Apply a quick fix\n---\nFix $ARGUMENTS carefully.\n'
  );

  // agents/ (including builtin name collision 'research')
  fs.mkdirSync(path.join(dir, 'agents'), { recursive: true });
  fs.writeFileSync(
    path.join(dir, 'agents', 'research.md'),
    '---\nname: research\ndescription: Custom researcher\ntools: Read, Edit, Bash, WebSearch\nmodel: sonnet\n---\nYou investigate bugs.\n'
  );

  // CLAUDE.md
  fs.writeFileSync(path.join(dir, 'CLAUDE.md'), '# Team Rules\nAlways write tests.\n');

  // .mcp.json (stdio with CLAUDE_PLUGIN_ROOT + env var + legacy SSE server)
  fs.writeFileSync(
    path.join(dir, '.mcp.json'),
    JSON.stringify({
      mcpServers: {
        local_tool: {
          command: 'node',
          args: ['${CLAUDE_PLUGIN_ROOT}/scripts/server.js'],
          env: {
            PASSTHROUGH: '${PASSTHROUGH}',
            API_TOKEN: '${MY_API_TOKEN}',
          },
        },
        legacy_sse: {
          type: 'sse',
          url: 'https://mcp.example.com/sse',
        },
      },
    })
  );

  // supporting script
  fs.mkdirSync(path.join(dir, 'scripts'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'scripts', 'server.js'), 'console.log("ok");\n');

  // hooks/hooks.json
  fs.mkdirSync(path.join(dir, 'hooks'), { recursive: true });
  fs.writeFileSync(
    path.join(dir, 'hooks', 'hooks.json'),
    JSON.stringify({
      guard: {
        PreToolUse: [
          {
            matcher: 'Bash',
            hooks: [{ type: 'command', command: '${CLAUDE_PLUGIN_ROOT}/scripts/guard.sh' }],
          },
        ],
      },
    })
  );

  // .lsp.json
  fs.writeFileSync(path.join(dir, '.lsp.json'), JSON.stringify({ ts: { command: 'tsserver' } }));

  return dir;
}

describe('adaptClaudePlugin', () => {
  it('transpiles skills, commands, agents, rules, MCP servers, hooks, and detects LSP', () => {
    const src = createFixtureClaudePlugin();
    try {
      const adapted = adaptClaudePlugin({
        sourceDir: src,
        entry: { name: 'demo-suite', source: './plugins/demo-suite' },
        marketplaceId: 'claude-plugins-official',
        existingAgyPlugins: [],
        installedRecords: [],
      });

      try {
        expect(adapted.targetName).toBe('demo-suite');
        expect(adapted.report.level).toBe('partial'); // warnings for SSE, Bash hook, LSP

        // plugin.json strips unknown keys
        const manifest = JSON.parse(
          fs.readFileSync(path.join(adapted.stagedDir, 'plugin.json'), 'utf8')
        );
        expect(manifest.name).toBe('demo-suite');
        expect(manifest.unknownClaudeField).toBeUndefined();

        // Skill frontmatter normalized
        const skillText = fs.readFileSync(
          path.join(adapted.stagedDir, 'skills', 'code-audit', 'SKILL.md'),
          'utf8'
        );
        expect(skillText).toContain('name: code-audit');
        expect(skillText).toContain('description:');

        // Command converted to skill
        const cmdText = fs.readFileSync(
          path.join(adapted.stagedDir, 'skills', 'quick-fix', 'SKILL.md'),
          'utf8'
        );
        expect(cmdText).toContain('name: quick-fix');
        expect(cmdText).toContain('the user-provided arguments');

        // Agent adapted & renamed from builtin 'research' -> 'cc-research'
        const agentText = fs.readFileSync(
          path.join(adapted.stagedDir, 'agents', 'cc-research.md'),
          'utf8'
        );
        expect(agentText).toContain('subagent: true');
        expect(agentText).toContain('read_file');
        expect(agentText).toContain('edit_file');
        expect(agentText).toContain('run_command');
        expect(agentText).toContain('search_web');

        // Rules created from CLAUDE.md
        const ruleText = fs.readFileSync(
          path.join(adapted.stagedDir, 'rules', 'claude.md'),
          'utf8'
        );
        expect(ruleText).toContain('trigger: always_on');

        // MCP config rewritten
        const mcp = JSON.parse(
          fs.readFileSync(path.join(adapted.stagedDir, 'mcp_config.json'), 'utf8')
        );
        expect(mcp.mcpServers.local_tool.args).toEqual(['${PLUGIN_ROOT}/scripts/server.js']);
        expect(mcp.mcpServers.local_tool.env.PASSTHROUGH).toBeUndefined();
        expect(mcp.mcpServers.local_tool.variables).toEqual([
          expect.objectContaining({ name: 'MY_API_TOKEN' }),
        ]);
        expect(mcp.mcpServers.legacy_sse.command).toBe('npx');
        expect(mcp.mcpServers.legacy_sse.args).toEqual([
          '-y',
          'mcp-remote',
          'https://mcp.example.com/sse',
        ]);

        // Supporting script preserved
        expect(fs.existsSync(path.join(adapted.stagedDir, 'scripts', 'server.js'))).toBe(true);

        // Hooks staged with PLUGIN_ROOT
        const hooksText = fs.readFileSync(path.join(adapted.stagedDir, 'hooks.json'), 'utf8');
        expect(hooksText).toContain('${PLUGIN_ROOT}/scripts/guard.sh');
        expect(adapted.report.components.hasLsp).toBe(true);
      } finally {
        adapted.cleanup();
      }
    } finally {
      fs.rmSync(src, { recursive: true, force: true });
    }
  });

  it('auto-prefixes with cc- when a non-CPM Antigravity plugin already has the same name', () => {
    const src = createFixtureClaudePlugin();
    try {
      const adapted = adaptClaudePlugin({
        sourceDir: src,
        entry: { name: 'demo-suite', source: './plugins/demo-suite' },
        marketplaceId: 'claude-plugins-official',
        existingAgyPlugins: [{ name: 'demo-suite', dir: 'demo-suite', enabled: true }],
        installedRecords: [],
        autoPrefixOnCollision: true,
      });
      try {
        expect(adapted.targetName).toBe('cc-demo-suite');
        expect(adapted.report.collision).toEqual({
          existingName: 'demo-suite',
          suggestedName: 'cc-demo-suite',
          managedByCpm: false,
        });
      } finally {
        adapted.cleanup();
      }
    } finally {
      fs.rmSync(src, { recursive: true, force: true });
    }
  });
});
