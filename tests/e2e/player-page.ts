import assert from 'node:assert/strict';
import { type Browser, chromium, type Page } from 'playwright-core';
import type { Item, JellyfinServer } from './jellyfin-server.ts';

/** The saved setting of a user who enabled the upscale. */
export const ENABLED = { 'anime4k-jellyfin.enabled': 'true' };

export interface PlayOptions {
  readonly origin?: string;
  readonly storage?: Record<string, string>;
  /** Runs in the page before all scripts of the page. */
  readonly prepare?: () => void;
}

export function launchBrowser(): Promise<Browser> {
  return chromium.launch({
    executablePath: process.env.BROWSER_PATH,
    args: ['--autoplay-policy=no-user-gesture-required', '--host-resolver-rules=MAP jellyfin.test 127.0.0.1'],
  });
}

/** Plays an episode in a new browser page. */
export async function playEpisode(
  browser: Browser,
  server: JellyfinServer,
  episode: Item,
  { origin = server.url, storage = {}, prepare = () => {} }: PlayOptions = {},
): Promise<Page> {
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await context.newPage();
  page.setDefaultTimeout(15_000);
  await page.addInitScript((values) => {
    // The script also runs after a new page load, and then the saved values are newer.
    for (const [key, value] of Object.entries(values)) localStorage.getItem(key) ?? localStorage.setItem(key, value);
  }, { ...await server.signedInStorage(origin), ...storage });
  await page.addInitScript(simulate4kScreen);
  await page.addInitScript(prepare);
  await page.goto(`${origin}/web/#/details?id=${episode.Id}`);
  await page.locator('.mainDetailButtons .btnPlay:visible').click();
  await waitForPlayback(page);
  return page;
}

/** Makes the plugin enlarge the 1080p test videos on a screen of any size. */
function simulate4kScreen(): void {
  Object.defineProperties(screen, { width: { value: 3840 }, height: { value: 2160 } });
}

/** Waits until the video plays for some time from now. */
export async function waitForPlayback(page: Page): Promise<void> {
  await page.waitForFunction(() => {
    const video = document.querySelector('video');
    return video && !video.paused && video.videoWidth > 0 && video.currentTime > 1;
  });
  const start = await page.evaluate(() => document.querySelector('video')!.currentTime);
  await page.waitForFunction((time) => document.querySelector('video')!.currentTime > time + 0.3, start);
}

export async function waitForStatus(page: Page, status: string): Promise<void> {
  await page.locator(`.btnAnime4k[title^="Anime4K: ${status}"]`).waitFor({ state: 'attached' });
}

export async function assertCanvasIs4k(page: Page): Promise<void> {
  const size = await page.locator('.anime4kCanvas').evaluate((canvas: HTMLCanvasElement) => [canvas.width, canvas.height]);
  assert.deepEqual(size, [3840, 2160]);
}

/** Clicks the button from the page, because Jellyfin hides the control bar after some seconds. */
export function clickButton(page: Page): Promise<void> {
  return page.locator('.btnAnime4k').evaluate((button: HTMLButtonElement) => button.click());
}

/** Takes a screenshot of the picture without the controls and the subtitles. */
export async function videoPicture(page: Page): Promise<string> {
  const hidden = '#videoOsdPage, .skinHeader, .anime4kCues { visibility: hidden !important } video::cue { color: transparent !important; text-shadow: none !important }';
  const picture = await page.screenshot({ style: hidden, clip: { x: 0, y: 0, width: 1280, height: 500 } });
  return picture.toString('base64');
}

/** An upscaled picture is not equal to the normal picture, but it shows the same content. */
export async function assertSimilar(page: Page, normal: string, upscaled: string): Promise<void> {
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
