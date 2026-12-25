import type { Player } from './player-monitor.ts';

/** Jellyfin writes the subtitle settings of the user into this element, as a rule for native cues. */
const CUE_STYLE_SELECTOR = '#htmlvideoplayer-cuestyle';
const NATIVE_CUE_SELECTOR = '.htmlvideoplayer::cue';

/**
 * Shows a copy of the native subtitles above the canvas.
 * The browser draws native subtitles inside the video element, so the canvas covers them.
 */
export class NativeCueCopy {
  readonly #video: HTMLVideoElement;
  readonly #layer = document.createElement('div');
  readonly #style = document.createElement('style');
  readonly #events = new AbortController();
  readonly #watchedTracks = new WeakSet<TextTrack>();

  constructor({ container, video }: Player) {
    this.#video = video;
    this.#layer.className = 'anime4kCues';
    document.head.append(this.#style);
    container.append(this.#layer);

    const { signal } = this.#events;
    // The browser sends `change` when Jellyfin selects a different subtitle or disables it.
    video.textTracks.addEventListener('change', () => this.#update(), { signal });
    video.textTracks.addEventListener('addtrack', () => this.#update(), { signal });
    this.#update();
  }

  remove(): void {
    this.#events.abort();
    this.#layer.remove();
    this.#style.remove();
  }

  #update(): void {
    for (const track of this.#video.textTracks) this.#watch(track);
    this.#copyStyle();
    this.#showActiveCues();
  }

  #watch(track: TextTrack): void {
    if (this.#watchedTracks.has(track)) return;
    this.#watchedTracks.add(track);
    track.addEventListener('cuechange', () => this.#showActiveCues(), { signal: this.#events.signal });
  }

  #copyStyle(): void {
    const css = document.querySelector(CUE_STYLE_SELECTOR)?.textContent ?? '';
    this.#style.textContent = css.replace(NATIVE_CUE_SELECTOR, '.anime4kCue');
  }

  #showActiveCues(): void {
    const cues = [...this.#video.textTracks]
      .filter((track) => track.mode === 'showing')
      .flatMap((track) => [...(track.activeCues ?? [])] as VTTCue[]);

    // Jellyfin uses a positive line number for subtitles at the top of the picture.
    const isAtTop = cues.some(({ line }) => typeof line === 'number' && line >= 0);
    this.#layer.classList.toggle('anime4kCues-top', isAtTop);
    this.#layer.replaceChildren(...cues.map((cue) => {
      const element = document.createElement('div');
      element.className = 'anime4kCue';
      element.append(cue.getCueAsHTML());
      return element;
    }));
  }
}
