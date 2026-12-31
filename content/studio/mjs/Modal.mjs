// Thin wrapper around <sl-dialog>. Callers create one per dialog "kind"
// (Shortcuts, About, Settings, …), hand it a content element via
// setContent(), and toggle open()/close(). Shoelace handles the backdrop,
// focus trap, Escape-to-close, and aria-modal — we just style and host.

export default class Modal {
  constructor({ site, label }) {
    this.site = site;
    this._dialog = document.createElement('sl-dialog');
    this._dialog.label = label;
    this._dialog.classList.add('pcb-modal');
    // Drop focus when the dialog hides; Shoelace otherwise restores focus to
    // the element that opened it (e.g. the Help menu item), which then sits
    // visibly highlighted after Escape.
    document.body.appendChild(this._dialog);
  }

  setContent(node) {
    this._dialog.replaceChildren(node);
  }

  // Shoelace's autoloader upgrades sl-dialog the first time one lands in
  // the DOM, but our element is freshly created — wait for the upgrade
  // before invoking .show(), otherwise the call hits the unupgraded
  // HTMLElement prototype.
  // Drop focus on whatever triggered the open before showing the dialog.
  // Shoelace's focus trap remembers the previously-focused element and
  // restores it on close; by blurring first we make that "previous" be
  // <body>, so Escape closes the dialog without highlighting the menu
  // item that opened it.
  async open() {
    await customElements.whenDefined('sl-dialog');
    if (document.activeElement instanceof HTMLElement &&
        document.activeElement !== document.body) {
      document.activeElement.blur();
    }
    this._dialog.show();
  }
  async close() {
    await customElements.whenDefined('sl-dialog');
    this._dialog.hide();
  }
}
