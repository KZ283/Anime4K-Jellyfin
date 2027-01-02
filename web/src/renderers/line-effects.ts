import type { LineEffectSettings } from '../options.ts';
import { createFullscreenModule, createFullscreenPass } from './fullscreen-pass.ts';

/**
 * The effects "Darken_HQ" and "Thin_HQ" of Anime4K, with the same strengths. The official versions use 5 and 8 passes.
 * These use 4 passes each, because one pass can calculate the brightness or the gradient and also use it.
 * https://github.com/bloc97/Anime4K/tree/master/glsl/Experimental-Effects
 */
const SHADER = /* wgsl */ `
@group(0) @binding(0) var picture: texture_2d<f32>;
@group(0) @binding(1) var values: texture_2d<f32>; // One number for each pixel
@group(0) @binding(2) var linearSampler: sampler;

/** The width of the blur in pixels. */
override sigma: f32 = 1;

const DARKEN_STRENGTH = 1.5;
const THIN_STRENGTH = 0.6;

// These factors select what a function reads from a texture.
const BRIGHTNESS = vec4f(0.299, 0.587, 0.114, 0);
const VALUE = vec4f(1, 0, 0, 0);

const X = vec2i(1, 0);
const Y = vec2i(0, 1);

/** Reads one number. A position outside the texture gives the nearest pixel at the edge. */
fn read(image: texture_2d<f32>, factors: vec4f, position: vec2i) -> f32 {
  let last = vec2i(textureDimensions(image)) - 1;
  return dot(textureLoad(image, clamp(position, vec2i(0), last), 0), factors);
}

/** Blurs in one direction. Two passes, one for X and one for Y, need fewer reads than one pass for the full area. */
fn blur(image: texture_2d<f32>, factors: vec4f, center: vec2i, direction: vec2i) -> f32 {
  let radius = max(i32(ceil(sigma * 2)), 1);
  var sum = 0.0;
  var weights = 0.0;
  for (var offset = -radius; offset <= radius; offset++) {
    let distance = f32(offset) / sigma;
    let weight = exp(-0.5 * distance * distance);
    sum += weight * read(image, factors, center + offset * direction);
    weights += weight;
  }
  return sum / weights;
}

/** Returns the direction in which the numbers increase, and how fast they increase (Sobel filter). */
fn gradient(image: texture_2d<f32>, factors: vec4f, center: vec2i) -> vec2f {
  let topLeft = read(image, factors, center - X - Y);
  let top = read(image, factors, center - Y);
  let topRight = read(image, factors, center + X - Y);
  let left = read(image, factors, center - X);
  let right = read(image, factors, center + X);
  let bottomLeft = read(image, factors, center - X + Y);
  let bottom = read(image, factors, center + Y);
  let bottomRight = read(image, factors, center + X + Y);
  return vec2f(
    (topRight + 2 * right + bottomRight) - (topLeft + 2 * left + bottomLeft),
    (bottomLeft + 2 * bottom + bottomRight) - (topLeft + 2 * top + topRight),
  ) / 8;
}

@fragment fn blurBrightnessX(vertex: Vertex) -> @location(0) f32 {
  return blur(picture, BRIGHTNESS, vec2i(vertex.position.xy), X);
}

@fragment fn blurX(vertex: Vertex) -> @location(0) f32 {
  return blur(values, VALUE, vec2i(vertex.position.xy), X);
}

@fragment fn blurY(vertex: Vertex) -> @location(0) f32 {
  return blur(values, VALUE, vec2i(vertex.position.xy), Y);
}

/** A pixel of a line is darker than its blurred surroundings. Returns the difference, and 0 for all other pixels. */
@fragment fn findLines(vertex: Vertex) -> @location(0) f32 {
  let position = vec2i(vertex.position.xy);
  return min(read(picture, BRIGHTNESS, position) - blur(values, VALUE, position, Y), 0);
}

@fragment fn darkenLines(vertex: Vertex) -> @location(0) vec4f {
  let position = vec2i(vertex.position.xy);
  let change = blur(values, VALUE, position, Y) * DARKEN_STRENGTH;
  return vec4f(max(textureLoad(picture, position, 0).rgb + change, vec3f(0)), 1);
}

@fragment fn findEdges(vertex: Vertex) -> @location(0) f32 {
  return pow(length(gradient(picture, BRIGHTNESS, vec2i(vertex.position.xy))), 0.7);
}

/** Moves the surroundings of a line a small distance to its center. */
@fragment fn thinLines(vertex: Vertex) -> @location(0) vec4f {
  let size = vec2f(textureDimensions(picture));
  let edge = gradient(values, VALUE, vec2i(vertex.position.xy));
  // The small number prevents a division by zero in areas without lines.
  let movement = edge / (length(edge) + 0.01) * THIN_STRENGTH * size.y / 1080;
  return textureSampleLevel(picture, linearSampler, (vertex.position.xy - movement) / size, 0);
}
`;

/** The binding numbers in the shader. */
const PICTURE = 0;
const VALUES = 1;
const SAMPLER = 2;

export interface LineEffects {
  /** The picture with the effects, or the original picture if all effects are off. */
  readonly output: GPUTexture;
  draw(encoder: GPUCommandEncoder): void;
}

export function createLineEffects(device: GPUDevice, picture: GPUTexture, settings: LineEffectSettings): LineEffects {
  if (!settings.darkenLines && !settings.thinLines) return { output: picture, draw: () => {} };

  const { width, height } = picture;
  const createTarget = (format: GPUTextureFormat): GPUTexture => device.createTexture({
    size: { width, height },
    format,
    usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.RENDER_ATTACHMENT,
  });
  const module = createFullscreenModule(device, SHADER);
  const passes: ((encoder: GPUCommandEncoder) => void)[] = [];
  const addPass = (entryPoint: string, target: GPUTexture, bindings: Record<number, GPUTextureView | GPUSampler>, sigma = 1): void => {
    const draw = createFullscreenPass(device, { module, entryPoint, constants: { sigma }, bindings, format: target.format });
    const view = target.createView();
    passes.push((encoder) => draw(encoder, view));
  };

  // Both effects use these textures, because a texture is free again after its last reader.
  const first = createTarget('r16float');
  const second = createTarget('r16float');
  const firstView = first.createView();
  const secondView = second.createView();
  // The official strengths are for 1080 lines. A larger picture has wider lines.
  const scale = height / 1080;
  let output = picture;

  if (settings.darkenLines) {
    const input = output.createView();
    output = createTarget('rgba16float');
    addPass('blurBrightnessX', first, { [PICTURE]: input }, scale);
    addPass('findLines', second, { [PICTURE]: input, [VALUES]: firstView }, scale);
    addPass('blurX', first, { [VALUES]: secondView }, scale);
    addPass('darkenLines', output, { [PICTURE]: input, [VALUES]: firstView }, scale);
  }

  if (settings.thinLines) {
    const input = output.createView();
    const sampler = device.createSampler({ magFilter: 'linear', minFilter: 'linear' });
    output = createTarget('rgba16float');
    addPass('findEdges', first, { [PICTURE]: input });
    addPass('blurX', second, { [VALUES]: firstView }, 2 * scale);
    addPass('blurY', first, { [VALUES]: secondView }, 2 * scale);
    addPass('thinLines', output, { [PICTURE]: input, [VALUES]: firstView, [SAMPLER]: sampler });
  }

  return {
    output,
    draw(encoder) {
      for (const pass of passes) pass(encoder);
    },
  };
}
