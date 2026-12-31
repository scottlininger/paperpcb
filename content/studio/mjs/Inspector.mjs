// Right-sidebar Inspector. Empty → welcome card. One component selected →
// an editable param form built from its def's `params` schema; edits call
// Component.reconfigure() (undoable, redraws the canvas). Anything else →
// a plain selection-count summary. Fed by EditorSite via
// onSelectionChanged() from the single selection-broadcast point.

import { formatLength } from './units.mjs';
import { parseLength } from './lengthInput.mjs';

const WELCOME_VIDEO_URL =
  'https://www.youtube.com/embed/3dW4dJ7X9Tw?si=KGWnng4CcCq8j_Y0';

const WELCOME =
  '<h3 class="pcb-inspector-welcome-title">Make PCBs at Home</h3>' +
  '<p>Drag components onto your design, connect the pins with ' +
  'traces, then export to your favorite cutting machine.</p>' +
  '<div class="pcb-inspector-welcome-link">' +
  '<button type="button" class="pcb-inspector-welcome-video">Watch a video</button>' +
  '<a href="/docs" target="_blank" rel="noopener">Read the docs</a>' +
  '</div>';

export default class Inspector {
  constructor({ site }) {
    this.site = site;
    this._host = document.getElementById('pcb-inspector');
    this._component = null;

    this._host?.addEventListener('click', (e) => {
      if (!e.target.closest('.pcb-inspector-welcome-video')) return;
      this.site._videoModal?.open(WELCOME_VIDEO_URL, 'Getting started with PaperPCB');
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
      return;
    }
    if (comp) {
      this._host.innerHTML = this._componentForm(comp);
      return;
    }
    this._host.innerHTML =
      `<p class="pcb-inspector-summary">${n} item${n === 1 ? '' : 's'} selected</p>`;
  }

  // ---- component param form ----

  _componentForm(comp) {
    const def = comp.data.def || {};
    const params = comp.data.params || {};
    const rows = (def.params || [])
      .map(sp => this._field(sp, params[sp.key])).join('');
    const name = def.name || 'Component';
    return `<div class="pcb-inspector-component">` +
      `<div class="pcb-inspector-title">${escapeHtml(name)}</div>` +
      `<div class="pcb-param-grid">${rows}</div></div>`;
  }

  _field(sp, value) {
    const key = escapeHtml(sp.key);
    const label = escapeHtml(sp.label || sp.key);
    let control;
    switch (sp.type) {
      case 'boolean':
        control = `<sl-switch size="small" data-param="${key}" ` +
          `${value ? 'checked' : ''}></sl-switch>`;
        break;
      case 'enum':
        control = `<sl-select size="small" data-param="${key}" ` +
          `value="${escapeHtml(String(value))}" hoist>` +
          (sp.options || []).map(o => {
            const v = typeof o === 'object' ? o.value : o;
            const t = typeof o === 'object' ? (o.label ?? o.value) : o;
            return `<sl-option value="${escapeHtml(String(v))}">` +
              `${escapeHtml(String(t))}</sl-option>`;
          }).join('') + `</sl-select>`;
        break;
      case 'integer':
      case 'number':
        control = `<sl-input size="small" type="number" data-param="${key}" ` +
          `data-kind="number" value="${escapeHtml(String(value))}"></sl-input>`;
        break;
      case 'length':
        control = `<sl-input size="small" data-param="${key}" ` +
          `data-kind="length" value="${escapeHtml(
            formatLength(Number(value), this.site.displayUnit))}"></sl-input>`;
        break;
      default: // text
        control = `<sl-input size="small" data-param="${key}" ` +
          `data-kind="text" value="${escapeHtml(String(value ?? ''))}"></sl-input>`;
    }
    return `<label class="pcb-param-label">${label}</label>` +
      `<div class="pcb-param-control">${control}</div>`;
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

function escapeHtml(s) {
  return String(s).replace(/[&<>"]/g, c =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
}
