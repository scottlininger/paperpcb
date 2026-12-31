import Tool from './Tool.mjs';

// Drops a text element at the click point, hands off to Select, and enters
// inline edit mode with the placeholder pre-selected so the user can start
// typing immediately. Fabric's IText edit mode mounts a hidden <textarea>
// that owns focus, and InputManager.isEditableTarget skips our shortcut
// table when a textarea has focus — so V/B/T won't fire mid-typing.

export default class TextTool extends Tool {
  constructor(opts) {
    super(opts);
    this.id = 'text';
    this.label = 'Text';
    this.icon = 'text_fields';
    this.shortcut = 'T';
  }

  activate() {
    this.fabric.selection = false;
    this.fabric.skipTargetFind = true;
    this.fabric.defaultCursor = 'text';
  }

  deactivate() {}

  onMouseDown(opts) {
    const p = this.fabric.getPointer(opts.e);
    // Coordinates and font size are in mm (Fabric viewport is mm-space).
    const text = new this.Fabric.IText('Text', {
      left: p.x,
      top: p.y,
      fill: '#dab9ff',
      fontFamily: 'Inter',
      fontSize: 3,
      selectable: true,
      evented: true,
    });
    this.fabric.add(text);

    this.site.commandStack.push({
      label: 'Add Text',
      do: () => { this.fabric.add(text); this.fabric.requestRenderAll(); },
      undo: () => {
        if (text.isEditing) text.exitEditing();
        this.fabric.remove(text);
        this.fabric.requestRenderAll();
      },
    });

    // Hand off to Select before entering edit mode. Select's activate()
    // re-enables hit-testing and flips every object to selectable/evented,
    // which IText needs to receive its own pointer events.
    this.site.setTool('select');
    this.fabric.setActiveObject(text);
    text.enterEditing();
    text.selectAll();
    this.fabric.requestRenderAll();
  }
}
