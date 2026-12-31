// End-to-end smoke of the input-simulation harness. Two flows prove the
// pattern works; later suites will pile on top.

import { getSite, resetSite } from './host.mjs';
import * as sim from './sim.mjs';

QUnit.module('interaction', {
  beforeEach() { resetSite(); },
});

QUnit.testWithAwait('pressing B switches to the Box tool', async assert => {
  const site = getSite();
  await sim.keyPress('b');
  assert.strictEqual(site.currentTool?.id, 'box', 'currentTool is box after B');
});

QUnit.testWithAwait('drag with the Box tool adds a rect and pushes an Add Box command', async assert => {
  const site = getSite();
  await sim.keyPress('b');
  assert.strictEqual(site.currentTool?.id, 'box');

  // BoxTool discards drags under 2mm. PX_PER_MM = 4, so 100 CSS px =~ 25mm
  // — well above the threshold. Start away from (0,0) so the canvas has
  // room around the drag.
  await sim.canvas.drag(120, 100, 240, 180);

  const objs = site.fabric.getObjects();
  assert.strictEqual(objs.length, 1, 'one rect on the canvas');
  assert.strictEqual(objs[0].type, 'rect', 'it is a fabric.Rect');
  assert.true(site.commandStack.canUndo(), 'commandStack has a command');
  // BoxTool hands off to Select after committing, so we end up back on
  // the select tool.
  assert.strictEqual(site.currentTool?.id, 'select', 'flow returns to select after commit');
});

QUnit.testWithAwait('Ctrl+Z undoes a box add', async assert => {
  const site = getSite();
  await sim.keyPress('b');
  await sim.canvas.drag(120, 100, 240, 180);
  assert.strictEqual(site.fabric.getObjects().length, 1, 'one object before undo');

  await sim.keyPress('z', { ctrl: true });
  assert.strictEqual(site.fabric.getObjects().length, 0, 'undo removed the rect');
  assert.true(site.commandStack.canRedo(), 'redo is now available');
});
