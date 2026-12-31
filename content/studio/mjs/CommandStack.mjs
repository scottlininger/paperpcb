// Undo/redo history. Commands are plain objects:
//   { label: string, do: () => void, undo: () => void }
//
// Tools push commands AFTER they have already applied the action (the user
// just dragged the mouse; the rect exists). `do()` is therefore only invoked
// on redo. Keep do/undo idempotent so redo after undo always reaches the
// same state.

export default class CommandStack {
  constructor(opts = {}) {
    this.past = [];
    this.future = [];
    this.onChange = typeof opts.onChange === 'function' ? opts.onChange : null;
  }

  push(cmd) {
    this.past.push(cmd);
    this.future.length = 0;
    this._notify();
  }

  undo() {
    const cmd = this.past.pop();
    if (!cmd) return false;
    cmd.undo();
    this.future.push(cmd);
    this._notify();
    return true;
  }

  redo() {
    const cmd = this.future.pop();
    if (!cmd) return false;
    cmd.do();
    this.past.push(cmd);
    this._notify();
    return true;
  }

  clear() {
    this.past.length = 0;
    this.future.length = 0;
    this._notify();
  }

  canUndo() { return this.past.length > 0; }
  canRedo() { return this.future.length > 0; }

  _notify() { if (this.onChange) this.onChange(); }
}
