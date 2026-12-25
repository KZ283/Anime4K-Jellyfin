/**
 * Runs renderer-lifecycle.ts in a real browser and prints the results.
 *
 *   BROWSER_PATH=<chromium browser> node experiments/phase-0/run-renderer-lifecycle.mjs [memory|speed]
 *
 * Needs the generated videos v480.mp4, v720.mp4 and v1080.mp4 in .local/media-src.
 * The GPU memory values come from Windows performance counters.
 */
import { execFile } from 'node:child_process';
import path from 'node:path';
import { promisify } from 'node:util';
import * as esbuild from 'esbuild';
import { chromium } from 'playwright-core';

const run = promisify(execFile);
const root = path.resolve(import.meta.dirname, '../..');
const local = path.join(root, '.local');
const CYCLE_STEPS = [0, 2, 8, 10, 20];
const RENDERERS = ['webgpu-A', 'webgpu-A-shared', 'webgpu-C', 'webgl-A-high', 'webgl-A-low'];

async function gpuMemoryMb(pid) {
  const script = `(Get-Counter '\\GPU Process Memory(pid_${pid}_*)\\Dedicated Usage' -ErrorAction Stop).CounterSamples | Measure-Object CookedValue -Sum | ForEach-Object Sum`;
  const { stdout } = await run('powershell', ['-NoProfile', '-Command', script]);
  return Math.round(Number(stdout) / 2 ** 20);
}

await esbuild.build({
  entryPoints: [path.join(import.meta.dirname, 'renderer-lifecycle.ts')],
  outfile: path.join(local, 'phase-0/renderer-lifecycle.js'),
  bundle: true,
  format: 'esm',
  logLevel: 'error',
});
const context = await esbuild.context({});
const { port } = await context.serve({ servedir: local, host: '127.0.0.1' });

const origin = `http://127.0.0.1:${port}`;
const video = (height) => `/media-src/v${height}.mp4`;

/** Uses a new browser for each test, so that one renderer cannot change the values of the next. */
async function withExperiment(name, test) {
  const browser = await chromium.launch({ executablePath: process.env.BROWSER_PATH });
  try {
    const page = await browser.newPage();
    await page.route(`${origin}/test`, (route) => route.fulfill({
      contentType: 'text/html',
      body: '<!doctype html><video></video><script type="module" src="/phase-0/renderer-lifecycle.js"></script>',
    }));
    await page.goto(`${origin}/test`);
    await page.waitForFunction(() => 'experiment' in window);
    const call = (method, ...args) => page.evaluate(
      ([key, values]) => window.experiment[key](...values),
      [method, args],
    );
    await test({ browser, page, call });
  } catch (error) {
    console.log(name, 'FAILED', error.message.split('\n')[0]);
  } finally {
    await browser.close();
  }
}

const testSpeed = (name) => withExperiment(name, async ({ call }) => {
  console.log(name, '1080p', JSON.stringify(await call('measure', name, video(1080))));
  console.log(name, 'resize 480p -> 720p', JSON.stringify(await call('resize', name, video(480), video(720))));
});

const testMemory = (name) => withExperiment(name, async ({ browser, page, call }) => {
  const browserSession = await browser.newBrowserCDPSession();
  const pageSession = await page.context().newCDPSession(page);
  const { processInfo } = await browserSession.send('SystemInfo.getProcessInfo');
  const gpuPid = processInfo.find((info) => info.type === 'GPU').id;

  const memory = [];
  let cycles = 0;
  for (const step of CYCLE_STEPS) {
    await call('cycle', name, video(720), step);
    cycles += step;
    await pageSession.send('HeapProfiler.collectGarbage');
    await page.waitForTimeout(1000);
    memory.push(`${cycles}: ${await gpuMemoryMb(gpuPid)} MB`);
  }
  console.log(name, 'GPU memory after cycles', memory.join(', '));
});

const mode = process.argv[2] ?? 'all';
try {
  // Memory is counted for each process, so these tests can run in parallel. Speed tests need the GPU alone.
  if (mode !== 'speed') await Promise.all(RENDERERS.map(testMemory));
  if (mode !== 'memory') for (const name of RENDERERS) await testSpeed(name);
} finally {
  await context.dispose();
}
