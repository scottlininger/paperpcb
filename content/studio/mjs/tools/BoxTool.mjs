import Tool from './Tool.mjs';

// Click-and-drag to draw a rectangle. After a successful draw we drop back to
// the Select tool so the just-drawn box can be clicked, moved, or deleted
// without the user having to press V first (Slides-style behavior).

export default class BoxTool extends Tool {
  constructor(opts) {
    super(opts);
    this.id = 'box';
    this.label = 'Box';
    this.icon = 'crop_square';
    this.shortcut = 'B';
    this._rect = null;
    this._start = null;
  }

  activate() {
    this.fabric.selection = false;
    this.fabric.skipTargetFind = true;
    this.fabric.defaultCursor = 'crosshair';
    this.fabric.getObjects().forEach(o => (o.selectable = false, o.evented = false));
    this.fabric.discardActiveObject();
    this.fabric.requestRenderAll();
  }

  deactivate() {
    this.cancelDrag();
  }

  cancelDrag() {
    if (!this._rect) return;
    this.fabric.remove(this._rect);
    this._rect = null;
    this._start = null;
    this.fabric.requestRenderAll();
  }

  onMouseDown(opts) {
    const raw = this.fabric.getPointer(opts.e);
    const p = this.site.snapPoint(raw.x, raw.y);
    this._start = p;
    // Coordinates are in mm (Fabric's viewport is pre-scaled by PX_PER_MM).
    this._rect = new this.Fabric.Rect({
      left: p.x, top: p.y, width: 0.1, height: 0.1,
      fill: 'rgba(178, 144, 217, 0.12)',
      stroke: '#b290d9',
      strokeWidth: 0.2,
      rx: 0.5, ry: 0.5,
      selectable: false,
      evented: false,
    });
    this.fabric.add(this._rect);
  }

  onMouseMove(opts) {
    if (!this._rect) return;
    const raw = this.fabric.getPointer(opts.e);
    const p = this.site.snapPoint(raw.x, raw.y);
    const x = Math.min(p.x, this._start.x);
    const y = Math.min(p.y, this._start.y);
    const w = Math.abs(p.x - this._start.x);
    const h = Math.abs(p.y - this._start.y);
    this._rect.set({ left: x, top: y, width: w, height: h });
    this.fabric.requestRenderAll();
  }

  onMouseUp() {
    const rect = this._rect;
    this._rect = null;
    this._start = null;
    if (!rect) return;

    if (rect.width < 2 || rect.height < 2) {
      this.fabric.remove(rect);
      this.fabric.requestRenderAll();
      return;
    }

    rect.set({ selectable: true, evented: true });

    this.site.commandStack.push({
      label: 'Add Box',
      do: () => { this.fabric.add(rect); this.fabric.requestRenderAll(); },
      undo: () => { this.fabric.remove(rect); this.fabric.requestRenderAll(); },
    });

    // Hand off to Select so the new box is immediately interactable. Select's
    // activate() re-enables hit-testing and flips every object back to
    // selectable+evented, including the rect we just drew.
    this.site.setTool('select');
    this.fabric.setActiveObject(rect);
    this.fabric.requestRenderAll();
  }
}
