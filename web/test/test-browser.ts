import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { chromium, type Browser, type Page } from 'playwright-core';

// The tests answer all requests to this address, so no server is necessary.
const DEFAULT_ORIGIN = 'http://jellyfin.test';

export function launchBrowser(): Promise<Browser> {
  const executablePath = process.env.BROWSER_PATH;
  if (!executablePath) throw new Error('Set BROWSER_PATH to the path of a Chromium browser.');
  return chromium.launch({ executablePath, headless: true });
}

/** Bundles a file, given by its path relative to this folder. */
export async function bundle(path: string): Promise<string> {
  const { outputFiles } = await build({
    entryPoints: [fileURLToPath(new URL(path, import.meta.url))],
    bundle: true,
    format: 'esm',
    write: false,
  });
  return outputFiles[0]!.text;
}

/** Opens an empty page that can load the given scripts by name. */
export async function openPage(browser: Browser, scripts: Record<string, string>, origin = DEFAULT_ORIGIN): Promise<Page> {
  const page = await browser.newPage();
  await page.route('**/*', (route) => {
    const body = scripts[new URL(route.request().url()).pathname.slice(1)];
    return body === undefined
      ? route.fulfill({ contentType: 'text/html', body: '<!doctype html><body></body>' })
      : route.fulfill({ contentType: 'text/javascript', body });
  });
  await page.goto(origin);
  return page;
}

export async function loadScript(page: Page, url: string): Promise<void> {
  await page.addScriptTag({ url: `${DEFAULT_ORIGIN}/${url}`, type: 'module' });
}
