// Pure parseLength() coverage. Imported directly (pure module — cross-realm
// identity doesn't matter for a plain function).

import { parseLength } from '../mjs/lengthInput.mjs';

QUnit.module('lengthInput');

QUnit.test('parses units into canonical mm', assert => {
  const cases = [
    ['6mm', 6], ['6 mm', 6], [' 3mm ', 3],
    ['0.25in', 6.35], ['0.25 in', 6.35], ['2"', 50.8],
    ['250mil', 6.35], ['1.5cm', 15],
    ['10', 10], ['-2mm', -2], ['.5in', 12.7],
  ];
  for (const [input, mm] of cases) {
    QUnit.almostEqual(assert, parseLength(input), mm, `"${input}" → ${mm}mm`);
  }
});

QUnit.test('passes numbers through, rejects junk', assert => {
  assert.strictEqual(parseLength(7), 7, 'bare number → itself');
  assert.strictEqual(parseLength('abc'), null, 'junk → null');
  assert.strictEqual(parseLength(''), null, 'empty → null');
  assert.strictEqual(parseLength('mm'), null, 'unit only → null');
  assert.strictEqual(parseLength('5 furlongs'), null, 'unknown unit → null');
  assert.strictEqual(parseLength('bad', 1.23), 1.23, 'fallback honored');
});
