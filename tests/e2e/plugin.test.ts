/**
 * Tests the built plugin in real Jellyfin servers on this computer.
 *
 * Needs BROWSER_PATH, a Jellyfin 12.4 program folder (JELLYFIN_DIR) and the files from make-test-media.mjs.
 */
import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { after, before, describe, test } from 'node:test';
import type { Browser } from 'playwright-core';
import { type Item, jellyfinDir, JellyfinServer } from './jellyfin-server.ts';
import {
  assertCanvasIs4k,
  assertSimilar,
  clickButton,
  ENABLED,
  launchBrowser,
  playEpisode,
  videoPicture,
  waitForPlayback,
  waitForStatus,
} from './player-page.ts';

const SCRIPT_TAG = /<script type="module" src="(\.\.\/Anime4K\/client\/main\.js\?v=[0-9a-f]{32})"><\/script>/;

const screenshots = path.resolve(import.meta.dirname, '../../.local/screenshots');

const originalPage = () => readFile(path.join(jellyfinDir, 'jellyfin-web/index.html'), 'utf8');

describe('Jellyfin with the plugin', { concurrency: true, timeout: 90_000 }, () => {
  let browser: Browser;
  before(async () => {
    await mkdir(screenshots, { recursive: true });
    browser = await launchBrowser();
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

    test('upscales with WebGPU after a click on the button', async () => {
      const page = await playEpisode(browser, server, episodes[0]!);
      const button = page.locator('.btnAnime4k');
      assert.equal(await button.getAttribute('title'), 'Anime4K: Off');
      assert.equal(await button.getAttribute('aria-pressed'), 'false');

      await page.evaluate(() => document.querySelector('video')!.pause());
      const normal = await videoPicture(page);
      await clickButton(page);
      await waitForStatus(page, 'On (WebGPU)');
      assert.equal(await button.getAttribute('aria-pressed'), 'true');
      await assertCanvasIs4k(page);
      await assertSimilar(page, normal, await videoPicture(page));

      await page.evaluate(() => new Promise((resolve) => {
        const video = document.querySelector('video')!;
        video.onseeked = resolve;
        video.currentTime = 60;
      }));
      await page.waitForTimeout(500);
      const upscaledAfterSeek = await videoPicture(page);

      await clickButton(page);
      await waitForStatus(page, 'Off');
      assert.equal(await page.locator('.anime4kCanvas').count(), 0);
      await assertSimilar(page, await videoPicture(page), upscaledAfterSeek);
      await page.context().close();
    });

    test('keeps the subtitles visible and continues with the next episode', async () => {
      const page = await playEpisode(browser, server, episodes[0]!);
      await page.screenshot({ path: path.join(screenshots, 'srt-normal.png') });
      await clickButton(page);
      await waitForStatus(page, 'On (WebGPU)');
      assert.match(await page.locator('.anime4kCue').innerText(), /SUBTITLE-TEST srt$/);
      await page.screenshot({ path: path.join(screenshots, 'srt.png') });

      await page.keyboard.press('Shift+N'); // Next episode
      await page.locator('.libassjs-canvas-parent').waitFor({ state: 'attached' });
      await waitForPlayback(page);
      await waitForStatus(page, 'On (WebGPU)');
      assert.equal(await page.locator('.anime4kCanvas').count(), 1);
      assert.equal(await page.locator('.anime4kCue').count(), 0);
      await page.screenshot({ path: path.join(screenshots, 'ass.png') });

      await page.goBack();
      await page.locator('video').waitFor({ state: 'detached' });
      assert.equal(await page.locator('.btnAnime4k, .anime4kCanvas').count(), 0);
      await page.context().close();
    });

    test('uses WebGL on a plain HTTP address', async () => {
      const page = await playEpisode(browser, server, episodes[0]!, { storage: ENABLED, origin: 'http://jellyfin.test:8201' });
      await waitForStatus(page, 'On (WebGL). This browser or address does not permit WebGPU');
      await assertCanvasIs4k(page);
      await page.evaluate(() => document.querySelector('video')!.pause());
      await page.waitForTimeout(500);
      const upscaled = await videoPicture(page);
      await clickButton(page);
      await waitForStatus(page, 'Off');
      await assertSimilar(page, await videoPicture(page), upscaled);
      await page.context().close();
    });
  });

  test('operates with a base URL', async () => {
    const server = await JellyfinServer.start({ port: 8202, withPlugin: true, baseUrl: '/media' });
    try {
      const page = await browser.newPage();
      const started = page.waitForEvent('console', (message) => message.text() === '[Anime4K] Started');
      await page.goto(`${server.url}/web/`);
      await started;
    } finally {
      await server.stop();
    }
  });

  test('stays active after a restart of the server', async () => {
    const server = await JellyfinServer.start({ port: 8205, withPlugin: true });
    try {
      await server.setUp();
      await server.restart();
      const plugin = (await server.plugins()).find(({ Name }) => Name === 'Anime4K');
      assert.equal(plugin?.Status, 'Active');
      assert.match(await (await fetch(`${server.url}/web/`)).text(), SCRIPT_TAG);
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
