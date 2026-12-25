import type { Preset } from './options.ts';
import type { Size } from './renderers/renderer.ts';

const STORAGE_KEY = 'anime4k-jellyfin.slowRenderers';

/** The work that a renderer does for each frame. */
export interface Workload {
  readonly video: Size;
  readonly output: Size;
  readonly preset: Preset;
}

/** The renderers that were too slow, for each workload. */
type SlowRenderers = Record<string, string[]>;

function read(): SlowRenderers {
  return JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}') as SlowRenderers;
}

function keyOf({ video, output, preset }: Workload): string {
  return `${preset}: ${video.width}x${video.height} to ${output.width}x${output.height}`;
}

export function isKnownAsSlow(renderer: string, workload: Workload): boolean {
  return read()[keyOf(workload)]?.includes(renderer) ?? false;
}

export function rememberAsSlow(renderer: string, workload: Workload): void {
  const slowRenderers = read();
  (slowRenderers[keyOf(workload)] ??= []).push(renderer);
  localStorage.setItem(STORAGE_KEY, JSON.stringify(slowRenderers));
}

export function forgetSlowRenderers(): void {
  localStorage.removeItem(STORAGE_KEY);
}
