import { NativeCueCopy } from './jellyfin/native-cues.ts';
import { PlayerButton } from './jellyfin/player-button.ts';
import type { Player } from './jellyfin/player-monitor.ts';
import { isEnabled, setEnabled } from './settings.ts';
import { Upscaler, type UpscalerState } from './upscaler.ts';

/** Connects the button, the upscaler and the subtitles of one open player. */
export class PlayerSession {
  readonly #player: Player;
  readonly #button = new PlayerButton(() => this.#toggle());
  readonly #upscaler: Upscaler;
  #cueCopy: NativeCueCopy | undefined;

  constructor(player: Player) {
    this.#player = player;
    this.#upscaler = new Upscaler(player, (state) => this.#show(state));
    this.#show({ status: 'stopped' });
  }

  /** Call this when a new source is loaded or the video size changed. */
  videoReady(): void {
    if (isEnabled()) this.#upscaler.start();
  }

  close(): void {
    this.#upscaler.stop();
    this.#button.remove();
  }

  #toggle(): void {
    setEnabled(!isEnabled());
    if (!isEnabled()) this.#upscaler.stop();
    else if (this.#player.video.videoWidth > 0) this.#upscaler.start();
    else this.#show({ status: 'stopped' });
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
    case 'active': return `On (${state.renderer})`;
    case 'unavailable': return `Not available. ${state.reason}`;
  }
}
