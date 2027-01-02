import type { LineEffectSettings, Preset } from '../options.ts';

export interface Size {
  readonly width: number;
  readonly height: number;
}

export interface RendererOptions {
  readonly video: HTMLVideoElement;
  /** The renderer sets the size of this canvas to `output`. */
  readonly canvas: HTMLCanvasElement;
  readonly output: Size;
  readonly preset: Preset;
  /** A renderer without line effects ignores this. */
  readonly lineEffects: LineEffectSettings;
  /** The renderer calls this function if the GPU stops the work between two frames. */
  readonly onLost: (error: Error) => void;
}

export interface Renderer {
  /** Draws the current video frame. A returned promise resolves when the GPU can accept the next frame. */
  render(): Promise<void> | void;
  destroy(): void;
}

export type CreateRenderer = (options: RendererOptions) => Promise<Renderer>;
