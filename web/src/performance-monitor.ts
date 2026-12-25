const INTERVAL_MS = 1000;
const MIN_RENDERED_SHARE = 0.75;
const MAX_SLOW_INTERVALS = 3;

/** These events interrupt the playback, so the interval that contains them says nothing about the GPU. */
const INTERRUPTIONS = ['pause', 'playing', 'seeking', 'seeked', 'waiting', 'ratechange'];

export interface PerformanceMonitorOptions {
  readonly video: HTMLVideoElement;
  /** Reports the number of rendered frames in each second. */
  readonly onFrameRate: (framesPerSecond: number) => void;
  readonly onSlow: () => void;
  readonly signal: AbortSignal;
}

interface IntervalStart {
  readonly time: number;
  readonly videoFrames: number;
}

/** Compares the number of rendered frames with the number of video frames, and reports a GPU that is too slow. */
export class PerformanceMonitor {
  readonly #options: PerformanceMonitorOptions;
  #start: IntervalStart | undefined;
  #renderedFrames = 0;
  #slowIntervals = 0;

  constructor(options: PerformanceMonitorOptions) {
    this.#options = options;
    const { video, signal } = options;
    const reset = (): void => this.#reset();
    for (const event of INTERRUPTIONS) video.addEventListener(event, reset, { signal });
    document.addEventListener('visibilitychange', reset, { signal });
  }

  /** Call this after each rendered frame. */
  frameRendered(): void {
    // At a higher speed, a skipped frame is not visible.
    const { video } = this.#options;
    if (video.paused || video.playbackRate > 1) return;
    if (!this.#start) {
      this.#beginInterval();
      return;
    }
    this.#renderedFrames += 1;
    if (performance.now() - this.#start.time >= INTERVAL_MS) this.#endInterval(this.#start);
  }

  #reset(): void {
    this.#start = undefined;
    this.#slowIntervals = 0;
  }

  #beginInterval(): void {
    this.#start = { time: performance.now(), videoFrames: this.#countVideoFrames() };
    this.#renderedFrames = 0;
  }

  #endInterval({ time, videoFrames }: IntervalStart): void {
    const seconds = (performance.now() - time) / 1000;
    this.#options.onFrameRate(this.#renderedFrames / seconds);

    const share = this.#renderedFrames / (this.#countVideoFrames() - videoFrames);
    this.#slowIntervals = share < MIN_RENDERED_SHARE ? this.#slowIntervals + 1 : 0;
    this.#beginInterval();
    if (this.#slowIntervals === MAX_SLOW_INTERVALS) this.#options.onSlow();
  }

  /** Counts all frames of the video, also those that the browser did not show because of a high load. */
  #countVideoFrames(): number {
    return this.#options.video.getVideoPlaybackQuality().totalVideoFrames;
  }
}
