import assert from 'node:assert/strict';
import { after, afterEach, before, beforeEach, test } from 'node:test';
import type { Browser, Page } from 'playwright-core';
import { bundle, launchBrowser, loadScript, openPage } from './test-browser.ts';

/** Sufficient time for an incorrect second report to arrive. */
const SETTLE_MS = 200;

let browser: Browser;
let script: string;
let page: Page;

before(async () => {
  [browser, script] = await Promise.all([launchBrowser(), bundle('fake-jellyfin.ts')]);
});

after(() => browser?.close());

beforeEach(async () => {
  page = await openPage(browser, { 'fake-jellyfin.js': script });
  await loadScript(page, 'fake-jellyfin.js');
});

afterEach(() => page.close());

/** Waits for the reports, compares them, and then clears them. */
async function expectReports(...expected: string[]): Promise<void> {
  await page
    .waitForFunction((count) => jellyfin.reports.length >= count, expected.length, { timeout: 3000 })
    .catch(() => undefined); // The comparison below shows which report is missing.
  await page.waitForTimeout(SETTLE_MS);
  assert.deepEqual(await page.evaluate(() => jellyfin.reports.splice(0)), expected);
}

async function startWithVideo(): Promise<void> {
  await page.evaluate(() => {
    jellyfin.monitor.start();
    jellyfin.openPlayer();
    jellyfin.playSource(640, 360);
  });
  await expectReports('attached', 'ready 640x360');
}

test('reports a new player before its video has a source', async () => {
  await page.evaluate(() => {
    jellyfin.monitor.start();
    jellyfin.openPlayer();
  });
  await expectReports('attached');

  await page.evaluate(() => jellyfin.playSource(640, 360));
  await expectReports('ready 640x360');
});

test('reports a player that is open before the start', async () => {
  await page.evaluate(() => {
    jellyfin.openPlayer();
    jellyfin.playSource(640, 360);
  });
  await page.waitForFunction(() => jellyfin.currentVideo().videoWidth > 0);

  await page.evaluate(() => jellyfin.monitor.start());
  await expectReports('attached', 'ready 640x360');
});

test('reports each new source in the same element one time', async () => {
  await startWithVideo();

  await page.evaluate(() => jellyfin.playSource(640, 360));
  await expectReports('ready 640x360');

  await page.evaluate(() => jellyfin.playSource(320, 240));
  await expectReports('ready 320x240');
});

test('reports a size change in the same source', async () => {
  await startWithVideo();

  await page.evaluate(() => jellyfin.resizeVideo(320, 240));
  await expectReports('ready 320x240');
});

test('reports a new element, also when it replaces the old one immediately', async () => {
  await startWithVideo();

  await page.evaluate(() => {
    jellyfin.closePlayer();
    jellyfin.openPlayer();
    jellyfin.playSource(320, 240);
  });
  await expectReports('removed', 'attached', 'ready 320x240');
});

test('reports the removal and ignores the removed video', async () => {
  await startWithVideo();

  await page.evaluate(() => {
    const oldVideo = jellyfin.currentVideo();
    jellyfin.closePlayer();
    setTimeout(() => oldVideo.dispatchEvent(new Event('loadedmetadata')));
  });
  await expectReports('removed');
});

test('ignores other changes of the page', async () => {
  await startWithVideo();

  await page.evaluate(() => {
    document.body.append(document.createElement('div'));
  });
  await expectReports();
});

test('reports nothing after stop', async () => {
  await startWithVideo();

  await page.evaluate(() => {
    jellyfin.monitor.stop();
    jellyfin.resizeVideo(320, 240);
  });
  await page.waitForFunction(() => jellyfin.currentVideo().videoWidth === 320);
  await page.evaluate(() => {
    jellyfin.closePlayer();
    jellyfin.openPlayer();
  });
  await expectReports();
});
