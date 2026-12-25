import { NativeCueCopy } from './jellyfin/native-cues.ts';
import { PlayerButton } from './jellyfin/player-button.ts';
import type { Player } from './jellyfin/player-monitor.ts';
import { PlayerMenu } from './player-menu.ts';
import { getSettings, saveSettings, type Settings } from './settings.ts';
import { forgetSlowRenderers } from './slow-renderers.ts';
import { Upscaler, type UpscalerState } from './upscaler.ts';

/** Connects the button, the menu, the upscaler and the subtitles of one open player. */
export class PlayerSession {
  readonly #player: Player;
  readonly #button = new PlayerButton(() => this.#openMenu());
  readonly #upscaler: Upscaler;
  readonly #events = new AbortController();
  #state: UpscalerState = { status: 'stopped' };
  #framesPerSecond: number | undefined;
  #menu: PlayerMenu | undefined;
  #cueCopy: NativeCueCopy | undefined;

  constructor(player: Player) {
    this.#player = player;
    this.#upscaler = new Upscaler(player, {
      onStateChange: (state) => this.#show(state),
      onFrameRate: (framesPerSecond) => {
        this.#framesPerSecond = framesPerSecond;
        this.#menu?.showStatus(this.#state, framesPerSecond);
      },
    });
    this.#show(this.#state);

    const { signal } = this.#events;
    for (const event of ['enterpictureinpicture', 'leavepictureinpicture']) {
      player.video.addEventListener(event, () => this.update(), { signal });
    }
  }

  /** Starts or stops the upscale. Call this when the source or the size of the video changed. */
  update(): void {
    const settings = getSettings();
    if (settings.enabled && this.#player.video.videoWidth > 0) void this.#upscaler.start(settings);
    else this.#upscaler.stop();
  }

  close(): void {
    this.#events.abort();
    this.#menu?.close();
    this.#upscaler.stop();
    this.#button.remove();
  }

  #openMenu(): void {
    this.#menu = new PlayerMenu({
      anchor: this.#button.element,
      getSettings,
      onChange: (changes) => this.#changeSettings(changes),
      onClose: () => {
        this.#menu = undefined;
      },
    });
    this.#menu.showStatus(this.#state, this.#framesPerSecond);
  }

  #changeSettings(changes: Partial<Settings>): void {
    saveSettings(changes);
    // A change in the menu is also the way to try a renderer again that was too slow.
    forgetSlowRenderers();
    this.update();
  }

  #show(state: UpscalerState): void {
    this.#state = state;
    this.#framesPerSecond = undefined;
    const { enabled } = getSettings();
    this.#button.update({ isActive: enabled, title: `Anime4K: ${describe(state, enabled)}` });
    this.#menu?.showStatus(state, undefined);

    this.#cueCopy?.remove();
    this.#cueCopy = state.status === 'active' ? new NativeCueCopy(this.#player) : undefined;
  }
}

function describe(state: UpscalerState, isEnabled: boolean): string {
  switch (state.status) {
    case 'stopped': return isEnabled ? 'Waiting for video' : 'Off';
    case 'starting': return 'Starting';
    case 'active': return state.problem ? `On (${state.renderer}). ${state.problem}` : `On (${state.renderer})`;
    case 'unavailable': return `Not available. ${state.reason}`;
  }
}
