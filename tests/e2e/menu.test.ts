/** Tests the menu in the player and the page in the dashboard. */
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { after, before, describe, test } from 'node:test';
import type { Browser, Page } from 'playwright-core';
import { type Item, JellyfinServer } from './jellyfin-server.ts';
import {
  assertSimilar,
  brightness,
  ENABLED,
  launchBrowser,
  menuRow,
  openMenu,
  pauseAt,
  type PlayOptions,
  playEpisode,
  toggleUpscale,
  videoPicture,
  waitForPlayback,
  waitForStatus,
} from './player-page.ts';

const HTTP_ORIGIN = 'http://jellyfin.test:8206';
const screenshots = path.resolve(import.meta.dirname, '../../.local/screenshots');

async function assertInsideScreen(page: Page): Promise<void> {
  const { left, top, right, bottom } = await page.locator('.anime4kSheet').evaluate((sheet) => {
    const box = sheet.getBoundingClientRect();
    return { left: box.left, top: box.top, right: innerWidth - box.right, bottom: innerHeight - box.bottom };
  });
  assert.ok(Math.min(left, top, right, bottom) >= 9, `The menu is outside the screen: ${JSON.stringify({ left, top, right, bottom })}`);
}

describe('Settings', { timeout: 120_000 }, () => {
  let browser: Browser;
  let server: JellyfinServer;
  let episode: Item;
  before(async () => {
    await mkdir(screenshots, { recursive: true });
    [browser, server] = await Promise.all([launchBrowser(), JellyfinServer.start({ port: 8206, withPlugin: true })]);
    episode = (await server.addTestLibrary())[0]!;
  });
  after(() => Promise.all([browser?.close(), server?.stop()]));

  const play = (options: PlayOptions = {}): Promise<Page> => playEpisode(browser, server, episode, { storage: ENABLED, ...options });
  // Playwright completes the opening animation of the menu before it takes the picture.
  const screenshot = (page: Page, name: string): Promise<Buffer> => page.screenshot({ animations: 'disabled', path: path.join(screenshots, `${name}.png`) });

  describe('Menu', { concurrency: 3 }, () => {
    for (const renderer of ['WebGPU', 'WebGL']) {
      test(`renders all presets with ${renderer}`, async () => {
        const page = await play({ storage: { ...ENABLED, 'anime4k-jellyfin.renderer': renderer } });
        await waitForStatus(page, `On (${renderer})`);
        await pauseAt(page, 30);
        await toggleUpscale(page);
        await waitForStatus(page, 'Off');
        const normal = await videoPicture(page);
        await toggleUpscale(page);

        const pictures = new Set<string>();
        for (const preset of ['A', 'B', 'C', 'A+A', 'B+B', 'C+A']) {
          await openMenu(page);
          await menuRow(page, 'Preset').click();
          await menuRow(page, preset).click();
          await waitForStatus(page, `On (${renderer})`);
          assert.equal(await menuRow(page, preset).getAttribute('aria-current'), 'true');
          await page.keyboard.press('Escape');
          await page.keyboard.press('Escape');
          const picture = await videoPicture(page);
          await assertSimilar(page, normal, picture);
          pictures.add(picture);
        }
        assert.equal(pictures.size, 6, 'Two presets show the same picture');
        await page.context().close();
      });
    }

    test('shows the line effects with WebGPU', async () => {
      const page = await play();
      await waitForStatus(page, 'On (WebGPU)');
      await pauseAt(page, 30);
      const plain = await videoPicture(page);

      await openMenu(page);
      assert.match(await menuRow(page, 'Line effects').innerText(), /Off$/);
      await menuRow(page, 'Line effects').click();
      const toggle = async (name: string, value: string): Promise<string> => {
        await menuRow(page, name).click();
        assert.match(await menuRow(page, name).innerText(), new RegExp(`${value}$`));
        await waitForStatus(page, 'On (WebGPU)');
        await page.waitForTimeout(300); // The browser shows the new canvas with its next picture.
        return videoPicture(page);
      };
      await screenshot(page, 'menu-line-effects');
      const darkened = await toggle('Darken lines', 'On');
      const both = await toggle('Thin lines', 'On');
      const thinned = await toggle('Darken lines', 'Off');

      for (const picture of [darkened, both, thinned]) await assertSimilar(page, plain, picture);
      assert.equal(new Set([plain, darkened, both, thinned]).size, 4, 'Two settings show the same picture');
      assert.ok(await brightness(page, darkened) < await brightness(page, plain), 'The picture is not darker');
      assert.equal(await toggle('Thin lines', 'Off'), plain, 'The effects are still visible after the user switched them off');
      await page.context().close();
    });

    test('continues with WebGL when the line effects are on', async () => {
      const page = await play({
        storage: {
          ...ENABLED,
          'anime4k-jellyfin.renderer': 'WebGL',
          'anime4k-jellyfin.darkenLines': 'true',
          'anime4k-jellyfin.thinLines': 'true',
        },
      });
      await waitForStatus(page, 'On (WebGL)');
      await openMenu(page);
      assert.match(await menuRow(page, 'Line effects').innerText(), /Darken, thin$/);
      await menuRow(page, 'Line effects').click();
      assert.match(await menuRow(page, 'Darken lines').innerText(), /Only the WebGPU renderer shows this effect/);
      assert.ok(await menuRow(page, 'Darken lines').isEnabled());
      await waitForPlayback(page);
      await page.context().close();
    });

    test('operates with the keyboard and does not disturb the playback', async () => {
      const page = await play();
      await waitForStatus(page, 'On (WebGPU)');
      await openMenu(page);
      const focusedText = (): Promise<string | null> => page.evaluate(() => document.activeElement!.querySelector('.actionSheetItemText')?.textContent ?? null);
      assert.equal(await focusedText(), 'Upscale');
      await page.getByText(/^WebGPU, \d+ fps$/).waitFor();
      await screenshot(page, 'menu-main');

      await page.keyboard.press('ArrowDown');
      assert.equal(await focusedText(), 'Preset');
      await page.keyboard.press('Enter');
      assert.equal(await focusedText(), 'A');
      await screenshot(page, 'menu-preset');
      await page.keyboard.press('ArrowDown');
      await page.keyboard.press('Space');
      assert.equal(await menuRow(page, 'B').getAttribute('aria-current'), 'true');
      assert.equal(await focusedText(), 'B');

      await page.keyboard.press('Escape');
      assert.equal(await focusedText(), 'Preset');
      assert.match(await menuRow(page, 'Preset').innerText(), /B$/);

      await page.keyboard.press('ArrowDown');
      await page.keyboard.press('Enter');
      assert.equal(await focusedText(), 'Darken lines');
      await page.keyboard.press('ArrowDown');
      await page.keyboard.press('Enter');
      assert.equal(await focusedText(), 'Thin lines');
      assert.match(await menuRow(page, 'Thin lines').innerText(), /On$/);
      await page.keyboard.press('Escape');
      assert.equal(await focusedText(), 'Line effects');
      await page.keyboard.press('Escape');
      assert.equal(await page.locator('.anime4kSheet').count(), 0);
      await waitForPlayback(page);
      await page.context().close();
    });

    test('uses only the renderer that the user selected', async () => {
      const page = await play({
        prepare: () => { GPUAdapter.prototype.requestDevice = () => Promise.reject(new Error('Test failure')); },
      });
      await waitForStatus(page, 'On (WebGL). Test failure');
      await openMenu(page);
      await menuRow(page, 'Renderer').click();
      await menuRow(page, 'WebGPU').click();
      await waitForStatus(page, 'Not available. Test failure');
      await menuRow(page, 'WebGL').click();
      await waitForStatus(page, 'On (WebGL)');
      assert.equal(await page.locator('.btnAnime4k').getAttribute('title'), 'Anime4K: On (WebGL)');
      await page.context().close();
    });

    test('limits the height of the picture', async () => {
      const page = await play();
      await waitForStatus(page, 'On');
      await openMenu(page);
      await menuRow(page, 'Maximum height').click();
      await menuRow(page, '1440p').click();
      await page.waitForFunction(() => document.querySelector<HTMLCanvasElement>('.anime4kCanvas:not([hidden])')?.height === 1440);
      await page.context().close();
    });

    test('explains how to enable WebGPU on a plain HTTP address', async () => {
      const page = await play({ origin: HTTP_ORIGIN });
      await waitForStatus(page, 'On (WebGL). This address does not permit WebGPU');
      await openMenu(page);
      await page.getByText(/^WebGL, \d+ fps/).waitFor();
      await screenshot(page, 'menu-main-http');
      await menuRow(page, 'Renderer').click();
      assert.ok(await menuRow(page, 'WebGPU').isDisabled());
      await screenshot(page, 'menu-renderer-http');
      await page.keyboard.press('Escape');
      await menuRow(page, 'Line effects').click();
      assert.ok(await menuRow(page, 'Darken lines').isDisabled());
      await screenshot(page, 'menu-line-effects-http');
      await page.keyboard.press('Escape'); // This also tests that the menu has the focus when all rows are disabled.

      await menuRow(page, 'Enable WebGPU').click();
      await page.locator('.anime4kCopyField', { hasText: HTTP_ORIGIN }).getByRole('button').click();
      await assertInsideScreen(page);
      await screenshot(page, 'menu-help');
      await page.setViewportSize({ width: 390, height: 844 });
      await assertInsideScreen(page);
      await screenshot(page, 'menu-help-phone');
      await page.setViewportSize({ width: 1280, height: 720 });
      await page.evaluate(() => {
        const input = document.createElement('input');
        document.querySelector('.anime4kSheet')!.append(input);
        input.focus();
      });
      await page.keyboard.press('Control+V');
      assert.equal(await page.locator('.anime4kSheet input').inputValue(), HTTP_ORIGIN);
      await page.context().close();
    });
  });

  // This test changes the values of the server, so it must not run at the same time as the others.
  test('uses the values from the dashboard until the user selects a different value', async () => {
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const dashboard = await context.newPage();
    await dashboard.addInitScript((values) => Object.assign(localStorage, values), await server.signedInStorage(server.url));
    await dashboard.goto(`${server.url}/web/#/configurationpage?name=Anime4K`);
    const preset = dashboard.locator('#Anime4kPreset');
    await dashboard.waitForFunction(() => document.querySelector<HTMLSelectElement>('#Anime4kPreset')?.value === 'A');
    await dashboard.locator('#Anime4kEnabled').evaluate((checkbox: HTMLInputElement) => checkbox.click());
    await preset.selectOption('B');
    await dashboard.locator('#Anime4kDarkenLines').evaluate((checkbox: HTMLInputElement) => checkbox.click());
    await dashboard.locator('#Anime4kRenderer').selectOption('WebGL');
    await dashboard.locator('#Anime4kMaxHeight').selectOption('1440');
    await screenshot(dashboard, 'dashboard');
    const saved = dashboard.waitForResponse((response) => response.request().method() === 'POST' && response.url().includes('/Configuration'));
    await dashboard.locator('#Anime4kForm button[type=submit]').click();
    assert.ok((await saved).ok());
    await context.close();

    const page = await play({ storage: {} });
    await waitForStatus(page, 'On (WebGL)');
    await openMenu(page);
    assert.match(await menuRow(page, 'Preset').innerText(), /B$/);
    assert.match(await menuRow(page, 'Line effects').innerText(), /Darken$/);
    assert.match(await menuRow(page, 'Maximum height').innerText(), /1440p$/);
    await menuRow(page, 'Upscale').click();
    await waitForStatus(page, 'Off');
    await page.context().close();
  });
});
