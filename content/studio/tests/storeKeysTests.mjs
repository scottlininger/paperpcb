// storeKeys.mjs and boarddiff.mjs: ids, paths and what changed, with no
// Firebase and no DOM (research/studio/DATA.md).

import { boardIdFromPath, isHash, isId, newId, splitPath } from '../mjs/storeKeys.mjs';
import { diffRecords } from '../mjs/boarddiff.mjs';

QUnit.module('storeKeys');

QUnit.test('an id is fourteen characters the database accepts as a key', assert => {
  const id = newId();
  assert.true(isId(id), id);
  assert.strictEqual(id.length, 14);
  assert.false(isId('short'));
  assert.false(isId('ABCDEFGHIJKLMN'), 'capitals are not ours');
  assert.false(isId('abc/efghijklmn'));
  assert.false(isId(null));
});

QUnit.test('ids sort in the order they were made, even in one millisecond', assert => {
  const ids = [];
  for (let i = 0; i < 50; i++) ids.push(newId(1700000000000));
  assert.deepEqual([...ids].sort(), ids);
  assert.strictEqual(new Set(ids).size, 50, 'and none repeats');
  assert.true(newId(1700000000000 + 100000) > ids.at(-1), 'a later one sorts after');
});

QUnit.test('a hash is 64 hex characters', assert => {
  assert.true(isHash('a'.repeat(64)));
  assert.false(isHash('a'.repeat(63)));
  assert.false(isHash('g'.repeat(64)));
  assert.false(isHash('../' + 'a'.repeat(61)));
});

QUnit.test('a path cannot climb or hold what the database refuses', assert => {
  assert.deepEqual(splitPath('boards/u1/b1'), ['boards', 'u1', 'b1']);
  assert.deepEqual(splitPath('/boards//u1/'), ['boards', 'u1']);
  assert.throws(() => splitPath('boards/../accounts'));
  assert.throws(() => splitPath('boards/a.b'));
  assert.throws(() => splitPath('boards/a$b'));
  assert.throws(() => splitPath('boards/a[0]'));
});

QUnit.test('an address names a board only as /studio/{id}', assert => {
  const id = newId();
  assert.strictEqual(boardIdFromPath('/studio/' + id), id);
  assert.strictEqual(boardIdFromPath('/studio/'), null);
  assert.strictEqual(boardIdFromPath('/studio/tests'), null);
  assert.strictEqual(boardIdFromPath('/studio/tests/editor.html'), null);
  assert.strictEqual(boardIdFromPath('/studio/' + id + '/more'), null);
  assert.strictEqual(boardIdFromPath('/other/' + id), null);
});

QUnit.module('boarddiff');

QUnit.test('only what is new, different or gone is reported', assert => {
  const saved = new Map([['a', '1'], ['b', '2'], ['c', '3']]);
  const current = new Map([['a', '1'], ['b', 'two'], ['d', '4']]);
  const { changed, removed } = diffRecords(saved, current);
  assert.deepEqual([...changed], [['b', 'two'], ['d', '4']]);
  assert.deepEqual(removed, ['c']);
});

QUnit.test('nothing changed is nothing to write', assert => {
  const records = new Map([['a', '1']]);
  const { changed, removed } = diffRecords(records, new Map(records));
  assert.strictEqual(changed.size, 0);
  assert.deepEqual(removed, []);
});
