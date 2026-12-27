import test from 'node:test';
import assert from 'node:assert/strict';
import { thumbnail } from '../src/thumbnail.js';

test('preview accepts packed RGB, BGR, alpha and padded rows', () => {
  for (const fmt of [0, 1, 2, 3]) {
    const data = Buffer.from([3, 2, 1, 0, 15, 6, 5, 4, 0, 255]);
    const frame = thumbnail(data, 1, 2, 5, fmt);
    assert.deepEqual([...new Uint8Array(frame.pixels)], fmt % 2
      ? [1, 2, 3, 255, 4, 5, 6, 255] : [3, 2, 1, 255, 6, 5, 4, 255]);
  }
});

test('preview bounds output and rejects truncated or unknown formats', () => {
  const frame = thumbnail(Buffer.alloc(1280 * 720, 89), 1280, 720, 1280, 4);
  assert.deepEqual([frame.width, frame.height, frame.pixels.byteLength], [320, 180, 320 * 180 * 4]);
  assert.deepEqual([...new Uint8Array(frame.pixels, 0, 4)], [89, 89, 89, 255]);
  assert.equal(thumbnail(Buffer.alloc(1), 2, 2, 6, 0), undefined);
  assert.equal(thumbnail(Buffer.alloc(12), 2, 2, 6, 9), undefined);
});
