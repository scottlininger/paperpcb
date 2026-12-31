/**
 * @fileoverview Google One Tap (Google Identity Services;
 * research/studio/SECURITY.md "Accounts"): the card in the corner
 * that signs a returning person in with one tap. It hands back a Google ID
 * token, which Auth.signInWithGoogleToken gives to Firebase. Google's
 * script is a classic script, loaded once, on demand, when the sign-in
 * panel first shows. If it cannot load (blocked, offline), load() rejects
 * and there is simply no card; the panel's own Continue with Google button
 * (Firebase's popup) works either way. Google's rendered button is not
 * used: it arrives late and pops into the panel.
 */

import { GOOGLE_IDENTITY_URL } from './deps.mjs';

/** How long Google's script gets before the panel gives up on it. */
const LOAD_TIMEOUT_MS = 8000;

/** The one load of Google's script, shared by every panel. */
let loading = null;

/**
 * Someone signed out before Google's script was loaded (a session restored
 * on page load never loads it), so the next load turns auto-select off.
 */
let autoSelectPending = false;

/**
 * @param {Document} doc
 * @return {Promise<object>} window.google.accounts.id.
 */
function loadScript (doc) {
  const win = doc.defaultView;
  if (win.google && win.google.accounts && win.google.accounts.id) return Promise.resolve(win.google.accounts.id);
  if (loading) return loading;
  loading = new Promise((resolve, reject) => {
    const script = doc.createElement('script');
    script.src = GOOGLE_IDENTITY_URL;
    script.async = true;
    const timer = win.setTimeout(() => reject(new Error('Google sign-in did not load.')), LOAD_TIMEOUT_MS);
    script.addEventListener('load', () => {
      win.clearTimeout(timer);
      const id = win.google && win.google.accounts && win.google.accounts.id;
      if (id) resolve(id);
      else reject(new Error('Google sign-in loaded without its API.'));
    });
    script.addEventListener('error', () => {
      win.clearTimeout(timer);
      reject(new Error('Google sign-in was blocked.'));
    });
    doc.head.append(script);
  });
  // A failed load may succeed later (back online): let the next panel retry.
  loading.catch(() => { loading = null; });
  return loading;
}

export default class GoogleIdentity {
  /**
   * @param {object} settings
   * @param {string} settings.clientId GOOGLE_CLIENT_ID.
   * @param {function(string)} settings.onToken Gets each Google ID token.
   * @param {Document=} settings.document
   */
  constructor (settings) {
    this.clientId = settings.clientId;
    this.onToken = settings.onToken;
    this.document = settings.document || document;
    this.id = null;
  }

  /** @return {Promise<void>} Rejects when Google's script cannot be had. */
  async load () {
    this.id = await loadScript(this.document);
    const signedOut = autoSelectPending;
    autoSelectPending = false;
    this.id.initialize({
      client_id: this.clientId,
      callback: response => this.onToken(response.credential),
      auto_select: !signedOut,
      cancel_on_tap_outside: false,
      use_fedcm_for_prompt: true,
      context: 'signin'
    });
    // Google remembers this (its g_state cookie), so later loads honour it too.
    if (signedOut) this.id.disableAutoSelect();
  }

  /** The One Tap card. Google decides whether it shows. */
  prompt () {
    this.id.prompt();
  }

  /** Takes the One Tap card away (the panel is leaving). */
  cancel () {
    if (this.id) this.id.cancel();
  }

  /**
   * After signing out: One Tap must not sign the same person straight back
   * in. When Google's script has not loaded yet, the next load() does it.
   * @param {Document=} doc
   */
  static disableAutoSelect (doc = document) {
    const win = doc.defaultView;
    const id = win.google && win.google.accounts && win.google.accounts.id;
    if (id) id.disableAutoSelect();
    else autoSelectPending = true;
  }
}
