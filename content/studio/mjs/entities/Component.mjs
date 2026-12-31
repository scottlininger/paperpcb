import Entity from './Entity.mjs';
import { register } from './registry.mjs';
import { buildComponentDefinition } from './component/buildComponentDefinition.mjs';
import { buildGroup } from './component/buildGroup.mjs';

// A placed component instance. Wraps a fabric.Group (composition, like every
// Entity). `shape.data` is a self-contained snapshot:
//   { kind:'component', libraryId, instanceId, params, def }
// where `def` is the fully-resolved, asset-embedded definition — so the
// instance reopens identically with no library access (copy/paste into
// another tab, master-file load). `libraryId` is stored for a future
// opt-in "refresh from library" flow but is otherwise unused today.
//
// Origin: `def.origin` (component-local mm; default image center) is the
// logical anchor — the point that grid-snaps and that the panel drag
// places under the cursor. getOrigin/placeOriginAt convert to/from world,
// accounting for group rotation (components never scale).
//
// Rotation: `def.rotationSnap` — absent ⇒ rotate freely; 0 ⇒ no rotation;
// a positive number ⇒ snap to that degree increment (Fabric-native via
// shape.snapAngle). Scaling is always locked (fixed-footprint part).

export default class Component extends Entity {
  static kind = 'component';

  static async create({ site, Fabric, def, params = {} }) {
    const { resolved, params: full } = await buildComponentDefinition({ def, params });
    const instanceId =
      (globalThis.crypto?.randomUUID?.() ||
       `cmp-${Date.now()}-${Math.random().toString(36).slice(2)}`);
    const group = await buildGroup({ site, Fabric, def: resolved, instanceId });
    const inst = new Component({ site, data: {
      libraryId: def.id, instanceId, params: full, def: resolved,
    } });
    inst._bindShape(group);
    inst.applyControlPolicy();
    return inst;
  }

  // Rebuild the group from a changed param set, in place: same instanceId
  // (so pin ids — and thus bonds — are stable), same pose, undoable. Uses
  // the raw library def when reachable so declarative labels re-interpolate
  // and builder geometry recomputes; falls back to the embedded snapshot
  // for custom/foreign instances.
  async reconfigure(nextParams) {
    const site = this.site;
    const Fabric = site.Fabric;
    const params = { ...this.data.params, ...nextParams };

    let rawDef;
    try { rawDef = await site.componentLibrary.get(this.data.libraryId); }
    catch { rawDef = this.data.def; }
    const { resolved, params: full } = await buildComponentDefinition({ def: rawDef, params });

    const oldShape = this.shape;
    const oldData = this.data;
    const newGroup = await buildGroup({
      site, Fabric, def: resolved, instanceId: this.data.instanceId,
    });
    newGroup.set({ left: oldShape.left, top: oldShape.top, angle: oldShape.angle });
    newGroup.setCoords();
    const newData = { ...oldData, params: full, def: resolved };

    const apply = (shape, data) => {
      const c = site.fabric;
      const wasActive = c.getActiveObject() === this.shape;
      c.remove(this.shape);
      this.data = data;
      this._bindShape(shape);
      this.applyControlPolicy();
      c.add(shape);
      if (wasActive) c.setActiveObject(shape);
      c.requestRenderAll();
    };

    apply(newGroup, newData);
    site.commandStack.push({
      label: 'Configure ' + (resolved.name || 'Component'),
      do:   () => apply(newGroup, newData),
      undo: () => apply(oldShape, oldData),
    });
  }

  // World position of the component's logical origin. The group is built
  // origin-center, so (left, top) is the world position of local (0,0) and
  // is rotation-invariant (rotation pivots about it). The def-origin sits
  // at local offset (ox, oy); rotate it by the group angle. Scale is
  // always 1 (scaling locked), so it is deliberately ignored.
  getOrigin() {
    const s = this.shape;
    if (!s) return { x: 0, y: 0 };
    const o = this.data?.def?.origin ?? { x: 0, y: 0 };
    const t = (s.angle ?? 0) * Math.PI / 180;
    const c = Math.cos(t), n = Math.sin(t);
    return {
      x: s.left + (o.x * c - o.y * n),
      y: s.top  + (o.x * n + o.y * c),
    };
  }

  // Inverse of getOrigin: position the group so its def-origin lands at
  // world point p, at the current angle.
  placeOriginAt(p) {
    const s = this.shape;
    if (!s) return;
    const o = this.data?.def?.origin ?? { x: 0, y: 0 };
    const t = (s.angle ?? 0) * Math.PI / 180;
    const c = Math.cos(t), n = Math.sin(t);
    s.set({
      left: p.x - (o.x * c - o.y * n),
      top:  p.y - (o.x * n + o.y * c),
    });
    s.setCoords();
  }

  // absent/null/garbage ⇒ free rotation; 0 ⇒ no rotation; positive
  // number ⇒ snap to that degree increment (Fabric-native snapAngle).
  _rotationPolicy() {
    const r = this.data?.def?.rotationSnap;
    if (r === 0) return { locked: true, snapAngle: 0 };
    const n = Number(r);
    if (Number.isFinite(n) && n > 0) return { locked: false, snapAngle: n };
    return { locked: false, snapAngle: 0 };
  }

  // Overrides Entity's default (which locks rotation outright). Scaling
  // stays locked + scale handles hidden; rotation follows the def policy.
  // Fabric 6's rotate control reads shape.snapAngle (snapThreshold
  // defaults to snapAngle), so a non-zero snapAngle gives continuous
  // snap-to-N° while dragging the mtr handle; 0 = free.
  applyControlPolicy() {
    const s = this.shape;
    const p = this._rotationPolicy();
    s.set({
      lockScalingX: true, lockScalingY: true,
      lockRotation: p.locked,
      snapAngle: p.snapAngle,
    });
    s.setControlsVisibility({
      tl: false, tr: false, bl: false, br: false,
      ml: false, mr: false, mt: false, mb: false,
      mtr: !p.locked,
    });
  }

  static adopt(shape, site) {
    // Children (Pins / Text / image) are re-bound by registry.adopt's
    // recursion before this runs; we only restore the group wrapper.
    const inst = Object.create(Component.prototype);
    inst.site = site;
    inst.data = shape.data ?? { kind: 'component' };
    inst._bindShape(shape);
    inst.applyControlPolicy();
    return inst;
  }
}

register(Component.kind, Component);
