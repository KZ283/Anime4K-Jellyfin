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
  // The published package is one block of 3.3 MB. From the source code, esbuild includes only the necessary shaders.
  alias: { 'anime4k-webgpu': 'anime4k-webgpu-source/src/index.ts' },
  loader: { '.wgsl': 'text' },
  logLevel: 'info',
});
