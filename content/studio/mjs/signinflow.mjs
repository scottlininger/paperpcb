/**
 * @fileoverview What the sign-in panel shows next (SignInPanel.mjs), apart
 * from the DOM so every path is unit tested (research/studio/SECURITY.md
 * "Accounts"). Firebase answers with error codes; each one either moves
 * the panel to another state or leaves it where it is with a message.
 *
 * States:
 * - signIn: email and password, Forgot password?, Create an account.
 * - signUp: the same with a name.
 * - reset: just the email, to send a set-password link.
 * - resetSent: the link is on its way.
 * - existingAccount: a sign-up met an email that already has an account
 *   (often a Google one). Offers Google, signing in, or a set-password link.
 * - linkPassword: Google met an email that has a password account Google
 *   does not vouch for. The password proves it, and Google is linked.
 *
 * Signing in or up successfully leaves the panel: its dialog closes.
 */

/** Every state the panel can be in. */
export const STATES = ['signIn', 'signUp', 'reset', 'resetSent', 'existingAccount', 'linkPassword'];

/** Codes that mean the person closed Google's window: no message. */
const QUIET = ['auth/popup-closed-by-user', 'auth/cancelled-popup-request', 'auth/user-cancelled'];

const NO_MATCH = 'That email and password do not match. If you signed up with Google, use Continue with Google, or set a password with Forgot password?';

/** Friendly words for each code the panel can meet. */
const MESSAGES = {
  'auth/invalid-credential': NO_MATCH,
  'auth/wrong-password': NO_MATCH,
  'auth/user-not-found': NO_MATCH,
  'auth/invalid-email': 'Check the email address.',
  'auth/missing-email': 'Enter your email address.',
  'auth/missing-password': 'Enter your password.',
  'auth/weak-password': 'Use a password of at least 6 characters.',
  'auth/too-many-requests': 'Too many tries. Wait a minute, then try again.',
  'auth/network-request-failed': 'No connection. Check your internet and try again.',
  'auth/popup-blocked': 'Your browser blocked the Google window. Allow pop-ups for this site and try again.',
  'auth/user-disabled': 'This account is turned off.',
  'auth/operation-not-allowed': 'That way of signing in is turned off.',
  'auth/missing-name': 'Enter your name.',
};

/**
 * @param {string} code A Firebase error code, such as "auth/weak-password".
 * @return {?string} What to tell the person, or null to say nothing.
 */
export function messageFor(code) {
  if (QUIET.includes(code)) return null;
  return MESSAGES[code] || 'Something went wrong (' + (code || 'unknown') + '). Try again.';
}

/**
 * Where the panel goes after Firebase refuses.
 * @param {string} state The state the panel was in.
 * @param {string} code The error's code.
 * @return {{state: string, message: ?string}}
 */
export function afterError(state, code) {
  if (code === 'auth/account-exists-with-different-credential') return {state: 'linkPassword', message: null};
  if (code === 'auth/email-already-in-use') return {state: 'existingAccount', message: null};
  return {state, message: messageFor(code)};
}

/**
 * Checks a form before it goes to Firebase, so a blank field gets a plain
 * message instead of a round trip.
 * @param {string} state
 * @param {{name: (string|undefined), email: (string|undefined), password: (string|undefined)}} fields
 * @return {?string} An error code for messageFor, or null when it is fine.
 */
export function formProblem(state, fields) {
  const filled = (value) => typeof value === 'string' && value.trim() !== '';
  if (state === 'signUp' && !filled(fields.name)) return 'auth/missing-name';
  if (['signIn', 'signUp', 'reset'].includes(state) && !filled(fields.email)) return 'auth/missing-email';
  if (['signIn', 'signUp', 'linkPassword'].includes(state) && !(typeof fields.password === 'string' && fields.password !== '')) return 'auth/missing-password';
  return null;
}
