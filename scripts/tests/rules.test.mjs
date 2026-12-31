/**
 * @fileoverview The committed database.rules.json is what rules/build.mjs
 *     makes from rules/database.rules.src, and it parses.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { build, expand } from '../../rules/build.mjs';

const BUILT = fileURLToPath(new URL('../../database.rules.json', import.meta.url));

test('database.rules.json is up to date (run node rules/build.mjs)', () => {
  assert.equal(readFileSync(BUILT, 'utf8'), build());
});

test('the built rules are JSON once their comments are taken out', () => {
  const json = build().split('\n').filter((line) => !/^\s*\/\//.test(line)).join('\n');
  const rules = JSON.parse(json).rules;
  assert.equal(rules['.read'], false);
  assert.equal(rules['.write'], false);
  assert.ok(rules.accounts.$uid);
});

test('a line with no @include is left as it is', () => {
  assert.equal(expand('{\n  "a": 1\n}'), '{\n  "a": 1\n}');
});
