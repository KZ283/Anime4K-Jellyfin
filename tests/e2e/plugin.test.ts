/**
 * Tests the built plugin in real Jellyfin servers on this computer.
 *
 * Needs BROWSER_PATH, a Jellyfin 12.4 program folder (JELLYFIN_DIR) and the files from make-test-media.mjs.
 */
import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { after, before, describe, test } from 'node:test';
import { type Browser, chromium, type Page } from 'playwright-core';
import { type Item, jellyfinDir, JellyfinServer } from './jellyfin-server.ts';

const SCRIPT_TAG = /<script type="module" src="(\.\.\/Anime4K\/client\/main\.js\?v=[0-9a-f]{32})"><\/script>/;

const ENABLED = { 'anime4k-jellyfin.enabled': 'true' };
const screenshots = path.resolve(import.meta.dirname, '../../.local/screenshots');

const originalPage = () => readFile(path.join(jellyfinDir, 'jellyfin-web/index.html'), 'utf8');

/** Makes the plugin enlarge the 1080p test videos on a screen of any size. */
function simulate4kScreen(): void {
  Object.defineProperties(screen, { width: { value: 3840 }, height: { value: 2160 } });
}

/** Waits until the video plays for some time from now. */
async function waitForPlayback(page: Page): Promise<void> {
  await page.waitForFunction(() => {
    const video = document.querySelector('video');
    return video && !video.paused && video.videoWidth > 0 && video.currentTime > 1;
  });
  const start = await page.evaluate(() => document.querySelector('video')!.currentTime);
  await page.waitForFunction((time) => document.querySelector('video')!.currentTime > time + 0.3, start);
}

async function waitForStatus(page: Page, status: string): Promise<void> {
  await page.locator(`.btnAnime4k[title^="Anime4K: ${status}"]`).waitFor({ state: 'attached' });
}

async function assertCanvasIs4k(page: Page): Promise<void> {
  const size = await page.locator('.anime4kCanvas').evaluate((canvas: HTMLCanvasElement) => [canvas.width, canvas.height]);
  assert.deepEqual(size, [3840, 2160]);
}

/** Clicks the button from the page, because Jellyfin hides the control bar after some seconds. */
function clickButton(page: Page): Promise<void> {
  return page.locator('.btnAnime4k').evaluate((button: HTMLButtonElement) => button.click());
}

/** Takes a screenshot of the picture without the controls and the subtitles. */
async function videoPicture(page: Page): Promise<string> {
  const hidden = '#videoOsdPage, .skinHeader, .anime4kCues { visibility: hidden !important } video::cue { color: transparent !important; text-shadow: none !important }';
  const picture = await page.screenshot({ style: hidden, clip: { x: 0, y: 0, width: 1280, height: 500 } });
  return picture.toString('base64');
}

/** An upscaled picture is not equal to the normal picture, but it shows the same content. */
async function assertSimilar(page: Page, normal: string, upscaled: string): Promise<void> {
  const difference = await pictureDifference(page, normal, upscaled);
  assert.ok(difference > 0 && difference < 6, `The pictures have a difference of ${difference}`);
}

/** Returns the mean difference between two pictures, from 0 (equal) to 255. */
function pictureDifference(page: Page, first: string, second: string): Promise<number> {
  return page.evaluate(async (pictures) => {
    const [a, b] = await Promise.all(pictures.map(async (picture) => {
      const image = await createImageBitmap(await (await fetch(`data:image/png;base64,${picture}`)).blob());
      const context = new OffscreenCanvas(image.width, image.height).getContext('2d')!;
      context.drawImage(image, 0, 0);
      return context.getImageData(0, 0, image.width, image.height).data;
    }));
    return a!.reduce((sum, value, index) => sum + Math.abs(value - b![index]!), 0) / a!.length;
  }, [first, second]);
}

describe('Jellyfin with the plugin', { concurrency: true, timeout: 90_000 }, () => {
  let browser: Browser;
  before(async () => {
    await mkdir(screenshots, { recursive: true });
    browser = await chromium.launch({
      executablePath: process.env.BROWSER_PATH,
      args: ['--autoplay-policy=no-user-gesture-required', '--host-resolver-rules=MAP jellyfin.test 127.0.0.1'],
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

    /** Plays an episode in a new browser page. `prepare` runs before the scripts of the page. */
    async function play(episode: number, { origin = server.url, storage = {}, prepare = () => {} } = {}): Promise<Page> {
      const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
      const page = await context.newPage();
      page.setDefaultTimeout(15_000);
      await page.addInitScript((values) => Object.assign(localStorage, values), { ...await server.signedInStorage(origin), ...storage });
      await page.addInitScript(simulate4kScreen);
      await page.addInitScript(prepare);
      await page.goto(`${origin}/web/#/details?id=${episodes[episode]!.Id}`);
      await page.locator('.mainDetailButtons .btnPlay:visible').click();
      await waitForPlayback(page);
      return page;
    }

    test('upscales with WebGPU after a click on the button', async () => {
      const page = await play(0);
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
      const page = await play(0);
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
      const page = await play(0, { storage: ENABLED, origin: 'http://jellyfin.test:8201' });
      await waitForStatus(page, 'On (WebGL)');
      await assertCanvasIs4k(page);
      await page.evaluate(() => document.querySelector('video')!.pause());
      await page.waitForTimeout(500);
      const upscaled = await videoPicture(page);
      await clickButton(page);
      await waitForStatus(page, 'Off');
      await assertSimilar(page, await videoPicture(page), upscaled);
      await page.context().close();
    });

    test('changes to WebGL when WebGPU does not start', async () => {
      const page = await play(0, {
        storage: ENABLED,
        prepare: () => { GPUAdapter.prototype.requestDevice = () => Promise.reject(new Error('Test failure')); },
      });
      await waitForStatus(page, 'On (WebGL)');
      await page.context().close();
    });

    test('continues with normal video when no renderer starts', async () => {
      const page = await play(0, {
        storage: ENABLED,
        prepare: () => {
          GPU.prototype.requestAdapter = () => Promise.resolve(null);
          HTMLCanvasElement.prototype.getContext = () => null;
          OffscreenCanvas.prototype.getContext = () => null;
        },
      });
      await waitForStatus(page, 'Not available');
      assert.equal(await page.locator('.anime4kCanvas').count(), 0);
      await waitForPlayback(page);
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

  test('leaves no change after the plugin is removed', async () => {
    const server = await JellyfinServer.start({ port: 8203, withPlugin: false });
    try {
      assert.equal(await (await fetch(`${server.url}/web/`)).text(), await originalPage());
    } finally {
      await server.stop();
    }
  });
});
