import { NativeCueCopy } from './jellyfin/native-cues.ts';
import { PlayerButton } from './jellyfin/player-button.ts';
import type { Player } from './jellyfin/player-monitor.ts';
import { isEnabled, setEnabled } from './settings.ts';
import { forgetSlowRenderers } from './slow-renderers.ts';
import { Upscaler, type UpscalerState } from './upscaler.ts';

/** Connects the button, the upscaler and the subtitles of one open player. */
export class PlayerSession {
  readonly #player: Player;
  readonly #button = new PlayerButton(() => this.#toggle());
  readonly #upscaler: Upscaler;
  readonly #events = new AbortController();
  #cueCopy: NativeCueCopy | undefined;

  constructor(player: Player) {
    this.#player = player;
    this.#upscaler = new Upscaler(player, (state) => this.#show(state));
    this.#show({ status: 'stopped' });

    const { signal } = this.#events;
    for (const event of ['enterpictureinpicture', 'leavepictureinpicture']) {
      player.video.addEventListener(event, () => this.update(), { signal });
    }
  }

  /** Starts or stops the upscale. Call this when the source or the size of the video changed. */
  update(): void {
    if (isEnabled() && this.#player.video.videoWidth > 0) void this.#upscaler.start();
    else this.#upscaler.stop();
  }

  close(): void {
    this.#events.abort();
    this.#upscaler.stop();
    this.#button.remove();
  }

  #toggle(): void {
    setEnabled(!isEnabled());
    // A click is also the way to try a renderer again that was too slow.
    forgetSlowRenderers();
    this.update();
  }

  #show(state: UpscalerState): void {
    this.#button.update({ pressed: isEnabled(), title: `Anime4K: ${describe(state)}` });

    this.#cueCopy?.remove();
    this.#cueCopy = state.status === 'active' ? new NativeCueCopy(this.#player) : undefined;
  }
}

function describe(state: UpscalerState): string {
  switch (state.status) {
    case 'stopped': return isEnabled() ? 'Waiting for video' : 'Off';
    case 'starting': return 'Starting';
    case 'active': return state.problem ? `On (${state.renderer}). ${state.problem}` : `On (${state.renderer})`;
    case 'unavailable': return `Not available. ${state.reason}`;
  }
}
