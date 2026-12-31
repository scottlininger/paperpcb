// BoardSaver.mjs in the real editor, with a FakeAuth and a MockStore: ids,
// the first Save, autosave of what changed, opening, signing out, files and
// missing images (research/studio/DATA.md "Saving").

import { getSite, getDocument, resetBoards } from './host.mjs';
import * as sim from './sim.mjs';
import { isId } from '../mjs/storeKeys.mjs';
import { hashOfRef } from '../mjs/imagerefs.mjs';
import { PIXEL } from './imageRefsTests.mjs';

let site, saver, store;

function addRect(left = 10, top = 10) {
  const rect = new site.Fabric.Rect({ left, top, width: 5, height: 5, fill: '#888888' });
  site.fabric.add(rect);
  return rect;
}

// An edit, as a tool would make it: the change, then its command.
function edit() {
  site.commandStack.push({ label: 'test edit', do() {}, undo() {} });
}

async function addImage() {
  const image = await site.Fabric.FabricImage.fromURL(PIXEL);
  site.fabric.add(image);
  return image;
}

const objectsOf = (boardId) => store.tree.boardObjects?.u1?.[boardId] || {};
const status = () => getDocument().getElementById('saveStatus').textContent;

QUnit.module('boardSaver', {
  async beforeEach() {
    site = await resetBoards();
    saver = site.boardSaver;
    store = site.store;
  },
  async afterEach() {
    await resetBoards();
  },
});

QUnit.test('every object on the canvas has an id of its own', assert => {
  const a = addRect(), b = addRect();
  assert.true(isId(a.data.oid));
  assert.true(isId(b.data.oid));
  assert.notStrictEqual(a.data.oid, b.data.oid);
  assert.true(a.data.oid < b.data.oid, 'and they sort in the order they were made');
});

QUnit.testWithAwait('an id survives a file, and a second copy of it is given a new one', async assert => {
  const rect = addRect();
  const oid = rect.data.oid;
  const doc = JSON.parse(JSON.stringify(site.serializeDocument()));
  doc.objects.push(JSON.parse(JSON.stringify(doc.objects[0])));
  await site.loadDocument(doc);
  const ids = site.fabric.getObjects().map(o => o.data.oid);
  assert.strictEqual(ids[0], oid, 'kept');
  assert.true(isId(ids[1]) && ids[1] !== oid, 'the repeat is renamed');
});

QUnit.testWithAwait('a pasted copy has a new id', async assert => {
  const rect = addRect();
  site.fabric.setActiveObject(rect);
  await site.clipboard.copySelection();
  await site.clipboard.paste();
  await sim.waitFor(() => site.fabric.getObjects().length === 2, { timeout: 2000 });
  const [first, second] = site.fabric.getObjects();
  assert.notStrictEqual(first.data.oid, second.data.oid);
});

QUnit.test('objects selected together are saved where they are on the board', assert => {
  const a = addRect(10, 20), b = addRect(40, 60);
  site.fabric.setActiveObject(new site.Fabric.ActiveSelection([a, b], { canvas: site.fabric }));
  const saved = site.serializeObjects();
  assert.deepEqual(saved.map(o => [Math.round(o.left), Math.round(o.top)]), [[10, 20], [40, 60]]);
  assert.notStrictEqual(Math.round(a.left), 10, 'though on the canvas they are relative to the selection');
});

QUnit.testWithAwait('a drawing is local until Save, whoever is signed in', async assert => {
  site.auth.become();
  addRect();
  edit();
  await saver.flush();
  assert.strictEqual(saver.boardId, null);
  assert.strictEqual(store.count('update'), 0, 'nothing is written');
  assert.strictEqual(status(), '');
});

QUnit.testWithAwait('Save makes a board of it', async assert => {
  site.auth.become();
  const rect = addRect();
  site.boardName = 'First light';
  await site.save();
  assert.true(isId(saver.boardId));
  assert.strictEqual(store.tree.boards.u1[saver.boardId].name, 'First light');
  assert.strictEqual(store.tree.boards.u1[saver.boardId].createdAt, 1000);
  const records = objectsOf(saver.boardId);
  assert.deepEqual(Object.keys(records), [rect.data.oid]);
  assert.strictEqual(JSON.parse(records[rect.data.oid]).type.toLowerCase(), 'rect');
  assert.strictEqual(status(), 'Saved');
  assert.true(store.blobs.has('thumbnails/u1/' + saver.boardId), 'with a thumbnail');
  assert.true(store.tree.boards.u1[saver.boardId].thumbnail > 0);
});

QUnit.testWithAwait('after that, a change is saved by itself, and only what changed is written', async assert => {
  site.auth.become();
  const a = addRect(10, 10), b = addRect(30, 30);
  await site.save();
  store.calls.length = 0;

  b.set({ left: 50 });
  edit();
  assert.strictEqual(status(), 'Unsaved changes');
  await saver.flush();
  const written = store.calls.find(c => c[0] === 'update')[1];
  const objectPaths = Object.keys(written).filter(path => path.startsWith('boardObjects/'));
  assert.deepEqual(objectPaths, [`boardObjects/u1/${saver.boardId}/${b.data.oid}`], 'one object');
  assert.strictEqual(JSON.parse(objectsOf(saver.boardId)[b.data.oid]).left, 50);
  assert.notOk(Object.keys(written).some(path => path.endsWith('/createdAt')), 'createdAt is not written again');
  assert.strictEqual(status(), 'Saved');
  assert.ok(a.data.oid in objectsOf(saver.boardId));
});

QUnit.testWithAwait('a deleted object\'s record is deleted, and undo brings it back', async assert => {
  site.auth.become();
  const a = addRect(), b = addRect(30, 30);
  await site.save();
  site.fabric.remove(b);
  edit();
  await saver.flush();
  assert.deepEqual(Object.keys(objectsOf(saver.boardId)), [a.data.oid]);
  site.fabric.add(b);
  edit();
  await saver.flush();
  assert.deepEqual(Object.keys(objectsOf(saver.boardId)).sort(), [a.data.oid, b.data.oid].sort(), 'under the same id');
});

QUnit.testWithAwait('an edit that changes nothing writes nothing', async assert => {
  site.auth.become();
  addRect();
  await site.save();
  store.calls.length = 0;
  edit();
  await saver.flush();
  assert.strictEqual(store.count('update'), 0);
  assert.strictEqual(status(), 'Saved');
});

QUnit.testWithAwait('a new name is saved', async assert => {
  site.auth.become();
  addRect();
  await site.save();
  const input = getDocument().getElementById('boardName');
  input.value = '  Renamed  ';
  input.dispatchEvent(new Event('change'));
  await saver.flush();
  assert.strictEqual(store.tree.boards.u1[saver.boardId].name, 'Renamed');
  assert.strictEqual(input.value, 'Renamed');
});

QUnit.testWithAwait('signed out, Save opens sign-in, and saves once signed in', async assert => {
  addRect();
  await site.save();
  assert.strictEqual(saver.boardId, null);
  assert.true(saver.wantsSave);
  await sim.waitFor(() => getDocument().querySelector('.pcb-sign-in-dialog').open, { timeout: 2000 });

  site.auth.become();
  await sim.waitFor(() => saver.status === 'saved', { timeout: 2000 });
  assert.true(isId(saver.boardId));
  assert.strictEqual(Object.keys(objectsOf(saver.boardId)).length, 1);
});

QUnit.testWithAwait('signing in does nothing to a local drawing', async assert => {
  addRect();
  site.auth.become();
  await sim.ticks(3);
  assert.strictEqual(saver.boardId, null);
  assert.strictEqual(site.fabric.getObjects().length, 1);
  assert.strictEqual(store.count('update'), 0);
});

QUnit.testWithAwait('a saved board opens again as it was, with a clean history', async assert => {
  site.auth.become();
  const rect = addRect(12, 34);
  site.boardName = 'Reopen me';
  await site.save();
  const boardId = saver.boardId;
  await site.newBoard();
  assert.strictEqual(site.fabric.getObjects().length, 0);
  assert.strictEqual(saver.boardId, null);
  assert.strictEqual(site.boardName, 'Untitled-PCB');

  store.calls.length = 0;
  assert.true(await saver.open(boardId));
  const [opened] = site.fabric.getObjects();
  assert.strictEqual(opened.data.oid, rect.data.oid);
  assert.strictEqual(Math.round(opened.left), 12);
  assert.strictEqual(site.boardName, 'Reopen me');
  assert.strictEqual(saver.boardId, boardId);
  assert.false(site.commandStack.canUndo());
  assert.strictEqual(store.count('update'), 0, 'opening writes nothing');
  assert.strictEqual(status(), 'Saved');

  edit();
  await saver.flush();
  assert.strictEqual(store.count('update'), 0, 'and neither does an edit that changes nothing');
});

QUnit.testWithAwait('opening another board saves the open one first', async assert => {
  site.auth.become();
  addRect();
  await site.save();
  const first = saver.boardId;
  await site.newBoard();
  const lone = addRect(70, 70);
  await site.save();
  const second = saver.boardId;

  lone.set({ left: 90 });
  edit();
  await saver.open(first);
  assert.strictEqual(saver.boardId, first);
  assert.strictEqual(JSON.parse(objectsOf(second)[lone.data.oid]).left, 90, 'the change was not lost');
  assert.strictEqual(Object.keys(objectsOf(first)).length, 1, 'and did not land in the other board');
});

QUnit.testWithAwait('a board saved by another version is not opened', async assert => {
  site.auth.become();
  addRect();
  await site.save();
  const boardId = saver.boardId;
  await site.newBoard();
  store.tree.boards.u1[boardId].version = 2;
  addRect(50, 50);
  assert.false(await saver.open(boardId));
  assert.strictEqual(saver.boardId, null);
  assert.strictEqual(site.fabric.getObjects().length, 1, 'the canvas is left alone');
});

QUnit.testWithAwait('a board that is not there is said, and the canvas is left alone', async assert => {
  site.auth.become();
  addRect();
  assert.false(await saver.open('000000000zzzzz'));
  assert.strictEqual(site.fabric.getObjects().length, 1);
  assert.strictEqual(saver.boardId, null);
});

QUnit.testWithAwait('signing out saves the open board, then clears the canvas', async assert => {
  site.auth.become();
  const rect = addRect();
  await site.save();
  const boardId = saver.boardId;
  rect.set({ left: 77 });
  edit();

  const menu = getDocument().querySelector('#accountMenu sl-menu');
  menu.dispatchEvent(new CustomEvent('sl-select', { detail: { item: getDocument().getElementById('btnSignOut') } }));
  await sim.waitFor(() => !site.auth.isSignedIn(), { timeout: 2000 });

  assert.strictEqual(JSON.parse(objectsOf(boardId)[rect.data.oid]).left, 77, 'saved');
  assert.strictEqual(site.fabric.getObjects().length, 0, 'cleared');
  assert.strictEqual(saver.boardId, null);
  assert.strictEqual(status(), '');
});

QUnit.testWithAwait('signing out leaves a drawing that was never saved', async assert => {
  site.auth.become();
  addRect();
  const menu = getDocument().querySelector('#accountMenu sl-menu');
  menu.dispatchEvent(new CustomEvent('sl-select', { detail: { item: getDocument().getElementById('btnSignOut') } }));
  await sim.waitFor(() => !site.auth.isSignedIn(), { timeout: 2000 });
  assert.strictEqual(site.fabric.getObjects().length, 1);
});

QUnit.testWithAwait('if the board cannot be saved, signing out does not go ahead', async assert => {
  site.auth.become();
  const rect = addRect();
  await site.save();
  rect.set({ left: 77 });
  edit();
  store.failNext('update');
  const menu = getDocument().querySelector('#accountMenu sl-menu');
  menu.dispatchEvent(new CustomEvent('sl-select', { detail: { item: getDocument().getElementById('btnSignOut') } }));
  await sim.waitFor(() => saver.status === 'error', { timeout: 2000 });
  await sim.ticks(3);
  assert.true(site.auth.isSignedIn());
  assert.strictEqual(site.fabric.getObjects().length, 1, 'the board is still there');
  assert.strictEqual(status(), 'Not saved');

  edit();
  await saver.flush();
  assert.strictEqual(status(), 'Saved', 'and the next save gets through');
});

QUnit.testWithAwait('signed out from elsewhere, the open board is cleared', async assert => {
  site.auth.become();
  addRect();
  await site.save();
  site.auth.becomeNobody();
  await sim.waitFor(() => saver.boardId === null, { timeout: 2000 });
  assert.strictEqual(site.fabric.getObjects().length, 0);
});

QUnit.testWithAwait('a file opens as a local drawing, and never overwrites the open board', async assert => {
  site.auth.become();
  const rect = addRect();
  await site.save();
  const boardId = saver.boardId;
  const file = { format: 'paperpcb', version: 1, unit: 'mm', objects: [
    { type: 'Rect', left: 1, top: 1, width: 2, height: 2, fill: '#ffffff' },
    { type: 'Rect', left: 5, top: 5, width: 2, height: 2, fill: '#ffffff' },
  ] };
  await saver.openFile(file);
  assert.strictEqual(site.fabric.getObjects().length, 2);
  assert.strictEqual(saver.boardId, null, 'local');
  edit();
  await saver.flush();
  assert.deepEqual(Object.keys(objectsOf(boardId)), [rect.data.oid], 'the saved board is as it was');
  assert.true(site.fabric.getObjects().every(o => isId(o.data.oid)), 'objects with no id get one');
});

QUnit.testWithAwait('a refused file leaves the open board open', async assert => {
  site.auth.become();
  addRect();
  await site.save();
  const boardId = saver.boardId;
  await assert.rejects(saver.openFile({ format: 'paperpcb', version: 1, objects: [{ type: 'path' }] }));
  assert.strictEqual(saver.boardId, boardId);
  assert.strictEqual(site.fabric.getObjects().length, 1);
});

QUnit.testWithAwait('an image is stored once by its hash, and the record only names it', async assert => {
  site.auth.become();
  const image = await addImage();
  await addImage();
  await site.save();
  const record = JSON.parse(objectsOf(saver.boardId)[image.data.oid]);
  const hash = hashOfRef(record.src);
  assert.ok(hash, 'the record holds a reference');
  assert.notOk(JSON.stringify(objectsOf(saver.boardId)).includes('base64'), 'and no image bytes');
  assert.deepEqual([...store.blobs.keys()].filter(k => k.startsWith('images/')), ['images/u1/' + hash], 'two copies, one upload');
  assert.true(site.serializeDocument().objects[0].src.startsWith('data:image/png'), 'a file still embeds it');
});

QUnit.testWithAwait('a board with an image opens with the image embedded again', async assert => {
  site.auth.become();
  await addImage();
  await site.save();
  const boardId = saver.boardId;
  await site.newBoard();
  saver.images.hashes.clear();
  saver.images.kept.clear();
  await saver.open(boardId);
  const [opened] = site.fabric.getObjects();
  assert.true(opened.getSrc().startsWith('data:image/png'));
  assert.strictEqual(saver.images.missing.size, 0);
});

QUnit.testWithAwait('a missing image does not stop the board opening, and its reference is kept', async assert => {
  site.auth.become();
  const image = await addImage();
  const rect = addRect(40, 40);
  await site.save();
  const boardId = saver.boardId;
  const hash = hashOfRef(JSON.parse(objectsOf(boardId)[image.data.oid]).src);
  await site.newBoard();
  store.blobs.delete('images/u1/' + hash);
  saver.images.hashes.clear();
  saver.images.kept.clear();

  assert.true(await saver.open(boardId));
  assert.strictEqual(site.fabric.getObjects().length, 2, 'both objects are there');
  const placeholder = site.fabric.getObjects().find(o => o.data.oid === image.data.oid);
  assert.true(placeholder.getSrc().startsWith('data:image/png'), 'with a placeholder for the image');
  assert.strictEqual(saver.images.missing.size, 1);

  placeholder.set({ left: 60 });
  site.fabric.getObjects().find(o => o.data.oid === rect.data.oid).set({ left: 80 });
  edit();
  await saver.flush();
  const record = JSON.parse(objectsOf(boardId)[image.data.oid]);
  assert.strictEqual(record.left, 60, 'the move was saved');
  assert.strictEqual(hashOfRef(record.src), hash, 'under the image\'s own hash');
  assert.false(store.blobs.has('images/u1/' + hash), 'and the placeholder was not uploaded in its place');
});

QUnit.testWithAwait('a failed save is said, and the board stays to be saved', async assert => {
  site.auth.become();
  const rect = addRect();
  await site.save();
  rect.set({ left: 33 });
  edit();
  store.failNext('update');
  await saver.flush();
  assert.strictEqual(status(), 'Not saved');
  assert.true(saver.dirty);
  await site.save();
  assert.strictEqual(JSON.parse(objectsOf(saver.boardId)[rect.data.oid]).left, 33);
  assert.strictEqual(status(), 'Saved');
});

QUnit.testWithAwait('deleting the open board leaves an empty local drawing', async assert => {
  site.auth.become();
  addRect();
  await site.save();
  const boardId = saver.boardId;
  await saver.remove(boardId);
  assert.strictEqual(saver.boardId, null);
  assert.strictEqual(site.fabric.getObjects().length, 0);
  assert.strictEqual(store.tree.boards, undefined);
  assert.strictEqual(store.tree.boardObjects, undefined);
});
