// Zoom *service*. Lives next to the regular tools but is not in the toolbar
// (tools.mjs). EditorSite instantiates it once as `site.zoom`. InputManager
// dispatches wheel + pinch + touch events here; the active toolbar tool
// keeps handling normal pointer events in parallel and never knows zoom
// exists.
//
// Coordinate convention: zoom is applied via fabric.zoomToPoint(point, scale)
// where `scale` is the *total* viewport scale (PX_PER_MM × user zoom). The
// point is in screen pixels relative to the upper canvas.

import { PX_PER_MM } from '../units.mjs';

const MIN_TOTAL = 0.1 * PX_PER_MM;   // 10% user zoom
const MAX_TOTAL = 50  * PX_PER_MM;   // 5000% user zoom

export default class ZoomTool {
  constructor({ site }) {
    this.site = site;
  }

  // Apply a multiplicative zoom around a screen-space point.
  zoomBy(factor, point) {
    const c = this.site.fabric;
    const cur = c.getZoom();
    const next = clamp(cur * factor, MIN_TOTAL, MAX_TOTAL);
    if (next === cur) return;
    c.zoomToPoint(point, next);
    this.site._onZoomChanged();
  }

  // Keyboard / menu zoom: a multiplicative step anchored on the canvas
  // centre (there's no pointer to zoom toward). Same clamp + broadcast
  // path as wheel zoom via zoomBy.
  zoomStep(factor) {
    const c = this.site.fabric;
    this.zoomBy(factor, { x: c.getWidth() / 2, y: c.getHeight() / 2 });
  }

  // Wheel-driven zoom. Every wheel event lands here — mouse wheel, trackpad
  // pinch, and trackpad two-finger swipe — because the wheel always zooms.
  // Pinch (ctrlKey on wheel) gets a stronger response so a natural-feeling
  // pinch reaches noticeable zoom without absurd finger travel; the mouse
  // wheel uses a gentler curve that lands ~15% per detent.
  handleWheelZoom(e, point) {
    const intensity = e.ctrlKey ? 0.01 : 0.0015;
    const factor = Math.exp(-e.deltaY * intensity);
    this.zoomBy(factor, point);
  }
}

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}
