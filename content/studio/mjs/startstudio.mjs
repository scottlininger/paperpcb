/**
 * @fileoverview Studio's entry module: the only script index.html loads. It
 * registers the icon sets, creates the editor and starts it.
 */
import {registerIcons} from './icons.mjs';
import {APP_NAME, FIREBASE_CONFIG} from './config.mjs';
import {hasFirebase} from './emulator.mjs';
import EditorSite from './EditorSite.mjs';

registerIcons();
document.title = APP_NAME;

// Firebase is loaded only when there is something to sign in to: a web app
// in the config, or the local emulators. Studio works either way
// (research/studio/SECURITY.md "Accounts").
let auth = null;
let store = null;
if (hasFirebase(FIREBASE_CONFIG)) {
  try {
    const [{default: Auth}, {default: Store}] = await Promise.all([import('./Auth.mjs'), import('./Store.mjs')]);
    auth = new Auth({config: FIREBASE_CONFIG});
    store = new Store({config: FIREBASE_CONFIG});
  } catch (e) {
    auth = null;
    console.warn('[studio] accounts are unavailable', e);
  }
}

const site = new EditorSite({auth, store});
// Handy in the console. The tests have their own entry module
// (tests/starttests.mjs).
window.site = site;
site.start();
