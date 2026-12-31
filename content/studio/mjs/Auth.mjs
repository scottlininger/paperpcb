/**
 * @fileoverview Signing in to Studio (research/studio/SECURITY.md
 * "Accounts"). The one module that talks to Firebase Auth. Everything else
 * gets an Auth and never sees Firebase: tests pass a stand-in with the same
 * methods (tests/mocks/FakeAuth.mjs).
 *
 * After every sign-in, and on a page load with a session restored, it writes
 * the person's accounts/{uid} record.
 *
 * Google sign-in arrives two ways: an ID token from Google's One Tap
 * (GoogleIdentity.mjs), or Firebase's own popup. When Google meets an email
 * that already has a password account it does not vouch for, Firebase
 * refuses with account-exists-with-different-credential; the Google
 * credential is kept, and the next password sign-in links it.
 */
import {
  GoogleAuthProvider, createUserWithEmailAndPassword, get, getAuth, getDatabase, linkWithCredential,
  onAuthStateChanged, ref, sendPasswordResetEmail, serverTimestamp, signInWithCredential,
  signInWithEmailAndPassword, signInWithPopup, signOut, update, updateProfile,
} from './firebasedeps.mjs';
import {firebaseApp} from './firebaseapp.mjs';

/** The longest name an account record takes (database.rules.json). */
export const MAX_ACCOUNT_NAME_LENGTH = 100;

export default class Auth {
  /**
   * @param {!Object} settings
   * @param {!Object} settings.config FIREBASE_CONFIG.
   * @param {Window=} settings.window
   */
  constructor(settings) {
    this.window = settings.window || window;
    this.app = firebaseApp(settings.config);
    this.auth = getAuth(this.app);
    this.database = getDatabase(this.app);
    this.listeners = new Set();
    /** A Google credential waiting for the password that proves the email. */
    this.pending = null;
    /**
     * Sign-ins of our own still running. Firebase reports each sign-in at
     * once; ours announce it themselves after the account record is
     * written, so listeners hear once.
     */
    this.signingIn = 0;
  }

  /**
   * Waits for Firebase to say who is signed in (it restores the last
   * session), then reports every change to onChange listeners.
   * @return {!Promise<void>}
   */
  async start() {
    await this.auth.authStateReady();
    onAuthStateChanged(this.auth, () => {
      if (!this.signingIn) this.notify_();
    });
    // A restored session writes its record too, without holding up the page.
    if (this.isSignedIn()) this.saveAccount_();
  }

  /** @return {?Object} The Firebase user. */
  get user() {
    return this.auth.currentUser;
  }

  /** @return {boolean} Whether an account is signed in. */
  isSignedIn() {
    return !!this.user && !this.user.isAnonymous;
  }

  /**
   * @param {function()} fn Called after every sign-in and sign-out.
   * @return {function()} Stops listening.
   */
  onChange(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  /** @param {string} idToken From Google One Tap. */
  signInWithGoogleToken(idToken) {
    return this.google_(() => signInWithCredential(this.auth, GoogleAuthProvider.credential(idToken)));
  }

  /** Firebase's own Google popup. */
  signInWithGooglePopup() {
    return this.google_(() => signInWithPopup(this.auth, new GoogleAuthProvider()));
  }

  /**
   * @param {string} email
   * @param {string} password
   */
  signIn(email, password) {
    return this.ours_(async () => {
      const {user} = await signInWithEmailAndPassword(this.auth, email.trim(), password);
      if (this.pending) {
        // The password proved the email: add the Google sign-in that was refused.
        const pending = this.pending;
        this.pending = null;
        await linkWithCredential(user, pending);
      }
    });
  }

  /**
   * A new password account.
   * @param {string} name
   * @param {string} email
   * @param {string} password
   */
  signUp(name, email, password) {
    return this.ours_(async () => {
      const {user} = await createUserWithEmailAndPassword(this.auth, email.trim(), password);
      await updateProfile(user, {displayName: name.trim()});
    });
  }

  /**
   * Sends a set-password link. It also gives a Google-only account a
   * password. Firebase says nothing about whether the address has an
   * account (email-enumeration protection).
   * @param {string} email
   */
  resetPassword(email) {
    return sendPasswordResetEmail(this.auth, email.trim(), {url: this.window.location.href});
  }

  async signOut() {
    this.pending = null;
    await signOut(this.auth);
  }

  /**
   * Runs a Google sign-in, keeping the credential when Firebase wants the
   * account's password first.
   * @param {function(): !Promise} attempt
   */
  google_(attempt) {
    return this.ours_(async () => {
      try {
        await attempt();
      } catch (e) {
        if (e && e.code === 'auth/account-exists-with-different-credential') {
          this.pending = GoogleAuthProvider.credentialFromError(e);
        }
        throw e;
      }
      this.pending = null;
    });
  }

  /**
   * Runs one of our sign-ins, writes the account record, and announces it
   * once.
   * @param {function(): !Promise} signIn
   */
  async ours_(signIn) {
    const before = this.user && this.user.uid;
    this.signingIn++;
    try {
      await signIn();
      await this.saveAccount_();
    } finally {
      this.signingIn--;
      // Announce whenever someone new is signed in, even if a later step
      // (linking Google) failed. A refused sign-in changed nothing, and
      // announcing it would redraw the panel over its error message.
      if ((this.user && this.user.uid) !== before) this.notify_();
    }
  }

  /**
   * Writes accounts/{uid}: the name and email as they are now, and
   * createdAt the first time only (the rules refuse a change to it). A
   * failure is logged, not thrown: the person is signed in either way, and
   * the next sign-in tries again.
   * @return {!Promise<void>}
   */
  async saveAccount_() {
    if (!this.isSignedIn()) return;
    const user = this.user;
    try {
      const account = ref(this.database, 'accounts/' + user.uid);
      const created = await get(ref(this.database, 'accounts/' + user.uid + '/createdAt'));
      const record = {
        name: String(user.displayName || '').slice(0, MAX_ACCOUNT_NAME_LENGTH),
        email: user.email || '',
      };
      if (!created.exists()) record.createdAt = serverTimestamp();
      await update(account, record);
    } catch (e) {
      console.warn('[auth] account record', e);
    }
  }

  notify_() {
    for (const fn of this.listeners) fn();
  }
}
