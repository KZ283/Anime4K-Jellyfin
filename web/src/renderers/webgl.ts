import { ANIME4K_LOWEREND_MODE_A, ImageUpscaler } from 'anime4k.js';
import type { CreateRenderer } from './renderer.ts';

export const createRenderer: CreateRenderer = async ({ video, canvas, output, onLost }) => {
  if (!ImageUpscaler.isSupported()) throw new Error('This GPU does not support the necessary WebGL functions');

  // `VideoUpscaler` has its own render loop. `ImageUpscaler` also accepts a video, and draws only on request.
  const upscaler = new ImageUpscaler(ANIME4K_LOWEREND_MODE_A);
  upscaler.attachSource(video, canvas);
  const gl = canvas.getContext('webgl');
  if (!gl) throw new Error('WebGL cannot use the canvas');

  // The library selects 4x the video size. It uses the canvas size at each frame, so this value replaces it.
  canvas.width = output.width;
  canvas.height = output.height;

  const reportLoss = (): void => onLost(new Error('WebGL stopped'));
  canvas.addEventListener('webglcontextlost', reportLoss);

  return {
    render() {
      upscaler.upscale();
      const error = gl.getError();
      if (error !== gl.NO_ERROR) throw new Error(`WebGL error ${error}`);
    },

    destroy() {
      canvas.removeEventListener('webglcontextlost', reportLoss);
      upscaler.detachSource();
      // Browsers permit only a small number of WebGL contexts, so release this one immediately.
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    },
  };
};
