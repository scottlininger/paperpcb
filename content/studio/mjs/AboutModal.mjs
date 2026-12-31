// The About dialog. Static copy describing the project. Follows the
// same shape as ShortcutsModal so the AboutModal -> Modal pairing is the
// template for future content-only dialogs.

import Modal from './Modal.mjs';
import { PRODUCT_NAME, DOCS_URL, DISCORD_URL } from './config.mjs';

export default class AboutModal {
  constructor({ site }) {
    this.site = site;
    this._modal = new Modal({ site, label: `About ${PRODUCT_NAME}` });
    this._modal.setContent(this._buildContent());
  }

  open()  { this._modal.open(); }
  close() { this._modal.close(); }

  _buildContent() {
    const root = document.createElement('div');
    root.innerHTML = `
      <h1 class="pcb-about-name"></h1>
      <p>A 2D printed-circuit-board design editor for the browser.</p>
      <p>The goal is a professional-grade CAD tool with the simplicity of
         Google Slides and the precision of Photoshop &mdash; everything is
         millimetre-native, every action is undoable, and the canvas does
         the talking.</p>
      <p>Built with vanilla ES6 modules, Shoelace web components, and
         Fabric.js. No build step, no bundler.</p>
      <hr>
      <p><span class="pcb-about-name"></span> v1 &middot;
         <a class="pcb-about-docs" target="_blank" rel="noopener">Documentation</a> &middot;
         <a class="pcb-about-discord" target="_blank" rel="noopener">Discord Forum</a></p>
    `;
    for (const el of root.querySelectorAll('.pcb-about-name')) el.textContent = PRODUCT_NAME;
    root.querySelector('.pcb-about-docs').href = DOCS_URL;
    root.querySelector('.pcb-about-discord').href = DISCORD_URL;
    return root;
  }
}
