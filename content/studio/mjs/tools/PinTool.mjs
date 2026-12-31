import Tool from './Tool.mjs';
import Pin from '../entities/Pin.mjs';

// Click to drop a copper pin. Stays in PinTool so multiple pins can be
// placed in a row — switch to Select (V) to manipulate them.

export default class PinTool extends Tool {
  constructor(opts) {
    super(opts);
    this.id = 'pin';
    this.label = 'Pin';
    this.icon = 'circle';
    this.shortcut = 'P';
  }

  activate() {
    this.fabric.selection = false;
    this.fabric.skipTargetFind = true;
    this.fabric.defaultCursor = 'crosshair';
    this.fabric.getObjects().forEach(o => (o.selectable = false, o.evented = false));
    this.fabric.discardActiveObject();
    this.fabric.requestRenderAll();
  }

  onMouseDown(opts) {
    const raw = this.fabric.getPointer(opts.e);
    const p = this.site.snapPoint(raw.x, raw.y);
    const pin = new Pin({ site: this.site, Fabric: this.Fabric, x: p.x, y: p.y });
    // While PinTool is active no object is interactable; SelectTool.activate()
    // will flip these back when the user presses V.
    pin.shape.set({ selectable: false, evented: false });
    this.fabric.add(pin.shape);
    this.fabric.requestRenderAll();

    this.site.commandStack.push({
      label: 'Add Pin',
      do:   () => { this.fabric.add(pin.shape); this.fabric.requestRenderAll(); },
      undo: () => { this.fabric.remove(pin.shape); this.fabric.requestRenderAll(); },
    });
  }
}
