/** Compares the line effects on the GPU with a calculation of the official passes on the processor. */
import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import type { Browser, Page } from 'playwright-core';
import type { LineEffectSettings } from '../src/options.ts';
import { bundle, launchBrowser, openPage } from './test-browser.ts';

/** The picture is narrow, because only the height controls the size of the blur. */
const WIDTH = 40;
/** The GPU stores less exact numbers than the processor. One step of an 8-bit picture is 0.0039. */
const MAX_DIFFERENCE = 0.006;

type Picture = readonly [red: Channel, green: Channel, blue: Channel];

/** One number for each pixel. A position outside the picture gives the nearest pixel at the edge. */
class Channel {
  readonly height: number;
  readonly #values: number[] = [];

  constructor(height: number, calculate: (x: number, y: number) => number) {
    this.height = height;
    for (let y = 0; y < height; y++) for (let x = 0; x < WIDTH; x++) this.#values.push(calculate(x, y));
  }

  at(x: number, y: number): number {
    const column = Math.min(Math.max(x, 0), WIDTH - 1);
    const row = Math.min(Math.max(y, 0), this.height - 1);
    return this.#values[row * WIDTH + column]!;
  }

  /** Reads between the pixels, as the GPU does. The whole numbers are the centers of the pixels. */
  between(x: number, y: number): number {
    const [left, top] = [Math.floor(x), Math.floor(y)];
    const mix = (first: number, second: number, share: number): number => first + (second - first) * share;
    const [upper, lower] = [top, top + 1].map((row) => mix(this.at(left, row), this.at(left + 1, row), x - left));
    return mix(upper!, lower!, y - top);
  }
}

/** Dark lines in two directions on a light picture with small random changes. */
function createPicture(height: number): Picture {
  let seed = 1;
  const random = (): number => {
    seed = (seed * 16_807) % 2_147_483_647;
    return seed / 2_147_483_647;
  };
  const channel = (light: number, dark: number): Channel => new Channel(height, (x, y) => {
    const isLine = (x + y) % 37 < 4 || Math.abs(x - 20 - 12 * Math.sin(y / 30)) < 2;
    return Math.round(255 * Math.min(Math.max((isLine ? dark : light) + 0.06 * (random() - 0.5), 0), 1)) / 255;
  });
  return [channel(0.9, 0.2), channel(0.7, 0.1), channel(0.5, 0.02)];
}

const brightness = ([red, green, blue]: Picture): Channel => (
  new Channel(red.height, (x, y) => 0.299 * red.at(x, y) + 0.587 * green.at(x, y) + 0.114 * blue.at(x, y))
);

function blur(image: Channel, sigma: number, stepX: 0 | 1, stepY: 0 | 1): Channel {
  const radius = Math.max(Math.ceil(sigma * 2), 1);
  const offsets = Array.from({ length: 2 * radius + 1 }, (_, index) => index - radius);
  const weights = offsets.map((offset) => Math.exp(-0.5 * (offset / sigma) ** 2));
  const total = weights.reduce((sum, weight) => sum + weight);
  return new Channel(image.height, (x, y) => (
    offsets.reduce((sum, offset, index) => sum + weights[index]! * image.at(x + offset * stepX, y + offset * stepY), 0) / total
  ));
}

/** The official version calculates the gradient in two passes. */
function gradient(image: Channel): [x: Channel, y: Channel] {
  const { height } = image;
  const differenceX = new Channel(height, (x, y) => image.at(x + 1, y) - image.at(x - 1, y));
  const sumX = new Channel(height, (x, y) => image.at(x - 1, y) + 2 * image.at(x, y) + image.at(x + 1, y));
  return [
    new Channel(height, (x, y) => (differenceX.at(x, y - 1) + 2 * differenceX.at(x, y) + differenceX.at(x, y + 1)) / 8),
    new Channel(height, (x, y) => (sumX.at(x, y + 1) - sumX.at(x, y - 1)) / 8),
  ];
}

/** Anime4K_Darken_HQ */
function darken(picture: Picture): Picture {
  const { height } = picture[0];
  const sigma = height / 1080;
  const original = brightness(picture);
  const blurred = blur(blur(original, sigma, 1, 0), sigma, 0, 1);
  const lines = new Channel(height, (x, y) => Math.min(original.at(x, y) - blurred.at(x, y), 0));
  const change = blur(blur(lines, sigma, 1, 0), sigma, 0, 1);
  const apply = (channel: Channel): Channel => new Channel(height, (x, y) => Math.max(channel.at(x, y) + 1.5 * change.at(x, y), 0));
  return [apply(picture[0]), apply(picture[1]), apply(picture[2])];
}

/** Anime4K_Thin_HQ */
function thin(picture: Picture): Picture {
  const { height } = picture[0];
  const scale = height / 1080;
  const [edgeX, edgeY] = gradient(brightness(picture));
  const edges = new Channel(height, (x, y) => Math.hypot(edgeX.at(x, y), edgeY.at(x, y)) ** 0.7);
  const [moveX, moveY] = gradient(blur(blur(edges, 2 * scale, 1, 0), 2 * scale, 0, 1));
  const apply = (channel: Channel): Channel => new Channel(height, (x, y) => {
    const factor = 0.6 * scale / (Math.hypot(moveX.at(x, y), moveY.at(x, y)) + 0.01);
    return channel.between(x - moveX.at(x, y) * factor, y - moveY.at(x, y) * factor);
  });
  return [apply(picture[0]), apply(picture[1]), apply(picture[2])];
}

/** Returns the red, green, blue and alpha values of all pixels in one list. */
function toList(picture: Picture): number[] {
  const list: number[] = [];
  for (let y = 0; y < picture[0].height; y++) {
    for (let x = 0; x < WIDTH; x++) list.push(...picture.map((channel) => channel.at(x, y)), 1);
  }
  return list;
}

/** Draws the effects with WebGPU and reads the result. */
function renderOnGpu(page: Page, picture: Picture, settings: LineEffectSettings): Promise<number[]> {
  const bytes = toList(picture).map((value) => Math.round(value * 255));
  return page.evaluate(async ({ bytes, width, height, settings }) => {
    const addresses = ['/line-effects.js', '/fullscreen-pass.js'];
    const [{ createLineEffects }, { createFullscreenModule, createFullscreenPass }] = await Promise.all(
      addresses.map((address) => import(address)),
    ) as [typeof import('../src/renderers/line-effects.ts'), typeof import('../src/renderers/fullscreen-pass.ts')];
    const adapter = await navigator.gpu.requestAdapter();
    const device = await adapter!.requestDevice();
    device.pushErrorScope('validation');

    const input = device.createTexture({ size: [width, height], format: 'rgba8unorm', usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST });
    device.queue.writeTexture({ texture: input }, new Uint8Array(bytes), { bytesPerRow: width * 4 }, [width, height]);
    const effects = createLineEffects(device, input, settings);

    // A buffer can receive only some texture formats, so copy the result to a format that is easy to read.
    const format = 'rgba32float';
    const result = device.createTexture({ size: [width, height], format, usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC });
    const copy = createFullscreenPass(device, {
      module: createFullscreenModule(device, `
        @group(0) @binding(0) var picture: texture_2d<f32>;
        @fragment fn copy(vertex: Vertex) -> @location(0) vec4f { return textureLoad(picture, vec2i(vertex.position.xy), 0); }
      `),
      entryPoint: 'copy',
      bindings: { 0: effects.output.createView() },
      format,
    });
    const bytesPerRow = Math.ceil(width * 16 / 256) * 256;
    const buffer = device.createBuffer({ size: bytesPerRow * height, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });

    const encoder = device.createCommandEncoder();
    effects.draw(encoder);
    copy(encoder, result.createView());
    encoder.copyTextureToBuffer({ texture: result }, { buffer, bytesPerRow }, [width, height]);
    device.queue.submit([encoder.finish()]);

    const error = await device.popErrorScope();
    if (error) throw new Error(error.message);
    await buffer.mapAsync(GPUMapMode.READ);
    const values = new Float32Array(buffer.getMappedRange());
    return Array.from({ length: height }, (_, y) => [...values.subarray(y * bytesPerRow / 4, y * bytesPerRow / 4 + width * 4)]).flat();
  }, { bytes, width: WIDTH, height: picture[0].height, settings });
}

function largestDifference(first: readonly number[], second: readonly number[]): number {
  assert.equal(first.length, second.length);
  return first.reduce((largest, value, index) => Math.max(largest, Math.abs(value - second[index]!)), 0);
}

describe('Line effects', () => {
  let browser: Browser;
  let page: Page;
  let hasWebGpu: boolean;

  before(async () => {
    const [lineEffects, fullscreenPass] = await Promise.all([
      bundle('../src/renderers/line-effects.ts'),
      bundle('../src/renderers/fullscreen-pass.ts'),
    ]);
    browser = await launchBrowser();
    // Browsers permit WebGPU on `localhost`, but not on other HTTP addresses.
    page = await openPage(browser, { 'line-effects.js': lineEffects, 'fullscreen-pass.js': fullscreenPass }, 'http://localhost');
    hasWebGpu = await page.evaluate(async () => Boolean(await navigator.gpu?.requestAdapter()));
  });
  after(() => browser?.close());

  // The size of the blur is different for each height: from 2 to 8 pixels on each side.
  for (const height of [720, 1080, 2160]) {
    test(`show the official result at ${height} lines`, async (context) => {
      if (!hasWebGpu) return context.skip('This computer has no GPU for WebGPU');
      const picture = createPicture(height);
      const darkened = darken(picture);
      const cases: [LineEffectSettings, Picture][] = [
        [{ darkenLines: true, thinLines: false }, darkened],
        [{ darkenLines: false, thinLines: true }, thin(picture)],
        [{ darkenLines: true, thinLines: true }, thin(darkened)],
      ];
      for (const [settings, expected] of cases) {
        const name = JSON.stringify(settings);
        const expectedList = toList(expected);
        const change = largestDifference(toList(picture), expectedList);
        assert.ok(change > 20 * MAX_DIFFERENCE, `The test picture does not show the effect: ${name}`);
        const difference = largestDifference(await renderOnGpu(page, picture, settings), expectedList);
        assert.ok(difference < MAX_DIFFERENCE, `${name}: the largest difference is ${difference}`);
      }
    });
  }

  test('do not change the picture when they are off', async (context) => {
    if (!hasWebGpu) return context.skip('This computer has no GPU for WebGPU');
    const picture = createPicture(64);
    const result = await renderOnGpu(page, picture, { darkenLines: false, thinLines: false });
    assert.ok(largestDifference(result, toList(picture)) < 1e-6);
  });
});
