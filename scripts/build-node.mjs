import esbuild from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';

const distDir = path.resolve(process.cwd(), 'dist');
fs.mkdirSync(distDir, { recursive: true });

const pkg = JSON.parse(
  fs.readFileSync(path.resolve(process.cwd(), 'package.json'), 'utf8')
);

const sharedConfig = {
  bundle: true,
  platform: 'node',
  target: 'node20',
  format: 'esm',
  sourcemap: false,
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version || '0.0.0-dev'),
  },
  banner: {
    js: `import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);`,
  },
};

await Promise.all([
  esbuild.build({
    ...sharedConfig,
    entryPoints: ['src/mcp/server.ts'],
    outfile: 'dist/mcp-server.mjs',
  }),
  esbuild.build({
    ...sharedConfig,
    entryPoints: ['src/cli/index.ts'],
    outfile: 'dist/agy-cpm.mjs',
  }),
]);

console.log('Built dist/mcp-server.mjs and dist/agy-cpm.mjs');
