const VERTEX_SHADER = /* wgsl */ `
struct Vertex {
  @builtin(position) position: vec4f,
  @location(0) uv: vec2f,
}

// One triangle that is larger than the target covers it completely.
@vertex fn vertexMain(@builtin(vertex_index) index: u32) -> Vertex {
  let uv = vec2f(f32((index << 1) & 2), f32(index & 2));
  return Vertex(vec4f(uv * vec2f(2, -2) + vec2f(-1, 1), 0, 1), uv);
}
`;

export interface FullscreenPassOptions {
  /** A module from `createFullscreenModule`. */
  readonly module: GPUShaderModule;
  readonly entryPoint: string;
  readonly constants?: Record<string, number>;
  /** The textures and samplers that the entry point uses, by their binding number. */
  readonly bindings: Readonly<Record<number, GPUTextureView | GPUSampler>>;
  readonly format: GPUTextureFormat;
}

/** Calculates each pixel of the target one time. */
export type DrawFullscreenPass = (encoder: GPUCommandEncoder, target: GPUTextureView) => void;

/** Compiles fragment functions. They can use the struct `Vertex`. */
export function createFullscreenModule(device: GPUDevice, fragmentShader: string): GPUShaderModule {
  return device.createShaderModule({ code: VERTEX_SHADER + fragmentShader });
}

export function createFullscreenPass(
  device: GPUDevice,
  { module, entryPoint, constants = {}, bindings, format }: FullscreenPassOptions,
): DrawFullscreenPass {
  const pipeline = device.createRenderPipeline({
    label: entryPoint,
    layout: 'auto',
    vertex: { module },
    fragment: { module, entryPoint, constants, targets: [{ format }] },
  });
  const bindGroup = device.createBindGroup({
    label: entryPoint,
    layout: pipeline.getBindGroupLayout(0),
    entries: Object.entries(bindings).map(([binding, resource]) => ({ binding: Number(binding), resource })),
  });

  return (encoder, view) => {
    const pass = encoder.beginRenderPass({ colorAttachments: [{ view, loadOp: 'clear', storeOp: 'store' }] });
    pass.setPipeline(pipeline);
    pass.setBindGroup(0, bindGroup);
    pass.draw(3);
    pass.end();
  };
}
