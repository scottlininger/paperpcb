// emulator.mjs: whether a page has anything to sign in to, decided without
// loading Firebase.

import { usesEmulator, hasFirebase } from '../mjs/emulator.mjs';

function fakeWindow(hostname, search, stored = {}) {
  return {
    location: { hostname, search },
    sessionStorage: {
      getItem: (k) => stored[k] ?? null,
      setItem: (k, v) => { stored[k] = v; },
    },
  };
}

QUnit.module('emulator');

QUnit.test('?emulator counts only on localhost', assert => {
  assert.true(usesEmulator(fakeWindow('localhost', '?emulator')));
  assert.true(usesEmulator(fakeWindow('127.0.0.1', '?a=1&emulator')));
  assert.false(usesEmulator(fakeWindow('paperpcb.org', '?emulator')));
  assert.false(usesEmulator(fakeWindow('localhost', '')));
  assert.false(usesEmulator(fakeWindow('localhost', '?emulators')), 'a longer word is not it');
});

QUnit.test('the tab remembers it', assert => {
  const stored = {};
  assert.true(usesEmulator(fakeWindow('localhost', '?emulator', stored)));
  assert.true(usesEmulator(fakeWindow('localhost', '', stored)), 'after a reload with no query');
});

QUnit.test('there is something to sign in to with a web app or the emulators', assert => {
  assert.false(hasFirebase({ apiKey: '' }, fakeWindow('paperpcb.org', '')));
  assert.true(hasFirebase({ apiKey: 'abc' }, fakeWindow('paperpcb.org', '')));
  assert.true(hasFirebase({ apiKey: '' }, fakeWindow('localhost', '?emulator')));
});
