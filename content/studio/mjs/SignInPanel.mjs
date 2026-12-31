/**
 * @fileoverview The sign-in panel (research/studio/SECURITY.md "Accounts"):
 * Continue with Google first (Firebase's popup), then email and password,
 * with Forgot password? and Create an account. Google's One Tap card offers
 * the quicker way in, in the corner, when there is a client id and Google's
 * script loads; the panel never waits for it, so nothing in the panel
 * arrives late. A widget: AccountButton shows it in a dialog.
 *
 * What it shows next is signinflow.mjs's call; this class only draws the
 * state and runs the Auth methods. Success needs nothing here: Auth tells
 * AccountButton, which closes the dialog.
 *
 * Inputs are plain <input>s in a real <form>, not Shoelace's, so password
 * managers can fill them (a shadow DOM hides the fields).
 */

import {GOOGLE_CLIENT_ID} from './config.mjs';
import GoogleIdentity from './GoogleIdentity.mjs';
import {afterError, formProblem, messageFor} from './signinflow.mjs';

/** What stands in for Google's One Tap when there is no client id. */
const NO_GOOGLE = {
  load: () => Promise.reject(new Error('No Google client id.')),
  prompt() {},
  cancel() {},
};

/** Each state's heading; signing in needs none under the header. */
const TITLES = {
  signUp: 'Create an account',
  reset: 'Set a new password',
  resetSent: 'Check your inbox',
  existingAccount: 'You already have an account',
  linkPassword: 'Enter your password'
};

/** States that offer Google. */
const GOOGLE_STATES = ['signIn', 'signUp', 'existingAccount'];

export default class SignInPanel {
  /**
   * @param {object} settings
   * @param {Element} settings.element Where the panel draws itself.
   * @param {object} settings.auth Auth.mjs, or a stand-in.
   * @param {function(function(string)): object=} settings.makeGoogle Makes
   *     the GoogleIdentity, given where its tokens go; tests pass a stand-in
   *     with load(), prompt() and cancel().
   */
  constructor (settings) {
    this.element = settings.element;
    this.auth = settings.auth;
    this.document = this.element.ownerDocument;
    const makeGoogle = settings.makeGoogle || ((onToken) => GOOGLE_CLIENT_ID
      ? new GoogleIdentity({clientId: GOOGLE_CLIENT_ID, document: this.document, onToken})
      : NO_GOOGLE);
    this.google = makeGoogle(token => this.googleToken_(token));
    this.state = 'signIn';
    this.message = null;
    this.busy = false;
    this.fields = { name: '', email: '', password: '' };
    this.panel = null;
    this.stopped = false;
  }

  /** Draws the panel, then asks for Google's One Tap card. */
  async start () {
    this.render();
    try {
      await this.google.load();
    } catch (e) {
      return; // No One Tap; the panel's own button still works.
    }
    if (!this.stopped && GOOGLE_STATES.includes(this.state)) this.google.prompt();
  }

  stop () {
    this.stopped = true;
    this.google.cancel();
    this.element.replaceChildren();
  }

  /**
   * Moves to another state.
   * @param {string} state
   * @param {?string=} message
   */
  go (state, message = null) {
    // One Tap was asked once, at start(): asking again cancels the card
    // that is up and starts over.
    this.state = state;
    this.message = message;
    this.render();
  }

  /**
   * The panel is the card (the header, the heading, Google, the form) with
   * the small links under it, outside the card.
   */
  render () {
    const before = [];
    if (TITLES[this.state]) before.push(this.el_('h2', 'pcb-sign-in-title', TITLES[this.state]));
    const intro = this.intro_();
    if (intro) before.push(this.el_('p', 'pcb-sign-in-text', intro));
    const after = [];
    if (this.state === 'existingAccount') after.push(this.existingChoices_());
    else if (this.state === 'resetSent') after.push(this.button_('Back to sign in', 'pcb-sign-in-button', () => this.go('signIn')));
    else after.push(this.form_());
    const message = this.el_('p', 'pcb-sign-in-message', this.message || '');
    message.setAttribute('role', 'alert');
    message.hidden = !this.message;
    after.push(message);

    if (GOOGLE_STATES.includes(this.state)) before.push(this.googleBlock_());
    if (!this.panel) {
      this.panel = this.document.createElement('div');
      this.panel.className = 'pcb-sign-in-panel';
    }
    if (this.panel.parentNode !== this.element) this.element.replaceChildren(this.panel);
    this.panel.dataset.state = this.state;
    const card = this.document.createElement('div');
    card.className = 'pcb-sign-in-card';
    card.append(...before, ...after);
    const links = this.document.createElement('div');
    links.className = 'pcb-sign-in-links';
    links.append(...this.links_());
    this.panel.replaceChildren(card, links);
  }

  /**
   * Blocks the panel while a sign-in runs, without changing how it looks.
   * run_ ignores a second call meanwhile (Enter, say).
   */
  setBusy_ (busy) {
    this.busy = busy;
    if (!this.panel) return;
    this.panel.classList.toggle('is-busy', busy);
    this.panel.setAttribute('aria-busy', String(busy));
  }

  /** @return {?string} The line under the heading. */
  intro_ () {
    const email = this.fields.email.trim();
    switch (this.state) {
      case 'reset': return 'We will email you a link to choose a password. It also adds a password to an account you made with Google.';
      case 'resetSent': return 'If an account uses ' + email + ', a link to set a password is on its way. It can take a minute; check spam too.';
      case 'existingAccount': return email + ' already has an account, perhaps made with Google.';
      case 'linkPassword': return email + ' already has an account with a password. Enter it once, and signing in with Google is added to it.';
      default: return null;
    }
  }

  /** Continue with Google (Firebase's popup), then 'or'. */
  googleBlock_ () {
    const block = this.document.createElement('div');
    block.className = 'pcb-sign-in-google';
    block.append(this.button_('Continue with Google', 'pcb-sign-in-button primary', () => this.run_(() => this.auth.signInWithGooglePopup(), true)));
    if (this.state !== 'existingAccount') block.append(this.el_('p', 'pcb-sign-in-or', 'or'));
    return block;
  }

  form_ () {
    const doc = this.document;
    const form = doc.createElement('form');
    form.className = 'pcb-sign-in-form';
    form.noValidate = true;
    if (this.state === 'signUp') form.append(this.input_('name', 'Your name', 'text', 'name'));
    if (this.state !== 'linkPassword') form.append(this.input_('email', 'Email', 'email', 'email'));
    if (['signIn', 'signUp', 'linkPassword'].includes(this.state)) {
      form.append(this.input_('password', 'Password', 'password', this.state === 'signUp' ? 'new-password' : 'current-password'));
    }
    // Under Continue with Google the form's button is the quiet one, so
    // Google reads as the way in; alone, it is the primary one.
    const look = GOOGLE_STATES.includes(this.state) ? '' : ' primary';
    const submit = this.el_('button', 'pcb-sign-in-button' + look, {
      signIn: 'Sign in', signUp: 'Create account', reset: 'Send link', linkPassword: 'Sign in and add Google',
    }[this.state]);
    submit.type = 'submit';
    form.append(submit);
    form.addEventListener('submit', event => {
      event.preventDefault();
      this.submit_();
    });
    return form;
  }

  /**
   * @param {string} key fields key, also the input's name.
   * @param {string} label
   * @param {string} type
   * @param {string} autocomplete
   */
  input_ (key, label, type, autocomplete) {
    const wrap = this.el_('label', 'pcb-sign-in-field', '');
    const text = this.el_('span', 'pcb-sign-in-label', label);
    const input = this.document.createElement('input');
    input.name = key;
    input.type = type;
    input.autocomplete = autocomplete;
    input.value = this.fields[key];
    input.addEventListener('input', () => { this.fields[key] = input.value; });
    wrap.append(text, input);
    return wrap;
  }

  existingChoices_ () {
    const box = this.document.createElement('div');
    box.className = 'pcb-sign-in-choices';
    box.append(
      this.button_('Sign in with a password', 'pcb-sign-in-button', () => this.go('signIn')),
      this.button_('Email me a link to set a password', 'pcb-sign-in-button', () => this.sendReset_())
    );
    return box;
  }

  /** @return {Element[]} The small links under the card. */
  links_ () {
    const link = (label, state) => this.button_(label, 'pcb-sign-in-link', () => {
      this.fields.password = '';
      this.go(state);
    });
    switch (this.state) {
      case 'signIn': return [link('Forgot password?', 'reset'), link('Create an account', 'signUp')];
      case 'signUp': return [link('I already have an account', 'signIn')];
      case 'reset': return [link('Back to sign in', 'signIn')];
      case 'linkPassword': return [link('Forgot password?', 'reset'), link('Back to sign in', 'signIn')];
      default: return [];
    }
  }

  submit_ () {
    const problem = formProblem(this.state, this.fields);
    if (problem) {
      this.go(this.state, messageFor(problem));
      return;
    }
    const { name, email, password } = this.fields;
    if (this.state === 'reset') {
      this.sendReset_();
      return;
    }
    this.run_(() => this.state === 'signUp' ? this.auth.signUp(name, email, password) : this.auth.signIn(email, password));
  }

  sendReset_ () {
    if (formProblem('reset', this.fields)) {
      this.go('reset', messageFor('auth/missing-email'));
      return;
    }
    this.run_(async () => {
      await this.auth.resetPassword(this.fields.email);
      this.fields.password = '';
      this.go('resetSent');
    });
  }

  /** @param {string} token A Google ID token from One Tap or Google's button. */
  googleToken_ (token) {
    this.run_(() => this.auth.signInWithGoogleToken(token), true);
  }

  /**
   * Runs one Auth call with the panel busy; a refusal becomes the next
   * state (signinflow.afterError).
   * @param {function(): Promise} call
   * @param {boolean=} isGoogle Google's refusals carry the email to show.
   */
  async run_ (call, isGoogle = false) {
    if (this.busy) return;
    this.setBusy_(true);
    try {
      await call();
    } catch (e) {
      if (this.stopped) return;
      this.setBusy_(false);
      const code = e && e.code;
      if (isGoogle && e && e.customData && e.customData.email) this.fields.email = e.customData.email;
      if (code === 'auth/account-exists-with-different-credential') this.fields.password = '';
      const next = afterError(this.state, code);
      this.go(next.state, next.message);
      return;
    }
    if (!this.stopped) this.setBusy_(false);
  }

  /**
   * @param {string} label
   * @param {string} className
   * @param {function()} onClick
   */
  button_ (label, className, onClick) {
    const button = this.el_('button', className, label);
    button.type = 'button';
    button.addEventListener('click', onClick);
    return button;
  }

  /**
   * @param {string} tag
   * @param {string} className
   * @param {string} text
   */
  el_ (tag, className, text) {
    const el = this.document.createElement(tag);
    el.className = className;
    el.textContent = text;
    return el;
  }
}
