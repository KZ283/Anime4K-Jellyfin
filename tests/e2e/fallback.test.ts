/** Causes each failure on purpose, and tests that the playback continues with the correct renderer. */
import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import type { Browser, Page } from 'playwright-core';
import { type Item, JellyfinServer } from './jellyfin-server.ts';
import { ENABLED, launchBrowser, playEpisode, toggleUpscale, waitForPlayback, waitForStatus } from './player-page.ts';

function makeWebGpuSlow(): void {
  GPUQueue.prototype.onSubmittedWorkDone = () => new Promise((resolve) => { setTimeout(resolve, 150); });
}

function makeAllRenderersSlow(): void {
  GPUQueue.prototype.onSubmittedWorkDone = () => new Promise((resolve) => { setTimeout(resolve, 150); });
  WebGLRenderingContext.prototype.flush = () => {
    const end = performance.now() + 150;
    while (performance.now() < end);
  };
}

describe('Fallback', { concurrency: 3, timeout: 120_000 }, () => {
  let browser: Browser;
  let server: JellyfinServer;
  let episode: Item;
  before(async () => {
    [browser, server] = await Promise.all([launchBrowser(), JellyfinServer.start({ port: 8204, withPlugin: true })]);
    episode = (await server.addTestLibrary())[0]!;
  });
  after(() => Promise.all([browser?.close(), server?.stop()]));

  const play = (prepare: () => void): Promise<Page> => playEpisode(browser, server, episode, { storage: ENABLED, prepare });

  async function assertNormalVideo(page: Page): Promise<void> {
    assert.equal(await page.locator('.anime4kCanvas').count(), 0);
    await waitForPlayback(page);
  }

  test('changes to WebGL when WebGPU does not start', async () => {
    const page = await play(() => {
      GPUAdapter.prototype.requestDevice = () => Promise.reject(new Error('Test failure'));
    });
    await waitForStatus(page, 'On (WebGL). Test failure');
    await page.context().close();
  });

  test('changes to WebGL when the GPU stops', async () => {
    const page = await play(() => {
      const requestDevice = GPUAdapter.prototype.requestDevice;
      GPUAdapter.prototype.requestDevice = async function request(this: GPUAdapter) {
        const device = await requestDevice.call(this);
        Object.assign(window, { stopGpu: () => device.destroy() });
        return device;
      };
    });
    await waitForStatus(page, 'On (WebGPU)');
    await page.evaluate(() => (window as unknown as { stopGpu: () => void }).stopGpu());
    await waitForStatus(page, 'On (WebGL). WebGPU stopped');
    await waitForPlayback(page);
    await page.context().close();
  });

  test('changes to WebGL when WebGPU does not respond', async () => {
    const page = await play(() => {
      let frames = 0;
      GPUQueue.prototype.onSubmittedWorkDone = () => {
        frames += 1;
        return frames < 10 ? Promise.resolve(undefined) : new Promise(() => {});
      };
    });
    await waitForStatus(page, 'On (WebGL). WebGPU did not respond');
    await page.context().close();
  });

  test('changes to WebGL when WebGPU is too slow, and remembers it until the user changes a setting', async () => {
    const page = await play(makeWebGpuSlow);
    await waitForStatus(page, 'On (WebGPU)');
    await waitForStatus(page, 'On (WebGL). WebGPU is too slow');

    const statuses = await page.evaluateHandle(() => {
      const titles: string[] = [];
      const button = document.querySelector<HTMLElement>('.btnAnime4k')!;
      new MutationObserver(() => titles.push(button.title)).observe(button, { attributeFilter: ['title'] });
      return titles;
    });
    await page.keyboard.press('Shift+N'); // Next episode
    await page.locator('.libassjs-canvas-parent').waitFor({ state: 'attached' });
    await waitForStatus(page, 'On (WebGL). WebGPU is too slow');
    assert.ok(!(await statuses.jsonValue()).includes('Anime4K: On (WebGPU)'));

    await toggleUpscale(page);
    await toggleUpscale(page);
    await waitForStatus(page, 'On (WebGPU)');
    await page.context().close();
  });

  test('shows normal video when all renderers are too slow', async () => {
    const page = await play(makeAllRenderersSlow);
    await waitForStatus(page, 'Not available. WebGL is too slow');
    await assertNormalVideo(page);
    await page.context().close();
  });

  test('starts again when all renderers were too slow only for a short time', async () => {
    const page = await play(() => {
      const isBusy = (): boolean => !('gpuIsFree' in window);
      const waitForGpu = GPUQueue.prototype.onSubmittedWorkDone;
      GPUQueue.prototype.onSubmittedWorkDone = function wait(this: GPUQueue) {
        return isBusy() ? new Promise((resolve) => { setTimeout(resolve, 150); }) : waitForGpu.call(this);
      };
      const flush = WebGLRenderingContext.prototype.flush;
      WebGLRenderingContext.prototype.flush = function wait(this: WebGLRenderingContext) {
        const end = performance.now() + 150;
        while (isBusy() && performance.now() < end);
        flush.call(this);
      };
    });
    await waitForStatus(page, 'Not available. WebGL is too slow');
    await page.evaluate(() => Object.assign(window, { gpuIsFree: true }));
    await waitForStatus(page, 'On (WebGPU)');
    await page.context().close();
  });

  test('starts again when the GPU connection was lost', async () => {
    const page = await play(() => {
      const isLost = (): boolean => !('gpuIsBack' in window);
      const requestAdapter = GPU.prototype.requestAdapter;
      GPU.prototype.requestAdapter = function request(this: GPU, options) {
        return isLost() ? Promise.resolve(null) : requestAdapter.call(this, options);
      };
      const flush = WebGLRenderingContext.prototype.flush;
      WebGLRenderingContext.prototype.flush = function lose(this: WebGLRenderingContext) {
        if (isLost()) this.getExtension('WEBGL_lose_context')?.loseContext();
        flush.call(this);
      };
    });
    await waitForStatus(page, 'Not available');
    await page.evaluate(() => Object.assign(window, { gpuIsBack: true }));
    await waitForStatus(page, 'On (WebGPU)');
    await page.context().close();
  });

  test('tries a slow renderer again when the user opens the player again', async () => {
    const page = await play(makeWebGpuSlow);
    await waitForStatus(page, 'On (WebGL). WebGPU is too slow');
    await page.goBack();
    await page.locator('video').waitFor({ state: 'detached' });
    await page.locator('.mainDetailButtons .btnPlay:visible').click();
    await waitForStatus(page, 'On (WebGPU)');
    await page.context().close();
  });

  test('shows normal video when no renderer starts', async () => {
    const page = await play(() => {
      GPU.prototype.requestAdapter = () => Promise.resolve(null);
      HTMLCanvasElement.prototype.getContext = () => null;
      OffscreenCanvas.prototype.getContext = () => null;
    });
    await waitForStatus(page, 'Not available');
    await assertNormalVideo(page);
    await page.context().close();
  });

  test('stops during picture-in-picture', async () => {
    const page = await play(() => {});
    await waitForStatus(page, 'On (WebGPU)');

    // A browser without a window cannot open picture-in-picture, so imitate its events.
    const setPictureInPicture = (isOpen: boolean): Promise<void> => page.evaluate((open) => {
      const video = document.querySelector('video')!;
      Object.defineProperty(document, 'pictureInPictureElement', { configurable: true, value: open ? video : null });
      video.dispatchEvent(new Event(open ? 'enterpictureinpicture' : 'leavepictureinpicture'));
    }, isOpen);

    await setPictureInPicture(true);
    await waitForStatus(page, 'Not available. Picture-in-picture is open');
    await assertNormalVideo(page);
    await setPictureInPicture(false);
    await waitForStatus(page, 'On (WebGPU)');
    await page.context().close();
  });
});
