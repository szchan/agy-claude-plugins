import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  formatPluginSourceLabel,
  parseDirectPluginInput,
  parsePluginTargetInput,
} from '../src/core/plugin-source.js';
import { DIRECT_MARKETPLACE_ID } from '../src/core/types.js';

describe('parseDirectPluginInput', () => {
  it('parses GitHub shorthand forms with optional ref and subpath', () => {
    expect(parseDirectPluginInput('anthropics/my-plugin')).toMatchObject({
      kind: 'direct',
      sourceType: 'github',
      repo: 'anthropics/my-plugin',
      ref: undefined,
      subpath: undefined,
      fallbackName: 'my-plugin',
    });

    expect(parseDirectPluginInput('acme/repo#v1.2.0:plugins/helper')).toMatchObject({
      kind: 'direct',
      sourceType: 'github',
      repo: 'acme/repo',
      ref: 'v1.2.0',
      subpath: 'plugins/helper',
      fallbackName: 'helper',
    });

    expect(parseDirectPluginInput('acme/monorepo/packages/review#main')).toMatchObject({
      kind: 'direct',
      sourceType: 'github',
      repo: 'acme/monorepo',
      ref: 'main',
      subpath: 'packages/review',
      fallbackName: 'review',
    });
  });

  it('parses GitHub URLs including /tree/<ref>/<subpath> and 40-char SHA promotion', () => {
    expect(
      parseDirectPluginInput('https://github.com/acme/plugins/tree/feat/tools/my-tool')
    ).toMatchObject({
      kind: 'direct',
      sourceType: 'github',
      repo: 'acme/plugins',
      ref: 'feat',
      subpath: 'tools/my-tool',
      fallbackName: 'my-tool',
    });

    const sha = 'a1b2c3d4e5f60718293a4b5c6d7e8f9012345678';
    expect(
      parseDirectPluginInput('https://github.com/acme/plugin.git', { ref: sha })
    ).toMatchObject({
      kind: 'direct',
      sourceType: 'github',
      repo: 'acme/plugin',
      ref: undefined,
      sha,
      fallbackName: 'plugin',
    });
  });

  it('parses generic HTTP(S) and SSH Git URLs', () => {
    expect(parseDirectPluginInput('https://git.example.com/team/code-tool.git')).toMatchObject({
      kind: 'direct',
      sourceType: 'url',
      repoUrl: 'https://git.example.com/team/code-tool.git',
      fallbackName: 'code-tool',
    });

    expect(parseDirectPluginInput('git@github.com:org/private-plugin.git')).toMatchObject({
      kind: 'direct',
      sourceType: 'url',
      repoUrl: 'git@github.com:org/private-plugin.git',
      fallbackName: 'private-plugin',
    });

    expect(
      parseDirectPluginInput('ssh://git@example.com/org/sec-plugin.git', {
        subpath: 'plugins/scanner',
      })
    ).toMatchObject({
      kind: 'direct',
      sourceType: 'url',
      repoUrl: 'ssh://git@example.com/org/sec-plugin.git',
      subpath: 'plugins/scanner',
      fallbackName: 'scanner',
    });
  });

  it('parses local filesystem paths on POSIX and Windows', () => {
    expect(parseDirectPluginInput('/tmp/local-plugin')).toMatchObject({
      kind: 'direct',
      sourceType: 'local',
      localPath: path.resolve('/tmp/local-plugin'),
      fallbackName: 'local-plugin',
    });

    expect(parseDirectPluginInput('C:\\Users\\dev\\my-plugin')).toMatchObject({
      kind: 'direct',
      sourceType: 'local',
      fallbackName: 'my-plugin',
    });

    expect(parseDirectPluginInput('.\\plugins\\sub', { subpath: 'nested/custom' })).toMatchObject({
      kind: 'direct',
      sourceType: 'local',
      subpath: 'nested/custom',
      fallbackName: 'custom',
    });
  });

  it('rejects empty or invalid direct sources', () => {
    expect(() => parseDirectPluginInput('   ')).toThrow();
    expect(() => parseDirectPluginInput('just-a-word')).toThrow();
  });
});

describe('parsePluginTargetInput', () => {
  it('distinguishes marketplace targets and direct sources', () => {
    expect(parsePluginTargetInput('code-review@claude-plugins-official')).toEqual({
      kind: 'marketplace',
      pluginName: 'code-review',
      marketplaceId: 'claude-plugins-official',
    });

    expect(
      parsePluginTargetInput('code-review', { marketplaceId: 'my-custom-mp' })
    ).toEqual({
      kind: 'marketplace',
      pluginName: 'code-review',
      marketplaceId: 'my-custom-mp',
    });

    expect(parsePluginTargetInput('code-review')).toEqual({
      kind: 'marketplace',
      pluginName: 'code-review',
      marketplaceId: 'claude-plugins-official',
    });

    expect(parsePluginTargetInput('owner/direct-plugin')).toMatchObject({
      kind: 'direct',
      sourceType: 'github',
      repo: 'owner/direct-plugin',
    });

    expect(parsePluginTargetInput('./local-plugin')).toMatchObject({
      kind: 'direct',
      sourceType: 'local',
    });

    expect(parsePluginTargetInput('git@github.com:org/repo.git')).toMatchObject({
      kind: 'direct',
      sourceType: 'url',
    });

    expect(() => parsePluginTargetInput('@missing-name')).toThrow();
  });
});

describe('formatPluginSourceLabel', () => {
  it('formats marketplace and direct sources cleanly', () => {
    expect(
      formatPluginSourceLabel({
        originalName: 'linear',
        marketplaceId: 'claude-plugins-official',
        source: './plugins/linear',
      })
    ).toBe('linear@claude-plugins-official');

    expect(
      formatPluginSourceLabel({
        originalName: 'helper',
        marketplaceId: DIRECT_MARKETPLACE_ID,
        source: { source: 'github', repo: 'acme/helper', path: 'plugins/helper' },
      })
    ).toBe('github:acme/helper/plugins/helper');

    expect(
      formatPluginSourceLabel({
        originalName: 'local-one',
        marketplaceId: DIRECT_MARKETPLACE_ID,
        source: { source: 'local', path: '/tmp/local-one' },
      })
    ).toBe('/tmp/local-one');
  });
});
