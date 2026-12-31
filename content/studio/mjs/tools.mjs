// Ordered map of tool id → constructor. EditorSite iterates this at init to
// instantiate each tool and render the toolbar. Order of keys = toolbar order.

import SelectTool from './tools/SelectTool.mjs';
import BoxTool from './tools/BoxTool.mjs';
import PinTool from './tools/PinTool.mjs';
import TextTool from './tools/TextTool.mjs';
import UndoTool from './tools/UndoTool.mjs';
import RedoTool from './tools/RedoTool.mjs';

// Traces are no longer a toolbar tool — they're created by dragging from one
// pin to another while the Select tool is active (see SelectTool's
// smart-trace gesture).
const tools = {
  select: SelectTool,
  box: BoxTool,
  pin: PinTool,
  text: TextTool,
  undo: UndoTool,
  redo: RedoTool,
};

export default tools;
