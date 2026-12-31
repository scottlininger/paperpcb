// Boards.mjs and ImageStore.mjs over a MockStore: what is written where
// (research/studio/DATA.md "The tree").

import Boards, { cleanBoardName } from '../mjs/Boards.mjs';
import ImageStore from '../mjs/ImageStore.mjs';
import { newId } from '../mjs/storeKeys.mjs';
import MockStore from './mocks/MockStore.mjs';
import { PIXEL } from './imageRefsTests.mjs';

function make() {
  const store = new MockStore();
  return { store, boards: new Boards({ store }) };
}

QUnit.module('boards');

QUnit.test('a name is trimmed, cut to length and never empty', assert => {
  assert.strictEqual(cleanBoardName('  My board  '), 'My board');
  assert.strictEqual(cleanBoardName(''), 'Untitled-PCB');
  assert.strictEqual(cleanBoardName(null), 'Untitled-PCB');
  assert.strictEqual(cleanBoardName('x'.repeat(150)).length, 100);
});

QUnit.testWithAwait('a first save writes the entry and the objects in one write', async assert => {
  const { store, boards } = make();
  const id = newId();
  const a = newId(), b = newId();
  await boards.save('u1', id, { name: 'One', changed: new Map([[a, '{"a":1}'], [b, '{"b":2}']]), removed: [], isNew: true });
  assert.strictEqual(store.count('update'), 1);
  assert.deepEqual(store.tree.boards.u1[id], { name: 'One', createdAt: 1000, updatedAt: 1000, version: 1 });
  assert.deepEqual(store.tree.boardObjects.u1[id], { [a]: '{"a":1}', [b]: '{"b":2}' });
});

QUnit.testWithAwait('a later save writes what changed, deletes what went, and keeps createdAt', async assert => {
  const { store, boards } = make();
  const id = newId();
  const a = newId(), b = newId(), c = newId();
  await boards.save('u1', id, { name: 'One', changed: new Map([[a, 'A'], [b, 'B']]), removed: [], isNew: true });
  store.time = 2000;
  await boards.save('u1', id, { name: 'One', changed: new Map([[c, 'C']]), removed: [a], isNew: false, thumbnail: true });
  assert.deepEqual(store.tree.boards.u1[id], { name: 'One', createdAt: 1000, updatedAt: 2000, thumbnail: 2000, version: 1 });
  assert.deepEqual(store.tree.boardObjects.u1[id], { [b]: 'B', [c]: 'C' });
});

QUnit.testWithAwait('a board loads with its records in id order', async assert => {
  const { store, boards } = make();
  const id = newId();
  const first = newId(), second = newId(), third = newId();
  await boards.save('u1', id, { name: 'One', changed: new Map([[third, '3'], [first, '1'], [second, '2']]), removed: [], isNew: true });
  store.tree.boardObjects.u1[id]['not-an-id'] = 'x';
  const loaded = await boards.load('u1', id);
  assert.strictEqual(loaded.name, 'One');
  assert.deepEqual([...loaded.records], [[first, '1'], [second, '2'], [third, '3']]);
  assert.strictEqual(await boards.load('u1', newId()), null, 'no such board');
  assert.strictEqual(await boards.load('u2', id), null, 'not under someone else');
});

QUnit.testWithAwait('the list is one person\'s boards, the last saved first, without their objects', async assert => {
  const { store, boards } = make();
  const old = newId(), recent = newId(), theirs = newId();
  await boards.save('u1', old, { name: 'Old', changed: new Map([[newId(), 'x']]), removed: [], isNew: true });
  store.time = 5000;
  await boards.save('u1', recent, { name: 'Recent', changed: new Map(), removed: [], isNew: true });
  await boards.save('u2', theirs, { name: 'Theirs', changed: new Map(), removed: [], isNew: true });
  store.calls.length = 0;
  const list = await boards.list('u1');
  assert.deepEqual(list.map(b => b.name), ['Recent', 'Old']);
  assert.deepEqual(store.calls, [['get', 'boards/u1']], 'only the list is read');
  assert.deepEqual(await boards.list('nobody'), []);
});

QUnit.testWithAwait('renaming writes the name alone; deleting takes the entry, the objects and the thumbnail', async assert => {
  const { store, boards } = make();
  const id = newId();
  await boards.save('u1', id, { name: 'One', changed: new Map([[newId(), 'x']]), removed: [], isNew: true });
  await boards.putThumbnail('u1', id, new Blob(['p'], { type: 'image/png' }));
  await boards.rename('u1', id, '  Two ');
  assert.strictEqual(store.tree.boards.u1[id].name, 'Two');
  assert.strictEqual(store.tree.boards.u1[id].updatedAt, 1000, 'not its time');

  await boards.remove('u1', id);
  assert.strictEqual(store.tree.boards, undefined);
  assert.strictEqual(store.tree.boardObjects, undefined);
  assert.strictEqual(store.blobs.size, 0);
});

QUnit.module('imageStore');

QUnit.testWithAwait('an image is uploaded once, under the hash of its bytes', async assert => {
  const store = new MockStore();
  const images = new ImageStore({ store, placeholder: () => 'data:image/png;base64,AAAA' });
  const hash = await images.put('u1', PIXEL);
  assert.true(/^[0-9a-f]{64}$/.test(hash));
  assert.true(store.blobs.has('images/u1/' + hash));
  assert.strictEqual(store.blobs.get('images/u1/' + hash).type, 'image/png');
  assert.strictEqual(await images.put('u1', PIXEL), hash);
  assert.strictEqual(store.count('putBlob'), 1, 'not twice');
  await images.put('u2', PIXEL);
  assert.strictEqual(store.count('putBlob'), 2, 'but once for each person');
});

QUnit.testWithAwait('an image comes back as the same bytes, and is not uploaded again', async assert => {
  const store = new MockStore();
  const hash = await new ImageStore({ store, placeholder: () => '' }).put('u1', PIXEL);
  const images = new ImageStore({ store, placeholder: () => '' });
  const dataUrl = await images.get('u1', hash, {});
  assert.strictEqual(await images.hashOf(dataUrl), hash);
  await images.put('u1', dataUrl);
  assert.strictEqual(store.count('putBlob'), 1);
});

QUnit.testWithAwait('a missing image gets a placeholder that keeps its hash and is never uploaded', async assert => {
  const store = new MockStore();
  const placeholder = 'data:image/png;base64,UExBQ0VIT0xERVI=';
  const images = new ImageStore({ store, placeholder: (hash, holder) => { assert.strictEqual(holder.width, 40); return placeholder; } });
  const hash = 'c'.repeat(64);
  assert.strictEqual(await images.get('u1', hash, { width: 40 }), placeholder);
  assert.strictEqual(await images.put('u1', placeholder), hash, 'saved under the missing image\'s hash');
  assert.strictEqual(store.count('putBlob'), 0);
});

QUnit.testWithAwait('a failure to read is not a missing image', async assert => {
  const store = new MockStore();
  const images = new ImageStore({ store, placeholder: () => 'data:image/png;base64,AAAA' });
  store.failNext('getBlob');
  await assert.rejects(images.get('u1', 'c'.repeat(64), {}));
  assert.strictEqual(images.missing.size, 0);
});
