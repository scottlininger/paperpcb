// Drag a sidebar component card onto the canvas. Phase 2: the drop now
// commits a real Component instance (image + pins + labels), not the old
// rect+IText placeholder. The build is async (image decode), so tests wait
// for the object to land.

import { getSite, getDocument, getWindow, resetSite } from './host.mjs';
import * as sim from './sim.mjs';

QUnit.module('dragController', {
  beforeEach() { resetSite(); },
});

function firstCard() {
  return getDocument().querySelector('.pcb-component-card');
}

// Drive a card→canvas drag manually, pausing over the canvas (no mouseup)
// so the async real instance can resolve and become the live preview.
async function hoverRealPreview(site, x = 200, y = 150) {
  const w = getWindow();
  const card = firstCard();
  const cr = card.getBoundingClientRect();
  card.dispatchEvent(new w.MouseEvent('mousedown', {
    bubbles: true, cancelable: true, button: 0, buttons: 1,
    clientX: cr.left + cr.width / 2, clientY: cr.top + cr.height / 2,
  }));
  const cv = site.fabric.upperCanvasEl;
  const vr = cv.getBoundingClientRect();
  for (let i = 1; i <= 4; i++) {
    w.dispatchEvent(new w.MouseEvent('mousemove', {
      bubbles: true, cancelable: true, buttons: 1,
      clientX: vr.left + x * i / 4, clientY: vr.top + y * i / 4,
    }));
  }
  await sim.waitFor(() => {
    const o = site.fabric.getObjects()[0];
    return o && o.entity?.constructor?.kind === 'component';
  }, { timeout: 2500, label: 'real preview on canvas' });
  return { w, endX: vr.left + x, endY: vr.top + y };
}

async function dropFirstCard(site, x = 200, y = 150) {
  await sim.dragCardToCanvas(firstCard(), x, y);
  await sim.waitFor(() => site.fabric.getObjects().length === 1,
    { timeout: 2000, label: 'component to land' });
  return site.fabric.getObjects()[0];
}

QUnit.testWithAwait('drop commits a real Component group with pins', async assert => {
  const site = getSite();
  assert.ok(firstCard(), 'sidebar has at least one component card');

  const g = await dropFirstCard(site);
  assert.strictEqual(g.type, 'group', 'it is a fabric.Group');
  assert.strictEqual(g.entity?.constructor?.kind, 'component',
    'a Component entity is bound');
  assert.ok(g.getObjects().some(o => o.data?.kind === 'pin'),
    'the component carries pins');
  assert.true(site.commandStack.canUndo(), 'an undoable Add was pushed');
  assert.strictEqual(site.currentTool?.id, 'select',
    'flow returns to select after commit');
});

QUnit.testWithAwait('drop snaps the component origin to the grid', async assert => {
  const site = getSite();
  site.setGridSnapEnabled(true);
  const step = site.gridSnapStepMm;
  const g = await dropFirstCard(site, 207, 143);
  const o = g.entity.getOrigin();
  QUnit.almostEqual(assert, o.x / step, Math.round(o.x / step),
    'origin x lands on a grid line', { tolerance: 1e-6 });
  QUnit.almostEqual(assert, o.y / step, Math.round(o.y / step),
    'origin y lands on a grid line', { tolerance: 1e-6 });
});

QUnit.testWithAwait('undo removes the dropped component; redo restores it', async assert => {
  const site = getSite();
  await dropFirstCard(site);

  await sim.keyPress('z', { ctrl: true });
  assert.strictEqual(site.fabric.getObjects().length, 0, 'undo cleared the canvas');
  assert.true(site.commandStack.canRedo(), 'redo is available');

  await sim.keyPress('z', { ctrl: true, shift: true });
  assert.strictEqual(site.fabric.getObjects().length, 1, 'redo restored it');
  assert.strictEqual(site.fabric.getObjects()[0].data?.kind, 'component',
    'restored object still carries component metadata');
});

QUnit.testWithAwait('drag that never enters the canvas adds nothing', async assert => {
  const site = getSite();
  const card = firstCard();
  const cardRect = card.getBoundingClientRect();
  const startX = cardRect.left + cardRect.width / 2;
  const startY = cardRect.top + cardRect.height / 2;

  const w = getDocument().defaultView;
  card.dispatchEvent(new w.MouseEvent('mousedown', {
    bubbles: true, cancelable: true, button: 0, buttons: 1,
    clientX: startX, clientY: startY,
  }));
  w.dispatchEvent(new w.MouseEvent('mousemove', {
    bubbles: true, cancelable: true, buttons: 1,
    clientX: startX + 20, clientY: startY + 5,
  }));
  w.dispatchEvent(new w.MouseEvent('mouseup', {
    bubbles: true, cancelable: true, button: 0, buttons: 0,
    clientX: startX + 20, clientY: startY + 5,
  }));

  await sim.sleep(200);
  assert.strictEqual(site.fabric.getObjects().length, 0, 'no object added');
  assert.false(site.commandStack.canUndo(), 'no command pushed');
});

QUnit.testWithAwait('the live preview IS the real component, finalized in place on drop', async assert => {
  const site = getSite();
  const { w, endX, endY } = await hoverRealPreview(site);

  const preview = site.fabric.getObjects()[0];
  assert.strictEqual(preview.entity?.constructor?.kind, 'component',
    'preview is a real Component, not a placeholder');
  assert.strictEqual(preview.evented, false, 'preview is non-interactive');
  assert.ok(preview.opacity < 1, 'preview is semi-transparent');
  const idDuringDrag = preview.data.instanceId;

  w.dispatchEvent(new w.MouseEvent('mouseup', {
    bubbles: true, cancelable: true, button: 0, buttons: 0,
    clientX: endX, clientY: endY,
  }));
  await sim.waitFor(() => site.commandStack.canUndo(), { timeout: 1500 });

  const objs = site.fabric.getObjects();
  assert.strictEqual(objs.length, 1, 'exactly one object after drop');
  assert.strictEqual(objs[0].data.instanceId, idDuringDrag,
    'same instance finalized — no rebuild on drop');
  assert.strictEqual(objs[0].opacity, 1, 'opacity restored');
  assert.strictEqual(objs[0].evented, true, 'now interactive');
  assert.strictEqual(site.currentTool?.id, 'select', 'returns to select');
});

QUnit.testWithAwait('Escape after the real preview shows leaves the canvas empty', async assert => {
  const site = getSite();
  await hoverRealPreview(site);
  assert.strictEqual(site.fabric.getObjects().length, 1, 'preview present');

  await sim.keyPress('Escape');
  await sim.sleep(50);
  assert.strictEqual(site.fabric.getObjects().length, 0, 'preview removed on cancel');
  assert.false(site.commandStack.canUndo(), 'no command pushed');
});
