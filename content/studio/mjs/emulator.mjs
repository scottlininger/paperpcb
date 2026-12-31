/**
 * @fileoverview Whether this page has anything to sign in to, decided
 * without loading Firebase, so startstudio.mjs can leave Firebase out when
 * the answer is no (research/studio/TESTING.md "The emulators").
 */

/** The tab remembers ?emulator, so a reload keeps it. */
const EMULATOR_KEY = 'paperpcb-emulator';

/**
 * @param {?Window=} win
 * @return {boolean} Whether this page should use the local emulators.
 */
export function usesEmulator(win = globalThis.window) {
  if (!win || !win.location || !/^(localhost|127\.0\.0\.1)$/.test(win.location.hostname)) return false;
  try {
    if (/[?&]emulator\b/.test(win.location.search)) win.sessionStorage.setItem(EMULATOR_KEY, '1');
    return win.sessionStorage.getItem(EMULATOR_KEY) === '1';
  } catch (e) {
    return /[?&]emulator\b/.test(win.location.search);
  }
}

/**
 * Whether there is anything to sign in to: a web app in the config, or the
 * emulators.
 * @param {!Object} config FIREBASE_CONFIG.
 * @param {?Window=} win
 * @return {boolean}
 */
export function hasFirebase(config, win = globalThis.window) {
  return !!config.apiKey || usesEmulator(win);
}
