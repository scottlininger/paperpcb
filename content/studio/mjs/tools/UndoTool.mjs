import Tool from './Tool.mjs';

// Momentary — does not become the current tool. Clicking the button or
// pressing the shortcut calls perform() and the active tool is left alone.

export default class UndoTool extends Tool {
  momentary = true;

  constructor(opts) {
    super(opts);
    this.id = 'undo';
    this.label = 'Undo';
    this.icon = 'undo';
    this.shortcut = 'Ctrl+Z';
  }

  perform() {
    this.site.commandStack.undo();
  }

  onShortcut() {
    this.perform();
  }
}
