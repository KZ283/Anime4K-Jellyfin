// Builds the browser part of the plugin into web/dist.
import { rm } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const webDir = fileURLToPath(new URL('.', import.meta.url));

// Chunk names contain a hash, so old chunks stay in the folder if it is not removed.
await rm(`${webDir}dist`, { recursive: true, force: true });

await build({
  absWorkingDir: webDir,
  entryPoints: ['src/main.ts'],
  outdir: 'dist',
  bundle: true,
  format: 'esm',
  splitting: true,
  minify: true,
  target: 'es2022',
  logLevel: 'info',
});
