/**
 * @fileoverview The account button at the right of the header
 * (research/studio/SECURITY.md "Accounts"). Signed out it is a Sign in
 * button that opens the sign-in panel in a dialog. Signed in it shows who,
 * with a menu to sign out. It draws from Auth's state and redraws whenever
 * Auth says that changed; a click only asks Auth to do something.
 */
import Modal from './Modal.mjs';
import SignInPanel from './SignInPanel.mjs';
import GoogleIdentity from './GoogleIdentity.mjs';

export default class AccountButton {
  /**
   * @param {!Object} settings
   * @param {!Object} settings.site The EditorSite.
   * @param {!Element} settings.element Where the button draws itself.
   * @param {?Object} settings.auth Auth.mjs, a stand-in, or null when there
   *     is nothing to sign in to: the button then stays empty.
   * @param {function(function(string)): !Object=} settings.makeGoogle Passed
   *     to the sign-in panel; tests pass a stand-in.
   */
  constructor(settings) {
    this.site = settings.site;
    this.element = settings.element;
    this.auth = settings.auth || null;
    this.makeGoogle = settings.makeGoogle;
    this.document = this.element.ownerDocument;
    this.panel = null;
    this.ready = false;
    this.stopListening = null;

    this.modal = new Modal({site: this.site, label: 'Sign in'});
    this.modal._dialog.classList.add('pcb-sign-in-dialog');
    this.panelHost = this.document.createElement('div');
    this.modal.setContent(this.panelHost);
    // Closing the dialog any way (Escape, the X, the backdrop) ends the
    // panel, so Google's One Tap card goes with it. The event comes when
    // the closing animation ends: if the dialog was opened again meanwhile,
    // the panel in it is a new one and stays.
    this.modal._dialog.addEventListener('sl-after-hide', (e) => {
      if (e.target === this.modal._dialog && !this.modal._dialog.open) this.stopPanel_();
    });
  }

  /**
   * Waits for Auth to know who is signed in, then draws and keeps drawing.
   * @return {!Promise<void>}
   */
  async start() {
    if (!this.auth) return;
    this.stopListening = this.auth.onChange(() => this.onAuthChange_());
    await this.auth.start();
    this.ready = true;
    this.render();
  }

  stop() {
    if (this.stopListening) this.stopListening();
    this.stopListening = null;
    this.stopPanel_();
    this.element.replaceChildren();
  }

  /** Opens the sign-in dialog. */
  async openSignIn() {
    if (!this.auth || this.auth.isSignedIn()) return;
    this.stopPanel_();
    this.panel = new SignInPanel({element: this.panelHost, auth: this.auth, makeGoogle: this.makeGoogle});
    this.panel.start();
    await this.modal.open();
  }

  /** Draws the button for whoever is signed in now. */
  render() {
    if (!this.auth || !this.ready) {
      this.element.replaceChildren();
      return;
    }
    this.element.replaceChildren(this.auth.isSignedIn() ? this.signedIn_() : this.signedOut_());
  }

  onAuthChange_() {
    if (this.auth.isSignedIn()) this.modal.close();
    if (this.ready) this.render();
  }

  stopPanel_() {
    if (this.panel) this.panel.stop();
    this.panel = null;
  }

  signedOut_() {
    const button = this.document.createElement('sl-button');
    button.id = 'btnSignIn';
    button.size = 'small';
    button.pill = true;
    button.textContent = 'Sign in';
    button.addEventListener('click', () => this.openSignIn());
    return button;
  }

  signedIn_() {
    const user = this.auth.user;
    const dropdown = this.document.createElement('sl-dropdown');
    dropdown.id = 'accountMenu';
    dropdown.placement = 'bottom-end';

    const trigger = this.document.createElement('sl-button');
    trigger.slot = 'trigger';
    trigger.size = 'small';
    trigger.pill = true;
    trigger.caret = true;
    const icon = this.document.createElement('sl-icon');
    icon.slot = 'prefix';
    icon.name = 'account_circle';
    // A name comes from the person or from Google: text, never markup.
    const name = this.document.createElement('span');
    name.className = 'pcb-account-name';
    name.textContent = user.displayName || user.email || 'Account';
    trigger.append(icon, name);

    const menu = this.document.createElement('sl-menu');
    menu.className = 'pcb-menu';
    const who = this.document.createElement('sl-menu-label');
    who.className = 'pcb-account-email';
    who.textContent = user.email || '';
    const boards = this.document.createElement('sl-menu-item');
    boards.id = 'btnMyBoards';
    boards.className = 'pcb-menu-item';
    boards.textContent = 'My boards';
    const signOut = this.document.createElement('sl-menu-item');
    signOut.id = 'btnSignOut';
    signOut.className = 'pcb-menu-item';
    signOut.textContent = 'Sign out';
    menu.append(who, this.document.createElement('sl-divider'), boards, signOut);
    menu.addEventListener('sl-select', (e) => {
      if (e.detail.item === boards) this.site.boardList.open();
      if (e.detail.item === signOut) this.signOut_();
    });

    dropdown.append(trigger, menu);
    return dropdown;
  }

  async signOut_() {
    // One Tap must not sign the same person straight back in.
    GoogleIdentity.disableAutoSelect(this.document);
    // The open board is saved and cleared first, so the next person at
    // this computer does not see it (research/studio/DATA.md "Signing out").
    if (!await this.site.boardSaver.beforeSignOut()) {
      this.site.toast('Could not save this board, so you are still signed in', 'error');
      return;
    }
    try {
      await this.auth.signOut();
    } catch (e) {
      this.site.toast('Could not sign out. Try again.', 'error');
    }
  }
}
