/**
 * @fileoverview The page's one Firebase app. Auth needs it, and later the
 * Store will, in either order; Firebase refuses a second initializeApp.
 *
 * On localhost, ?emulator points Auth and the Realtime Database at the local
 * emulators (firebase.json "emulators") for the rest of the tab's session,
 * so sign-in and the rules can be tried with no real account
 * (research/studio/TESTING.md "The emulators").
 */
import {connectAuthEmulator, connectDatabaseEmulator, getApps, getAuth, getDatabase, initializeApp} from './firebasedeps.mjs';
import {usesEmulator} from './emulator.mjs';

/** Where firebase.json puts the emulators. */
const AUTH_EMULATOR = 'http://127.0.0.1:9199';
const DATABASE_EMULATOR = ['127.0.0.1', 9110];

/**
 * @param {!Object} config FIREBASE_CONFIG.
 * @return {!Object} The Firebase app, made on the first call.
 */
export function firebaseApp(config) {
  const made = getApps()[0];
  if (made) return made;
  const emulated = usesEmulator();
  // The emulators accept any key; the real services need the real one.
  const app = initializeApp(emulated && !config.apiKey ? {...config, apiKey: 'fake-api-key'} : config);
  if (emulated) {
    connectAuthEmulator(getAuth(app), AUTH_EMULATOR, {disableWarnings: true});
    connectDatabaseEmulator(getDatabase(app), ...DATABASE_EMULATOR);
    console.info('[firebaseApp] using the local emulators');
  }
  return app;
}
