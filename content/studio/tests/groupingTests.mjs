// End-to-end coverage for Group / Ungroup and their menu enable/disable
// state. Drives the live editor inside the iframe; no Fabric mocks.

import { getSite, resetSite } from './host.mjs';
import * as sim from './sim.mjs';
import { PX_PER_MM } from '../mjs/units.mjs';

function addRect(site, opts) {
  const r = new site.Fabric.Rect({
    left: opts.left, top: opts.top,
    width: opts.width || 10, height: opts.height || 10,
    fill: '#888',
  });
  site.fabric.add(r);
  return r;
}

function selectAll(site, objs) {
  const c = site.fabric;
  c.discardActiveObject();
  if (objs.length === 1) {
    c.setActiveObject(objs[0]);
  } else {
    c.setActiveObject(new site.Fabric.ActiveSelection(objs, { canvas: c }));
  }
  c.requestRenderAll();
}

QUnit.module('grouping', {
  beforeEach() { resetSite(); },
});

QUnit.test('groupSelection wraps 2+ objects into a single fabric.Group', function(assert) {
  const site = getSite();
  const a = addRect(site, { left: 10, top: 10 });
  const b = addRect(site, { left: 50, top: 50 });
  selectAll(site, [a, b]);

  site.groupSelection();

  const top = site.fabric.getObjects();
  assert.strictEqual(top.length, 1, 'one top-level object after grouping');
  assert.strictEqual(top[0].type, 'group', 'top-level object is a group');
  assert.strictEqual(top[0].getObjects().length, 2, 'group has two children');
});

QUnit.test('groupSelection is a no-op when fewer than 2 objects are selected', function(assert) {
  const site = getSite();
  const a = addRect(site, { left: 10, top: 10 });
  site.fabric.setActiveObject(a);

  site.groupSelection();

  assert.strictEqual(site.fabric.getObjects().length, 1, 'still one object');
  assert.strictEqual(site.fabric.getObjects()[0].type, 'rect', 'still a rect');
  assert.false(site.commandStack.canUndo(), 'no command was pushed');
});

QUnit.test('undo of Group restores the originals at their world poses', function(assert) {
  const site = getSite();
  const a = addRect(site, { left: 10, top: 10 });
  const b = addRect(site, { left: 50, top: 50 });
  selectAll(site, [a, b]);

  site.groupSelection();
  assert.strictEqual(site.fabric.getObjects().length, 1, 'grouped');

  site.commandStack.undo();
  // Ungroup (and its undo-of-Group counterpart) leaves the freed children
  // wrapped in an ActiveSelection, which stores child.left/top in
  // selection-local coords. Discard to write world coords back.
  site.fabric.discardActiveObject();
  const objs = site.fabric.getObjects();
  assert.strictEqual(objs.length, 2, 'two objects back after undo');
  assert.ok(objs.includes(a) && objs.includes(b), 'same instances restored');
  QUnit.almostEqual(assert, a.left, 10, 'a.left restored');
  QUnit.almostEqual(assert, a.top,  10, 'a.top restored');
  QUnit.almostEqual(assert, b.left, 50, 'b.left restored');
  QUnit.almostEqual(assert, b.top,  50, 'b.top restored');
});

QUnit.test('redo of Group reforms the same group', function(assert) {
  const site = getSite();
  const a = addRect(site, { left: 10, top: 10 });
  const b = addRect(site, { left: 50, top: 50 });
  selectAll(site, [a, b]);

  site.groupSelection();
  site.commandStack.undo();
  site.commandStack.redo();

  const top = site.fabric.getObjects();
  assert.strictEqual(top.length, 1, 'one object after redo');
  assert.strictEqual(top[0].type, 'group', 'group after redo');
  assert.strictEqual(top[0].getObjects().length, 2, 'group has two children');
});

QUnit.test('ungroupSelection releases children with absolute coords', function(assert) {
  const site = getSite();
  const a = addRect(site, { left: 10, top: 10 });
  const b = addRect(site, { left: 50, top: 50 });
  selectAll(site, [a, b]);
  site.groupSelection();

  const group = site.fabric.getActiveObject();
  assert.strictEqual(group.type, 'group');

  site.ungroupSelection();

  // Children are left in an ActiveSelection (so the user can keep
  // manipulating them); discard it so child.left/top resolve back to world
  // coords for the world-pose assertions below.
  site.fabric.discardActiveObject();

  const objs = site.fabric.getObjects();
  assert.strictEqual(objs.length, 2, 'two top-level objects after ungroup');
  assert.notStrictEqual(objs[0].type, 'group');
  assert.notStrictEqual(objs[1].type, 'group');
  const byInstance = new Map(objs.map(o => [o, o]));
  QUnit.almostEqual(assert, byInstance.get(a).left, 10, 'a.left preserved through group/ungroup', { tolerance: 1e-2 });
  QUnit.almostEqual(assert, byInstance.get(a).top,  10, 'a.top preserved',  { tolerance: 1e-2 });
  QUnit.almostEqual(assert, byInstance.get(b).left, 50, 'b.left preserved', { tolerance: 1e-2 });
  QUnit.almostEqual(assert, byInstance.get(b).top,  50, 'b.top preserved',  { tolerance: 1e-2 });
});

QUnit.test('ungroup clears child.parent and child.group so hit-testing stays clean', function(assert) {
  const site = getSite();
  const a = addRect(site, { left: 10, top: 10 });
  const b = addRect(site, { left: 50, top: 50 });
  selectAll(site, [a, b]);
  site.groupSelection();
  // Sanity: inside the group both pointers are set.
  assert.ok(a.group, 'a.group set while grouped');
  assert.ok(a.parent, 'a.parent set while grouped');

  site.ungroupSelection();

  // Freed children are placed into an ActiveSelection so the user can keep
  // manipulating them — that temporarily sets child.group/parent to the
  // selection. The invariant we care about (no dangling pointer to the
  // removed group) is observable after the selection is discarded.
  site.fabric.discardActiveObject();

  // The earlier bug left child.parent pointing at the removed group, which
  // corrupted Fabric's hit-testing after a marquee drag. Fabric v6's
  // exitGroup clears all three of these.
  assert.strictEqual(a.group,  undefined, 'a.group cleared after ungroup');
  assert.strictEqual(a.parent, undefined, 'a.parent cleared after ungroup');
  assert.strictEqual(b.group,  undefined, 'b.group cleared after ungroup');
  assert.strictEqual(b.parent, undefined, 'b.parent cleared after ungroup');
});

QUnit.test('undo of group also clears child.parent', function(assert) {
  const site = getSite();
  const a = addRect(site, { left: 10, top: 10 });
  const b = addRect(site, { left: 50, top: 50 });
  selectAll(site, [a, b]);
  site.groupSelection();
  site.commandStack.undo();

  assert.strictEqual(a.parent, undefined, 'a.parent cleared after Undo Group');
  assert.strictEqual(b.parent, undefined, 'b.parent cleared after Undo Group');
});

QUnit.test('ungroupSelection is a no-op when no group is selected', function(assert) {
  const site = getSite();
  const a = addRect(site, { left: 10, top: 10 });
  site.fabric.setActiveObject(a);

  const before = site.commandStack.canUndo();
  site.ungroupSelection();
  assert.strictEqual(site.commandStack.canUndo(), before, 'no command pushed');
  assert.strictEqual(site.fabric.getObjects().length, 1, 'canvas unchanged');
});

QUnit.test('menu items reflect selection state through enabled()', function(assert) {
  const site = getSite();
  const groupItem = site.menus.Edit.items.Group;
  const ungroupItem = site.menus.Edit.items.Ungroup;

  // Nothing selected: both disabled.
  site.fabric.discardActiveObject();
  site._refreshMenuEnabled();
  assert.true(groupItem.element.hasAttribute('disabled'), 'Group disabled with empty selection');
  assert.true(ungroupItem.element.hasAttribute('disabled'), 'Ungroup disabled with empty selection');

  // Two rects selected: Group enabled, Ungroup still disabled.
  const a = addRect(site, { left: 10, top: 10 });
  const b = addRect(site, { left: 50, top: 50 });
  selectAll(site, [a, b]);
  site._refreshMenuEnabled();
  assert.false(groupItem.element.hasAttribute('disabled'), 'Group enabled with 2 selected');
  assert.true(ungroupItem.element.hasAttribute('disabled'), 'Ungroup still disabled (no group)');

  // After grouping: Group disabled (1 selected), Ungroup enabled.
  site.groupSelection();
  site._refreshMenuEnabled();
  assert.true(groupItem.element.hasAttribute('disabled'), 'Group disabled with single group selected');
  assert.false(ungroupItem.element.hasAttribute('disabled'), 'Ungroup enabled with group selected');
});

QUnit.testWithAwait('right-click shows Group when 2+ are selected', async assert => {
  const site = getSite();
  const a = addRect(site, { left: 10, top: 10 });
  const b = addRect(site, { left: 50, top: 50 });
  selectAll(site, [a, b]);

  await sim.canvas.rightClick(60, 60);
  const labels = sim.contextMenu.items().map(i => i.label);
  assert.ok(labels.includes('Group'),    'Group present');
  assert.notOk(labels.includes('Ungroup'), 'Ungroup hidden');

  await sim.contextMenu.click('Group');
  const top = site.fabric.getObjects();
  assert.strictEqual(top.length, 1, 'one group after clicking Group');
  assert.strictEqual(top[0].type, 'group');
});

QUnit.testWithAwait('right-click on a group shows Ungroup', async assert => {
  const site = getSite();
  // Pin viewport to 1.0× user zoom so the click coord below maps to a known
  // point in mm-space (this test had been flaky when run after others that
  // leave the editor at its boot-time 150% zoom).
  site.fabric.setViewportTransform([PX_PER_MM, 0, 0, PX_PER_MM, 0, 0]);
  const a = addRect(site, { left: 10, top: 10 });
  const b = addRect(site, { left: 50, top: 50 });
  selectAll(site, [a, b]);
  site.groupSelection();

  // (50, 50) CSS px == (12.5, 12.5) mm — solidly inside child rect a
  // (10,10)-(20,20) mm, so the click unambiguously hits the group regardless
  // of Fabric's subTargetCheck behaviour.
  await sim.canvas.rightClick(50, 50);
  const labels = sim.contextMenu.items().map(i => i.label);
  assert.ok(labels.includes('Ungroup'), 'Ungroup present');
  assert.notOk(labels.includes('Group'), 'Group hidden (single object selected)');

  await sim.contextMenu.click('Ungroup');
  assert.strictEqual(site.fabric.getObjects().length, 2, 'two rects after Ungroup');
});

QUnit.testWithAwait('right-click on empty canvas hides Group and Ungroup', async assert => {
  const site = getSite();
  addRect(site, { left: 10, top: 10 });
  site.fabric.discardActiveObject();

  await sim.canvas.rightClick(400, 400);
  const labels = sim.contextMenu.items().map(i => i.label);
  assert.notOk(labels.includes('Group'),   'Group hidden');
  assert.notOk(labels.includes('Ungroup'), 'Ungroup hidden');
});

QUnit.testWithAwait('copy/paste of a group round-trips through Clipboard', async assert => {
  const site = getSite();
  const a = addRect(site, { left: 10, top: 10 });
  const b = addRect(site, { left: 50, top: 50 });
  selectAll(site, [a, b]);
  site.groupSelection();

  site.clipboard.copySelection();
  site.clipboard.paste();

  // Paste is async (enlivenObjects). Wait for two objects to be on the canvas.
  const deadline = performance.now() + 1000;
  while (site.fabric.getObjects().length < 2 && performance.now() < deadline) {
    await new Promise(r => setTimeout(r, 10));
  }

  const top = site.fabric.getObjects();
  assert.strictEqual(top.length, 2, 'original group + pasted group');
  assert.true(top.every(o => o.type === 'group'), 'both top-level objects are groups');
  assert.strictEqual(top[1].getObjects().length, 2, 'pasted group has both children');
});

QUnit.test('ungroup selects the freed children', function(assert) {
  const site = getSite();
  const c = site.fabric;
  const a = addRect(site, { left: 10, top: 10 });
  const b = addRect(site, { left: 50, top: 50 });
  selectAll(site, [a, b]);
  site.groupSelection();

  site.ungroupSelection();

  const active = c.getActiveObjects();
  assert.strictEqual(active.length, 2, 'two objects active after ungroup');
  assert.ok(active.includes(a) && active.includes(b),
            'the freed children are the active selection');
});
