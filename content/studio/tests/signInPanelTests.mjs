// SignInPanel.mjs with a FakeAuth: every state it draws and every Auth call
// it makes (research/studio/SECURITY.md "Accounts"). The panel is drawn in
// this page's fixture, not in the editor.

import SignInPanel from '../mjs/SignInPanel.mjs';
import FakeAuth from './mocks/FakeAuth.mjs';

const settle = () => new Promise(r => setTimeout(r, 0));

function makePanel(google = {}) {
  const element = document.createElement('div');
  document.getElementById('qunit-fixture').appendChild(element);
  const auth = new FakeAuth();
  const calls = [];
  let onToken = null;
  const panel = new SignInPanel({
    element, auth,
    makeGoogle: (fn) => {
      onToken = fn;
      return {
        load: () => { calls.push('load'); return google.fails ? Promise.reject(new Error('blocked')) : Promise.resolve(); },
        prompt: () => calls.push('prompt'),
        cancel: () => calls.push('cancel'),
      };
    },
  });
  return { element, auth, panel, calls, token: (t) => onToken(t) };
}

function type(element, name, value) {
  const input = element.querySelector(`input[name="${name}"]`);
  input.value = value;
  input.dispatchEvent(new Event('input'));
}

function submit(element) {
  element.querySelector('form').dispatchEvent(new Event('submit', { cancelable: true }));
}

function clickText(element, text) {
  const button = [...element.querySelectorAll('button')].find(b => b.textContent === text);
  if (!button) throw new Error('no button: ' + text);
  button.click();
}

const state = (element) => element.querySelector('.pcb-sign-in-panel').dataset.state;
const message = (element) => {
  const el = element.querySelector('.pcb-sign-in-message');
  return el.hidden ? null : el.textContent;
};

QUnit.module('signInPanel');

QUnit.testWithAwait('it starts at sign in, and asks for One Tap', async assert => {
  const { element, panel, calls } = makePanel();
  await panel.start();
  assert.strictEqual(state(element), 'signIn');
  assert.ok(element.querySelector('input[name="email"]'), 'an email field');
  assert.strictEqual(element.querySelector('input[name="password"]').autocomplete, 'current-password');
  assert.strictEqual(element.querySelector('input[name="name"]'), null, 'no name field');
  assert.deepEqual(calls, ['load', 'prompt']);
});

QUnit.testWithAwait('with Google\'s script blocked, the panel is still there', async assert => {
  const { element, panel, calls } = makePanel({ fails: true });
  await panel.start();
  assert.strictEqual(state(element), 'signIn');
  assert.deepEqual(calls, ['load'], 'no prompt');
});

QUnit.testWithAwait('signing in passes the email and password to Auth', async assert => {
  const { element, auth, panel } = makePanel();
  await panel.start();
  type(element, 'email', 'pat@example.com');
  type(element, 'password', 'secret1');
  submit(element);
  await settle();
  assert.deepEqual(auth.calls, [['signIn', 'pat@example.com', 'secret1']]);
  assert.true(auth.isSignedIn());
});

QUnit.testWithAwait('a blank field is said, and Auth is not asked', async assert => {
  const { element, auth, panel } = makePanel();
  await panel.start();
  type(element, 'email', 'pat@example.com');
  submit(element);
  await settle();
  assert.strictEqual(message(element), 'Enter your password.');
  assert.deepEqual(auth.calls, []);
  assert.strictEqual(element.querySelector('input[name="email"]').value, 'pat@example.com', 'the email is kept');
});

QUnit.testWithAwait('a wrong password stays on sign in with a message', async assert => {
  const { element, auth, panel } = makePanel();
  await panel.start();
  auth.failNext('signIn', 'auth/invalid-credential');
  type(element, 'email', 'pat@example.com');
  type(element, 'password', 'nope');
  submit(element);
  await settle();
  assert.strictEqual(state(element), 'signIn');
  assert.true(message(element).startsWith('That email and password do not match'));
  assert.false(element.querySelector('.pcb-sign-in-panel').classList.contains('is-busy'), 'no longer busy');
});

QUnit.testWithAwait('creating an account asks for a name', async assert => {
  const { element, auth, panel } = makePanel();
  await panel.start();
  clickText(element, 'Create an account');
  assert.strictEqual(state(element), 'signUp');
  assert.strictEqual(element.querySelector('input[name="password"]').autocomplete, 'new-password');
  type(element, 'name', 'Pat');
  type(element, 'email', 'pat@example.com');
  type(element, 'password', 'secret1');
  submit(element);
  await settle();
  assert.deepEqual(auth.calls, [['signUp', 'Pat', 'pat@example.com', 'secret1']]);
});

QUnit.testWithAwait('signing up with an email that has an account offers the ways in', async assert => {
  const { element, auth, panel } = makePanel();
  await panel.start();
  clickText(element, 'Create an account');
  auth.failNext('signUp', 'auth/email-already-in-use');
  type(element, 'name', 'Pat');
  type(element, 'email', 'pat@example.com');
  type(element, 'password', 'secret1');
  submit(element);
  await settle();
  assert.strictEqual(state(element), 'existingAccount');
  assert.true(element.querySelector('.pcb-sign-in-text').textContent.startsWith('pat@example.com already has an account'));
  clickText(element, 'Email me a link to set a password');
  await settle();
  assert.deepEqual(auth.calls.at(-1), ['resetPassword', 'pat@example.com']);
  assert.strictEqual(state(element), 'resetSent');
});

QUnit.testWithAwait('forgot password sends a link and says so', async assert => {
  const { element, auth, panel } = makePanel();
  await panel.start();
  clickText(element, 'Forgot password?');
  assert.strictEqual(state(element), 'reset');
  submit(element);
  await settle();
  assert.strictEqual(message(element), 'Enter your email address.');
  type(element, 'email', 'pat@example.com');
  submit(element);
  await settle();
  assert.deepEqual(auth.calls, [['resetPassword', 'pat@example.com']]);
  assert.strictEqual(state(element), 'resetSent');
  clickText(element, 'Back to sign in');
  assert.strictEqual(state(element), 'signIn');
});

QUnit.testWithAwait('Google meeting a password account asks for the password', async assert => {
  const { element, auth, panel } = makePanel();
  await panel.start();
  auth.failNext('signInWithGooglePopup', 'auth/account-exists-with-different-credential', { email: 'pat@example.com' });
  clickText(element, 'Continue with Google');
  await settle();
  assert.strictEqual(state(element), 'linkPassword');
  assert.true(element.querySelector('.pcb-sign-in-text').textContent.startsWith('pat@example.com already has an account with a password'));
  assert.strictEqual(element.querySelector('input[name="email"]'), null, 'the email is not asked again');
  type(element, 'password', 'secret1');
  submit(element);
  await settle();
  assert.deepEqual(auth.calls.at(-1), ['signIn', 'pat@example.com', 'secret1']);
});

QUnit.testWithAwait('closing Google\'s window says nothing', async assert => {
  const { element, auth, panel } = makePanel();
  await panel.start();
  auth.failNext('signInWithGooglePopup', 'auth/popup-closed-by-user');
  clickText(element, 'Continue with Google');
  await settle();
  assert.strictEqual(state(element), 'signIn');
  assert.strictEqual(message(element), null);
});

QUnit.testWithAwait('a One Tap token goes to Auth', async assert => {
  const { auth, panel, token } = makePanel();
  await panel.start();
  token('a-google-token');
  await settle();
  assert.deepEqual(auth.calls, [['signInWithGoogleToken', 'a-google-token']]);
});

QUnit.testWithAwait('an email is shown as text, whatever is in it', async assert => {
  const { element, auth, panel } = makePanel();
  await panel.start();
  const hostile = '<img src=x onerror="window.__pwned = true">@example.com';
  clickText(element, 'Create an account');
  auth.failNext('signUp', 'auth/email-already-in-use');
  type(element, 'name', 'Pat');
  type(element, 'email', hostile);
  type(element, 'password', 'secret1');
  submit(element);
  await settle();
  assert.true(element.querySelector('.pcb-sign-in-text').textContent.startsWith(hostile));
  assert.strictEqual(element.querySelectorAll('img').length, 0);
  assert.notOk(window.__pwned);
});

QUnit.testWithAwait('stopping takes the panel and One Tap away', async assert => {
  const { element, panel, calls } = makePanel();
  await panel.start();
  panel.stop();
  assert.strictEqual(element.children.length, 0);
  assert.strictEqual(calls.at(-1), 'cancel');
});
