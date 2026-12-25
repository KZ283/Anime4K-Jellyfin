import { startFrameLoop } from './frame-loop.ts';
import type { Player } from './jellyfin/player-monitor.ts';
import { log } from './log.ts';
import { outputSize, screenSize } from './output-size.ts';
import type { CreateRenderer } from './renderers/renderer.ts';

/** The renderers in the order of preference. The browser downloads a renderer only when it is necessary. */
const RENDERERS: readonly { name: string; load: () => Promise<{ createRenderer: CreateRenderer }> }[] = [
  { name: 'WebGPU', load: () => import('./renderers/webgpu.ts') },
  { name: 'WebGL', load: () => import('./renderers/webgl.ts') },
];

/** Larger videos need too much GPU time, and Anime4K gives them almost no advantage. */
const MAX_VIDEO_HEIGHT = 1440;

export type UpscalerState =
  | { readonly status: 'stopped' }
  | { readonly status: 'starting' }
  | { readonly status: 'active'; readonly renderer: string }
  | { readonly status: 'unavailable'; readonly reason: string };

/**
 * Shows the upscaled picture above the video of one player.
 * The video below continues to play, so normal video is visible if all renderers fail.
 */
export class Upscaler {
  readonly #player: Player;
  readonly #onStateChange: (state: UpscalerState) => void;
  #run: AbortController | undefined;

  constructor(player: Player, onStateChange: (state: UpscalerState) => void) {
    this.#player = player;
    this.#onStateChange = onStateChange;
  }

  /** Starts the upscale of the current source. Call it again when the source or the video size changes. */
  start(): void {
    this.#run?.abort();
    if (this.#player.video.videoHeight > MAX_VIDEO_HEIGHT) {
      this.#onStateChange({ status: 'unavailable', reason: 'The video already has a high resolution' });
      return;
    }
    this.#onStateChange({ status: 'starting' });
    void this.#startRenderer(0);
  }

  stop(): void {
    this.#run?.abort();
    this.#onStateChange({ status: 'stopped' });
  }

  async #startRenderer(index: number): Promise<void> {
    const candidate = RENDERERS[index];
    if (!candidate) {
      this.#onStateChange({ status: 'unavailable', reason: 'The browser cannot use the GPU for this video' });
      return;
    }

    const { video } = this.#player;
    const run = new AbortController();
    const { signal } = run;
    this.#run = run;

    const useNextRenderer = (error: unknown): void => {
      if (signal.aborted) return;
      log(`${candidate.name} failed`, error);
      run.abort();
      void this.#startRenderer(index + 1);
    };

    // A canvas accepts only one type of renderer, so each attempt needs a new canvas.
    const canvas = this.#addCanvas();
    signal.addEventListener('abort', () => canvas.remove());
    // The old picture must not stay visible while the next source loads.
    video.addEventListener('emptied', () => this.stop(), { signal });

    try {
      const { createRenderer } = await candidate.load();
      if (signal.aborted) return;
      const output = outputSize({ width: video.videoWidth, height: video.videoHeight }, screenSize());
      const renderer = await createRenderer({ video, canvas, output, onLost: useNextRenderer });
      if (signal.aborted) {
        renderer.destroy();
        return;
      }
      signal.addEventListener('abort', () => renderer.destroy());

      startFrameLoop({
        video,
        signal,
        render: () => renderer.render(),
        onFirstFrame: () => {
          canvas.hidden = false;
          this.#onStateChange({ status: 'active', renderer: candidate.name });
        },
        onError: useNextRenderer,
      });
    } catch (error) {
      useNextRenderer(error);
    }
  }

  #addCanvas(): HTMLCanvasElement {
    const { video } = this.#player;
    const canvas = document.createElement('canvas');
    canvas.className = 'anime4kCanvas';
    canvas.hidden = true;
    canvas.style.objectFit = getComputedStyle(video).objectFit;
    video.after(canvas);
    return canvas;
  }
}
