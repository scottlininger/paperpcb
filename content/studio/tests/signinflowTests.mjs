// signinflow.mjs: what the sign-in panel shows next, with no DOM
// (research/studio/SECURITY.md "Accounts").

import { STATES, afterError, formProblem, messageFor } from '../mjs/signinflow.mjs';

QUnit.module('signinflow');

QUnit.test('closing Google\'s window says nothing', assert => {
  assert.strictEqual(messageFor('auth/popup-closed-by-user'), null);
  assert.strictEqual(messageFor('auth/cancelled-popup-request'), null);
  assert.strictEqual(messageFor('auth/user-cancelled'), null);
});

QUnit.test('a wrong password and an unknown email read the same', assert => {
  assert.strictEqual(messageFor('auth/wrong-password'), messageFor('auth/user-not-found'));
  assert.strictEqual(messageFor('auth/invalid-credential'), messageFor('auth/user-not-found'));
});

QUnit.test('an unknown code still gets a message, with the code in it', assert => {
  assert.true(messageFor('auth/something-new').includes('auth/something-new'));
  assert.true(messageFor(undefined).includes('unknown'));
});

QUnit.test('two refusals move the panel; the rest stay put with a message', assert => {
  assert.deepEqual(afterError('signIn', 'auth/account-exists-with-different-credential'),
    { state: 'linkPassword', message: null });
  assert.deepEqual(afterError('signUp', 'auth/email-already-in-use'),
    { state: 'existingAccount', message: null });
  const stay = afterError('signUp', 'auth/weak-password');
  assert.strictEqual(stay.state, 'signUp');
  assert.true(stay.message.includes('6 characters'));
  for (const state of STATES) assert.true(STATES.includes(afterError(state, 'auth/too-many-requests').state), state);
});

QUnit.test('a blank field is caught before Firebase is asked', assert => {
  assert.strictEqual(formProblem('signUp', { name: ' ', email: 'a@b.co', password: 'secret' }), 'auth/missing-name');
  assert.strictEqual(formProblem('signIn', { email: '', password: 'secret' }), 'auth/missing-email');
  assert.strictEqual(formProblem('signIn', { email: 'a@b.co', password: '' }), 'auth/missing-password');
  assert.strictEqual(formProblem('reset', { email: 'a@b.co' }), null, 'a reset needs no password');
  assert.strictEqual(formProblem('linkPassword', { password: 'x' }), null, 'linking needs no email');
  assert.strictEqual(formProblem('signIn', { email: 'a@b.co', password: ' ' }), null, 'a password of spaces is a password');
  assert.strictEqual(formProblem('signUp', { name: 'Pat', email: 'a@b.co', password: 'secret' }), null);
});
