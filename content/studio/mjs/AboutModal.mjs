// About PaperPCB dialog. Static copy describing the project. Follows the
// same shape as ShortcutsModal so the AboutModal -> Modal pairing is the
// template for future content-only dialogs.

import Modal from './Modal.mjs';

export default class AboutModal {
  constructor({ site }) {
    this.site = site;
    this._modal = new Modal({ site, label: 'About PaperPCB' });
    this._modal.setContent(this._buildContent());
  }

  open()  { this._modal.open(); }
  close() { this._modal.close(); }

  _buildContent() {
    const root = document.createElement('div');
    root.innerHTML = `
      <h1>PaperPCB</h1>
      <p>A 2D printed-circuit-board design editor for the browser.</p>
      <p>The goal is a professional-grade CAD tool with the simplicity of
         Google Slides and the precision of Photoshop &mdash; everything is
         millimetre-native, every action is undoable, and the canvas does
         the talking.</p>
      <p>Built with vanilla ES6 modules, Shoelace web components, and
         Fabric.js. No build step, no bundler.</p>
      <hr>
      <p>PaperPCB v1 &middot;
         <a href="/docs" target="_blank" rel="noopener">Documentation</a> &middot;
         <a href="https://discord.gg/jXWFuZHdEQ" target="_blank" rel="noopener">Discord Forum</a></p>
    `;
    return root;
  }
}
