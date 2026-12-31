// Pan *service*. Lives next to the regular tools but is not in the toolbar
// (tools.mjs). EditorSite instantiates it once as `site.pan`. InputManager
// funnels every pan source — spacebar-drag, middle-mouse drag, two-finger
// touch — through this single state machine so the cursor and the viewport
// always agree. (The wheel does NOT pan; it always zooms.)
//
// Three operations:
//   beginPan(source, startPt)  -- enter active state, remember start
//   updatePan(pt)              -- translate viewport by pt - last
//   endPan()                   -- leave active state, restore cursor

export default class PanTool {
  constructor({ site }) {
    this.site = site;
    this._active = false;
    this._last = null;
    this._source = null;
    this._prevCursor = null;
  }

  isActive() { return this._active; }
  source()   { return this._source; }

  beginPan(source, startPt) {
    if (this._active) return;
    this._active = true;
    this._source = source;
    this._last = { x: startPt.x, y: startPt.y };
    const el = this.site._canvasEl;
    if (el) {
      this._prevCursor = el.dataset.cursor;
      el.dataset.cursor = 'grabbing';
    }
  }

  updatePan(pt) {
    if (!this._active || !this._last) return;
    const dx = pt.x - this._last.x;
    const dy = pt.y - this._last.y;
    this._last.x = pt.x;
    this._last.y = pt.y;
    if (dx === 0 && dy === 0) return;
    this.site.fabric.relativePan({ x: dx, y: dy });
  }

  endPan() {
    if (!this._active) return;
    this._active = false;
    this._source = null;
    this._last = null;
    const el = this.site._canvasEl;
    if (el) {
      if (this._prevCursor) el.dataset.cursor = this._prevCursor;
      else delete el.dataset.cursor;
    }
    this._prevCursor = null;
  }
}
