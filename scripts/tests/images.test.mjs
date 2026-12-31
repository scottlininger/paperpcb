/**
 * @fileoverview Tests for scripts/images.mjs: reading image sizes and adding
 *     them to <img> tags.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { imageSize, addImageSizes } from '../images.mjs';

const text = (s) => new TextEncoder().encode(s);

test('an SVG\'s size comes from width and height, or its viewBox', () => {
  assert.deepEqual(imageSize(text('<svg width="120" height="80px"></svg>'), '.svg'), { width: 120, height: 80 });
  assert.deepEqual(imageSize(text('<svg viewBox="0 0 64 32"></svg>'), '.svg'), { width: 64, height: 32 });
  assert.equal(imageSize(text('<svg></svg>'), '.svg'), null);
});

test('a PNG\'s size comes from its header', () => {
  const png = new Uint8Array(24);
  png.set([0x89, 0x50, 0x4e, 0x47]);
  new DataView(png.buffer).setUint32(16, 512);
  new DataView(png.buffer).setUint32(20, 256);
  assert.deepEqual(imageSize(png, '.png'), { width: 512, height: 256 });
});

test('a JPEG\'s size comes from its frame header, past other segments', () => {
  const jpeg = new Uint8Array([
    0xff, 0xd8,
    0xff, 0xe0, 0x00, 0x04, 0x00, 0x00,              // APP0, skipped
    0xff, 0xc0, 0x00, 0x0b, 0x08, 0x01, 0x2c, 0x02, 0x58, 0x03, 0x01, 0x22, 0x00,
  ]);
  assert.deepEqual(imageSize(jpeg, '.jpg'), { width: 600, height: 300 });
});

test('sizes are added only to images that have none', () => {
  const sizeOf = (src) => (src === '/img/a.svg' ? { width: 10, height: 5 } : null);
  assert.equal(addImageSizes('<img src="/img/a.svg" alt="">', sizeOf), '<img width="10" height="5" src="/img/a.svg" alt="">');
  assert.equal(addImageSizes('<img width="3" src="/img/a.svg">', sizeOf), '<img width="3" src="/img/a.svg">');
  assert.equal(addImageSizes('<img src="/img/zzz.svg">', sizeOf), '<img src="/img/zzz.svg">');
});
