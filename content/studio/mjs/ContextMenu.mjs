// Floating right-click menu. Owns one sl-menu element appended to body and
// shows it on demand with whatever items the current tool returns from
// onContextClick(). Items are plain objects — see show() for shape. Tools
// rarely touch this directly; InputManager invokes show() when a tool's
// onContextClick returns a non-empty array.

export default class ContextMenu {
  constructor({ site }) {
    this.site = site;
    this._el = null;
    this._menu = null;
    this._open = false;
    this._build();
    this._wireDismiss();
  }

  _build() {
    const host = document.createElement('div');
    host.className = 'pcb-context-menu-floating';
    host.hidden = true;

    const menu = document.createElement('sl-menu');
    host.appendChild(menu);

    menu.addEventListener('sl-select', (e) => {
      const item = e.detail.item;
      const action = item && item._pcbAction;
      this.hide();
      if (typeof action === 'function') action();
    });
    document.body.appendChild(host);
    this._el = host;
    this._menu = menu;
  }

  _wireDismiss() {
    // Outside pointerdown closes the menu. Capture phase so we beat the
    // canvas's own pointerdown handler.
    document.addEventListener('pointerdown', (e) => {
      if (!this._open) return;
      if (this._el.contains(e.target)) return;
      this.hide();
    }, true);

    document.addEventListener('keydown', (e) => {
      if (this._open && e.key === 'Escape') {
        e.preventDefault();
        this.hide();
      }
    });

    window.addEventListener('blur', () => this.hide());
    window.addEventListener('resize', () => this.hide());
  }

  // items: [{ label, icon, action, danger?, disabled?, separator? }]
  // screenPos: { x, y } in client coords (e.clientX/Y).
  show(items, screenPos) {
    this._menu.replaceChildren();

    for (const item of items) {
      if (item.separator) {
        this._menu.appendChild(document.createElement('sl-divider'));
        continue;
      }

      const mi = document.createElement('sl-menu-item');
      mi.className = 'pcb-menu-item' + (item.danger ? ' danger' : '');
      if (item.disabled) mi.setAttribute('disabled', '');

      if (item.icon) {
        const ic = document.createElement('sl-icon');
        ic.setAttribute('slot', 'prefix');
        ic.setAttribute('name', item.icon);
        if (item.iconLibrary) ic.setAttribute('library', item.iconLibrary);
        mi.appendChild(ic);
      }
      mi.append(document.createTextNode(item.label));

      mi._pcbAction = item.disabled ? null : item.action;
      this._menu.appendChild(mi);
    }

    // Position then reveal. Measure after a frame so Shoelace has time to
    // upgrade and report a real size; clamp to viewport.
    this._place(screenPos.x, screenPos.y);
    this._el.hidden = false;
    this._open = true;

    requestAnimationFrame(() => {
      if (!this._open) return;
      const rect = this._el.getBoundingClientRect();
      const margin = 8;
      let x = screenPos.x;
      let y = screenPos.y;
      if (x + rect.width  > window.innerWidth  - margin) x = window.innerWidth  - rect.width  - margin;
      if (y + rect.height > window.innerHeight - margin) y = window.innerHeight - rect.height - margin;
      this._place(Math.max(margin, x), Math.max(margin, y));
    });
  }

  // Where the menu sits, in client pixels. Written as custom properties the
  // stylesheet reads (research/studio/UI.md "CSS").
  _place(x, y) {
    this._el.style.setProperty('--pcb-menu-x', `${x}px`);
    this._el.style.setProperty('--pcb-menu-y', `${y}px`);
  }

  hide() {
    if (!this._open) return;
    this._open = false;
    this._el.hidden = true;
    this._menu.replaceChildren();
  }
}
