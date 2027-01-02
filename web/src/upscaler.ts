import { onAbort, withTimeLimit } from './abort.ts';
import { startFrameLoop } from './frame-loop.ts';
import type { Player } from './jellyfin/player-monitor.ts';
import { log } from './log.ts';
import { outputSize, screenSize } from './output-size.ts';
import { PerformanceMonitor } from './performance-monitor.ts';
import type { CreateRenderer } from './renderers/renderer.ts';
import type { Settings } from './settings.ts';
import { SlowRenderers } from './slow-renderers.ts';
import { reasonForNormalVideo, waitForFrame } from './video-conditions.ts';

interface Candidate {
  readonly name: string;
  readonly load: () => Promise<{ createRenderer: CreateRenderer }>;
}

/** The renderers in the order of preference. The browser downloads a renderer only when it is necessary. */
const CANDIDATES: readonly Candidate[] = [
  { name: 'WebGPU', load: () => import('./renderers/webgpu.ts') },
  { name: 'WebGL', load: () => import('./renderers/webgl.ts') },
];

/** The first frame also needs this time, because the GPU driver compiles the shaders. */
const START_LIMIT_MS = 20_000;
const FRAME_LIMIT_MS = 5_000;

/**
 * The waiting times before a new attempt when all renderers failed. The cause can be temporary: other programs
 * use the GPU, or the computer comes back from sleep. The list has an end, because each attempt on a slow GPU skips frames for some seconds.
 */
const RETRY_DELAYS_MS = [10_000, 60_000, 300_000];

export type UpscalerState =
  | { readonly status: 'stopped' }
  | { readonly status: 'starting' }
  /** `problem` tells why a better renderer is not active. */
  | { readonly status: 'active'; readonly renderer: string; readonly problem: string | undefined }
  | { readonly status: 'unavailable'; readonly reason: string };

export interface UpscalerListener {
  onStateChange(state: UpscalerState): void;
  onFrameRate(framesPerSecond: number): void;
}

/**
 * Shows the upscaled picture above the video of one player.
 * The video below continues to play, so normal video is visible if all renderers fail.
 */
export class Upscaler {
  readonly #player: Player;
  readonly #listener: UpscalerListener;
  readonly #slowRenderers = new SlowRenderers();
  #run = new AbortController();
  #retries = 0;

  constructor(player: Player, listener: UpscalerListener) {
    this.#player = player;
    this.#listener = listener;
  }

  /** Starts the upscale of the current source. Call it again when the source, the settings or the conditions change. */
  async start(settings: Settings): Promise<void> {
    const { video } = this.#player;
    const signal = this.#beginRun();
    this.#listener.onStateChange({ status: 'starting' });

    await waitForFrame(video, signal);
    if (signal.aborted) return;
    const reason = reasonForNormalVideo(video);
    if (reason) this.#listener.onStateChange({ status: 'unavailable', reason });
    else await this.#startRenderer(candidatesFor(settings), settings);
  }

  stop(): void {
    this.#run.abort();
    this.#listener.onStateChange({ status: 'stopped' });
  }

  /** Permits the renderers that failed or were too slow. */
  forgetFailures(): void {
    this.#slowRenderers.clear();
    this.#retries = 0;
  }

  /** Stops the previous run and releases its resources. */
  #beginRun(): AbortSignal {
    this.#run.abort();
    this.#run = new AbortController();
    const { signal } = this.#run;
    // The old picture must not stay visible while the next source loads.
    this.#player.video.addEventListener('emptied', () => this.stop(), { signal });
    return signal;
  }

  async #startRenderer([candidate, ...others]: readonly Candidate[], settings: Settings, problem?: string): Promise<void> {
    const signal = this.#beginRun();
    if (!candidate) {
      this.#listener.onStateChange({ status: 'unavailable', reason: problem ?? 'No renderer is available' });
      this.#retryLater(settings, signal);
      return;
    }

    const { name, load } = candidate;
    const { video } = this.#player;
    const { preset, maxHeight } = settings;
    const videoSize = { width: video.videoWidth, height: video.videoHeight };
    const output = outputSize(videoSize, screenSize(), maxHeight);
    const workload = { video: videoSize, output, preset };

    const useNextRenderer = (error: unknown): void => {
      if (signal.aborted) return;
      log(`${name} stopped`, error);
      void this.#startRenderer(others, settings, error instanceof Error ? error.message : String(error));
    };
    const tooSlow = new Error(`${name} is too slow on this GPU`);
    if (this.#slowRenderers.has(name, workload)) {
      useNextRenderer(tooSlow);
      return;
    }

    try {
      const canvas = this.#addCanvas(signal);
      const creation = load().then(({ createRenderer }) => createRenderer({
        video,
        canvas,
        output,
        preset,
        lineEffects: settings,
        onLost: useNextRenderer,
      }));
      // This also releases a renderer that is ready only after the time limit.
      creation.then((renderer) => onAbort(signal, () => renderer.destroy()), () => undefined);
      const renderer = await withTimeLimit(creation, START_LIMIT_MS, `${name} did not start in time`);
      if (signal.aborted) return;

      const monitor = new PerformanceMonitor({
        video,
        signal,
        onFrameRate: (framesPerSecond) => this.#listener.onFrameRate(framesPerSecond),
        onSlow: () => {
          this.#slowRenderers.add(name, workload);
          useNextRenderer(tooSlow);
        },
      });

      startFrameLoop({
        video,
        signal,
        render: async () => {
          const limit = canvas.hidden ? START_LIMIT_MS : FRAME_LIMIT_MS;
          await withTimeLimit(Promise.resolve(renderer.render()), limit, `${name} did not respond`);
        },
        onRendered: () => {
          monitor.frameRendered();
          if (!canvas.hidden) return;
          canvas.hidden = false;
          this.#listener.onStateChange({ status: 'active', renderer: name, problem });
        },
        onError: useNextRenderer,
      });
    } catch (error) {
      useNextRenderer(error);
    }
  }

  #retryLater(settings: Settings, signal: AbortSignal): void {
    const delay = RETRY_DELAYS_MS[this.#retries];
    if (delay === undefined) return;
    const timer = setTimeout(() => {
      this.#retries += 1;
      this.#slowRenderers.clear();
      void this.#startRenderer(candidatesFor(settings), settings);
    }, delay);
    onAbort(signal, () => clearTimeout(timer));
  }

  /** Adds a hidden canvas. Each attempt needs a new one, because a canvas accepts only one type of renderer. */
  #addCanvas(signal: AbortSignal): HTMLCanvasElement {
    const { video } = this.#player;
    const canvas = document.createElement('canvas');
    canvas.className = 'anime4kCanvas';
    canvas.hidden = true;
    canvas.style.objectFit = getComputedStyle(video).objectFit;
    video.after(canvas);
    onAbort(signal, () => canvas.remove());
    return canvas;
  }
}

/** Returns all renderers for "Auto". If the user selected a renderer, the plugin does not use a different one. */
function candidatesFor({ renderer }: Settings): readonly Candidate[] {
  return renderer === 'Auto' ? CANDIDATES : CANDIDATES.filter(({ name }) => name === renderer);
}
