// Top-level controller for the editor. startstudio.mjs creates it and calls
// start(), which runs an async init() that writes the entire shell to
// document.body, mounts Fabric, and wires the tools + input manager together.
//
// Every cross-module reference lives on the site instance: site.fabric (the
// fabric.Canvas), site.Fabric (the fabric namespace), site.menus, site.tools,
// site.commandStack, site.inputManager, site.components. Tools and managers
// receive `{ site }` in their constructor and reach back through there.

import { fabric } from './deps.mjs';

import menus from './menus.mjs';
import tools from './tools.mjs';
import CommandStack from './CommandStack.mjs';
import ContextMenu from './ContextMenu.mjs';
import Clipboard from './Clipboard.mjs';
import InputManager from './InputManager.mjs';
import ShortcutsModal from './ShortcutsModal.mjs';
import AboutModal from './AboutModal.mjs';
import SettingsModal from './SettingsModal.mjs';
import VideoModal from './VideoModal.mjs';
import Inspector from './Inspector.mjs';
import { formatShortcut } from './formatShortcut.mjs';
import ZoomTool from './tools/ZoomTool.mjs';
import PanTool from './tools/PanTool.mjs';
import DragController from './DragController.mjs';
import BondRegistry from './BondRegistry.mjs';
import ComponentLibrary from './ComponentLibrary.mjs';
import ConvertWizard from './ConvertToComponent.mjs';
import KicadImporter from './KicadImport.mjs';
import PartFinder from './PartFinder.mjs';
import { adopt as adoptEntity } from './entities/registry.mjs';
import { layerRank } from './layers.mjs';
import { safeIconName } from './text.mjs';
import { checkObjects } from './documentcheck.mjs';
import AccountButton from './AccountButton.mjs';
import BoardSaver from './BoardSaver.mjs';
import BoardList from './BoardList.mjs';
import { DEFAULT_BOARD_NAME, MAX_BOARD_NAME_LENGTH, cleanBoardName } from './Boards.mjs';
import { isId, newId } from './storeKeys.mjs';
import { PRODUCT_NAME } from './config.mjs';
import { PX_PER_MM, DEFAULT_GRID_MM, DEFAULT_ZOOM, formatLength, mmToIn } from './units.mjs';

export default class EditorSite {
  // `auth` is an Auth and `store` a Store, or stand-ins with the same
  // methods, or null when there is nothing to sign in to (startstudio.mjs).
  // `makeGoogle` stands in for Google's One Tap in the tests.
  constructor({ auth = null, store = null, makeGoogle } = {}) {
    this.auth = auth;
    this.store = store;
    this.makeGoogle = makeGoogle;
    this.Fabric = fabric;
    this.menus = menus;
    // Catalog entries; populated from the ComponentLibrary manifest once
    // init() has loaded it (see below).
    this.components = [];
    this.tools = {};
    this.currentTool = null;
    this.displayUnit = 'mm';

    // Snap to grid. Storage is always mm; step defaults to DEFAULT_GRID_MM
    // (2.54mm perfboard pitch). A tool can temporarily override the step
    // via setGridSnapOverrideMm() in its activate()/deactivate() — e.g. a
    // future Trace tool wanting half-grid.
    this.gridSnapEnabled = true;
    this._gridSnapOverrideMm = null;

    // Set by start(): resolves when the editor is ready to use.
    this.ready = null;
  }

  // Starts the editor, once. Holds the init promise so tests (and any other
  // async caller) can `await site.ready` instead of polling.
  start() {
    this.ready ??= this.init();
    return this.ready;
  }

  async init() {
    this._renderShell();
    // The logo's address is worked out from this module, so the page that
    // hosts the editor can sit in any folder (the tests' page does).
    document.querySelector('.pcb-logo').src = new URL('../img/paperpcb.svg', import.meta.url).href;
    this._renderMenus();
    this._mountFabric();

    this.commandStack = new CommandStack({
      onChange: () => {
        this._refreshMenuEnabled();
        // Every edit goes through the command stack, so this is where a
        // saved board learns it has changed (research/studio/DATA.md
        // "Saving").
        this.boardSaver?.touch();
      },
    });
    this.contextMenu = new ContextMenu({ site: this });
    this.clipboard = new Clipboard({ site: this });

    // Construct modals eagerly so Shoelace's autoloader upgrades sl-dialog
    // during boot. If we wait until first open, the dialog element enters
    // the DOM unupgraded and the open animation kicks off mid-upgrade —
    // looks like a flash-slide from the right. Subsequent opens are clean.
    this._shortcutsModal = new ShortcutsModal({ site: this });
    this._aboutModal = new AboutModal({ site: this });
    this._settingsModal = new SettingsModal({ site: this });
    this._videoModal = new VideoModal({ site: this });

    // Same rationale as the modals: Shoelace fetches a component's module
    // + styles the first time its tag lands in the DOM. Doing that on the
    // first real toast (or first Convert wizard open, or first select-type
    // Inspector param) causes a visible reflow pop. Force the upgrades
    // now with throwaway, hidden elements; remove each once its
    // definition is registered. sl-select also needs sl-option because
    // <sl-option> children are upgraded eagerly when the parent connects.
    for (const tag of ['sl-alert', 'sl-select', 'sl-option']) {
      const el = document.createElement(tag);
      el.className = 'pcb-preload';
      document.body.appendChild(el);
      customElements.whenDefined(tag).then(() => el.remove());
    }

    this.inspector = new Inspector({ site: this });

    // Not awaited: who is signed in can arrive after the editor is ready.
    this.accountButton = new AccountButton({
      site: this, auth: this.auth, element: document.getElementById('accountButton'), makeGoogle: this.makeGoogle,
    });
    this.accountReady = this.accountButton.start();

    // Not awaited either: it opens the board the address names once Auth
    // knows who is signed in.
    this.boardSaver = new BoardSaver({
      site: this, auth: this.auth, store: this.store, element: document.getElementById('saveStatus'),
    });
    this.boardList = new BoardList({ site: this, saver: this.boardSaver });
    this.boardsReady = this.boardSaver.start();

    for (const [id, Klass] of Object.entries(tools)) {
      this.tools[id] = new Klass({ site: this });
    }

    // Zoom and Pan are *services*, not toolbar tools. InputManager dispatches
    // wheel / pinch / touch / spacebar / middle-mouse gestures to them in
    // parallel with the normal pointer flow to currentTool.
    this.zoom = new ZoomTool({ site: this });
    this.pan  = new PanTool({ site: this });

    this.dragController = new DragController({ site: this });
    // BondRegistry wires its own Fabric listeners, so it must be
    // constructed AFTER _mountFabric.
    this.bondRegistry = new BondRegistry({ site: this });

    // Component catalog. Loaded before the sidebar renders so cards reflect
    // the real manifest (Phase 2); Phase 1 only needs it reachable for
    // instantiation + tests.
    this.componentLibrary = new ComponentLibrary({ site: this });
    await this.componentLibrary.load();
    this.components = this.componentLibrary.list();
    this._convertWizard = new ConvertWizard({ site: this });
    this._kicadImporter = new KicadImporter({ site: this });
    this.partFinder = new PartFinder({ site: this });

    this._renderToolbar();
    this._renderSidebar();
    this._wireSearch();
    this._wireComponentTabs();
    this._wireHeader();

    this.inputManager = new InputManager({ site: this });
    this._registerMenuShortcuts();
    this._wireSelectionChange();
    this._refreshMenuEnabled();

    this.setTool('select');

    await this._hideBootOverlay();

    // Shoelace measures the active-tab underline during its first render,
    // which here completes behind the boot overlay before web fonts
    // settle — it leaves the indicator at display:none even though the
    // tab is active. Now that fonts are ready (boot overlay awaited
    // document.fonts.ready) and the element has stable layout, force one
    // re-sync so the underline appears under the default tab.
    const tabs = document.querySelector('.pcb-component-tabs');
    await tabs?.updateComplete;
    tabs?.syncIndicator?.();
  }

  // Subscribe to Fabric selection events so any menu item declaring an
  // enabled(site) predicate gets re-evaluated whenever the selection
  // changes. Pairs with CommandStack onChange and Clipboard's manual
  // refresh calls for a complete picture of menu state.
  _wireSelectionChange() {
    const refresh = () => {
      this._refreshMenuEnabled();
      this._refreshTraceSelectionStyle();
      this.inspector?.onSelectionChanged(this.fabric.getActiveObjects());
    };
    this.fabric.on('selection:created', refresh);
    this.fabric.on('selection:updated', refresh);
    this.fabric.on('selection:cleared', refresh);
  }

  // 5d: a selected trace draws a fatter, softened, translucent
  // outline-glow hugging the actual polyline (see
  // Trace._installGlowRenderer) instead of the loose bounding-box
  // rectangle. We just toggle `shape.__traceGlow` here on every
  // selection change; the trace's wrapped _render does the drawing.
  // Tunable via `site.traceSelectionGlow = { color, blur, extraMm }`.
  //   - color:   stroke + shadow colour of the glow pass
  //   - blur:    2D-context shadow blur (px) for the soft halo
  //   - extraMm: how much wider than the copper the glow stroke is
  _refreshTraceSelectionStyle() {
    if (!this.fabric) return;
    const glow = this.traceSelectionGlow ||
      (this.traceSelectionGlow = {
        color: 'rgba(178, 144, 217, 0.85)', blur: 10, extraMm: 1.4,
      });
    const active = new Set(this.fabric.getActiveObjects());
    let dirty = false;
    for (const obj of this.fabric.getObjects()) {
      if (obj.data?.kind !== 'trace') continue;
      const want = active.has(obj) ? glow : null;
      if (obj.__traceGlow !== want) {
        obj.__traceGlow = want;
        obj.dirty = true;
        dirty = true;
      }
    }
    if (dirty) this.fabric.requestRenderAll();
  }

  // Walk every menu item and toggle its sl-menu-item disabled attribute to
  // match its enabled(site) predicate. Items without a predicate are left
  // alone. Cheap enough to run on any state change.
  _refreshMenuEnabled() {
    if (!this.menus) return;
    for (const menu of Object.values(this.menus)) {
      for (const item of Object.values(menu.items)) {
        if (item.separator || !item.element) continue;
        if (typeof item.enabled !== 'function') continue;
        item.element.toggleAttribute('disabled', !item.enabled(this));
      }
    }
  }

  // Hold the dark spinner overlay up until web fonts load and the Shoelace
  // components we actually use have upgraded, so the user never sees raw
  // <sl-*> tags flash into styled controls.
  async _hideBootOverlay() {
    const overlay = document.getElementById('bootOverlay');
    if (!overlay) return;

    const needed = ['sl-button', 'sl-icon-button', 'sl-icon', 'sl-dropdown',
                    'sl-menu', 'sl-menu-item', 'sl-divider', 'sl-input',
                    'sl-switch', 'sl-button-group', 'sl-dialog',
                    'sl-tab-group', 'sl-tab', 'sl-tooltip'];

    try {
      await Promise.all([
        document.fonts ? document.fonts.ready : Promise.resolve(),
        ...needed.map(tag => customElements.whenDefined(tag)),
      ]);
    } catch {}

    // Let the browser commit one layout with the final fonts + components.
    await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));

    overlay.classList.add('hidden');
    setTimeout(() => overlay.remove(), 300);
  }

  // ------------- Public API -------------

  setTool(id) {
    const tool = this.tools[id];
    if (!tool) return;

    if (tool.momentary) {
      tool.perform();
      this._flashButton(tool);
      return;
    }

    if (this.currentTool === tool) return;

    if (this.currentTool) this.currentTool.deactivate();
    this.currentTool = tool;
    tool.activate();
    this._updateToolbarActive();
  }

  get gridSnapStepMm() {
    return this._gridSnapOverrideMm ?? DEFAULT_GRID_MM;
  }

  setGridSnapEnabled(on) {
    this.gridSnapEnabled = !!on;
  }

  // Tools call this in activate()/deactivate() to widen or tighten the
  // step while they're current. Pass null to clear the override.
  setGridSnapOverrideMm(mm) {
    this._gridSnapOverrideMm = (typeof mm === 'number' && mm > 0) ? mm : null;
  }

  snapValue(v) {
    if (!this.gridSnapEnabled) return v;
    const step = this.gridSnapStepMm;
    return Math.round(v / step) * step;
  }

  snapPoint(x, y) {
    return { x: this.snapValue(x), y: this.snapValue(y) };
  }

  // Returns the translation needed to move an anchor point onto the grid.
  // Used for paste + component-drop where we want to translate a group
  // rigidly so relative offsets are preserved.
  snapDelta(anchorX, anchorY) {
    if (!this.gridSnapEnabled) return { dx: 0, dy: 0 };
    const s = this.snapPoint(anchorX, anchorY);
    return { dx: s.x - anchorX, dy: s.y - anchorY };
  }

  // First-entity world-space origin walk. Returns world coords of the
  // first descendant whose .entity.getOrigin() is defined (Pin.getOrigin
  // returns the copper center), composed through any enclosing group's
  // transform. Returns null if no such descendant exists — callers fall
  // back to a bbox reference. Shared by Clipboard paste and SelectTool
  // drag so the snap anchor is identical across both paths.
  //
  // Why world coords: pins inside a group store left/top in group-local
  // space. To produce a snap delta we can add to the group's own
  // left/top, we need the pin's center in world space. Composing with
  // group.calcTransformMatrix() is independent of the pin's scaleX/Y,
  // so the anchor is stable across zoom (Pin.onZoomChanged changes the
  // pin's scale only — never the group's transform).
  worldEntityOriginOf(obj) {
    const Fabric = this.Fabric;
    if (!obj) return null;
    if (obj.entity?.getOrigin) {
      const o = obj.entity.getOrigin();
      return { x: o.x, y: o.y };
    }
    const children = Array.isArray(obj._objects) ? obj._objects : null;
    if (!children) return null;
    for (const child of children) {
      if (child.entity?.getOrigin) {
        const local = child.entity.getOrigin();
        const world = Fabric.util.transformPoint(
          new Fabric.Point(local.x, local.y),
          obj.calcTransformMatrix(),
        );
        return { x: world.x, y: world.y };
      }
      const nested = this.worldEntityOriginOf(child);
      if (nested) {
        const world = Fabric.util.transformPoint(
          new Fabric.Point(nested.x, nested.y),
          obj.calcTransformMatrix(),
        );
        return { x: world.x, y: world.y };
      }
    }
    return null;
  }

  setDisplayUnit(unit) {
    if (unit !== 'mm' && unit !== 'in') return;
    if (this.displayUnit === unit) return;
    this.displayUnit = unit;
    this._refreshUnitReadouts();
  }

  // Called whenever the viewport scale changes (ZoomTool, Reset View,
  // initial mount). Fans the new scale out to entities that clamp their
  // visual size to zoom.
  _onZoomChanged() {
    this._broadcastZoomToEntities();
  }

  // Fan out the current viewport scale to every entity that wants to react
  // to zoom (e.g. Pin clamps its visual size to MIN_SCREEN_PX). Recurses
  // into Fabric Groups so entities nested inside a group still rescale —
  // a top-level walk would leave grouped pins frozen at whatever scale
  // they carried when the group was formed. Memoized on the last broadcast
  // value so the per-frame after:render hook is cheap when zoom hasn't
  // changed.
  _broadcastZoomToEntities() {
    if (!this.fabric) return;
    const total = this.fabric.getZoom();
    if (this._lastBroadcastZoom === total) return;
    this._lastBroadcastZoom = total;
    const visit = (obj) => {
      obj.entity?.onZoomChanged?.(total);
      if (Array.isArray(obj._objects)) {
        for (const child of obj._objects) visit(child);
        // Children just changed their scale; the parent group's cached
        // bounding box (width/height computed at group-time) is now stale.
        // Without a relayout, hit-testing matches the old hull — a giant
        // invisible click target after zoom-in, or missed clicks after
        // zoom-out. Fabric v6's triggerLayout reruns the layout manager.
        obj.triggerLayout?.();
        obj.setCoords();
      }
    };
    for (const obj of this.fabric.getObjects()) visit(obj);
  }

  // Read Fabric's viewport transform and write CSS variables on .pcb-canvas
  // so the radial-gradient dot grid pans + zooms with the document. Wired
  // to Fabric's 'after:render' event in _mountFabric().
  _syncGrid() {
    const vt = this.fabric.viewportTransform;
    if (!vt || !this._canvasEl) return;

    const scale = vt[0];                     // px-per-mm * user zoom
    const sizePx = scale * DEFAULT_GRID_MM;  // current grid spacing on screen
    if (!Number.isFinite(sizePx) || sizePx <= 0) return;

    // Keep the offset within one cell so we never write huge values.
    // Shift back by half a cell so the radial-gradient's centered dot
    // lands on the snap anchor (world multiple of DEFAULT_GRID_MM)
    // rather than half a step away from it.
    const half = sizePx / 2;
    const ox = ((vt[4] - half) % sizePx + sizePx) % sizePx;
    const oy = ((vt[5] - half) % sizePx + sizePx) % sizePx;

    // Fade out when the grid is unhelpful (too dense, or absurdly sparse).
    let opacity = 1;
    if (sizePx < 6)        opacity = Math.max(0, (sizePx - 3) / 3);
    else if (sizePx > 120) opacity = Math.max(0, 1 - (sizePx - 120) / 120);

    // Grow the dot radius when zoomed past 100% so the dots scale up with
    // the spacing. Below 100% they stay at their baseline thickness so
    // they don't smear into solid noise when zoomed out.
    const userZoom = scale / PX_PER_MM;
    const dotRadius = 0.75 * Math.max(1, userZoom);

    const el = this._canvasEl;
    el.style.setProperty('--pcb-grid-size',       `${sizePx}px`);
    el.style.setProperty('--pcb-grid-offset-x',   `${ox}px`);
    el.style.setProperty('--pcb-grid-offset-y',   `${oy}px`);
    el.style.setProperty('--pcb-grid-opacity',    `${opacity}`);
    el.style.setProperty('--pcb-grid-dot-radius', `${dotRadius}px`);
  }

  _refreshUnitReadouts() {
    const gridLabel = document.getElementById('gridLabel');
    if (gridLabel) {
      gridLabel.textContent = this.displayUnit === 'in'
        ? `${mmToIn(DEFAULT_GRID_MM).toFixed(3)}in`
        : formatLength(DEFAULT_GRID_MM, 'mm');
    }
  }

  newDocument() {
    this.fabric.clear();
    this.fabric.backgroundColor = '';
    this.commandStack.clear();
    this.fabric.requestRenderAll();
  }

  selectAll() {
    const objs = this.fabric.getObjects();
    if (!objs.length) return;
    this.fabric.discardActiveObject();
    const sel = objs.length === 1
      ? objs[0]
      : new this.Fabric.ActiveSelection(objs, { canvas: this.fabric });
    this.fabric.setActiveObject(sel);
    this.fabric.requestRenderAll();
  }

  openShortcutsModal() {
    this._shortcutsModal.open();
  }

  openAboutModal() {
    this._aboutModal.open();
  }

  openSettingsModal() {
    this._settingsModal.open();
  }

  // Transient notification via Shoelace's sl-alert toast stack (positioned
  // top-center in CSS). `icon` is an optional Material Symbols name.
  // Message is set as text (never innerHTML) so it can't inject markup.
  toast(message, icon) {
    const alert = document.createElement('sl-alert');
    alert.variant = 'primary';
    alert.closable = true;
    alert.duration = 2500;
    if (icon) {
      const ic = document.createElement('sl-icon');
      ic.setAttribute('slot', 'icon');
      ic.setAttribute('name', icon);
      alert.appendChild(ic);
    }
    alert.appendChild(document.createTextNode(message));
    document.body.appendChild(alert);
    // sl-alert is created on the fly; the Shoelace autoloader upgrades it
    // once it lands in the DOM. toast() lives on the upgraded prototype,
    // so wait for the definition before calling it (toast() removes the
    // element itself after it hides — no manual cleanup needed).
    customElements.whenDefined('sl-alert').then(() => alert.toast());
  }

  // ---- Master-file persistence ----
  //
  // The whole layout is just every top-level Fabric object serialized with
  // its `data`. Component instances already carry a self-contained,
  // asset-embedded snapshot (data.def + data-URL image src), and
  // RasterImage keeps its bitmap in `src` as a data URL — so the document
  // is portable with no library access and needs no separate embed pass.

  static FILE_FORMAT = 'paperpcb';
  // The one version there is. A file of any other version is refused: no
  // older format is read (research/studio/ARCHITECTURE.md "The file").
  static FILE_VERSION = 1;

  serializeDocument() {
    return {
      format: EditorSite.FILE_FORMAT,
      version: EditorSite.FILE_VERSION,
      unit: 'mm',
      objects: this.serializeObjects(),
    };
  }

  // Every top-level object as JSON, with its `data`, placed where it is on
  // the board. Through the canvas rather than each object's own toObject():
  // while several objects are selected together their left/top are relative
  // to the selection, and the canvas puts them back in board coordinates.
  serializeObjects() {
    return this.fabric.getObjects().map(o => this.fabric._toObject(o, 'toObject', ['data']));
  }

  // The board's name, as the header shows it.
  get boardName() {
    return cleanBoardName(document.getElementById('boardName')?.value);
  }

  set boardName(name) {
    const el = document.getElementById('boardName');
    if (el) el.value = cleanBoardName(name);
  }

  // Gives a top-level object its id, data.oid, when it has none, or has one
  // another object on the canvas already holds (a paste, or a file that
  // repeats one). Saved boards keep one record per id
  // (research/studio/DATA.md "Ids").
  _ensureObjectId(obj) {
    const oid = obj.data?.oid;
    if (isId(oid) && !this.fabric.getObjects().some(o => o !== obj && o.data?.oid === oid)) return;
    obj.data = { ...obj.data, oid: newId() };
  }

  // Replace the canvas with a parsed document. Async: enlivenObjects has to
  // decode images. Mirrors Clipboard's enliven→adopt path so entities + their
  // grouped children re-bind. Starts a clean history (an opened file is a
  // fresh baseline, not an undoable edit).
  async loadDocument(doc) {
    if (!doc || doc.format !== EditorSite.FILE_FORMAT || !Array.isArray(doc.objects)) {
      throw new Error(`Not a ${PRODUCT_NAME} document`);
    }
    if (doc.version !== EditorSite.FILE_VERSION) {
      throw new Error(`A ${PRODUCT_NAME} document of a version this editor does not read`);
    }
    // Throws when the file holds anything the editor would not have written
    // (research/studio/SECURITY.md "Opened files"), before the canvas is
    // cleared: a refused file leaves the open board as it was.
    checkObjects(doc.objects);
    this.newDocument();
    const added = await this.Fabric.util.enlivenObjects(doc.objects);
    for (const obj of added) {
      adoptEntity(obj, this);
      obj.entity?.onZoomChanged?.(this.fabric.getZoom());
      obj.setCoords();
      this.fabric.add(obj);
    }

    // Pin ids are preserved on load (Pin.adopt), so bonds can be rebuilt
    // from each trace's persisted endpoints. Strict invariant: drop any
    // trace whose two pins aren't both present (a corrupt file),
    // then re-derive the survivors' geometry from the loaded pin centers and
    // restore the trace-on-top layering.
    for (const obj of added) {
      if (obj.data?.kind !== 'trace') continue;
      const eps = obj.data?.endpoints || [];
      const a = this.bondRegistry.findPinShapeById(eps[0]?.pinId);
      const b = this.bondRegistry.findPinShapeById(eps[1]?.pinId);
      if (!a || !b) this.fabric.remove(obj);
    }
    this.bondRegistry.rebuildFromData();
    for (const obj of this.fabric.getObjects()) {
      if (obj.data?.kind === 'trace' && obj.entity) obj.entity.deriveAndApply();
    }
    this.restackByLayer();

    this.fabric.requestRenderAll();
    this.commandStack.clear();
    return this.fabric.getObjects();
  }

  _projectName() {
    return this.boardName.replace(/[^\w.-]+/g, '_');
  }

  saveToFile() {
    const blob = new Blob([JSON.stringify(this.serializeDocument())],
      { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${this._projectName()}.paperpcb.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 0);
    this.toast('Design saved!', 'save');
  }

  // File ▸ Save: to the person's boards, or to a file when there is no
  // account to save to.
  save() { return this.boardSaver.save(); }

  // File ▸ New.
  async newBoard() {
    if (this.boardSaver.enabled) {
      await this.boardSaver.newBoard();
    } else {
      this.newDocument();
      this.boardName = DEFAULT_BOARD_NAME;
    }
  }

  // File ▸ Open: My boards, or a file when there is no account.
  openBoards() {
    if (this.boardSaver.enabled) this.boardList.open();
    else this.openFromFile();
  }

  openFromFile() {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json,application/json';
    input.addEventListener('change', () => {
      const file = input.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = async () => {
        try {
          // Through the saver, so a file never lands on top of a saved
          // board and overwrites it.
          await this.boardSaver.openFile(JSON.parse(reader.result));
          this.toast('Design opened', 'folder_open');
        } catch (err) {
          console.warn('[open] load failed', err);
          this.toast('Could not open that file', 'error');
        }
      };
      reader.readAsText(file);
    });
    input.click();
  }

  // Reset View / Reset Zoom returns to the default design zoom
  // (PX_PER_MM × DEFAULT_ZOOM = 150%), not the identity transform —
  // see the unit-system note in CLAUDE.md.
  resetView() {
    const z = PX_PER_MM * DEFAULT_ZOOM;
    this.fabric.setViewportTransform([z, 0, 0, z, 0, 0]);
    this._onZoomChanged();
  }

  deleteSelection() {
    const objs = this.fabric.getActiveObjects();
    if (!objs.length) return;
    this.deleteObjects(objs);
  }

  // Ids of every pin under a set of objects (the objects themselves if pins,
  // plus pins nested in component/plain groups).
  _pinIdsUnder(objs) {
    const ids = new Set();
    const visit = (o) => {
      if (o?.data?.kind === 'pin' && o.data.id) ids.add(o.data.id);
      if (Array.isArray(o?._objects)) for (const c of o._objects) visit(c);
    };
    for (const o of objs) visit(o);
    return ids;
  }

  // Trace shapes whose either endpoint bonds a pin under `objs`. Used to
  // cascade-delete traces when the pin they connect is destroyed (strict
  // pin-to-pin invariant) — by deletion, cut, or convert-to-component.
  tracesBondedToPinsUnder(objs) {
    const ids = this._pinIdsUnder(objs);
    if (!ids.size) return [];
    const out = [];
    for (const obj of this.fabric.getObjects()) {
      if (obj.data?.kind !== 'trace') continue;
      const eps = obj.data?.endpoints || [];
      if (ids.has(eps[0]?.pinId) || ids.has(eps[1]?.pinId)) out.push(obj);
    }
    return out;
  }

  deleteObjects(objs) {
    // Destroying a pin destroys any trace bonded to it. Fold those traces
    // into the SAME delete (deduped if a trace was also explicitly selected)
    // so one undo restores everything.
    const set = new Set(objs);
    for (const t of this.tracesBondedToPinsUnder(objs)) set.add(t);
    const toDelete = [...set];

    const remove = () => {
      this.fabric.discardActiveObject();
      toDelete.forEach(o => this.fabric.remove(o));
      this.bondRegistry.rebuildFromData();
      this.fabric.requestRenderAll();
    };
    const restore = () => {
      toDelete.forEach(o => this.fabric.add(o));
      this.bondRegistry.rebuildFromData();
      for (const o of toDelete) {
        if (o.data?.kind === 'trace' && o.entity) o.entity.deriveAndApply();
      }
      this.restackByLayer();
      this.fabric.requestRenderAll();
    };

    remove();
    this.commandStack.push({ label: 'Delete', do: remove, undo: restore });
  }

  // Wrap N>=2 selected objects into a single fabric.Group, push an undoable
  // command. The same group instance is reused across undo/redo so external
  // references (CommandStack entries, Clipboard payloads built from this
  // group, etc.) stay live.
  groupSelection() {
    const c = this.fabric;
    const objs = c.getActiveObjects();
    if (objs.length < 2) return;

    // Discard the ActiveSelection so children's left/top revert to world
    // coords before we capture poses. Mirrors Clipboard._captureSelection.
    c.discardActiveObject();
    const childPosesWorld = objs.map(o => this._capturePose(o));

    objs.forEach(o => c.remove(o));
    const group = new this.Fabric.Group(objs);
    c.add(group);
    c.setActiveObject(group);
    c.requestRenderAll();

    const record = {
      group,
      children: objs,
      childPosesInGroup: objs.map(o => this._capturePose(o)),
      groupPose: this._capturePose(group),
      childPosesWorld,
    };

    this.commandStack.push({
      label: 'Group',
      do:   () => this._applyGroupedState([record]),
      undo: () => this._applyUngroupedState([record]),
    });
  }

  // Take every fabric.Group in the current selection and detach its children
  // back onto the canvas with their world poses. Non-group siblings in a
  // multi-select are left untouched.
  ungroupSelection() {
    const c = this.fabric;
    const groupsSelected = c.getActiveObjects().filter(o => o.type === 'group');
    if (!groupsSelected.length) return;

    c.discardActiveObject();

    const records = [];
    for (const group of groupsSelected) {
      const children = group.getObjects().slice();
      const childPosesInGroup = children.map(ch => this._capturePose(ch));
      const groupPose = this._capturePose(group);

      c.remove(group);
      const childPosesWorld = [];
      for (const child of children) {
        // Fabric v6's exitGroup() is the official detach: it applies the
        // composed world transform, then clears child.group, child.parent,
        // and child.canvas. Doing this by hand earlier left child.parent
        // pointing at the removed group, which corrupted hit-testing once
        // the user subsequently marquee-selected.
        group.exitGroup(child);
        c.add(child);
        childPosesWorld.push(this._capturePose(child));
      }
      records.push({ group, children, childPosesInGroup, groupPose, childPosesWorld });
    }

    // Make the freed children the new selection so the user can immediately
    // keep manipulating them — matches the mental model of "undo grouping".
    // ActiveSelection rewrites children's left/top into selection-local
    // coords on attach; that's fine because we already wrote world poses
    // onto them above.
    const freed = records.flatMap(r => r.children);
    if (freed.length === 1) {
      c.setActiveObject(freed[0]);
    } else if (freed.length > 1) {
      c.setActiveObject(new this.Fabric.ActiveSelection(freed, { canvas: c }));
    }

    c.requestRenderAll();

    this.commandStack.push({
      label: 'Ungroup',
      do:   () => this._applyUngroupedState(records),
      undo: () => this._applyGroupedState(records),
    });
  }

  // Sort the canvas stack by render layer (see layers.mjs) so traces stay
  // above components. Stable within a layer (preserves insertion order).
  // Cheap no-op when already ordered. Reentrancy-guarded because we call it
  // from the object:added listener and the reorder itself must not recurse.
  restackByLayer() {
    const c = this.fabric;
    if (!c || this._restacking) return;
    const objs = c.getObjects();
    if (objs.length < 2) return;

    const decorated = objs.map((o, i) => ({ o, i, rank: layerRank(o) }));
    decorated.sort((a, b) => (a.rank - b.rank) || (a.i - b.i));

    let changed = false;
    for (let i = 0; i < decorated.length; i++) {
      if (decorated[i].o !== objs[i]) { changed = true; break; }
    }
    if (!changed) return;

    this._restacking = true;
    try {
      // Bringing each object to the front in ascending-rank order leaves the
      // stack sorted ascending; relative order within a rank is preserved
      // because `decorated` is already stably sorted.
      for (const d of decorated) c.bringObjectToFront(d.o);
    } finally {
      this._restacking = false;
    }
    c.requestRenderAll();
  }

  // ---- group/ungroup state helpers ----

  // Snapshot the transform fields we need to faithfully restore an object's
  // pose, whether it currently lives on the canvas or inside a Group.
  _capturePose(obj) {
    return {
      left:    obj.left,
      top:     obj.top,
      scaleX:  obj.scaleX,
      scaleY:  obj.scaleY,
      angle:   obj.angle,
      flipX:   obj.flipX,
      flipY:   obj.flipY,
      skewX:   obj.skewX,
      skewY:   obj.skewY,
      originX: obj.originX,
      originY: obj.originY,
    };
  }

  _applyPose(obj, pose) {
    obj.set(pose);
    obj.setCoords();
  }

  // Drive every record into its grouped state: children re-parented under
  // their original group via Fabric's enterGroup(), group on the canvas.
  // Selection is left as a single group when there's one record (safe);
  // multi-record undo/redo paths leave the selection cleared because
  // wrapping survivors in an ActiveSelection mutates their left/top into
  // selection-local coords.
  _applyGroupedState(records) {
    const c = this.fabric;
    c.discardActiveObject();
    for (const r of records) {
      for (let i = 0; i < r.children.length; i++) {
        const child = r.children[i];
        c.remove(child);
        // enterGroup(child, false): don't apply transform — we restore the
        // captured in-group pose explicitly. Also reattaches parent / group
        // / canvas references on the child.
        r.group.enterGroup(child, false);
        this._applyPose(child, r.childPosesInGroup[i]);
      }
      this._applyPose(r.group, r.groupPose);
      c.add(r.group);
    }
    if (records.length === 1) c.setActiveObject(records[0].group);
    c.requestRenderAll();
  }

  // Inverse of _applyGroupedState: children live free on the canvas at
  // their world poses; groups are removed. Selection is left cleared —
  // see note on _applyGroupedState.
  _applyUngroupedState(records) {
    const c = this.fabric;
    c.discardActiveObject();
    for (const r of records) {
      c.remove(r.group);
      for (let i = 0; i < r.children.length; i++) {
        // exitGroup(child, true): skip Fabric's transform application; we
        // apply our captured world pose ourselves so the cycle is exact.
        // exitGroup clears child.group, child.parent, and child.canvas.
        r.group.exitGroup(r.children[i], true);
        this._applyPose(r.children[i], r.childPosesWorld[i]);
        c.add(r.children[i]);
      }
    }
    // Mirror initial ungroup: select the freed children on redo too.
    const freed = records.flatMap(r => r.children);
    if (freed.length === 1) {
      c.setActiveObject(freed[0]);
    } else if (freed.length > 1) {
      c.setActiveObject(new this.Fabric.ActiveSelection(freed, { canvas: c }));
    }
    c.requestRenderAll();
  }

  // ------------- Shell -------------

  _renderShell() {
    // Append rather than overwrite — the boot overlay div from index.html
    // needs to stay live in the DOM until _hideBootOverlay() removes it.
    document.body.insertAdjacentHTML('beforeend', `
      <div class="pcb-app-container">
        <header class="pcb-header">
          <div class="pcb-header-left">
            <img class="pcb-logo" alt="" />
            <div class="pcb-header-divider"></div>
            <input class="pcb-project-name" id="boardName" type="text" spellcheck="false" autocomplete="off" />
            <span class="pcb-save-status" id="saveStatus" role="status"></span>
          </div>
          <div class="pcb-header-right">
            <sl-button pill size="small" id="btnShare">
              <sl-icon name="share" slot="prefix"></sl-icon> Share
            </sl-button>
            <sl-button class="pcb-primary" pill size="small" variant="primary" id="btnExport">
              <sl-icon name="download" slot="prefix"></sl-icon> Export
            </sl-button>
            <div class="pcb-account" id="accountButton"></div>
          </div>
        </header>

        <div class="pcb-content-wrapper">
          <div class="pcb-main">
            <nav class="pcb-menubar">
              <div class="pcb-menu-items" id="menuItems"></div>
            </nav>

            <main class="pcb-canvas" id="canvas">
              <div class="pcb-canvas-stage" id="canvasStage">
                <canvas id="fabricCanvas"></canvas>
              </div>

              <div class="pcb-toolbar" id="toolbar"></div>
            </main>
          </div>

          <aside class="pcb-sidebar">
            <div class="pcb-sidebar-content">
              <section class="pcb-inspector-panel" id="inspector"></section>
              <div class="pcb-sidebar-header">
                <span>Components</span>
                <button class="pcb-sidebar-add" id="btnFindPart" type="button" title="Find a part" aria-label="Find a part"><sl-icon name="add_box"></sl-icon></button>
              </div>
              <sl-tab-group class="pcb-component-tabs">
                <sl-tab slot="nav" panel="all" active>All</sl-tab>
                <sl-tab slot="nav" panel="standard">Standard</sl-tab>
                <sl-tab slot="nav" panel="custom">Custom</sl-tab>
              </sl-tab-group>
              <div class="pcb-search-container">
                <sl-input id="componentSearch" class="pcb-search-input" placeholder="Search" size="small" autocomplete="off" spellcheck="false">
                  <sl-icon name="search" slot="prefix"></sl-icon>
                </sl-input>
              </div>
              <section class="pcb-sidebar-section" id="componentList"></section>
            </div>
          </aside>
        </div>
      </div>
    `);
  }

  // ------------- Menus -------------

  _renderMenus() {
    const host = document.getElementById('menuItems');

    for (const [menuKey, menu] of Object.entries(this.menus)) {
      const dropdown = document.createElement('sl-dropdown');

      const trigger = document.createElement('sl-button');
      trigger.setAttribute('slot', 'trigger');
      trigger.setAttribute('size', 'small');
      trigger.className = 'pcb-menu-item-btn';
      trigger.textContent = menu.label;
      dropdown.appendChild(trigger);

      const slMenu = document.createElement('sl-menu');
      slMenu.className = 'pcb-menu';

      for (const [itemKey, item] of Object.entries(menu.items)) {
        if (item.separator) {
          slMenu.appendChild(document.createElement('sl-divider'));
          continue;
        }

        const mi = document.createElement('sl-menu-item');
        mi.className = 'pcb-menu-item' + (item.danger ? ' danger' : '');

        const icon = document.createElement('sl-icon');
        icon.setAttribute('slot', 'prefix');
        icon.setAttribute('name', item.icon || 'circle');
        if (item.iconLibrary) icon.setAttribute('library', item.iconLibrary);
        mi.appendChild(icon);

        mi.append(document.createTextNode(item.label));

        if (item.shortcut) {
          const kbd = document.createElement('span');
          kbd.className = 'pcb-menu-shortcut';
          kbd.setAttribute('slot', 'suffix');
          kbd.textContent = formatShortcut(item.shortcut);
          mi.appendChild(kbd);
        }

        mi._pcbData = item;
        item.element = mi;
        slMenu.appendChild(mi);
      }

      slMenu.addEventListener('sl-select', (e) => {
        const data = e.detail.item._pcbData;
        if (!data) return;
        if (typeof data.enabled === 'function' && !data.enabled(this)) return;
        if (typeof data.action === 'function') {
          data.action(this);
          this._refreshMenuEnabled();
        } else if (typeof data.url === 'string') {
          window.open(data.url, '_blank', 'noopener');
        } else {
          console.log('[menu]', data.label);
        }
      });

      dropdown.appendChild(slMenu);
      host.appendChild(dropdown);
      menu.element = dropdown;
    }
  }

  _registerMenuShortcuts() {
    for (const menu of Object.values(this.menus)) {
      for (const item of Object.values(menu.items)) {
        if (item.separator || !item.shortcut || typeof item.action !== 'function') continue;
        const list = Array.isArray(item.shortcut) ? item.shortcut : [item.shortcut];
        for (const s of list) {
          this.inputManager.register({
            shortcut: s,
            label: item.label,
            handler: () => {
              if (typeof item.enabled === 'function' && !item.enabled(this)) return;
              item.action(this);
              this._refreshMenuEnabled();
            },
          });
        }
      }
    }
  }

  // ------------- Toolbar -------------

  _renderToolbar() {
    const host = document.getElementById('toolbar');
    let lastWasMomentary = false;

    for (const [id, tool] of Object.entries(this.tools)) {
      // Visual separator between persistent tools and Undo/Redo.
      if (tool.momentary && !lastWasMomentary) {
        const div = document.createElement('div');
        div.className = 'pcb-toolbar-divider';
        host.appendChild(div);
      }
      lastWasMomentary = tool.momentary;

      const btn = document.createElement('button');
      btn.className = 'pcb-tool-button';
      const icon = document.createElement('sl-icon');
      icon.name = safeIconName(tool.icon);
      btn.appendChild(icon);
      btn.addEventListener('click', () => this.setTool(id));
      tool.element = btn;

      // Optional per-tool `tooltip` override; otherwise fall back to the
      // label + parsed shortcut (what the old native title showed).
      const tip = tool.tooltip ||
        tool.label + (tool.shortcut ? `  (${formatShortcut(tool.shortcut)})` : '');
      const tooltip = document.createElement('sl-tooltip');
      tooltip.setAttribute('content', tip);
      tooltip.setAttribute('placement', 'right');
      tooltip.setAttribute('hoist', '');
      tooltip.appendChild(btn);
      host.appendChild(tooltip);
    }
  }

  _updateToolbarActive() {
    for (const tool of Object.values(this.tools)) {
      if (!tool.element) continue;
      tool.element.classList.toggle('active', tool === this.currentTool);
    }
  }

  _flashButton(tool) {
    if (!tool.element) return;
    tool.element.classList.add('active');
    setTimeout(() => tool.element.classList.remove('active'), 140);
  }

  // ------------- Sidebar -------------

  _renderSidebar() {
    this._componentTab = 'all';
    this._renderComponents();
  }

  // The search query plus the active tab decide what's visible. 'all'
  // shows everything; 'standard' filters on the data category. ('custom'
  // is handled separately in _renderComponents — no parts exist yet.)
  _visibleComponents() {
    const input = document.getElementById('componentSearch');
    const q = (input?.value || '').trim().toLowerCase();
    let list = this.components;
    if (q) {
      list = list.filter(c =>
        String(c.name ?? '').toLowerCase().includes(q) ||
        String(c.meta ?? '').toLowerCase().includes(q));
    }
    if (this._componentTab === 'standard') {
      list = list.filter(c => c.category === 'standard');
    } else if (this._componentTab === 'custom') {
      list = list.filter(c => c.category === 'custom');
    }
    return list;
  }

  refreshComponentCatalog() {
    this.components = this.componentLibrary.list();
    this._renderComponents();
  }

  openConvertWizard(objects) {
    this._convertWizard?.open(objects);
  }

  // Insert ▸ Component, and the + beside Components: search KiCad's
  // footprint library (research/studio/KICAD.md "The prototype").
  openPartFinder() {
    this.partFinder.open();
  }

  importKicad() {
    this._kicadImporter?.open();
  }

  _renderComponents() {
    const host = document.getElementById('componentList');
    if (!host) return;
    host.replaceChildren();

    const list = this._visibleComponents();
    if (!list.length) {
      const empty = document.createElement('div');
      empty.className = 'pcb-component-empty';
      empty.textContent = this._componentTab === 'custom'
        ? "You haven't made any custom components, yet."
        : 'No components match.';
      host.appendChild(empty);
      return;
    }

    for (const c of list) {
      const card = document.createElement('div');
      card.className = 'pcb-component-card';
      // A part's name, meta and icon can come from a file (a KiCad import,
      // a converted part), so they are set as text and the icon's name is
      // checked (research/studio/SECURITY.md "User content").
      const preview = document.createElement('div');
      preview.className = 'pcb-component-preview';
      const icon = document.createElement('sl-icon');
      icon.name = safeIconName(c.icon);
      preview.appendChild(icon);
      const info = document.createElement('div');
      info.className = 'pcb-component-info';
      const name = document.createElement('div');
      name.className = 'pcb-component-name';
      name.textContent = String(c.name ?? '');
      const meta = document.createElement('div');
      meta.className = 'pcb-component-meta';
      meta.textContent = String(c.meta ?? '');
      info.append(name, meta);
      card.append(preview, info);
      host.appendChild(card);
      this.dragController.attach(card, c);
    }
  }

  _wireSearch() {
    const input = document.getElementById('componentSearch');
    input.addEventListener('sl-input', () => this._renderComponents());
  }

  _wireComponentTabs() {
    const group = document.querySelector('.pcb-component-tabs');
    group?.addEventListener('sl-tab-show', (e) => {
      this._componentTab = e.detail.name;
      this._renderComponents();
    });
  }

  _wireHeader() {
    document.getElementById('btnShare').addEventListener('click', () => console.log('[header] share'));
    document.getElementById('btnExport').addEventListener('click', () => console.log('[header] export'));
    document.getElementById('btnFindPart').addEventListener('click', () => this.openPartFinder());
    const name = document.getElementById('boardName');
    name.maxLength = MAX_BOARD_NAME_LENGTH;
    name.value = DEFAULT_BOARD_NAME;
    // A name is saved like any other change to the board.
    name.addEventListener('change', () => {
      this.boardName = name.value;
      this.boardSaver.touch();
    });
  }

  // ------------- Fabric -------------

  _mountFabric() {
    const stage = document.getElementById('canvasStage');
    const canvasEl = document.getElementById('fabricCanvas');

    const { width, height } = stage.getBoundingClientRect();

    this.fabric = new fabric.Canvas(canvasEl, {
      width: Math.max(1, Math.floor(width)),
      height: Math.max(1, Math.floor(height)),
      backgroundColor: 'transparent',
      selection: true,
      preserveObjectStacking: true,
      // Fabric drops right-button events unless explicitly told to forward
      // them. stopContextMenu also suppresses the native OS menu.
      fireRightClick: true,
      stopContextMenu: true,
    });

    // Put Fabric into mm-space. From here on every coordinate the tools see
    // (rect.left, getPointer, etc.) is in mm. The user-facing zoom slider
    // multiplies on top of PX_PER_MM rather than replacing it. Default
    // zoom (DEFAULT_ZOOM) is shared with Reset View / Reset Zoom.
    const initialZoom = PX_PER_MM * DEFAULT_ZOOM;
    this.fabric.setViewportTransform([initialZoom, 0, 0, initialZoom, 0, 0]);
    this._onZoomChanged();

    // Keep the canvas stack ordered by render layer so traces always sit
    // above components, no matter what order objects are added in (e.g.
    // placing a pin AFTER a trace, or pasting a mixed selection). Any add
    // re-sorts; the guard makes the reorder itself a no-op for the listener.
    this.fabric.on('object:added', ({ target }) => {
      this._ensureObjectId(target);
      this.restackByLayer();
    });

    // Keep the CSS dot grid on .pcb-canvas in sync with Fabric's viewport.
    this._canvasEl = document.getElementById('canvas');
    this.fabric.on('after:render', () => {
      this._syncGrid();
      this._broadcastZoomToEntities();
    });
    this._syncGrid();

    // Fabric re-parents our <canvas> into a .canvas-container div. The
    // stylesheet makes that wrapper fill the stage so the dot grid (on the
    // stage) shows through.

    const ro = new ResizeObserver(() => {
      const r = stage.getBoundingClientRect();
      this.fabric.setDimensions({
        width: Math.max(1, Math.floor(r.width)),
        height: Math.max(1, Math.floor(r.height)),
      });
    });
    ro.observe(stage);
  }
}
