import { ImageUpscaler } from 'anime4k.js';
import {
  Anime4K_AutoDownscalePre_x2 as FitX2,
  Anime4K_AutoDownscalePre_x4 as FitX4,
  Anime4K_Clamp_Highlights as Clamp,
  Anime4K_Restore_CNN_M as RestoreM,
  Anime4K_Restore_CNN_S as RestoreS,
  Anime4K_Restore_CNN_Soft_M as RestoreSoftM,
  Anime4K_Restore_CNN_Soft_S as RestoreSoftS,
  Anime4K_Upscale_CNN_x2_M as UpscaleM,
  Anime4K_Upscale_CNN_x2_S as UpscaleS,
  Anime4K_Upscale_Denoise_CNN_x2_M as UpscaleDenoiseM,
} from 'anime4k.js/shaders';
import type { Preset } from '../options.ts';
import type { CreateRenderer } from './renderer.ts';

/**
 * The official "Fast" presets of Anime4K. The presets of `anime4k.js` have a different content.
 * https://github.com/bloc97/Anime4K/blob/master/md/Template/GLSL_Windows_Low-end/input.conf
 */
const PIPELINES: Record<Preset, ConstructorParameters<typeof ImageUpscaler>[0]> = {
  A: [Clamp, RestoreM, UpscaleM, FitX2, FitX4, UpscaleS],
  B: [Clamp, RestoreSoftM, UpscaleM, FitX2, FitX4, UpscaleS],
  C: [Clamp, UpscaleDenoiseM, FitX2, FitX4, UpscaleS],
  AA: [Clamp, RestoreM, UpscaleM, RestoreS, FitX2, FitX4, UpscaleS],
  BB: [Clamp, RestoreSoftM, UpscaleM, FitX2, FitX4, RestoreSoftS, UpscaleS],
  CA: [Clamp, UpscaleDenoiseM, FitX2, FitX4, RestoreS, UpscaleS],
};

export const createRenderer: CreateRenderer = async ({ video, canvas, output, preset, onLost }) => {
  if (!ImageUpscaler.isSupported()) throw new Error('This GPU does not support the necessary WebGL functions');

  // `VideoUpscaler` has its own render loop. `ImageUpscaler` also accepts a video, and draws only on request.
  const upscaler = new ImageUpscaler(PIPELINES[preset]);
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
