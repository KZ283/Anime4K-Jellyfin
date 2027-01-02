import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import type { Browser, Page } from 'playwright-core';
import { bundle, launchBrowser, loadScript, openPage } from './test-browser.ts';

/** The answer of the server to the request for its settings. */
const DEFAULTS = JSON.stringify({ Enabled: false, Preset: 'A', DarkenLines: false, ThinLines: false, Renderer: 'Auto', MaxHeight: 0 });

let browser: Browser;
let script: string;

before(async () => {
  [browser, script] = await Promise.all([launchBrowser(), bundle('../src/main.ts')]);
});

after(() => browser?.close());

function collectMessages(page: Page): string[] {
  const messages: string[] = [];
  page.on('console', (message) => messages.push(`${message.type()}: ${message.text()}`));
  page.on('pageerror', (error) => messages.push(`uncaught: ${error.message}`));
  return messages;
}

async function openAndClosePlayer(page: Page): Promise<void> {
  await page.evaluate(async () => {
    const container = document.createElement('div');
    container.className = 'videoPlayerContainer';
    container.innerHTML = '<video class="htmlvideoplayer"></video>';
    document.body.prepend(container);
    await Promise.resolve(); // Mutation observers run before this line continues.
    container.remove();
  });
}

test('starts one time when the script loads twice', async () => {
  const page = await openPage(browser, { 'main.js': script, defaults: DEFAULTS });
  const messages = collectMessages(page);

  // Different versions in the address make the browser run the module twice.
  await loadScript(page, 'main.js?v=1');
  await loadScript(page, 'main.js?v=2');
  await openAndClosePlayer(page);

  assert.deepEqual(messages, ['debug: [Anime4K] Started']);
});

test('does not throw into the page when the start fails', async () => {
  const page = await openPage(browser, { 'main.js': script, defaults: DEFAULTS });
  const messages = collectMessages(page);

  await page.evaluate(() => {
    MutationObserver.prototype.observe = () => {
      throw new Error('Test failure');
    };
  });
  await loadScript(page, 'main.js');

  assert.equal(messages.length, 1);
  assert.match(messages[0]!, /^debug: \[Anime4K\] Start failed Error: Test failure/);
});
