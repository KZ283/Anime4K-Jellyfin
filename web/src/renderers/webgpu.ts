import { ModeA, ModeAA, ModeB, ModeBB, ModeC, ModeCA } from 'anime4k-webgpu';
import type { Preset } from '../options.ts';
import { webGpuProblem } from '../webgpu-support.ts';
import type { CreateRenderer } from './renderer.ts';

const PIPELINES: Record<Preset, typeof ModeA> = {
  A: ModeA,
  B: ModeB,
  C: ModeC,
  AA: ModeAA,
  BB: ModeBB,
  CA: ModeCA,
};

const COPY_SHADER = /* wgsl */ `
@group(0) @binding(0) var picture: texture_2d<f32>;
@group(0) @binding(1) var pictureSampler: sampler;

struct Vertex {
  @builtin(position) position: vec4f,
  @location(0) uv: vec2f,
}

// One triangle that is larger than the canvas covers it completely.
@vertex fn vertexMain(@builtin(vertex_index) index: u32) -> Vertex {
  let uv = vec2f(f32((index << 1) & 2), f32(index & 2));
  return Vertex(vec4f(uv * vec2f(2, -2) + vec2f(-1, 1), 0, 1), uv);
}

@fragment fn fragmentMain(vertex: Vertex) -> @location(0) vec4f {
  return textureSample(picture, pictureSampler, vertex.uv);
}`;

let sharedDevice: Promise<GPUDevice> | undefined;

/** All renderers use one device, because the browser does not release all memory of a destroyed device. */
function getDevice(): Promise<GPUDevice> {
  sharedDevice ??= requestDevice().catch((error: unknown) => {
    sharedDevice = undefined;
    throw error;
  });
  return sharedDevice;
}

async function requestDevice(): Promise<GPUDevice> {
  const problem = webGpuProblem();
  if (problem) throw new Error(problem);
  const adapter = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' });
  if (!adapter) throw new Error('WebGPU found no GPU');
  const device = await adapter.requestDevice();
  void device.lost.then(() => {
    sharedDevice = undefined;
  });
  return device;
}

/** Collects the textures that `build` creates, because `anime4k-webgpu` has no method to release them. */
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

/** Runs `build` and throws if the GPU refuses a part of it. Without this check, the picture stays black. */
async function checkErrors<T>(device: GPUDevice, build: () => T): Promise<T> {
  device.pushErrorScope('out-of-memory');
  device.pushErrorScope('validation');
  let result: T;
  let errors: (GPUError | null)[];
  try {
    result = build();
  } finally {
    errors = await Promise.all([device.popErrorScope(), device.popErrorScope()]);
  }
  const error = errors.find((entry) => entry !== null);
  if (error) throw new Error(`WebGPU: ${error.message}`);
  return result;
}

export const createRenderer: CreateRenderer = async ({ video, canvas, output, preset, onLost }) => {
  const device = await getDevice();
  void device.lost.then(({ message }) => onLost(new Error(`WebGPU stopped: ${message}`)));

  const context = canvas.getContext('webgpu');
  if (!context) throw new Error('WebGPU cannot use the canvas');
  canvas.width = output.width;
  canvas.height = output.height;
  const format = navigator.gpu.getPreferredCanvasFormat();
  context.configure({ device, format, alphaMode: 'opaque' });

  const native = { width: video.videoWidth, height: video.videoHeight };

  const { result: pipeline, textures } = await checkErrors(device, () => collectTextures(device, () => {
    const frame = device.createTexture({
      size: native,
      format: 'rgba16float',
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT,
    });
    const upscale = new PIPELINES[preset]({ device, inputTexture: frame, nativeDimensions: native, targetDimensions: output });

    const module = device.createShaderModule({ code: COPY_SHADER });
    const copy = device.createRenderPipeline({
      layout: 'auto',
      vertex: { module },
      fragment: { module, targets: [{ format }] },
    });
    const copyInput = device.createBindGroup({
      layout: copy.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: upscale.getOutputTexture().createView() },
        { binding: 1, resource: device.createSampler({ magFilter: 'linear', minFilter: 'linear' }) },
      ],
    });
    return { frame, upscale, copy, copyInput };
  }));

  return {
    render() {
      device.queue.copyExternalImageToTexture({ source: video }, { texture: pipeline.frame }, native);
      const encoder = device.createCommandEncoder();
      pipeline.upscale.pass(encoder);
      const pass = encoder.beginRenderPass({
        colorAttachments: [{ view: context.getCurrentTexture().createView(), loadOp: 'clear', storeOp: 'store' }],
      });
      pass.setPipeline(pipeline.copy);
      pass.setBindGroup(0, pipeline.copyInput);
      pass.draw(3);
      pass.end();
      device.queue.submit([encoder.finish()]);
      return device.queue.onSubmittedWorkDone();
    },

    destroy() {
      context.unconfigure();
      for (const texture of textures) texture.destroy();
    },
  };
};
