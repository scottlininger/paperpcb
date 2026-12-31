// CommandStack is pure state — no DOM, no fabric. Import it directly.

import CommandStack from '../mjs/CommandStack.mjs';

QUnit.module('CommandStack', {
  beforeEach() { this.stack = new CommandStack(); },
});

QUnit.test('push records the command without invoking do()', function(assert) {
  let doCalls = 0;
  this.stack.push({ label: 'x', do: () => doCalls++, undo: () => {} });
  assert.strictEqual(doCalls, 0, 'do() not called on push (action already applied)');
  assert.true(this.stack.canUndo(), 'undo is available');
  assert.false(this.stack.canRedo(), 'redo is not available yet');
});

QUnit.test('undo invokes the inverse and moves the command to the redo stack', function(assert) {
  let undoCalls = 0, doCalls = 0;
  this.stack.push({ label: 'x', do: () => doCalls++, undo: () => undoCalls++ });
  const ok = this.stack.undo();
  assert.true(ok, 'undo returns true on success');
  assert.strictEqual(undoCalls, 1, 'undo() invoked once');
  assert.strictEqual(doCalls,   0, 'do() not invoked on undo');
  assert.true(this.stack.canRedo(), 'redo is now available');
});

QUnit.test('redo invokes do() exactly once and moves the command back', function(assert) {
  let doCalls = 0, undoCalls = 0;
  this.stack.push({ label: 'x', do: () => doCalls++, undo: () => undoCalls++ });
  this.stack.undo();
  const ok = this.stack.redo();
  assert.true(ok, 'redo returns true on success');
  assert.strictEqual(doCalls, 1, 'do() invoked once on redo');
  assert.true(this.stack.canUndo(),  'undo is available again');
  assert.false(this.stack.canRedo(), 'redo stack is drained');
});

QUnit.test('a new push truncates the redo tail', function(assert) {
  this.stack.push({ label: 'a', do: () => {}, undo: () => {} });
  this.stack.push({ label: 'b', do: () => {}, undo: () => {} });
  this.stack.undo();
  assert.true(this.stack.canRedo(), 'redo populated after undo');
  this.stack.push({ label: 'c', do: () => {}, undo: () => {} });
  assert.false(this.stack.canRedo(), 'pushing a new command drops the redo tail');
});

QUnit.test('undo / redo on an empty stack return false and do nothing', function(assert) {
  assert.false(this.stack.undo(), 'undo on empty returns false');
  assert.false(this.stack.redo(), 'redo on empty returns false');
});

QUnit.test('clear empties both stacks', function(assert) {
  this.stack.push({ label: 'a', do: () => {}, undo: () => {} });
  this.stack.undo();
  this.stack.clear();
  assert.false(this.stack.canUndo());
  assert.false(this.stack.canRedo());
});
