/**
 * Phase 0 experiment: can both Anime4K libraries start, stop and restart cleanly?
 *
 * Runs in the browser. `run-renderer-lifecycle.mjs` drives it and measures GPU memory.
 */
import { ModeA, ModeC } from 'anime4k-webgpu';
import {
  ANIME4K_HIGHEREND_MODE_A,
  ANIME4K_LOWEREND_MODE_A,
  ResolutionMode,
  VideoUpscaler,
} from 'anime4k.js';

interface Size {
  width: number;
  height: number;
}

interface TestRenderer {
  /** Sends one frame to the GPU. */
  draw(): void;
  /** Resolves when the GPU has finished the last frame. */
  finished(): Promise<void>;
  destroy(): void;
}

type RendererFactory = (video: HTMLVideoElement, canvas: HTMLCanvasElement) => Promise<TestRenderer>;

const VIDEO_SCALE = 2;

function outputSize(video: HTMLVideoElement): Size {
  return { width: video.videoWidth * VIDEO_SCALE, height: video.videoHeight * VIDEO_SCALE };
}

const BLIT_SHADER = /* wgsl */ `
@group(0) @binding(0) var frame: texture_2d<f32>;
@group(0) @binding(1) var frameSampler: sampler;

struct Varyings { @builtin(position) position: vec4f, @location(0) uv: vec2f }

@vertex fn vertexMain(@builtin(vertex_index) index: u32) -> Varyings {
  let corner = vec2f(f32((index << 1) & 2), f32(index & 2));
  return Varyings(vec4f(corner * vec2f(2, -2) + vec2f(-1, 1), 0, 1), corner);
}

@fragment fn fragmentMain(in: Varyings) -> @location(0) vec4f {
  return textureSample(frame, frameSampler, in.uv);
}`;

async function createDevice(): Promise<GPUDevice> {
  const adapter = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' });
  if (!adapter) throw new Error('No WebGPU adapter');
  return adapter.requestDevice();
}

let sharedDevice: Promise<GPUDevice> | undefined;

/** Collects all textures that `build` creates. The library does not give access to its internal textures. */
function collectTextures<T>(device: GPUDevice, build: () => T): { result: T; textures: GPUTexture[] } {
  const textures: GPUTexture[] = [];
  const createTexture = device.createTexture;
  device.createTexture = (descriptor) => {
    const texture = createTexture.call(device, descriptor);
    textures.push(texture);
    return texture;
  };
  try {
    return { result: build(), textures };
  } finally {
    device.createTexture = createTexture;
  }
}

function webGpuFactory(Preset: typeof ModeA | typeof ModeC, { shareDevice = false } = {}): RendererFactory {
  return async (video, canvas) => {
    const device = await (shareDevice ? (sharedDevice ??= createDevice()) : createDevice());
    device.pushErrorScope('validation');

    const native = { width: video.videoWidth, height: video.videoHeight };
    const target = outputSize(video);
    Object.assign(canvas, target);

    const context = canvas.getContext('webgpu')!;
    const format = navigator.gpu.getPreferredCanvasFormat();
    context.configure({ device, format, alphaMode: 'opaque' });

    const inputTexture = device.createTexture({
      size: [native.width, native.height],
      format: 'rgba16float',
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT,
    });
    const { result: preset, textures } = collectTextures(
      device,
      () => new Preset({ device, inputTexture, nativeDimensions: native, targetDimensions: target }),
    );

    const module = device.createShaderModule({ code: BLIT_SHADER });
    const blit = device.createRenderPipeline({
      layout: 'auto',
      vertex: { module },
      fragment: { module, targets: [{ format }] },
    });
    const bindGroup = device.createBindGroup({
      layout: blit.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: preset.getOutputTexture().createView() },
        { binding: 1, resource: device.createSampler({ magFilter: 'linear', minFilter: 'linear' }) },
      ],
    });
    const setupError = await device.popErrorScope();
    if (setupError) throw new Error(setupError.message);

    return {
      draw() {
        device.queue.copyExternalImageToTexture({ source: video }, { texture: inputTexture }, [native.width, native.height]);
        const encoder = device.createCommandEncoder();
        preset.pass(encoder);
        const pass = encoder.beginRenderPass({
          colorAttachments: [{ view: context.getCurrentTexture().createView(), loadOp: 'clear', storeOp: 'store' }],
        });
        pass.setPipeline(blit);
        pass.setBindGroup(0, bindGroup);
        pass.draw(3);
        pass.end();
        device.queue.submit([encoder.finish()]);
      },
      finished: () => device.queue.onSubmittedWorkDone(),
      destroy() {
        context.unconfigure();
        for (const texture of [inputTexture, ...textures]) texture.destroy();
        if (!shareDevice) device.destroy();
      },
    };
  };
}

function webGlFactory(preset: ConstructorParameters<typeof VideoUpscaler>[0]): RendererFactory {
  return async (video, canvas) => {
    const upscaler = new VideoUpscaler(preset);
    // The default mode always upscales 4x. The display mode follows the size of the video element.
    upscaler.attachVideo(video, canvas, { resolution: ResolutionMode.Display() });
    const gl = canvas.getContext('webgl')!;
    const pixel = new Uint8Array(4);

    return {
      draw: () => upscaler.upscale(),
      async finished() {
        // readPixels blocks until the GPU has finished the frame.
        gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
        const error = gl.getError();
        if (error !== gl.NO_ERROR) throw new Error(`WebGL error ${error}`);
      },
      destroy() {
        upscaler.detachVideo();
        gl.getExtension('WEBGL_lose_context')?.loseContext();
        canvas.width = 0;
        canvas.height = 0;
      },
    };
  };
}

const factories: Record<string, RendererFactory> = {
  'webgpu-A': webGpuFactory(ModeA),
  'webgpu-A-shared': webGpuFactory(ModeA, { shareDevice: true }),
  'webgpu-C': webGpuFactory(ModeC),
  'webgl-A-high': webGlFactory(ANIME4K_HIGHEREND_MODE_A),
  'webgl-A-low': webGlFactory(ANIME4K_LOWEREND_MODE_A),
};

async function loadVideo(url: string): Promise<HTMLVideoElement> {
  const video = document.querySelector('video')!;
  video.muted = true;
  video.style.cssText = 'position: fixed; transform-origin: 0 0; transform: scale(0.1)';
  video.src = url;
  await new Promise((resolve, reject) => {
    video.onseeked = resolve;
    video.onerror = () => reject(new Error(`Cannot load ${url}`));
    video.onloadeddata = () => {
      const { width, height } = outputSize(video);
      video.style.width = `${width}px`;
      video.style.height = `${height}px`;
      video.currentTime = 5;
    };
  });
  return video;
}

async function renderFrame(renderer: TestRenderer): Promise<void> {
  renderer.draw();
  await renderer.finished();
}

/**
 * Draws a frame and reads it back in the same task, because the browser clears a WebGPU canvas after it shows the frame.
 *
 * Mean difference (0-255) between the upscaled picture and the source. A blank canvas gives a high value.
 */
function pictureDifference(renderer: TestRenderer, video: HTMLVideoElement, canvas: HTMLCanvasElement): number {
  const [width, height] = [320, 180];
  const read = (source: CanvasImageSource) => {
    const context = new OffscreenCanvas(width, height).getContext('2d')!;
    context.drawImage(source, 0, 0, width, height);
    return context.getImageData(0, 0, width, height).data;
  };
  renderer.draw();
  const upscaled = read(canvas);
  const original = read(video);
  return original.reduce((sum, value, i) => sum + Math.abs(value - upscaled[i]!), 0) / original.length;
}

async function withRenderer<T>(
  name: string,
  video: HTMLVideoElement,
  use: (renderer: TestRenderer, canvas: HTMLCanvasElement) => Promise<T>,
): Promise<T> {
  const canvas = document.createElement('canvas');
  document.body.append(canvas);
  const renderer = await factories[name]!(video, canvas);
  try {
    return await use(renderer, canvas);
  } finally {
    renderer.destroy();
    canvas.remove();
  }
}

const experiment = {
  async cycle(name: string, url: string, count: number) {
    const video = await loadVideo(url);
    for (let i = 0; i < count; i += 1) await withRenderer(name, video, renderFrame);
  },

  async measure(name: string, url: string) {
    const video = await loadVideo(url);
    const started = performance.now();
    return withRenderer(name, video, async (renderer, canvas) => {
      await renderFrame(renderer);
      const firstFrame = performance.now() - started;
      const difference = pictureDifference(renderer, video, canvas);
      const times: number[] = [];
      for (let i = 0; i < 35; i += 1) {
        const start = performance.now();
        await renderFrame(renderer);
        if (i >= 5) times.push(performance.now() - start);
      }
      times.sort((a, b) => a - b);
      return {
        output: `${canvas.width}x${canvas.height}`,
        firstFrameMs: Math.round(firstFrame),
        medianMs: +times[15]!.toFixed(1),
        p95Ms: +times[28]!.toFixed(1),
        difference: +difference.toFixed(2),
      };
    });
  },

  /** Keeps one renderer alive while the video changes size, as an adaptive stream does. */
  async resize(name: string, firstUrl: string, secondUrl: string) {
    const video = await loadVideo(firstUrl);
    return withRenderer(name, video, async (renderer, canvas) => {
      await renderFrame(renderer);
      const before = `${canvas.width}x${canvas.height}`;
      await loadVideo(secondUrl);
      try {
        await renderFrame(renderer);
        return { before, after: `${canvas.width}x${canvas.height}`, difference: +pictureDifference(renderer, video, canvas).toFixed(2) };
      } catch (error) {
        return { before, error: String(error) };
      }
    });
  },
};

export type Experiment = typeof experiment;
Object.assign(window, { experiment });
