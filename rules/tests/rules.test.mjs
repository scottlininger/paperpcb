/**
 * @fileoverview The database rules, tried as real signed-in clients against
 * the emulators (research/studio/SECURITY.md "Rules").
 */
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { get, ref, remove, serverTimestamp, set, update } from 'firebase/database';
import { closeClients, newClient, signedInClient } from './helpers.mjs';

after(() => closeClients());

/** Whether a read or write was refused by the rules. */
async function refused(promise) {
  try {
    await promise;
    return false;
  } catch (e) {
    return /permission.denied/i.test(String(e.code || e.message));
  }
}

const account = (client, uid = client.uid) => ref(client.database, 'accounts/' + uid);
const record = (client, extra = {}) => ({ name: 'Pat', email: client.email, createdAt: serverTimestamp(), ...extra });

test('a person writes and reads their own account', async () => {
  const pat = await signedInClient('own');
  await set(account(pat), record(pat));
  const saved = (await get(account(pat))).val();
  assert.equal(saved.name, 'Pat');
  assert.equal(saved.email, pat.email);
  assert.equal(typeof saved.createdAt, 'number');
});

test("nobody reads or writes another person's account", async () => {
  const pat = await signedInClient('pat');
  const sam = await signedInClient('sam');
  await set(account(pat), record(pat));
  assert.ok(await refused(get(account(sam, pat.uid))), 'read');
  assert.ok(await refused(update(account(sam, pat.uid), { name: 'Sam was here' })), 'write');
  assert.ok(await refused(remove(account(sam, pat.uid))), 'delete');
  assert.ok(await refused(get(ref(sam.database, 'accounts'))), 'the whole list');
});

test('signed out, nothing is readable or writable', async () => {
  const pat = await signedInClient('seen');
  await set(account(pat), record(pat));
  const nobody = newClient();
  assert.ok(await refused(get(ref(nobody.database, 'accounts/' + pat.uid))), 'read');
  assert.ok(await refused(set(ref(nobody.database, 'accounts/' + pat.uid), { name: 'x', email: 'x@example.com', createdAt: serverTimestamp() })), 'write');
  assert.ok(await refused(get(ref(nobody.database, '/'))), 'the root');
});

test('an account needs its three fields, and takes no others', async () => {
  const pat = await signedInClient('fields');
  assert.ok(await refused(set(account(pat), { name: 'Pat', email: pat.email })), 'no createdAt');
  assert.ok(await refused(set(account(pat), { name: 'Pat', createdAt: serverTimestamp() })), 'no email');
  assert.ok(await refused(set(account(pat), record(pat, { admin: true }))), 'an extra field');
  assert.ok(await refused(set(account(pat), record(pat, { name: 7 }))), 'a name that is not text');
  assert.ok(await refused(set(account(pat), record(pat, { name: 'x'.repeat(101) }))), 'a name too long');
  await set(account(pat), record(pat, { name: '' }));
  assert.equal((await get(account(pat))).val().name, '', 'an empty name is fine');
});

test("the email must be the one the person signed in with", async () => {
  const pat = await signedInClient('email');
  assert.ok(await refused(set(account(pat), record(pat, { email: 'someone.else@example.com' }))));
});

test('createdAt is the server\'s time, set once', async () => {
  const pat = await signedInClient('created');
  assert.ok(await refused(set(account(pat), record(pat, { createdAt: 1 }))), 'a time of their choosing');
  await set(account(pat), record(pat));
  const first = (await get(account(pat))).val().createdAt;

  assert.ok(await refused(update(account(pat), { createdAt: serverTimestamp() })), 'a second server time');
  assert.ok(await refused(update(account(pat), { createdAt: first + 1 })), 'a different time');
  await update(account(pat), { name: 'Pat Example', email: pat.email });
  const saved = (await get(account(pat))).val();
  assert.equal(saved.createdAt, first, 'unchanged by a later sign-in');
  assert.equal(saved.name, 'Pat Example');
});

test('a person can delete their own account record', async () => {
  const pat = await signedInClient('gone');
  await set(account(pat), record(pat));
  await remove(account(pat));
  assert.equal((await get(account(pat))).exists(), false);
});

test('nothing outside the branches with rules is writable', async () => {
  const pat = await signedInClient('outside');
  assert.ok(await refused(set(ref(pat.database, 'shared/' + pat.uid), { name: 'x' })), 'a branch nobody has written rules for');
  assert.ok(await refused(set(ref(pat.database, 'anything'), true)), 'the root');
});
