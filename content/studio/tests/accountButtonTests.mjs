// The account button in the header, in the real editor with a FakeAuth
// (tests/starttests.mjs): it draws from who is signed in.

import { getSite, getDocument, resetSite } from './host.mjs';
import * as sim from './sim.mjs';

const host = () => getDocument().getElementById('accountButton');
const dialog = () => getDocument().querySelector('.pcb-sign-in-dialog');

QUnit.module('accountButton', {
  async beforeEach() {
    resetSite();
    const site = getSite();
    site.auth.becomeNobody();
    site.auth.calls.length = 0;
    await site.accountButton.modal.close();
    await sim.ticks(2);
  },
  afterEach() {
    getSite().auth.becomeNobody();
  },
});

QUnit.testWithAwait('signed out, it is a Sign in button', async assert => {
  assert.ok(host().querySelector('#btnSignIn'), 'the button');
  assert.strictEqual(host().querySelector('#btnSignIn').textContent, 'Sign in');
  assert.strictEqual(host().querySelector('#accountMenu'), null, 'no account menu');
});

QUnit.testWithAwait('Sign in opens the panel in a dialog', async assert => {
  await getSite().accountButton.openSignIn();
  await sim.waitFor(() => dialog().open, { timeout: 2000 });
  assert.true(dialog().open, 'the dialog is open');
  assert.strictEqual(dialog().querySelector('.pcb-sign-in-panel').dataset.state, 'signIn');
});

QUnit.testWithAwait('signing in closes the dialog and shows who', async assert => {
  const site = getSite();
  await site.accountButton.openSignIn();
  await sim.waitFor(() => dialog().open, { timeout: 2000 });

  site.auth.become({ displayName: 'Pat Example', email: 'pat@example.com' });
  await sim.waitFor(() => !dialog().open, { timeout: 2000 });

  assert.false(dialog().open, 'the dialog closed');
  assert.strictEqual(host().querySelector('.pcb-account-name').textContent, 'Pat Example');
  assert.strictEqual(host().querySelector('.pcb-account-email').textContent, 'pat@example.com');
  assert.strictEqual(host().querySelector('#btnSignIn'), null, 'no Sign in button');
});

QUnit.testWithAwait('opened again while it is still closing, the panel stays', async assert => {
  const button = getSite().accountButton;
  await button.openSignIn();
  await sim.waitFor(() => dialog().open, { timeout: 2000 });
  button.modal.close();
  await sim.waitFor(() => !dialog().open, { timeout: 2000 });
  await button.openSignIn();
  await sim.sleep(600); // longer than the closing animation
  assert.true(dialog().open, 'the dialog is open');
  assert.ok(dialog().querySelector('.pcb-sign-in-panel'), 'with its panel');
});

QUnit.testWithAwait('with no name, the email stands in', async assert => {
  getSite().auth.become({ displayName: '', email: 'pat@example.com' });
  assert.strictEqual(host().querySelector('.pcb-account-name').textContent, 'pat@example.com');
});

QUnit.testWithAwait('a name is shown as text', async assert => {
  const hostile = '<img src=x onerror="window.__pwned = true">';
  getSite().auth.become({ displayName: hostile });
  assert.strictEqual(host().querySelector('.pcb-account-name').textContent, hostile);
  assert.strictEqual(host().querySelectorAll('img').length, 0);
  assert.notOk(getDocument().defaultView.__pwned);
});

QUnit.testWithAwait('Sign out asks Auth, and the button comes back', async assert => {
  const site = getSite();
  site.auth.become();
  const menu = host().querySelector('sl-menu');
  const item = host().querySelector('#btnSignOut');
  menu.dispatchEvent(new CustomEvent('sl-select', { detail: { item } }));
  await sim.waitFor(() => !!host().querySelector('#btnSignIn'), { timeout: 2000 });
  assert.deepEqual(site.auth.calls, [['signOut']]);
  assert.ok(host().querySelector('#btnSignIn'));
});

QUnit.testWithAwait('the editor works with nobody signed in', async assert => {
  const site = getSite();
  site.fabric.add(new site.Fabric.Rect({ left: 0, top: 0, width: 5, height: 5 }));
  assert.strictEqual(site.serializeDocument().objects.length, 1, 'drawing and saving to a file need no account');
});
