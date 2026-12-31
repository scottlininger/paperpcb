// Right-click → "Convert to Component…". Turns a flat selection (a board
// image / drawing + Pin entities + Text labels) into a reusable component:
// the non-pin/non-text parts are rasterized to an embedded PNG, pins/labels
// become offsets from the selection centre, the def is registered in the
// runtime Custom catalog (and offered as a JSON download), and the selection
// is swapped for a real Component instance — all undoable.
//
import Modal from './Modal.mjs';

// v1 scope: top-level selected objects only. Converting an arbitrary nested
// group / re-rasterizing vector art inside a group is deferred (see
// COMPONENTS_PLAN open questions). Pin detection is automatic (existing Pin
// entities); a manual "this shape is a pad" picker is future work.

const RASTER_PX_PER_MM = 24;   // offscreen render resolution

function slug(s) {
  return String(s || 'component').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'component';
}

// First pin's offset from the bbox center — the same (x, y) we write
// into def.pins[0]. Returns null when there are no pins, so callers can
// fall back to the bbox top-left corner for entity-less footprints.
// pinFinds entries already carry world (x, y) — see findPinLeaves.
function pinAnchor(pinFinds, center) {
  if (!pinFinds.length) return null;
  return { x: pinFinds[0].x - center.x, y: pinFinds[0].y - center.y };
}

// Recursively walk objects (descending into Fabric.Groups) and emit one
// entry per pin leaf with its world-space center. Lets "Convert to
// Component" reach pins nested inside a user-created group (the
// "Cmd+G then right-click → Convert" workflow). Same composed-matrix
// math as EditorSite.worldEntityOriginOf — but we also need the leaf's
// .data here to build def.pins, not just a world point.
function findPinLeaves(objects, Fabric) {
  const out = [];
  const visit = (obj, parentMatrix) => {
    if (obj.type === 'group' && Array.isArray(obj._objects)) {
      const own = obj.calcOwnMatrix();
      const m = parentMatrix
        ? Fabric.util.multiplyTransformMatrices(parentMatrix, own)
        : obj.calcTransformMatrix();
      for (const child of obj._objects) visit(child, m);
      return;
    }
    if (obj.data?.kind !== 'pin') return;
    // Pin shape has originX/Y='center' so (left, top) IS its center in
    // its parent frame. Compose with parentMatrix for world coords.
    const local = new Fabric.Point(obj.left ?? 0, obj.top ?? 0);
    const w = parentMatrix
      ? Fabric.util.transformPoint(local, parentMatrix)
      : local;
    out.push({ data: obj.data, x: w.x, y: w.y });
  };
  for (const obj of objects) visit(obj, null);
  return out;
}

// True for a Fabric.Group whose every descendant leaf is a pin. Used
// to exclude pin-only groups from `parts` so we don't bake their pin
// circles into the rasterized image on top of the real Pin entities.
function isPinOnlyGroup(obj) {
  if (obj.type !== 'group' || !Array.isArray(obj._objects)) return false;
  if (!obj._objects.length) return false;
  for (const child of obj._objects) {
    if (child.data?.kind === 'pin') continue;
    if (isPinOnlyGroup(child)) continue;
    return false;
  }
  return true;
}

// Scene-space (mm) bbox union of objects.
function unionBBox(objects) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const o of objects) {
    const r = o.getBoundingRect();
    minX = Math.min(minX, r.left);
    minY = Math.min(minY, r.top);
    maxX = Math.max(maxX, r.left + r.width);
    maxY = Math.max(maxY, r.top + r.height);
  }
  return { minX, minY, maxX, maxY, w: maxX - minX, h: maxY - minY };
}

async function rasterize(site, parts, box) {
  const F = site.Fabric;
  const mult = RASTER_PX_PER_MM;
  const sc = new F.StaticCanvas(undefined, {
    width: Math.max(1, Math.round(box.w * mult)),
    height: Math.max(1, Math.round(box.h * mult)),
    backgroundColor: '',
  });
  sc.setViewportTransform([mult, 0, 0, mult, -box.minX * mult, -box.minY * mult]);
  const clones = await Promise.all(parts.map(p => p.clone()));
  clones.forEach(c => sc.add(c));
  sc.renderAll();
  const url = sc.toDataURL({ format: 'png' });
  sc.dispose();
  return url;
}

// Build a component definition from a selection. Pure-ish: no canvas
// mutation, returns { def, origin }.
export async function buildDefinitionFromSelection(site, objects, opts = {}) {
  const name = opts.name || 'My Component';
  const category = opts.category || 'custom';

  // Pin extraction is deep — a selection may include groups whose
  // children are pins (the user's "Group then Convert" workflow).
  // Text and parts stay top-level, but pin-only groups are excluded
  // from `parts` so their visible pin circles don't get rasterized
  // into the bitmap on top of the real Pin entities.
  const pinFinds = findPinLeaves(objects, site.Fabric);
  const texts = objects.filter(o => o.data?.kind === 'text' ||
    o.type === 'i-text' || o.type === 'text');
  const parts = objects.filter(o =>
    o.data?.kind !== 'pin' &&
    !texts.includes(o) &&
    !isPinOnlyGroup(o));

  const box = unionBBox(objects);
  // World bbox center: the local frame buildGroup uses (image at local
  // 0,0). Pin/label offsets are relative to it.
  const center = { x: box.minX + box.w / 2, y: box.minY + box.h / 2 };

  const embed = parts.length
    ? await rasterize(site, parts, box)
    // No drawable parts (pins-only footprint): a transparent frame.
    : transparentPng();

  const def = {
    id: `${slug(name)}-${Date.now().toString(36)}`,
    name,
    meta: category,
    icon: 'memory',
    category,
    image: { embed, w: box.w || 1, h: box.h || 1 },
    // Logical origin = the snap reference. When pins are present, use
    // the first pin's center (in the bbox-centered local frame, matching
    // def.pins[0]) so live-drag and component-drop grid-snap land on a
    // pin — the only zoom-invariant, grid-meaningful reference in a
    // footprint. Pinless conversions (text-only, raster-only) keep the
    // historical bbox-top-left default.
    origin: pinAnchor(pinFinds, center) ?? { x: -box.w / 2, y: -box.h / 2 },
    pins: pinFinds.map((p, i) => ({
      key: p.data?.key || String(i + 1),
      x: p.x - center.x,
      y: p.y - center.y,
      d: p.data?.diameter,
    })),
    labels: texts.map(t => {
      const c = t.getCenterPoint();
      return {
        x: c.x - center.x, y: c.y - center.y,
        text: t.text, fontSize: t.fontSize,
      };
    }),
    params: [],
  };
  // Rotation: only when the wizard chose a concrete policy; "Rotate
  // freely" omits the field (absent ⇒ free).
  if (opts.rotationSnap === 0 || opts.rotationSnap === 45 ||
      opts.rotationSnap === 90) {
    def.rotationSnap = opts.rotationSnap;
  }
  return { def, origin: center };
}

// Full flow: build def, register it Custom, swap the selection for a live
// instance (undoable), and hand back a JSON blob the caller can download.
export async function convertSelectionToComponent(site, objects, opts = {}) {
  // Drop any ActiveSelection first so members report world (not
  // selection-local) coords while we measure — same hazard the clipboard
  // guards against.
  site.fabric.discardActiveObject();
  site.fabric.requestRenderAll();

  const { def, origin } = await buildDefinitionFromSelection(site, objects, opts);

  site.componentLibrary.addCustom({
    id: def.id, name: def.name, meta: def.meta, icon: def.icon,
    category: def.category, def,
  });
  site.refreshComponentCatalog?.();

  const c = site.fabric;
  // The new instance gets fresh pin ids, so any trace bonded to a converted
  // pin can't survive (strict pin-to-pin) — cascade-delete it as part of the
  // same undoable convert. (Remapping the wiring onto the new pins is a
  // possible future enhancement.)
  const set = new Set(objects);
  for (const t of site.tracesBondedToPinsUnder(objects)) set.add(t);
  const removed = [...set];
  const inst = await site.componentLibrary.instantiate(def.id);
  inst.shape.set({ left: origin.x, top: origin.y });
  inst.shape.setCoords();

  const apply = () => {
    c.discardActiveObject();
    removed.forEach(o => c.remove(o));
    c.add(inst.shape);
    site.bondRegistry.rebuildFromData();
    c.requestRenderAll();
  };
  const revert = () => {
    c.discardActiveObject();
    c.remove(inst.shape);
    removed.forEach(o => c.add(o));
    site.bondRegistry.rebuildFromData();
    for (const o of removed) {
      if (o.data?.kind === 'trace' && o.entity) o.entity.deriveAndApply();
    }
    site.restackByLayer();
    c.requestRenderAll();
  };

  apply();
  c.setActiveObject(inst.shape);
  c.requestRenderAll();

  site.commandStack.push({ label: 'Convert to Component', do: apply, undo: revert });

  return { instance: inst, def };
}

function transparentPng() {
  return 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAAB' +
         'CAYAAAAfFcSJAAAAC0lEQVR4nGNgAAIAAAUAAeImBZsAAAAASUVORK5CYII=';
}

// Minimal modal: name + category, then convert. Pin/label detection is
// automatic; a manual pad picker is future work.
export default class ConvertWizard {
  constructor({ site }) {
    this.site = site;
    this._objects = null;
  }

  open(objects) {
    if (!objects || !objects.length) return;
    this._objects = objects;
    if (!this._modal) {
      this._modal = new Modal({ site: this.site, label: 'Convert to Component' });
      this._modal.setContent(this._buildContent());
      this._wire();
    }
    this._form().querySelector('#ccName').value = 'My Component';
    this._form().querySelector('#ccCategory').value = 'custom';
    this._form().querySelector('#ccRotation').value = '90';
    this._modal.open();
  }

  _form() { return this._modal._dialog; }

  _buildContent() {
    const root = document.createElement('div');
    root.className = 'pcb-convert-wizard';
    root.innerHTML = `
      <div class="pcb-param-grid">
        <label class="pcb-param-label">Name</label>
        <div class="pcb-param-control">
          <sl-input id="ccName" size="small" value="My Component"></sl-input>
        </div>
        <label class="pcb-param-label">Category</label>
        <div class="pcb-param-control">
          <sl-input id="ccCategory" size="small" value="custom"></sl-input>
        </div>
        <label class="pcb-param-label">Rotation</label>
        <div class="pcb-param-control">
          <sl-select id="ccRotation" size="small" value="90" hoist>
            <sl-option value="0">No rotation allowed</sl-option>
            <sl-option value="90">Snap to 90 degrees</sl-option>
            <sl-option value="45">Snap to 45 degrees</sl-option>
            <sl-option value="free">Rotate freely</sl-option>
          </sl-select>
        </div>
      </div>
      <div class="pcb-convert-actions">
        <sl-button id="btnConvertCancel" size="small">Cancel</sl-button>
        <sl-button id="btnConvert" size="small" variant="primary">Convert</sl-button>
      </div>`;
    return root;
  }

  _wire() {
    const root = this._modal._dialog;
    root.querySelector('#btnConvertCancel').addEventListener('click',
      () => this._modal.close());
    root.querySelector('#btnConvert').addEventListener('click', async () => {
      const name = root.querySelector('#ccName').value.trim() || 'My Component';
      const category = root.querySelector('#ccCategory').value.trim() || 'custom';
      const rsel = root.querySelector('#ccRotation').value;
      const rotationSnap = rsel === 'free' ? undefined : Number(rsel);
      this._modal.close();
      try {
        const { def } = await convertSelectionToComponent(
          this.site, this._objects, { name, category, rotationSnap });
        downloadJSON(def, `${def.id}.json`);
        this.site.toast('Added to Custom', 'memory');
      } catch (err) {
        console.warn('[convert] failed', err);
        this.site.toast('Convert failed', 'error');
      }
    });
  }
}

function downloadJSON(obj, filename) {
  const blob = new Blob([JSON.stringify(obj, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}
