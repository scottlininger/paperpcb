// Right-sidebar Inspector. Empty → welcome card. One component selected →
// an editable param form built from its def's `params` schema; edits call
// Component.reconfigure() (undoable, redraws the canvas). Anything else →
// a plain selection-count summary. Fed by EditorSite via
// onSelectionChanged() from the single selection-broadcast point.

import { formatLength } from './units.mjs';
import { parseLength } from './lengthInput.mjs';

import { PRODUCT_NAME, DOCS_URL, WELCOME_VIDEO_URL } from './config.mjs';

const WELCOME =
  '<h3 class="pcb-inspector-welcome-title">Make PCBs at Home</h3>' +
  '<p>Drag components onto your design, connect the pins with ' +
  'traces, then export to your favorite cutting machine.</p>' +
  '<div class="pcb-inspector-welcome-link">' +
  '<button type="button" class="pcb-inspector-welcome-video">Watch a video</button>' +
  '<a class="pcb-inspector-welcome-docs" target="_blank" rel="noopener">Read the docs</a>' +
  '</div>';

export default class Inspector {
  constructor({ site }) {
    this.site = site;
    this._host = document.getElementById('inspector');
    this._component = null;

    this._host?.addEventListener('click', (e) => {
      if (!e.target.closest('.pcb-inspector-welcome-video')) return;
      this.site._videoModal?.open(WELCOME_VIDEO_URL, `Getting started with ${PRODUCT_NAME}`);
    });
    // sl-change fires on commit/blur for input, select and switch alike.
    this._host?.addEventListener('sl-change', (e) => this._onFieldChange(e));

    this.onSelectionChanged([]);
  }

  onSelectionChanged(selection) {
    if (!this._host) return;
    const n = selection ? selection.length : 0;
    const only = n === 1 ? selection[0] : null;
    const comp = only?.entity?.constructor?.kind === 'component'
      ? only.entity : null;
    this._component = comp;

    this._host.classList.toggle('pcb-inspector-empty', n === 0);

    if (n === 0) {
      this._host.innerHTML = `<div class="pcb-inspector-welcome">${WELCOME}</div>`;
      this._host.querySelector('.pcb-inspector-welcome-docs').href = DOCS_URL;
      return;
    }
    if (comp) {
      this._host.replaceChildren(this._componentForm(comp));
      return;
    }
    const summary = document.createElement('p');
    summary.className = 'pcb-inspector-summary';
    summary.textContent = `${n} item${n === 1 ? '' : 's'} selected`;
    this._host.replaceChildren(summary);
  }

  // ---- component param form ----

  // Built from elements, never an HTML string: a part's name, its labels,
  // its option texts and its values can all come from a file
  // (research/studio/SECURITY.md "User content").
  _componentForm(comp) {
    const def = comp.data.def || {};
    const params = comp.data.params || {};

    const root = document.createElement('div');
    root.className = 'pcb-inspector-component';
    const title = document.createElement('div');
    title.className = 'pcb-inspector-title';
    title.textContent = String(def.name || 'Component');
    const grid = document.createElement('div');
    grid.className = 'pcb-param-grid';
    for (const sp of def.params || []) {
      grid.append(...this._field(sp, params[sp.key]));
    }
    root.append(title, grid);
    return root;
  }

  // One parameter's label and control, as two grid cells.
  _field(sp, value) {
    const label = document.createElement('label');
    label.className = 'pcb-param-label';
    label.textContent = String(sp.label || sp.key);

    let control;
    switch (sp.type) {
      case 'boolean':
        control = document.createElement('sl-switch');
        control.checked = !!value;
        break;
      case 'enum':
        control = document.createElement('sl-select');
        control.hoist = true;
        for (const o of sp.options || []) {
          const isObject = o && typeof o === 'object';
          const option = document.createElement('sl-option');
          option.value = String(isObject ? o.value : o);
          option.textContent = String(isObject ? (o.label ?? o.value) : o);
          control.appendChild(option);
        }
        control.value = String(value);
        break;
      case 'integer':
      case 'number':
        control = document.createElement('sl-input');
        control.type = 'number';
        control.dataset.kind = 'number';
        control.value = String(value);
        break;
      case 'length':
        control = document.createElement('sl-input');
        control.dataset.kind = 'length';
        control.value = formatLength(Number(value), this.site.displayUnit);
        break;
      default: // text
        control = document.createElement('sl-input');
        control.dataset.kind = 'text';
        control.value = String(value ?? '');
    }
    control.size = 'small';
    control.dataset.param = String(sp.key);

    const cell = document.createElement('div');
    cell.className = 'pcb-param-control';
    cell.appendChild(control);
    return [label, cell];
  }

  _onFieldChange(e) {
    const comp = this._component;
    const el = e.target.closest('[data-param]');
    if (!comp || !el) return;
    const key = el.dataset.param;
    let value;

    if (el.tagName.toLowerCase() === 'sl-switch') {
      value = el.checked;
    } else if (el.dataset.kind === 'length') {
      const mm = parseLength(el.value);
      if (mm == null) {                       // reject + revert to stored
        const cur = comp.data.params?.[key];
        el.value = formatLength(Number(cur), this.site.displayUnit);
        return;
      }
      value = mm;
    } else if (el.dataset.kind === 'number') {
      const n = parseFloat(el.value);
      if (!Number.isFinite(n)) return;
      value = n;
    } else {
      value = el.value;
    }
    comp.reconfigure({ [key]: value });
  }
}
