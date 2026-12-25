import type { Size } from './renderers/renderer.ts';

const STORAGE_KEY = 'anime4k-jellyfin.slowRenderers';

/** The renderers that were too slow, for each combination of video size and output size. */
type SlowRenderers = Record<string, string[]>;

function read(): SlowRenderers {
  return JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}') as SlowRenderers;
}

function sizeKey(video: Size, output: Size): string {
  return `${video.width}x${video.height} to ${output.width}x${output.height}`;
}

export function isKnownAsSlow(renderer: string, video: Size, output: Size): boolean {
  return read()[sizeKey(video, output)]?.includes(renderer) ?? false;
}

export function rememberAsSlow(renderer: string, video: Size, output: Size): void {
  const slowRenderers = read();
  (slowRenderers[sizeKey(video, output)] ??= []).push(renderer);
  localStorage.setItem(STORAGE_KEY, JSON.stringify(slowRenderers));
}

export function forgetSlowRenderers(): void {
  localStorage.removeItem(STORAGE_KEY);
}
