// Base class for PCB components. An Entity owns a Fabric shape (composition,
// not inheritance) and carries the metadata (`data.kind` + per-kind attrs)
// that will eventually drive inspector UI, persistence, and DRC. The Fabric
// shape gets a back-reference (`shape.entity`) so SelectTool, the clipboard,
// and future code can recover the Entity from any selected object.
//
// Subclasses:
//   - declare `static kind = '...'`
//   - in their constructor, build a fabric shape and call _bindShape(shape)
//   - implement `static adopt(shape, site)` to re-bind on paste
//
// The default applyControlPolicy() locks scale+rotation and hides every
// handle — right for fixed-size primitives like pins. Override for entities
// (e.g. traces) that need different behavior.
//
// Optional hook:
//   onZoomChanged(totalZoom)   — invoked by EditorSite whenever the canvas
//     viewport scale changes (totalZoom = PX_PER_MM × userZoom). Entities
//     that want a minimum on-screen size (e.g. Pin) implement this and
//     adjust their shape's scaleX/scaleY inverse to compensate. The hook
//     is optional; entities that scale naturally with zoom omit it.

export default class Entity {
  static kind = 'entity';

  constructor({ site, data = {} }) {
    this.site = site;
    this.data = data;
    this.shape = null;
  }

  _bindShape(shape) {
    this.shape = shape;
    shape.entity = this;
    shape.data = { kind: this.constructor.kind, ...this.data };
    return shape;
  }

  // The entity's *logical* origin in canvas mm-space — what should snap
  // to the grid, what a future inspector calls "position". For symmetric
  // primitives (a pin) this is the visual center; future components
  // (capacitor, IC) will override to point at "pin 1" or similar. Default
  // returns the wrapped shape's bbox center, which works for any shape
  // with originX/originY = 'center' as well as the bbox-top-left default.
  getOrigin() {
    const s = this.shape;
    if (!s) return { x: 0, y: 0 };
    if (s.originX === 'center' && s.originY === 'center') {
      return { x: s.left, y: s.top };
    }
    const w = (s.width  ?? 0) * (s.scaleX ?? 1);
    const h = (s.height ?? 0) * (s.scaleY ?? 1);
    return { x: (s.left ?? 0) + w / 2, y: (s.top ?? 0) + h / 2 };
  }

  applyControlPolicy() {
    this.shape.set({
      lockScalingX: true, lockScalingY: true, lockRotation: true,
    });
    this.shape.setControlsVisibility({
      tl: false, tr: false, bl: false, br: false,
      ml: false, mr: false, mt: false, mb: false,
      mtr: false,
    });
  }
}
