import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  fetchMarketplaceCatalog,
  parseMarketplaceInput,
  validateMarketplaceCatalog,
} from '../src/core/marketplace.js';

describe('parseMarketplaceInput', () => {
  it('parses GitHub shorthand with optional ref', () => {
    expect(parseMarketplaceInput('anthropics/claude-plugins-official')).toMatchObject({
      sourceType: 'github',
      source: 'anthropics/claude-plugins-official',
      ref: undefined,
      fallbackId: 'claude-plugins-official',
    });

    expect(parseMarketplaceInput('acme/my-plugins#develop')).toMatchObject({
      sourceType: 'github',
      source: 'acme/my-plugins',
      ref: 'develop',
      fallbackId: 'my-plugins',
    });
  });

  it('parses full GitHub URLs with optional .git and /tree/branch', () => {
    expect(parseMarketplaceInput('https://github.com/anthropics/skills.git')).toMatchObject({
      sourceType: 'github',
      source: 'anthropics/skills',
      ref: undefined,
    });

    expect(
      parseMarketplaceInput('https://github.com/acme/plugins/tree/v2')
    ).toMatchObject({
      sourceType: 'github',
      source: 'acme/plugins',
      ref: 'v2',
    });
  });

  it('parses direct marketplace.json URLs', () => {
    expect(
      parseMarketplaceInput('https://example.com/catalog/marketplace.json')
    ).toMatchObject({
      sourceType: 'url',
      source: 'https://example.com/catalog/marketplace.json',
    });
  });

  it('parses local filesystem paths on POSIX and Windows', () => {
    expect(parseMarketplaceInput('/tmp/my-marketplace')).toMatchObject({
      sourceType: 'local',
      source: path.resolve('/tmp/my-marketplace'),
      fallbackId: 'my-marketplace',
    });

    expect(parseMarketplaceInput('C:\\Users\\dev\\my-mp')).toMatchObject({
      sourceType: 'local',
      fallbackId: 'my-mp',
    });

    expect(parseMarketplaceInput('D:/plugins/team-mp')).toMatchObject({
      sourceType: 'local',
      fallbackId: 'team-mp',
    });

    expect(parseMarketplaceInput('.\\local-mp')).toMatchObject({
      sourceType: 'local',
      fallbackId: 'local-mp',
    });

    expect(parseMarketplaceInput('\\\\server\\share\\mp')).toMatchObject({
      sourceType: 'local',
      fallbackId: 'mp',
    });
  });

  it('rejects malformed input', () => {
    expect(() => parseMarketplaceInput('not-a-valid-source')).toThrow();
    expect(() => parseMarketplaceInput('   ')).toThrow();
  });
});

describe('validateMarketplaceCatalog & local fetch', () => {
  it('reads and validates a local marketplace.json', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'agy-cpm-mp-test-'));
    try {
      const mpDir = path.join(tmpDir, '.claude-plugin');
      fs.mkdirSync(mpDir, { recursive: true });
      fs.writeFileSync(
        path.join(mpDir, 'marketplace.json'),
        JSON.stringify({
          name: 'local-test-mp',
          description: 'Local test catalog',
          plugins: [
            {
              name: 'hello-plugin',
              description: 'Says hello',
              source: './plugins/hello-plugin',
              category: 'productivity',
            },
          ],
        }),
        'utf8'
      );

      const catalog = await fetchMarketplaceCatalog({
        id: 'local-test-mp',
        sourceType: 'local',
        source: tmpDir,
      });

      expect(catalog.name).toBe('local-test-mp');
      expect(catalog.plugins).toHaveLength(1);
      expect(catalog.plugins[0].name).toBe('hello-plugin');
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('rejects catalog without plugins array', () => {
    expect(() => validateMarketplaceCatalog({ name: 'bad' })).toThrow(/missing "plugins" array/);
  });
});
