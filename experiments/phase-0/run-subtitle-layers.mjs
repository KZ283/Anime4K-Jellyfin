/**
 * Phase 0 experiment: which Jellyfin subtitles stay visible when a canvas covers the video?
 *
 *   BROWSER_PATH=<chromium browser> node experiments/phase-0/run-subtitle-layers.mjs
 *
 * Needs a disposable Jellyfin server on 127.0.0.1:8196 and the files from make-test-media.mjs.
 * On the first run, the script completes the setup wizard of that server with a test account.
 */
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { chromium } from 'playwright-core';

const SERVER = 'http://127.0.0.1:8196';
const TEST_USER = { name: 'tester', password: 'local-test-only' };
const local = path.resolve(import.meta.dirname, '../../.local');
const screenshots = path.join(local, 'screenshots');

let token;
async function api(method, url, body) {
  const auth = `MediaBrowser Client="Phase0", Device="Test", DeviceId="phase-0", Version="1"${token ? `, Token="${token}"` : ''}`;
  const response = await fetch(SERVER + url, {
    method,
    headers: { Authorization: auth, 'Content-Type': 'application/json' },
    body: body && JSON.stringify(body),
  });
  if (!response.ok) throw new Error(`${method} ${url}: ${response.status}`);
  const text = await response.text();
  return text ? JSON.parse(text) : undefined;
}

async function completeSetupWizard() {
  await api('POST', '/Startup/Configuration', { UICulture: 'en-US', MetadataCountryCode: 'US', PreferredMetadataLanguage: 'en' });
  await api('GET', '/Startup/User');
  await api('POST', '/Startup/User', { Name: TEST_USER.name, Password: TEST_USER.password });
  await api('POST', '/Startup/Complete');
}

async function signIn() {
  const result = await api('POST', '/Users/AuthenticateByName', { Username: TEST_USER.name, Pw: TEST_USER.password });
  token = result.AccessToken;
  return result.User;
}

async function findEpisodes(userId) {
  const query = `/Items?userId=${userId}&recursive=true&includeItemTypes=Episode&sortBy=IndexNumber`;
  for (let attempt = 0; attempt < 20; attempt += 1) {
    const { Items } = await api('GET', query);
    if (Items.length === 3) return Items;
    if (attempt === 0) {
      const folders = await api('GET', '/Library/VirtualFolders');
      if (!folders.length) {
        await api('POST', '/Library/VirtualFolders?name=Shows&collectionType=tvshows&refreshLibrary=true', {
          LibraryOptions: { EnableInternetProviders: false, PathInfos: [{ Path: path.join(local, 'media/Shows') }] },
        });
      }
    }
    await new Promise((resolve) => { setTimeout(resolve, 1000); });
  }
  throw new Error('The test episodes are not in the library');
}

/** Describes the player layers from bottom to top. */
function describeLayers() {
  const video = document.querySelector('.videoPlayerContainer video');
  return {
    secureContext: window.isSecureContext,
    webgpu: 'gpu' in navigator,
    children: [...video.parentElement.children].map((element) => {
      const { position, zIndex, order } = getComputedStyle(element);
      return `${element.tagName.toLowerCase()}.${element.className} ${position} z=${zIndex} order=${order}`;
    }),
    nativeTracks: [...video.textTracks].map((track) => `${track.kind}:${track.mode}`),
  };
}

/**
 * Covers the video as the upscaled picture will do.
 *
 * The canvas is positioned, so it is above the video. Later elements are above the canvas without any change.
 * Only libass needs a rule: its `order: -1` puts it below the canvas, although it comes later in the document.
 */
function coverVideo() {
  const video = document.querySelector('.videoPlayerContainer video');
  const cover = document.createElement('canvas');
  cover.style.cssText = 'position: absolute; inset: 0; width: 100%; height: 100%; background: #306; pointer-events: none';
  video.after(cover);

  const style = document.createElement('style');
  style.textContent = '.videoPlayerContainer .libassjs-canvas-parent { z-index: 1 }';
  document.head.append(style);
}

/** The video element draws native cues, so the canvas hides them. Shows a copy of the cue text above the canvas. */
function copyNativeCues() {
  const video = document.querySelector('.videoPlayerContainer video');
  const track = [...video.textTracks].find(({ mode }) => mode === 'showing');
  if (!track) return;
  track.mode = 'hidden';
  const copy = document.createElement('div');
  copy.className = 'videoSubtitles';
  copy.innerHTML = '<div class="videoSubtitlesInner"></div>';
  copy.firstChild.textContent = [...track.activeCues].map(({ text }) => text).join('\n');
  video.parentElement.append(copy);
}

/** A name that is not localhost gives an insecure origin, as a server address on the local network does. */
async function checkInsecureOrigin() {
  const browser = await chromium.launch({
    executablePath: process.env.BROWSER_PATH,
    args: ['--host-resolver-rules=MAP jellyfin.example 127.0.0.1'],
  });
  try {
    const page = await browser.newPage();
    await page.goto('http://jellyfin.example:8196/web/');
    console.log('plain HTTP address', await page.evaluate(() => ({ secureContext: isSecureContext, webgpu: 'gpu' in navigator })));
  } catch (error) {
    console.log('plain HTTP address FAILED', error.message.split('\n')[0]);
  } finally {
    await browser.close();
  }
}

async function testEpisode(browser, { item, subtitles, styling, renderPgs = false }, user, serverId) {
  const name = `${subtitles}-${styling}${renderPgs ? '-client' : ''}`;
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  await context.addInitScript(({ credentials, userId, appearance, pgs }) => {
    localStorage.setItem('jellyfin_credentials', credentials);
    localStorage.setItem('enableAutoLogin', 'true');
    localStorage.setItem(`${userId}-localplayersubtitleappearance3`, appearance);
    localStorage.setItem('subtitlerenderpgs', pgs);
  }, {
    userId: user.Id,
    pgs: String(renderPgs),
    appearance: JSON.stringify({ subtitleStyling: styling }),
    credentials: JSON.stringify({
      Servers: [{ Id: serverId, ManualAddress: SERVER, LastConnectionMode: 2, AccessToken: token, UserId: user.Id, DateLastAccessed: Date.now() }],
    }),
  });
  const page = await context.newPage();
  page.on('console', (message) => {
    if (/libbitsub|pgs/i.test(message.text())) console.log(name, message.text().slice(0, 300));
  });
  try {
    await page.goto(`${SERVER}/web/#/details?id=${item.Id}&serverId=${serverId}`);
    await page.locator('.mainDetailButtons .btnPlay:visible, .mainDetailButtons .btnReplay:visible').first().click({ timeout: 20000 });
    await page.waitForFunction(() => document.querySelector('.videoPlayerContainer video')?.currentTime > 3, null, { timeout: 25000 });
    console.log(name, JSON.stringify(await page.evaluate(describeLayers)));
    await page.screenshot({ path: path.join(screenshots, `${name}-normal.png`) });
    await page.evaluate(coverVideo);
    await page.evaluate(copyNativeCues);
    await page.mouse.move(600, 300);
    await page.mouse.move(640, 320);
    await page.waitForTimeout(500);
    await page.screenshot({ path: path.join(screenshots, `${name}-covered.png`) });
  } catch (error) {
    console.log(name, 'FAILED', error.message.split('\n')[0]);
    await page.screenshot({ path: path.join(screenshots, `${name}-failed.png`) });
  } finally {
    await context.close();
  }
}

await mkdir(screenshots, { recursive: true });
const { StartupWizardCompleted, Id: serverId } = await api('GET', '/System/Info/Public');
if (!StartupWizardCompleted) await completeSetupWizard();
const user = await signIn();
await api('POST', `/Users/Configuration?userId=${user.Id}`, { ...user.Configuration, SubtitleMode: 'Always' });
const [srt, ass, pgs] = await findEpisodes(user.Id);

const browser = await chromium.launch({
  executablePath: process.env.BROWSER_PATH,
  args: ['--autoplay-policy=no-user-gesture-required'],
});
try {
  await Promise.all([checkInsecureOrigin(), ...[
    { item: srt, subtitles: 'srt', styling: 'Auto' },
    { item: srt, subtitles: 'srt', styling: 'Custom' },
    { item: ass, subtitles: 'ass', styling: 'Auto' },
    { item: pgs, subtitles: 'pgs', styling: 'Auto' },
    { item: pgs, subtitles: 'pgs', styling: 'Auto', renderPgs: true },
  ].map((test) => testEpisode(browser, test, user, serverId))]);
} finally {
  await browser.close();
}
