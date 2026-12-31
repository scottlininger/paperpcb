// Base class for every tool. Subclasses set metadata in their constructor
// (label, icon, shortcut) and override the lifecycle + event hooks they need.
//
// Event flow:
//   - InputManager parses tool.shortcut once at startup, then on matching
//     keydown it calls tool.onShortcut().
//   - Canvas mouse events flow through InputManager to site.currentTool.
//   - A tool is active for a span of time (activate/deactivate) unless it is
//     marked `momentary` (e.g. Undo, Redo) — momentary tools fire once via
//     `perform()` without becoming the current tool.

export default class Tool {
  momentary = false;

  constructor({ site }) {
    this.site = site;
  }

  // Convenience getters so subclasses stay terse.
  get fabric() { return this.site.fabric; }   // fabric.Canvas instance
  get Fabric() { return this.site.Fabric; }   // fabric namespace

  // Lifecycle — overridden as needed.
  activate() {}
  deactivate() {}

  // Canvas pointer events, forwarded by InputManager.
  onMouseDown(_opts) {}
  onMouseMove(_opts) {}
  onMouseUp(_opts) {}

  // Keyboard events for keys not matched as shortcuts (Delete, Escape, etc.).
  onKeyDown(_e) {}

  // Right-click handler. Return an array of context-menu items to show, or
  // null/empty to suppress the menu. `selection` is the array of fabric
  // objects currently active (may be empty). Item shape:
  //   { label, icon, action, danger?, disabled?, separator? }
  onContextClick(_opts, _selection) { return null; }

  // Asked by InputManager when an external gesture (touch pinch, etc.)
  // preempts the tool mid-drag. Default no-op; tools with mouse-down state
  // (in-progress rectangle, etc.) should discard it so we don't leave a
  // half-drawn artifact when the user pinches with a second finger.
  cancelDrag() {}

  // Default shortcut behaviour: swap to this tool.
  onShortcut() {
    this.site.setTool(this.id);
  }

  // Momentary tools override this to run their effect.
  perform() {}
}
