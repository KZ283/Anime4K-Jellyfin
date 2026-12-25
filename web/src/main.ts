import { PlayerMonitor } from './player-monitor.ts';

// A second copy of the script has its own module scope, so the mark must be on the page.
const STARTED = Symbol.for('anime4k-jellyfin.started');

function log(message: string): void {
  console.debug(`[Anime4K] ${message}`);
}

function start(): void {
  if (STARTED in globalThis) return;
  Object.defineProperty(globalThis, STARTED, { value: true });

  new PlayerMonitor({
    onAttached: () => log('Player attached'),
    onVideoReady: ({ video }) => log(`Video ready: ${video.videoWidth}x${video.videoHeight}`),
    onRemoved: () => log('Player removed'),
  }).start();
  log('Started');
}

try {
  start();
} catch (error) {
  console.debug('[Anime4K] Start failed', error);
}
