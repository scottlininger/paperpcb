/**
 * @fileoverview The rules for saved boards, in the database and in Storage,
 * tried as real signed-in clients against the emulators
 * (research/studio/SECURITY.md "Rules").
 */
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { get, ref, remove, serverTimestamp, set, update } from 'firebase/database';
import { deleteObject, getBytes, ref as storageRef, uploadBytes } from 'firebase/storage';
import { closeClients, newClient, signedInClient } from './helpers.mjs';

after(() => closeClients());

const BOARD = '0abcdefgh12345';
const OBJECT = '0abcdefgh00001';
const HASH = 'a'.repeat(64);
const PNG = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);

/** Whether a read or write was refused by the rules. */
async function refused(promise) {
  try {
    await promise;
    return false;
  } catch (e) {
    return /permission.denied|unauthorized/i.test(String(e.code || e.message));
  }
}

const root = (client) => ref(client.database);
const board = (client, uid = client.uid, id = BOARD) => ref(client.database, `boards/${uid}/${id}`);
const objects = (client, uid = client.uid, id = BOARD) => ref(client.database, `boardObjects/${uid}/${id}`);
const entry = (extra = {}) => ({ name: 'A board', createdAt: serverTimestamp(), updatedAt: serverTimestamp(), version: 1, ...extra });

/** A first save, as the editor makes it: the entry and the objects at once. */
function firstSave(client, records = { [OBJECT]: '{"type":"Rect"}' }) {
  const changes = {};
  for (const [key, value] of Object.entries(entry())) changes[`boards/${client.uid}/${BOARD}/${key}`] = value;
  for (const [id, record] of Object.entries(records)) changes[`boardObjects/${client.uid}/${BOARD}/${id}`] = record;
  return update(root(client), changes);
}

test('a person saves a board and reads it back', async () => {
  const pat = await signedInClient('save');
  await firstSave(pat);
  const saved = (await get(board(pat))).val();
  assert.equal(saved.name, 'A board');
  assert.equal(saved.createdAt, saved.updatedAt);
  assert.deepEqual((await get(objects(pat))).val(), { [OBJECT]: '{"type":"Rect"}' });
  assert.deepEqual(Object.keys((await get(ref(pat.database, 'boards/' + pat.uid))).val()), [BOARD], 'and lists their boards');
});

test('a later save changes objects and the time, and keeps createdAt', async () => {
  const pat = await signedInClient('later');
  await firstSave(pat);
  const first = (await get(board(pat))).val();
  await update(root(pat), {
    [`boards/${pat.uid}/${BOARD}/name`]: 'Renamed',
    [`boards/${pat.uid}/${BOARD}/updatedAt`]: serverTimestamp(),
    [`boards/${pat.uid}/${BOARD}/thumbnail`]: serverTimestamp(),
    [`boardObjects/${pat.uid}/${BOARD}/${OBJECT}`]: null,
    [`boardObjects/${pat.uid}/${BOARD}/0abcdefgh00002`]: '{"type":"Circle"}',
  });
  const saved = (await get(board(pat))).val();
  assert.equal(saved.name, 'Renamed');
  assert.equal(saved.createdAt, first.createdAt);
  assert.ok(saved.updatedAt >= first.updatedAt);
  assert.deepEqual((await get(objects(pat))).val(), { '0abcdefgh00002': '{"type":"Circle"}' });

  await update(board(pat), { name: 'Renamed again' });
  assert.equal((await get(board(pat))).val().name, 'Renamed again', 'a rename alone');
  assert.ok(await refused(update(board(pat), { createdAt: serverTimestamp() })), 'createdAt is set once');
  assert.ok(await refused(update(board(pat), { updatedAt: 5 })), 'updatedAt is the server\'s time');
});

test("nobody reads or writes another person's boards", async () => {
  const pat = await signedInClient('mine');
  const sam = await signedInClient('other');
  await firstSave(pat);
  assert.ok(await refused(get(board(sam, pat.uid))), 'read an entry');
  assert.ok(await refused(get(ref(sam.database, 'boards/' + pat.uid))), 'read the list');
  assert.ok(await refused(get(objects(sam, pat.uid))), 'read the objects');
  assert.ok(await refused(update(board(sam, pat.uid), { name: 'Sam was here' })), 'rename');
  assert.ok(await refused(set(ref(sam.database, `boardObjects/${pat.uid}/${BOARD}/${OBJECT}`), '{}')), 'write an object');
  assert.ok(await refused(remove(board(sam, pat.uid))), 'delete');
  const nobody = newClient();
  assert.ok(await refused(get(ref(nobody.database, 'boards/' + pat.uid))), 'signed out');
  assert.ok(await refused(get(ref(nobody.database, 'boards'))), 'everyone\'s');
});

test('an entry needs its fields, each of the right kind, and takes no others', async () => {
  const pat = await signedInClient('fields');
  assert.ok(await refused(set(board(pat), { name: 'x', createdAt: serverTimestamp(), updatedAt: serverTimestamp() })), 'no version');
  assert.ok(await refused(set(board(pat), entry({ name: '' }))), 'an empty name');
  assert.ok(await refused(set(board(pat), entry({ name: 'x'.repeat(101) }))), 'a long name');
  assert.ok(await refused(set(board(pat), entry({ name: 7 }))), 'a name that is not text');
  assert.ok(await refused(set(board(pat), entry({ createdAt: 1 }))), 'a time of their choosing');
  assert.ok(await refused(set(board(pat), entry({ thumbnail: 'https://example.com/x.png' }))), 'a thumbnail that is an address');
  assert.ok(await refused(set(board(pat), entry({ owner: 'someone' }))), 'an extra field');
  assert.ok(await refused(set(board(pat, pat.uid, 'Not-An-Id'), entry())), 'an id that is not one');
  await set(board(pat), entry());
});

test('an object is a string, under an id, in a board that exists', async () => {
  const pat = await signedInClient('objects');
  const at = (id, boardId = BOARD) => ref(pat.database, `boardObjects/${pat.uid}/${boardId}/${id}`);
  assert.ok(await refused(set(at(OBJECT), '{}')), 'no such board yet');
  await set(board(pat), entry());
  await set(at(OBJECT), '{}');
  assert.ok(await refused(set(at('0abcdefgh00003'), { type: 'Rect' })), 'not a string');
  assert.ok(await refused(set(at('0abcdefgh00003'), 7)), 'a number');
  assert.ok(await refused(set(at('Not-An-Id'), '{}')), 'an id that is not one');
  assert.ok(await refused(set(at('0abcdefgh00003'), 'x'.repeat(1000001))), 'too long');
  await set(at('0abcdefgh00003'), 'x'.repeat(1000000));
  assert.ok(await refused(set(at(OBJECT, '0abcdefgh99999'), '{}')), 'under a board that is not in the list');
});

test('a board is deleted whole', async () => {
  const pat = await signedInClient('delete');
  await firstSave(pat);
  await update(root(pat), { [`boards/${pat.uid}/${BOARD}`]: null, [`boardObjects/${pat.uid}/${BOARD}`]: null });
  assert.equal((await get(board(pat))).exists(), false);
  assert.equal((await get(objects(pat))).exists(), false);
});

test('a person stores and reads their own images, and nobody else\'s', async () => {
  const pat = await signedInClient('images');
  const sam = await signedInClient('snoop');
  const mine = storageRef(pat.storage, `images/${pat.uid}/${HASH}`);
  await uploadBytes(mine, PNG, { contentType: 'image/png' });
  assert.deepEqual(new Uint8Array(await getBytes(mine)), PNG);

  const theirs = storageRef(sam.storage, `images/${pat.uid}/${HASH}`);
  assert.ok(await refused(getBytes(theirs)), 'read');
  assert.ok(await refused(uploadBytes(theirs, PNG, { contentType: 'image/png' })), 'overwrite');
  assert.ok(await refused(deleteObject(theirs)), 'delete');
  const nobody = newClient();
  assert.ok(await refused(getBytes(storageRef(nobody.storage, `images/${pat.uid}/${HASH}`))), 'signed out');

  await deleteObject(mine);
});

test('an image is an image, named by a hash, and not too big', async () => {
  const pat = await signedInClient('kinds');
  const at = (name) => storageRef(pat.storage, `images/${pat.uid}/${name}`);
  assert.ok(await refused(uploadBytes(at(HASH), PNG, { contentType: 'text/html' })), 'a page');
  assert.ok(await refused(uploadBytes(at(HASH), PNG, { contentType: 'application/javascript' })), 'a script');
  assert.ok(await refused(uploadBytes(at('picture.png'), PNG, { contentType: 'image/png' })), 'a name that is not a hash');
  assert.ok(await refused(uploadBytes(at(HASH), new Uint8Array(10 * 1024 * 1024 + 1), { contentType: 'image/png' })), 'over 10 MB');
  assert.ok(await refused(uploadBytes(storageRef(pat.storage, `elsewhere/${pat.uid}/${HASH}`), PNG, { contentType: 'image/png' })), 'outside images');
  await uploadBytes(at(HASH), PNG, { contentType: 'image/webp' });
});

test('a thumbnail is a small image under a board\'s id', async () => {
  const pat = await signedInClient('thumbs');
  const sam = await signedInClient('peek');
  const mine = storageRef(pat.storage, `thumbnails/${pat.uid}/${BOARD}`);
  await uploadBytes(mine, PNG, { contentType: 'image/png' });
  assert.deepEqual(new Uint8Array(await getBytes(mine)), PNG);
  assert.ok(await refused(getBytes(storageRef(sam.storage, `thumbnails/${pat.uid}/${BOARD}`))), 'someone else reading');
  assert.ok(await refused(uploadBytes(storageRef(pat.storage, `thumbnails/${pat.uid}/Not-An-Id`), PNG, { contentType: 'image/png' })), 'a name that is not an id');
  assert.ok(await refused(uploadBytes(mine, new Uint8Array(1024 * 1024 + 1), { contentType: 'image/png' })), 'over 1 MB');
  await deleteObject(mine);
});
