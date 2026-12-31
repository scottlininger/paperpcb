import Tool from './Tool.mjs';

export default class RedoTool extends Tool {
  momentary = true;

  constructor(opts) {
    super(opts);
    this.id = 'redo';
    this.label = 'Redo';
    this.icon = 'redo';
    this.shortcut = ['Ctrl+Shift+Z', 'Ctrl+Y'];
  }

  perform() {
    this.site.commandStack.redo();
  }

  onShortcut() {
    this.perform();
  }
}
