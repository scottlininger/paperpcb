// Settings dialog. Hosts the canvas options that used to float in the
// bottom-left panel: grid snap, grid visibility readout, display units,
// and reset view. Same Modal pairing as ShortcutsModal / AboutModal.
// Controls are wired here (not in EditorSite) since this is where they
// now live in the DOM.

import Modal from './Modal.mjs';

export default class SettingsModal {
  constructor({ site }) {
    this.site = site;
    this._modal = new Modal({ site, label: 'Settings' });
    this._modal.setContent(this._buildContent());
    this._wire();
  }

  open()  { this._modal.open(); }
  close() { this._modal.close(); }

  _buildContent() {
    const root = document.createElement('div');
    root.className = 'pcb-settings';
    root.innerHTML = `
      <div class="pcb-option-row">
        <span class="pcb-option-label">Grid Snap</span>
        <sl-switch id="pcb-grid-snap" ${this.site.gridSnapEnabled ? 'checked' : ''} size="small"></sl-switch>
      </div>
      <div class="pcb-option-row">
        <span class="pcb-option-label">Grid Visibility</span>
        <div class="pcb-grid-visibility">
          <span id="pcb-grid-label" class="pcb-grid-label">2.54mm</span>
          <sl-icon name="visibility"></sl-icon>
        </div>
      </div>
      <div class="pcb-option-row">
        <span class="pcb-option-label">Units</span>
        <sl-button-group id="pcb-unit-toggle">
          <sl-button size="small" data-unit="mm" variant="primary">mm</sl-button>
          <sl-button size="small" data-unit="in">in</sl-button>
        </sl-button-group>
      </div>
      <sl-button size="small" id="pcb-reset-view-btn" class="pcb-reset-view-btn">Reset View</sl-button>
    `;
    return root;
  }

  _wire() {
    const site = this.site;
    const root = this._modal._dialog;

    const snapSwitch = root.querySelector('#pcb-grid-snap');
    snapSwitch?.addEventListener('sl-change', () => {
      site.setGridSnapEnabled(snapSwitch.checked);
    });

    const unitToggle = root.querySelector('#pcb-unit-toggle');
    unitToggle?.addEventListener('click', (e) => {
      const btn = e.target.closest('sl-button[data-unit]');
      if (!btn) return;
      const unit = btn.dataset.unit;
      site.setDisplayUnit(unit);
      for (const b of unitToggle.querySelectorAll('sl-button[data-unit]')) {
        if (b.dataset.unit === unit) b.setAttribute('variant', 'primary');
        else b.removeAttribute('variant');
      }
    });

    root.querySelector('#pcb-reset-view-btn')?.addEventListener('click', () => {
      site.resetView();
    });
  }
}
