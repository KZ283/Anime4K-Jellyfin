/**
 * Tests the built plugin in real Jellyfin servers on this computer.
 *
 * Needs BROWSER_PATH, a Jellyfin 12.4 program folder (JELLYFIN_DIR) and the files from make-test-media.mjs.
 */
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { after, before, describe, test } from 'node:test';
import { type Browser, chromium, type Page } from 'playwright-core';
import { type Item, jellyfinDir, JellyfinServer } from './jellyfin-server.ts';

const SCRIPT_TAG = /<script type="module" src="(\.\.\/Anime4K\/client\/main\.js\?v=[0-9a-f]{32})"><\/script>/;

const originalPage = () => readFile(path.join(jellyfinDir, 'jellyfin-web/index.html'), 'utf8');

/** Collects the messages of the plugin. The browser writes them with console.debug. */
function pluginMessages(page: Page): string[] {
  const messages: string[] = [];
  page.on('console', (message) => {
    if (message.text().startsWith('[Anime4K]')) messages.push(message.text().replace('[Anime4K] ', ''));
  });
  return messages;
}

async function waitForMessages(page: Page, messages: string[], count: number): Promise<void> {
  const end = Date.now() + 25_000;
  while (messages.length < count && Date.now() < end) await page.waitForTimeout(100);
}

describe('Jellyfin with the plugin', { concurrency: true, timeout: 90_000 }, () => {
  let browser: Browser;
  before(async () => {
    browser = await chromium.launch({
      executablePath: process.env.BROWSER_PATH,
      args: ['--autoplay-policy=no-user-gesture-required'],
    });
  });
  after(() => browser?.close());

  describe('at the default address', () => {
    let server: JellyfinServer;
    let episodes: Item[];
    before(async () => {
      server = await JellyfinServer.start({ port: 8201, withPlugin: true });
      episodes = await server.addTestLibrary();
    });
    after(() => server?.stop());

    test('adds only one script tag to the start page', async () => {
      for (const address of ['/web/', '/web/index.html']) {
        const response = await fetch(server.url + address, { headers: { 'If-None-Match': '*' } });
        const page = await response.text();
        assert.equal(response.status, 200);
        assert.equal(response.headers.get('etag'), null);
        assert.equal(page.replace(SCRIPT_TAG, ''), await originalPage());
      }
    });

    test('serves the script and refuses unknown files', async () => {
      const page = await (await fetch(`${server.url}/web/`)).text();
      const address = SCRIPT_TAG.exec(page)![1]!;
      const script = await fetch(new URL(address, `${server.url}/web/`));
      assert.equal(script.status, 200);
      assert.match(script.headers.get('content-type')!, /^text\/javascript/);
      assert.match(script.headers.get('cache-control')!, /immutable/);
      assert.equal((await fetch(`${server.url}/Anime4K/client/unknown.js`)).status, 404);
    });

    test('finds the video, the next episode and the end of playback', async () => {
      const page = await browser.newPage();
      const messages = pluginMessages(page);
      await page.addInitScript((values) => Object.assign(localStorage, values), await server.signedInStorage());
      await page.goto(`${server.url}/web/#/details?id=${episodes[0]!.Id}`);
      await page.locator('.mainDetailButtons .btnPlay:visible').click();
      await waitForMessages(page, messages, 3);
      assert.deepEqual(messages, ['Started', 'Player attached', 'Video ready: 1920x1080']);

      await page.waitForFunction(() => document.querySelector('video')!.currentTime > 1);
      await page.keyboard.press('Shift+N'); // Next episode
      await waitForMessages(page, messages, 4);
      assert.equal(messages.at(-1), 'Video ready: 1920x1080');

      await page.goBack();
      await page.locator('video').waitFor({ state: 'detached' });
      await waitForMessages(page, messages, 5);
      assert.equal(messages.at(-1), 'Player removed');
      await page.close();
    });
  });

  test('operates with a base URL', async () => {
    const server = await JellyfinServer.start({ port: 8202, withPlugin: true, baseUrl: '/media' });
    try {
      const page = await browser.newPage();
      const messages = pluginMessages(page);
      await page.goto(`${server.url}/web/`);
      await waitForMessages(page, messages, 1);
      assert.deepEqual(messages, ['Started']);
    } finally {
      await server.stop();
    }
  });

  test('leaves no change after the plugin is removed', async () => {
    const server = await JellyfinServer.start({ port: 8203, withPlugin: false });
    try {
      assert.equal(await (await fetch(`${server.url}/web/`)).text(), await originalPage());
    } finally {
      await server.stop();
    }
  });
});
