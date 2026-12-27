import type { Preset } from './options.ts';
import type { Size } from './renderers/renderer.ts';

/** The work that a renderer does for each frame. */
export interface Workload {
  readonly video: Size;
  readonly output: Size;
  readonly preset: Preset;
}

/**
 * The renderers that were too slow in one player, so the next episode does not try them again.
 * Do not save this list: a GPU that was busy for a short time is not always too slow.
 */
export class SlowRenderers {
  readonly #keys = new Set<string>();

  has(renderer: string, workload: Workload): boolean {
    return this.#keys.has(keyOf(renderer, workload));
  }

  add(renderer: string, workload: Workload): void {
    this.#keys.add(keyOf(renderer, workload));
  }

  clear(): void {
    this.#keys.clear();
  }
}

function keyOf(renderer: string, { video, output, preset }: Workload): string {
  return `${renderer} ${preset}: ${video.width}x${video.height} to ${output.width}x${output.height}`;
}
