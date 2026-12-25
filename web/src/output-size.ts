import type { Size } from './renderers/renderer.ts';

const MAX_SCALE = 4;

/**
 * Returns the size of the video when it fills the screen. More pixels than the screen has are not visible.
 * A `maxHeight` of 0 sets no other limit.
 */
export function outputSize(video: Size, screen: Size, maxHeight = 0): Size {
  const height = Math.min(screen.height, maxHeight || Infinity);
  const fit = Math.min(screen.width / video.width, height / video.height);
  const scale = Math.min(Math.max(fit, 1), MAX_SCALE);
  return { width: Math.round(video.width * scale), height: Math.round(video.height * scale) };
}

/** Returns the screen size in real pixels. */
export function screenSize(): Size {
  return { width: screen.width * devicePixelRatio, height: screen.height * devicePixelRatio };
}
