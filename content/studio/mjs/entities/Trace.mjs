import Entity from './Entity.mjs';
import { register } from './registry.mjs';

const TRACE_STROKE = '#c87533';        // copper
const DEFAULT_WIDTH_MM = 1.0;

// Minimum segment length (mm) for the QUARTER (25% / 75%) handles to render.
// The MID handle always renders so even a one-cell bend is grabbable.
const MIN_SEGMENT_FOR_QUARTERS_MM = 5.08;

// A Trace is a strict pin-to-pin connection. Its two endpoints are BONDED to
// pins (data.endpoints[].pinId is the source of truth); the rendered
// orthogonal polyline is DERIVED from the two pins' live world-centers, so
// it follows them through move/rotate/paste/load with no stored absolute
// coordinates to corrupt.
//
// The PATH between the endpoints is editable: dragging a segment's mid /
// quarter handle bends the wire, recording user "must-pass" corners in
// data.vertices and flipping data.edited. Once edited, a pin move re-routes
// ONLY the segment touching the moved pin (per the agreed follow rule) —
// interior bends stay where the user placed them. Before any edit, the
// route is a clean auto L (recomputed each follow).
//
// Selection shows the outline glow (no bbox); editing is via the segment
// handles only (endpoints are owned by pins, so they have no handles).

export default class Trace extends Entity {
  static kind = 'trace';

  constructor({ site, Fabric, aPinId, bPinId, leadingAxis, data = {} }) {
    const endpoints = (aPinId != null || bPinId != null)
      ? [{ pinId: aPinId ?? null }, { pinId: bPinId ?? null }]
      : (data.endpoints ?? [{ pinId: null }, { pinId: null }]);
    const seed = {
      layer: 'backTraces',
      width: DEFAULT_WIDTH_MM,
      leadingAxis: leadingAxis ?? data.leadingAxis ?? 'x',
      edited: data.edited ?? false,
      waypoints: data.waypoints ?? [],
      endpoints,
      ...data,
    };
    seed.endpoints = endpoints;
    seed.leadingAxis = leadingAxis ?? seed.leadingAxis ?? 'x';
    super({ site, data: seed });
    this.Fabric = Fabric;

    const verts = this._computeVertices();
    this.data.vertices = verts;
    const shape = new Fabric.Polyline(verts.map(v => ({ x: v.x, y: v.y })), {
      fill: '',
      stroke: TRACE_STROKE,
      strokeWidth: this.data.width,
      strokeLineCap: 'round',
      strokeLineJoin: 'round',
      objectCaching: false,
      originX: 'left',
      originY: 'top',
      perPixelTargetFind: true,
      targetFindTolerance: 4,
    });
    this._bindShape(shape);
    this.applyControlPolicy();
    this._installGlowRenderer();
    this._buildVertexControls();
  }

  _installGlowRenderer() {
    const shape = this.shape;
    if (!shape || shape.__glowWrapped) return;
    shape.__glowWrapped = true;
    shape.__traceGlow = null;
    const baseRender = shape._render.bind(shape);
    shape._render = function (ctx) {
      const glow = this.__traceGlow;
      if (glow) {
        const realStroke = this.stroke;
        const realWidth  = this.strokeWidth;
        ctx.save();
        ctx.shadowColor = glow.color;
        ctx.shadowBlur  = glow.blur;
        this.stroke = glow.color;
        this.strokeWidth = realWidth + (glow.extraMm ?? 1.2);
        baseRender(ctx);
        this.stroke = realStroke;
        this.strokeWidth = realWidth;
        ctx.restore();
      }
      baseRender(ctx);
    };
  }

  // All whole-object transforms locked; editing is via segment handles.
  // hasControls true so the segment handles render; hasBorders false so
  // selection shows only the glow.
  applyControlPolicy() {
    this.shape.set({
      lockMovementX: true,
      lockMovementY: true,
      lockScalingX: true,
      lockScalingY: true,
      lockRotation: true,
      hasBorders: false,
      hasControls: true,
    });
  }

  _setEdited(v) {
    this.data.edited = v;
    if (this.shape?.data) this.shape.data.edited = v;
  }

  pinShapes() {
    const reg = this.site?.bondRegistry;
    const e = this.data.endpoints || [];
    return [
      reg?.findPinShapeById(e[0]?.pinId) ?? null,
      reg?.findPinShapeById(e[1]?.pinId) ?? null,
    ];
  }

  // Compute the vertex list: endpoints at the two pins' exact world-centers;
  // auto L if untouched, else the user's bends with the touching end
  // segments re-routed to the pins. Falls back to the cached vertices when a
  // pin isn't present yet (mid-load); a post-load rebuild re-derives.
  // The rendered vertex list = the minimal orthogonal path threaded through
  // the two pin centers and the user's interior WAYPOINTS. Waypoints
  // (`data.waypoints`) are the only editable truth; the lead-in/out routing
  // elbows are derived fresh every time and never stored, so dragging a pin
  // can't accumulate corners (single gesture or many). Unedited traces have
  // no waypoints and route as a clean auto L.
  _computeVertices() {
    const reg = this.site?.bondRegistry;
    const [a, b] = this.pinShapes();
    if (!(reg && a && b)) {
      const v = this.data.vertices;
      return (v && v.length >= 2) ? cloneVerts(v) : [{ x: 0, y: 0 }, { x: 0, y: 0 }];
    }
    const ca = reg.worldCenterOfPin(a);
    const cb = reg.worldCenterOfPin(b);
    const lead = this.data.leadingAxis || 'x';
    const wps = this.data.waypoints || [];
    if (!this.data.edited || wps.length === 0) {
      return routeOrthogonal(ca, cb, lead);
    }
    return threadPath([ca, ...wps.map(cloneVert), cb], lead);
  }

  deriveAndApply() {
    this.setVertices(this._computeVertices());
  }

  // Replace the editable waypoints (interior must-pass corners) and redraw.
  setWaypoints(wps, edited = true) {
    this.data.waypoints = (wps || []).map(v => ({ x: v.x, y: v.y }));
    if (this.shape?.data) this.shape.data.waypoints = this.data.waypoints;
    this._setEdited(edited);
    this.deriveAndApply();
  }

  getOrigin() {
    const v = this.data.vertices;
    if (!v || !v.length) return { x: 0, y: 0 };
    return { x: v[0].x, y: v[0].y };
  }

  // Single mutation pathway: push a new vertex list into the polyline,
  // refresh the bbox + controls, redraw. Rebuild controls BEFORE setCoords
  // (setCoords iterates the controls' position handlers).
  setVertices(newVertices) {
    const verts = cloneVerts(newVertices);
    this.data.vertices = verts;
    if (this.shape.data) this.shape.data.vertices = verts;
    this.shape.set({ points: verts.map(v => ({ x: v.x, y: v.y })) });
    if (typeof this.shape.setBoundingBox === 'function') {
      this.shape.setBoundingBox(true);
    }
    this.shape.dirty = true;
    this._buildVertexControls();
    this.shape.setCoords();
    this.site?.fabric?.requestRenderAll();
  }

  // Segment handles only: a mid handle on every segment (always grabbable),
  // plus quarter handles on segments long enough not to crowd. No endpoint
  // handles — endpoints are owned by the bonded pins.
  _buildVertexControls() {
    if (!this.shape || !this.Fabric) return;
    const controls = {};
    const verts = this.data.vertices || [];
    for (let s = 0; s < verts.length - 1; s++) {
      const a = verts[s], b = verts[s + 1];
      const len = Math.abs(b.x - a.x) + Math.abs(b.y - a.y);
      controls['s' + s + 'm'] = this._makePhantomControl(s, 0.50);
      if (len >= MIN_SEGMENT_FOR_QUARTERS_MM) {
        controls['s' + s + 'q1'] = this._makePhantomControl(s, 0.25);
        controls['s' + s + 'q3'] = this._makePhantomControl(s, 0.75);
      }
    }
    this.shape.controls = controls;
  }

  // A handle at fraction `t` along segment `segmentIndex`. Mid (t=0.5)
  // shifts the whole segment perpendicular; quarters (0.25/0.75) insert a
  // localized U-jog. Both are perpendicular-axis-locked and snapshot the
  // vertex list on mousedown so multi-frame drags don't compound.
  _makePhantomControl(segmentIndex, t) {
    const trace = this;
    const Fabric = this.Fabric;
    const isMid = (t === 0.5);

    const cursorFor = () => {
      const va = trace.data.vertices[segmentIndex];
      const vb = trace.data.vertices[segmentIndex + 1];
      if (!va || !vb) return 'default';
      return va.y === vb.y ? 'ns-resize' : 'ew-resize';
    };

    const positionHandler = (dim, finalMatrix, fabricObject, control) => {
      const va = trace.data.vertices[control.segmentIndex];
      const vb = trace.data.vertices[control.segmentIndex + 1];
      if (!va || !vb) return new Fabric.Point(0, 0);
      const u = control.t;
      const pt = { x: va.x + u * (vb.x - va.x), y: va.y + u * (vb.y - va.y) };
      const local = {
        x: pt.x - fabricObject.pathOffset.x,
        y: pt.y - fabricObject.pathOffset.y,
      };
      return Fabric.util.transformPoint(
        local,
        Fabric.util.multiplyTransformMatrices(
          fabricObject.canvas.viewportTransform,
          fabricObject.calcTransformMatrix(),
        ),
      );
    };

    const mouseUp = () => {
      const snap = trace._dragSnapshot;
      trace._dragSnapshot = null;
      if (!snap) return false;
      // The live actionHandler set the rendered vertices via applyMidDrag;
      // its interior corners become the new waypoints (must-pass points).
      // Following a pin then threads through these and never adds to them.
      const after = cloneVerts(trace.data.vertices);
      if (vertsEqual(snap.before, after)) return false;
      const newWaypoints = after.slice(1, -1);
      const beforeWaypoints = snap.beforeWaypoints;
      const wasEdited = snap.beforeEdited;
      trace.setWaypoints(newWaypoints, true);
      trace.site.commandStack.push({
        label: 'Edit Trace',
        do:   () => trace.setWaypoints(newWaypoints, true),
        undo: () => trace.setWaypoints(beforeWaypoints, wasEdited),
      });
      return false;
    };

    const common = {
      segmentIndex,
      t,
      sizeX: 10,
      sizeY: 10,
      cursorStyleHandler: cursorFor,
      actionName: 'modifyTrace',
      positionHandler,
      render: (ctx, left, top) => renderPhantomHandle(ctx, left, top, isMid),
    };

    if (isMid) {
      return new Fabric.Control({
        ...common,
        mouseDownHandler: () => {
          const va = trace.data.vertices[segmentIndex];
          const vb = trace.data.vertices[segmentIndex + 1];
          if (!va || !vb) return false;
          trace._dragSnapshot = {
            type: 'mid',
            segmentIndex,
            segAxis: (va.y === vb.y) ? 'x' : 'y',
            before: cloneVerts(trace.data.vertices),
            beforeEdited: trace.data.edited,
            beforeWaypoints: cloneVerts(trace.data.waypoints || []),
          };
          return true;
        },
        actionHandler: (eventData) => {
          const c = trace.shape.canvas;
          const snap = trace._dragSnapshot;
          if (!c || !snap || snap.type !== 'mid') return false;
          const pointer = c.getPointer(eventData);
          const snapped = trace.site.snapPoint(pointer.x, pointer.y);
          const before = snap.before;
          const va = before[snap.segmentIndex];
          let after;
          if (snap.segAxis === 'x') {
            after = applyMidDrag(before, snap.segmentIndex, snapped.y - va.y, 'y');
          } else {
            after = applyMidDrag(before, snap.segmentIndex, snapped.x - va.x, 'x');
          }
          trace.setVertices(cleanupVertices(after));
          return true;
        },
        mouseUpHandler: mouseUp,
      });
    }

    return new Fabric.Control({
      ...common,
      mouseDownHandler: () => {
        const va = trace.data.vertices[segmentIndex];
        const vb = trace.data.vertices[segmentIndex + 1];
        if (!va || !vb) return false;
        trace._dragSnapshot = {
          type: 'quarter',
          segmentIndex,
          t,
          segAxis: (va.y === vb.y) ? 'x' : 'y',
          before: cloneVerts(trace.data.vertices),
          beforeEdited: trace.data.edited,
        };
        return true;
      },
      actionHandler: (eventData) => {
        const c = trace.shape.canvas;
        const snap = trace._dragSnapshot;
        if (!c || !snap || snap.type !== 'quarter') return false;
        const pointer = c.getPointer(eventData);
        const snapped = trace.site.snapPoint(pointer.x, pointer.y);
        const before = snap.before;
        const va = before[snap.segmentIndex];
        let after;
        if (snap.segAxis === 'x') {
          const perpOffset = snapped.y - va.y;
          if (perpOffset === 0) { trace.setVertices(before); return true; }
          after = applyQuarterDrag(before, snap.segmentIndex, snap.t, perpOffset, 'y', trace.site);
        } else {
          const perpOffset = snapped.x - va.x;
          if (perpOffset === 0) { trace.setVertices(before); return true; }
          after = applyQuarterDrag(before, snap.segmentIndex, snap.t, perpOffset, 'x', trace.site);
        }
        trace.setVertices(cleanupVertices(after));
        return true;
      },
      mouseUpHandler: mouseUp,
    });
  }

  static adopt(shape, site) {
    const inst = Object.create(Trace.prototype);
    inst.site = site;
    inst.Fabric = site.Fabric;
    const data = shape.data ?? { kind: 'trace' };
    const endpoints = Array.isArray(data.endpoints) && data.endpoints.length === 2
      ? data.endpoints.map(e => ({ pinId: e?.pinId ?? null }))
      : [{ pinId: null }, { pinId: null }];
    inst.data = {
      layer: data.layer ?? 'backTraces',
      width: data.width ?? DEFAULT_WIDTH_MM,
      leadingAxis: data.leadingAxis ?? inferLeadingAxis(data.vertices),
      edited: data.edited ?? false,
      waypoints: cloneVerts(data.waypoints ?? []),
      endpoints,
      vertices: cloneVerts(data.vertices ?? []),
    };
    inst._bindShape(shape);
    inst.applyControlPolicy();
    shape.set({ perPixelTargetFind: true, targetFindTolerance: 4 });
    inst._installGlowRenderer();
    inst.deriveAndApply();
    return inst;
  }
}

// Thread a minimal orthogonal path through an ordered list of must-pass
// points (pin A center, the user's waypoints, pin B center). Each
// consecutive pair is routed with `routeOrthogonal`; the leading axis for
// the next pair is chosen perpendicular to the previous segment's final leg
// so the join stays a valid corner. Routing elbows it introduces are
// transient (derived here, never stored), so following a pin never
// accumulates corners. cleanupVertices drops any collinear/duplicate joins.
function threadPath(pts, leadingAxis) {
  if (!pts || pts.length < 2) return (pts || []).map(cloneVert);
  let lead = leadingAxis || 'x';
  const out = [cloneVert(pts[0])];
  for (let i = 0; i < pts.length - 1; i++) {
    const seg = routeOrthogonal(pts[i], pts[i + 1], lead);
    for (let k = 1; k < seg.length; k++) out.push(cloneVert(seg[k]));
    const n = out.length;
    if (n >= 2) {
      const a = out[n - 2], b = out[n - 1];
      // Final leg vertical (same x) ⇒ next pair leads horizontal, and v.v.
      lead = (a.x === b.x) ? 'x' : 'y';
    }
  }
  return cleanupVertices(out);
}

// Compute an orthogonal 1- or 2-segment path from p0 to p1. `leadingAxis`
// ('x' or 'y') only matters when neither axis aligns.
export function routeOrthogonal(p0, p1, leadingAxis) {
  if (p0.x === p1.x || p0.y === p1.y) {
    return [{ x: p0.x, y: p0.y }, { x: p1.x, y: p1.y }];
  }
  if (leadingAxis === 'x') {
    return [
      { x: p0.x, y: p0.y },
      { x: p1.x, y: p0.y },
      { x: p1.x, y: p1.y },
    ];
  }
  return [
    { x: p0.x, y: p0.y },
    { x: p0.x, y: p1.y },
    { x: p1.x, y: p1.y },
  ];
}

export function dominanceAxis(p, origin) {
  return Math.abs(p.x - origin.x) >= Math.abs(p.y - origin.y) ? 'x' : 'y';
}

// Perpendicular mid-drag of segment `i`. An interior end vertex shifts in
// place (its perpendicular neighbor absorbs the length change); a free
// endpoint (V0/Vn — here, pin-bonded) stays put and a new corner is
// inserted. Run cleanupVertices on the result before committing.
export function applyMidDrag(before, segmentIndex, offset, perpAxis) {
  const va = before[segmentIndex];
  const vb = before[segmentIndex + 1];
  const shift = (v) => perpAxis === 'y'
    ? { x: v.x, y: v.y + offset }
    : { x: v.x + offset, y: v.y };
  const newVa = shift(va);
  const newVb = shift(vb);
  const vaIsFree = segmentIndex === 0;
  const vbIsFree = segmentIndex + 1 === before.length - 1;

  const out = [];
  for (let i = 0; i < segmentIndex; i++) out.push(cloneVert(before[i]));
  if (vaIsFree) { out.push(cloneVert(va)); out.push(newVa); }
  else          { out.push(newVa); }
  if (vbIsFree) { out.push(newVb); out.push(cloneVert(vb)); }
  else          { out.push(newVb); }
  for (let i = segmentIndex + 2; i < before.length; i++) out.push(cloneVert(before[i]));
  return out;
}

// Quarter-drag: split the segment at its (on-grid) midpoint and lift the
// grabbed half perpendicular, inserting a localized U-jog. Cleanup is the
// caller's responsibility.
export function applyQuarterDrag(before, segmentIndex, t, offset, perpAxis, site) {
  const va = before[segmentIndex];
  const vb = before[segmentIndex + 1];

  let midX, midY;
  if (perpAxis === 'y') { midX = onGridSplit(va.x, vb.x, site); midY = va.y; }
  else                  { midY = onGridSplit(va.y, vb.y, site); midX = va.x; }
  const M = { x: midX, y: midY };

  const shift = (v) => perpAxis === 'y'
    ? { x: v.x, y: v.y + offset }
    : { x: v.x + offset, y: v.y };

  let inserted;
  if (t < 0.5) inserted = [shift(va), shift(M), { x: M.x, y: M.y }];
  else         inserted = [{ x: M.x, y: M.y }, shift(M), shift(vb)];

  const out = [];
  for (let i = 0; i <= segmentIndex; i++) out.push(cloneVert(before[i]));
  for (const v of inserted) out.push(cloneVert(v));
  for (let i = segmentIndex + 1; i < before.length; i++) out.push(cloneVert(before[i]));
  return out;
}

// Drop any vertex collinear with both neighbors, and dedupe adjacent
// duplicates. Idempotent and load-bearing — without it the vertex list
// grows on every edit even when dragging back to the start.
export function cleanupVertices(verts) {
  if (!verts || verts.length < 2) return verts || [];
  let pass = [verts[0]];
  for (let i = 1; i < verts.length - 1; i++) {
    const prev = pass[pass.length - 1];
    const curr = verts[i];
    const next = verts[i + 1];
    const collinear =
      (prev.x === curr.x && curr.x === next.x) ||
      (prev.y === curr.y && curr.y === next.y);
    if (!collinear) pass.push(cloneVert(curr));
  }
  pass.push(cloneVert(verts[verts.length - 1]));
  const out = [pass[0]];
  for (let i = 1; i < pass.length; i++) {
    const prev = out[out.length - 1];
    if (pass[i].x !== prev.x || pass[i].y !== prev.y) out.push(pass[i]);
  }
  return out;
}

// On-grid split coordinate nearest the true midpoint of [a, b], stepped
// inward by a cell if snapping lands on/past an endpoint.
function onGridSplit(a, b, site) {
  const lo = Math.min(a, b), hi = Math.max(a, b);
  const trueMid = (a + b) / 2;
  if (!site || typeof site.snapValue !== 'function') return trueMid;
  let m = site.snapValue(trueMid);
  const step = (typeof site.gridSnapStepMm === 'number' && site.gridSnapStepMm > 0)
    ? site.gridSnapStepMm
    : null;
  if (m > lo && m < hi) return m;
  if (!step) return trueMid;
  if (m <= lo) m = lo + step;
  else if (m >= hi) m = hi - step;
  return (m > lo && m < hi) ? m : trueMid;
}

function inferLeadingAxis(verts) {
  if (!verts || verts.length < 2) return 'x';
  if (verts[0].y === verts[1].y) return 'x';
  if (verts[0].x === verts[1].x) return 'y';
  return 'x';
}

function cloneVert(v) { return { x: v.x, y: v.y }; }
function cloneVerts(verts) { return (verts || []).map(v => ({ x: v.x, y: v.y })); }

function vertsEqual(a, b) {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i].x !== b[i].x || a[i].y !== b[i].y) return false;
  }
  return true;
}

function renderPhantomHandle(ctx, left, top, isMid) {
  const r = isMid ? 5 : 4;
  ctx.save();
  ctx.fillStyle = '#3a8dff';
  ctx.beginPath();
  ctx.arc(left, top, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

register(Trace.kind, Trace);
