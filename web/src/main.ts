import { PlayerMonitor } from './jellyfin/player-monitor.ts';
import { log } from './log.ts';
import { PlayerSession } from './player-session.ts';
import { loadDefaults } from './settings.ts';
import { addStyles } from './styles.ts';

// A second copy of the script has its own module scope, so the mark must be on the page.
const STARTED = Symbol.for('anime4k-jellyfin.started');

function start(): void {
  if (STARTED in globalThis) return;
  Object.defineProperty(globalThis, STARTED, { value: true });

  addStyles();
  loadDefaults().catch((error: unknown) => log('The defaults of the server are not available', error));
  let session: PlayerSession | undefined;
  new PlayerMonitor({
    onAttached: (player) => {
      session = new PlayerSession(player);
    },
    onVideoReady: () => session?.update(),
    onRemoved: () => {
      session?.close();
      session = undefined;
    },
  }).start();
  log('Started');
}

try {
  start();
} catch (error) {
  log('Start failed', error);
}
