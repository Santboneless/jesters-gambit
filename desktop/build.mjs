// Puts the program together: the web app, built as always, into web/, and main and preload into dist/.
// The rest of the repo comes from its own node_modules: run `npm ci` in the root folder first.
import { execSync } from 'node:child_process';
import { cpSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const here = (p) => fileURLToPath(new URL(p, import.meta.url));
execSync('npm run build:web', { cwd: here('..'), stdio: 'inherit' });
rmSync(here('web'), { recursive: true, force: true });
cpSync(here('../apps/web/dist'), here('web'), { recursive: true });

rmSync(here('dist'), { recursive: true, force: true });
await build({
  absWorkingDir: here('.'),
  entryPoints: { main: 'src/main.ts', preload: 'src/preload.ts' },
  outdir: 'dist',
  outExtension: { '.js': '.cjs' },
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node22',
  // ws looks for these two on its own and does without them.
  external: ['electron', 'bufferutil', 'utf-8-validate'],
  logLevel: 'info',
});
