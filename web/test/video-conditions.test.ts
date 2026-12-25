import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { after, before, test } from 'node:test';
import type { Browser } from 'playwright-core';
import { bundle, launchBrowser, openPage } from './test-browser.ts';

let browser: Browser;
let script: string;

before(async () => {
  [browser, script] = await Promise.all([launchBrowser(), bundle('../src/video-conditions.ts')]);
});

after(() => browser?.close());

/** The two test videos show the same picture. Only their colour information is different. */
async function reasonFor(fileName: string): Promise<string | undefined> {
  const page = await openPage(browser, { 'video-conditions.js': script });
  const file = await readFile(new URL(`fixtures/${fileName}`, import.meta.url), 'base64');
  return page.evaluate(async (content) => {
    const address = '/video-conditions.js';
    const { reasonForNormalVideo, waitForFrame } = await import(address) as typeof import('../src/video-conditions.ts');
    const video = document.createElement('video');
    // The browser does not give access to the frames of a video with a `data:` address.
    const file = await (await fetch(`data:video/webm;base64,${content}`)).blob();
    video.src = URL.createObjectURL(file);
    await waitForFrame(video, new AbortController().signal);
    new VideoFrame(video).close(); // Throws if the page has no access to the frames.
    return reasonForNormalVideo(video);
  }, file);
}

test('finds HDR video', async () => {
  assert.equal(await reasonFor('hdr.webm'), 'The video is HDR');
});

test('permits the upscale of normal video', async () => {
  assert.equal(await reasonFor('sdr.webm'), undefined);
});
