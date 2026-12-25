import assert from 'node:assert/strict';
import { test } from 'node:test';
import { outputSize } from '../src/output-size.ts';

const size = (width: number, height: number) => ({ width, height });

test('fills the screen and keeps the shape of the video', () => {
  assert.deepEqual(outputSize(size(1920, 1080), size(3840, 2160)), size(3840, 2160));
  assert.deepEqual(outputSize(size(1440, 1080), size(3840, 2160)), size(2880, 2160));
});

test('is not higher than the maximum height', () => {
  assert.deepEqual(outputSize(size(1280, 720), size(3840, 2160), 1440), size(2560, 1440));
  assert.deepEqual(outputSize(size(1280, 720), size(1920, 1080), 1440), size(1920, 1080));
});

test('is never smaller than the video', () => {
  assert.deepEqual(outputSize(size(1920, 1080), size(1440, 900)), size(1920, 1080));
});

test('is not more than four times the video', () => {
  assert.deepEqual(outputSize(size(640, 360), size(7680, 4320)), size(2560, 1440));
});
