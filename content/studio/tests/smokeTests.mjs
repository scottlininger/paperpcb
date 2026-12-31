// Smoke checks against the live editor. Verifies the boot wired up the
// objects every other test relies on.

import { getSite, resetSite } from './host.mjs';

QUnit.module('smoke', {
  beforeEach() { resetSite(); },
});

QUnit.test('site is alive and exposes its top-level managers', assert => {
  const site = getSite();
  assert.ok(site,                       'window.site exists');
  assert.ok(site.fabric,                'site.fabric is the Fabric canvas');
  assert.ok(site.Fabric,                'site.Fabric is the Fabric namespace');
  assert.ok(site.commandStack,          'commandStack');
  assert.ok(site.inputManager,          'inputManager');
  assert.ok(site.contextMenu,           'contextMenu');
  assert.ok(site.clipboard,              'clipboard');
  assert.ok(site.zoom && site.pan,      'zoom + pan services');
});

QUnit.test('every tool id from tools.mjs is registered on site.tools', assert => {
  const site = getSite();
  for (const id of ['select', 'box', 'text', 'undo', 'redo']) {
    assert.ok(site.tools[id], `tool '${id}' is registered`);
    assert.strictEqual(site.tools[id].id, id, `tool '${id}' carries its id`);
  }
});

QUnit.test('default tool is select', assert => {
  const site = getSite();
  assert.strictEqual(site.currentTool?.id, 'select', 'currentTool defaults to select');
});

QUnit.test('display unit defaults to mm and toggles to in', assert => {
  const site = getSite();
  assert.strictEqual(site.displayUnit, 'mm');
  site.setDisplayUnit('in');
  assert.strictEqual(site.displayUnit, 'in');
  site.setDisplayUnit('mm');
});

QUnit.test('canvas is empty after resetSite', assert => {
  const site = getSite();
  assert.strictEqual(site.fabric.getObjects().length, 0, 'no objects');
  assert.false(site.commandStack.canUndo(), 'history clear');
});
