/**
 * @fileoverview A stand-in for mjs/Auth.mjs: the same methods, no Firebase.
 * Each call is recorded in calls; a test makes the next call of a method
 * fail with failNext(method, code), and signs people in and out with
 * become() and becomeNobody().
 */

export default class FakeAuth {
  constructor() {
    this.user = null;
    this.calls = [];
    this.listeners = new Set();
    this.failures = {};
    this.started = false;
  }

  start() {
    this.started = true;
    return Promise.resolve();
  }

  /** @param {Object=} user Defaults to a Google-style account. */
  become(user = {}) {
    this.user = Object.assign({uid: 'u1', email: 'pat@example.com', displayName: 'Pat', isAnonymous: false}, user);
    this.notify_();
  }

  becomeNobody() {
    this.user = null;
    this.notify_();
  }

  isSignedIn() {
    return !!this.user && !this.user.isAnonymous;
  }

  onChange(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  /**
   * @param {string} method
   * @param {string} code
   * @param {Object=} customData
   */
  failNext(method, code, customData) {
    this.failures[method] = Object.assign(new Error(code), {code, customData});
  }

  call_(method, args, onSuccess) {
    this.calls.push([method, ...args]);
    const failure = this.failures[method];
    if (failure) {
      delete this.failures[method];
      return Promise.reject(failure);
    }
    if (onSuccess) onSuccess();
    return Promise.resolve();
  }

  signInWithGoogleToken(token) { return this.call_('signInWithGoogleToken', [token], () => this.become()); }
  signInWithGooglePopup() { return this.call_('signInWithGooglePopup', [], () => this.become()); }
  signIn(email, password) { return this.call_('signIn', [email, password], () => this.become({email})); }
  signUp(name, email, password) { return this.call_('signUp', [name, email, password], () => this.become({email, displayName: name})); }
  resetPassword(email) { return this.call_('resetPassword', [email]); }
  signOut() { return this.call_('signOut', [], () => this.becomeNobody()); }

  notify_() {
    for (const fn of this.listeners) fn();
  }
}
