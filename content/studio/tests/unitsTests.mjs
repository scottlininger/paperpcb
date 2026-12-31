// Pure mm/in conversion math. No iframe needed — units.mjs has zero
// dependencies, so import it directly into the test page.

import {
  PX_PER_MM, MM_PER_IN, DEFAULT_GRID_MM,
  mmToPx, pxToMm, mmToIn, inToMm, formatLength,
} from '../mjs/units.mjs';

QUnit.module('units');

QUnit.test('constants are the values downstream code depends on', assert => {
  assert.strictEqual(PX_PER_MM, 4, 'PX_PER_MM is 4 (matches Fabric viewport scale)');
  assert.strictEqual(MM_PER_IN, 25.4, 'MM_PER_IN is the SI inch');
  assert.strictEqual(DEFAULT_GRID_MM, 2.54, 'default grid is 0.1in / 2.54mm');
});

QUnit.test('mm <-> px roundtrip is exact at common values', assert => {
  for (const mm of [0, 1, 2.54, 10, 100, 254]) {
    const px = mmToPx(mm);
    QUnit.almostEqual(assert, pxToMm(px), mm, `roundtrip ${mm}mm`);
  }
});

QUnit.test('mm <-> in roundtrip is exact at common values', assert => {
  for (const mm of [0, 1, 25.4, 254]) {
    QUnit.almostEqual(assert, inToMm(mmToIn(mm)), mm, `mm roundtrip ${mm}`);
  }
  for (const inches of [0, 0.1, 1, 10]) {
    QUnit.almostEqual(assert, mmToIn(inToMm(inches)), inches, `in roundtrip ${inches}`);
  }
});

QUnit.test('formatLength produces the readout strings', assert => {
  assert.strictEqual(formatLength(2.54, 'mm'), '2.54mm');
  assert.strictEqual(formatLength(10,    'mm'), '10.00mm');
  assert.strictEqual(formatLength(0,     'mm'), '0.00mm');
  assert.strictEqual(formatLength(25.4,  'in'), '1.000in');
  assert.strictEqual(formatLength(2.54,  'in'), '0.100in');
});

QUnit.test('formatLength defaults to mm', assert => {
  assert.strictEqual(formatLength(1), '1.00mm');
});
