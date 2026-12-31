// Pin <-> trace bonds.
//
// A bond connects one of a trace's two endpoints (V0 / V_last) to a pin.
// The SOURCE OF TRUTH is persisted data on the trace
// (`trace.data.endpoints[].pinId`); this registry is just a runtime index
// (pinId -> set of bonded {trace, endpointIdx}) rebuilt from that data via
// `rebuildFromData()` after any structural change (load, paste, add,
// delete, group/ungroup). Because a trace's geometry is DERIVED from its
// two bonded pins' world-centers, "following" a moved/rotated pin is just
// re-deriving the affected traces (`refollow`) — no per-frame snapshots.

export default class BondRegistry {
  constructor({ site }) {
    this.site = site;
    // pinId -> Set<{ trace, endpointIdx }>
    this.bondsByPin = new Map();
    // trace entity -> [pinIdOrNull, pinIdOrNull]
    this.bondsByTrace = new WeakMap();
    this._wireFabric();
  }

  _wireFabric() {
    const f = this.site.fabric;
    if (!f) return;
    // Any move/rotate of a pin (or a group/selection containing pins)
    // re-derives the bonded traces. Trace geometry is threaded fresh from
    // the pins + the trace's stored waypoints, so re-deriving every frame
    // is idempotent — it never accumulates corners.
    f.on('object:moving',   (e) => this.refollow(e?.target ? [e.target] : []));
    f.on('object:rotating', (e) => this.refollow(e?.target ? [e.target] : []));
    f.on('object:modified', (e) => this.refollow(e?.target ? [e.target] : []));
  }

  // Traces bonded to any pin under `target` (a pin, or a group / selection
  // containing pins).
  _bondedTraces(target) {
    const out = new Set();
    if (!target) return out;
    for (const pinShape of this._collectPinShapes(target)) {
      const set = this.bondsByPin.get(pinShape.data?.id);
      if (set) for (const b of set) out.add(b.trace);
    }
    return out;
  }

  // -------- Bond index (truth lives on trace.data.endpoints) --------

  bond(traceEntity, endpointIdx, pinShape) {
    if (!traceEntity || !pinShape || (endpointIdx !== 0 && endpointIdx !== 1)) return;
    const pinId = pinShape.data?.id;
    if (!pinId) return;

    this.unbond(traceEntity, endpointIdx);

    if (!this.bondsByPin.has(pinId)) this.bondsByPin.set(pinId, new Set());
    this.bondsByPin.get(pinId).add({ trace: traceEntity, endpointIdx });

    if (!this.bondsByTrace.has(traceEntity)) {
      this.bondsByTrace.set(traceEntity, [null, null]);
    }
    this.bondsByTrace.get(traceEntity)[endpointIdx] = pinId;

    if (traceEntity.data?.endpoints?.[endpointIdx]) {
      traceEntity.data.endpoints[endpointIdx].pinId = pinId;
    }
  }

  unbond(traceEntity, endpointIdx) {
    const slots = this.bondsByTrace.get(traceEntity);
    const pinId = slots?.[endpointIdx];
    if (pinId) {
      slots[endpointIdx] = null;
      const set = this.bondsByPin.get(pinId);
      if (set) {
        for (const b of set) {
          if (b.trace === traceEntity && b.endpointIdx === endpointIdx) {
            set.delete(b);
            break;
          }
        }
        if (set.size === 0) this.bondsByPin.delete(pinId);
      }
    }
    if (traceEntity.data?.endpoints?.[endpointIdx]) {
      traceEntity.data.endpoints[endpointIdx].pinId = null;
    }
  }

  bondOf(traceEntity, endpointIdx) {
    return this.bondsByTrace.get(traceEntity)?.[endpointIdx] ?? null;
  }

  // Rebuild the entire index from the persisted endpoints of every trace
  // currently on the canvas. Idempotent; the cheap way to re-establish
  // bonds after load / paste / cascade-undo without tracking deltas.
  rebuildFromData() {
    this.bondsByPin = new Map();
    this.bondsByTrace = new WeakMap();
    for (const obj of this.site.fabric.getObjects()) {
      const trace = obj.entity;
      if (obj.data?.kind !== 'trace' || !trace) continue;
      const eps = trace.data?.endpoints || [];
      for (let i = 0; i < 2; i++) {
        const pinId = eps[i]?.pinId;
        if (!pinId) continue;
        if (!this.bondsByPin.has(pinId)) this.bondsByPin.set(pinId, new Set());
        this.bondsByPin.get(pinId).add({ trace, endpointIdx: i });
        if (!this.bondsByTrace.has(trace)) this.bondsByTrace.set(trace, [null, null]);
        this.bondsByTrace.get(trace)[i] = pinId;
      }
    }
  }

  // -------- Follow: re-derive bonded traces --------

  // Re-derive every trace bonded to a pin under any of `targets`. Geometry
  // threads fresh from the pins + the trace's stored waypoints, so this is
  // idempotent — safe on every gesture frame and on undo/redo / paste /
  // load with no corner accumulation.
  refollow(targets) {
    if (!targets || !targets.length) return;
    const traces = new Set();
    for (const t of targets) for (const tr of this._bondedTraces(t)) traces.add(tr);
    for (const trace of traces) trace.deriveAndApply();
    if (traces.size) this.site.fabric.requestRenderAll();
  }

  // -------- Pin lookup / hit-testing --------

  // Locate a pin's fabric shape by stable id, walking into groups. null if
  // the pin is no longer present.
  findPinShapeById(pinId) {
    if (!pinId) return null;
    let found = null;
    const visit = (obj) => {
      if (found) return;
      if (obj.data?.kind === 'pin' && obj.data?.id === pinId) { found = obj; return; }
      if (Array.isArray(obj._objects)) for (const c of obj._objects) visit(c);
    };
    for (const obj of this.site.fabric.getObjects()) visit(obj);
    return found;
  }

  // Find a pin whose world center sits EXACTLY at `point` (within 0.05mm),
  // walking into groups. Used by exact-coincidence checks (e.g. tests /
  // diagnostics). For the hover/draw gesture use findPinNear.
  findPinAt(point) {
    const tolerance = 0.05;
    let hit = null;
    const visit = (obj) => {
      if (hit) return;
      if (obj.data?.kind === 'pin') {
        const c = this.worldCenterOfPin(obj);
        if (Math.abs(c.x - point.x) < tolerance && Math.abs(c.y - point.y) < tolerance) {
          hit = obj;
          return;
        }
      }
      if (Array.isArray(obj._objects)) for (const ch of obj._objects) visit(ch);
    };
    for (const obj of this.site.fabric.getObjects()) visit(obj);
    return hit;
  }

  // Find the nearest pin whose VISUAL disc (plus a small halo) contains
  // `point`, walking into groups. The visual radius uses the pin's current
  // scaleX so the hit zone matches what the user sees even at low zoom
  // (Pin.onZoomChanged inflates scaleX to keep pins clickable). Closest
  // wins; ties favour the topmost (later in the stack). `opts.excludePinId`
  // skips a pin (e.g. the trace's origin while dragging); `opts.haloMm`
  // overrides the forgiveness margin.
  findPinNear(point, opts = {}) {
    const exclude = opts.excludePinId ?? null;
    const halo = opts.haloMm ?? 0.8;
    let best = null;
    let bestD2 = Infinity;
    const visit = (obj) => {
      if (obj.data?.kind === 'pin' && obj.data?.id !== exclude) {
        const c = this.worldCenterOfPin(obj);
        const dx = c.x - point.x, dy = c.y - point.y;
        const d2 = dx * dx + dy * dy;
        const rVisual = (obj.data.diameter ?? 1.3) / 2 * (obj.scaleX ?? 1);
        const r = rVisual + halo;
        if (d2 <= r * r && d2 <= bestD2) { best = obj; bestD2 = d2; }
      }
      if (Array.isArray(obj._objects)) for (const ch of obj._objects) visit(ch);
    };
    for (const obj of this.site.fabric.getObjects()) visit(obj);
    return best;
  }

  // World center of a pin (group transforms baked in via calcTransformMatrix).
  worldCenterOfPin(pinShape) {
    const F = this.site.Fabric;
    const mat = pinShape.calcTransformMatrix();
    const p = F.util.transformPoint(new F.Point(0, 0), mat);
    return { x: p.x, y: p.y };
  }

  // Collect every Pin fabric shape under `target` (the target itself if it's
  // a pin, plus any nested in groups / ActiveSelections).
  _collectPinShapes(target) {
    const out = [];
    const visit = (obj) => {
      if (!obj) return;
      if (obj.data?.kind === 'pin') out.push(obj);
      if (Array.isArray(obj._objects)) for (const c of obj._objects) visit(c);
    };
    visit(target);
    return out;
  }
}
