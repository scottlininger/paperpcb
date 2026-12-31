import Entity from './Entity.mjs';
import { register } from './registry.mjs';

const PIN_FILL = '#c87533';          // copper
const DEFAULT_DIAMETER_MM = 1.3;
// Minimum on-screen diameter (CSS px) so pins stay click-friendly when
// zoomed out far enough that their true mm rendering would be a
// near-invisible dot. data.diameter is unchanged — only the visual
// scaleX/scaleY is inflated below this threshold, so trace endpoints,
// snapping, and DRC continue to see the canonical mm footprint.
const MIN_SCREEN_PX = 14.4;

export default class Pin extends Entity {
  static kind = 'pin';

  constructor({ site, Fabric, x, y, data = {} }) {
    super({ site, data: {
      diameter: DEFAULT_DIAMETER_MM,
      id: data.id || generatePinId(),
      ...data,
    } });
    const r = this.data.diameter / 2;
    // Origin lives at the pin's center so onZoomChanged()'s scale clamp
    // pivots around the placement point instead of growing down-and-right
    // from a top-left corner. left/top therefore *are* the center.
    const shape = new Fabric.Circle({
      left: x, top: y,
      radius: r,
      fill: PIN_FILL,
      strokeWidth: 0,
      originX: 'center', originY: 'center',
    });
    this._bindShape(shape);
    this.applyControlPolicy();
    // Apply the screen-size clamp immediately so a newly placed pin at
    // low zoom doesn't render at sub-pixel size for one frame before
    // EditorSite's broadcast catches it.
    this.onZoomChanged(site?.fabric?.getZoom?.());
  }

  onZoomChanged(totalZoom) {
    if (!this.shape || !totalZoom) return;
    const naturalDiameterPx = this.data.diameter * totalZoom;
    const scale = naturalDiameterPx >= MIN_SCREEN_PX
      ? 1
      : MIN_SCREEN_PX / naturalDiameterPx;
    if (this.shape.scaleX === scale && this.shape.scaleY === scale) return;
    this.shape.set({ scaleX: scale, scaleY: scale });
    this.shape.setCoords();
  }

  // Re-bind to a fabric shape that was just rehydrated by enlivenObjects.
  // Bypasses the normal Pin constructor because the shape already exists —
  // we manually populate Entity's fields then re-stamp data + visibility.
  //
  // The serialized `data.id` is PRESERVED, so bonds survive save/load. Paste
  // de-duplicates identity at the payload level instead (Clipboard remaps
  // every pasted pin id to a fresh value before enliven), so two visual
  // pins never share an id. A legacy shape without an id gets one assigned.
  static adopt(shape, site) {
    const inst = Object.create(Pin.prototype);
    inst.site = site;
    const data = shape.data ?? { kind: 'pin', diameter: DEFAULT_DIAMETER_MM };
    inst.data = { ...data, id: data.id || generatePinId() };
    inst._bindShape(shape);
    inst.applyControlPolicy();
    return inst;
  }
}

// Stable per-pin ID used by BondRegistry (Phase 3) to keep
// trace-endpoint bonds attached when a pin (or its enclosing group)
// moves. Use crypto.randomUUID when available; fall back to a counter
// for older runtimes / unit tests that pre-date global crypto.
let _pinCounter = 0;
function generatePinId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `pin-${Date.now()}-${++_pinCounter}`;
}

register(Pin.kind, Pin);
