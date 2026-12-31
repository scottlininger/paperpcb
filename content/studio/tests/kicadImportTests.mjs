// Phase 6: KiCad .kicad_mod import spike. Parses a real (small) footprint
// S-expression and round-trips it through the component model.

import { getSite, resetSite } from './host.mjs';
import { parseSexpr, kicadModToDef } from '../mjs/KicadImport.mjs';

const SAMPLE = `
(footprint "R_0603_1608Metric" (layer "F.Cu")
  (fp_text reference "REF**" (at 0 -1.43) (layer "F.SilkS"))
  (fp_line (start -1.48 -0.73) (end 1.48 -0.73) (stroke (width 0.1)) (layer "F.SilkS"))
  (fp_line (start -1.48 0.73) (end 1.48 0.73) (stroke (width 0.1)) (layer "F.SilkS"))
  (fp_circle (center 0 0) (end 0.3 0) (layer "F.Fab"))
  (pad "1" smd roundrect (at -0.7875 0) (size 0.875 0.95) (layers "F.Cu" "F.Paste" "F.Mask"))
  (pad "2" smd roundrect (at 0.7875 0) (size 0.875 0.95) (layers "F.Cu" "F.Paste" "F.Mask"))
)`;

QUnit.module('kicadImport', {
  beforeEach() { resetSite(); },
});

QUnit.test('parseSexpr builds a nested tree', assert => {
  const t = parseSexpr('(a "b c" (d 1) e)');
  assert.deepEqual(t, ['a', 'b c', ['d', '1'], 'e'], 'tokens + nesting + quotes');
});

QUnit.test('kicadModToDef maps pads, silk and reference', assert => {
  const def = kicadModToDef(SAMPLE);
  assert.strictEqual(def.name, 'R_0603_1608Metric', 'footprint name');
  assert.strictEqual(def.category, 'custom', 'filed under Custom');

  assert.strictEqual(def.pins.length, 2, 'two pads → two pins');
  assert.deepEqual(def.pins.map(p => p.key), ['1', '2'], 'pad names kept');
  QUnit.almostEqual(assert, def.pins[0].x, -0.7875, 'pin 1 x offset from centre');
  QUnit.almostEqual(assert, def.pins[1].x, 0.7875, 'pin 2 x offset from centre');
  QUnit.almostEqual(assert, def.pins[0].d, 0.875, 'pad drill = min(size)');

  QUnit.almostEqual(assert, def.image.w, 2.96, 'bbox width spans the silk', { tolerance: 1e-6 });
  QUnit.almostEqual(assert, def.image.h, 1.46, 'bbox height spans the silk', { tolerance: 1e-6 });
  assert.ok(/^data:image\/svg\+xml/.test(def.image.embed), 'silk rendered to an SVG image');

  assert.strictEqual(def.labels.length, 1, 'reference → one label');
  assert.strictEqual(def.labels[0].text, '${ref}', 'label is param-driven');
  const refParam = def.params.find(p => p.key === 'ref');
  assert.ok(refParam && refParam.default === 'REF**', 'ref param seeded from footprint');

  // R2/R3: symmetric footprint → origin at footprint (0,0) = local centre;
  // KiCad imports default to 90° rotation.
  QUnit.almostEqual(assert, def.origin.x, 0, 'origin x = footprint 0', { tolerance: 1e-6 });
  QUnit.almostEqual(assert, def.origin.y, 0, 'origin y = footprint 0', { tolerance: 1e-6 });
  assert.strictEqual(def.rotationSnap, 90, 'KiCad import defaults to 90° snap');
});

QUnit.test('asymmetric footprint: origin maps to the KiCad (0,0)', assert => {
  // Pads shifted +X so the bbox centre ≠ footprint origin.
  const ASYM = `
  (footprint "ASym"
    (pad "1" smd rect (at 0 0) (size 1 1) (layers "F.Cu"))
    (pad "2" smd rect (at 4 0) (size 1 1) (layers "F.Cu")))`;
  const def = kicadModToDef(ASYM);
  // bbox X: [-0.5 .. 4.5] → w=5, cx=2 ; Y: [-0.5..0.5] → cy=0
  QUnit.almostEqual(assert, def.origin.x, -2, 'origin x = -cx', { tolerance: 1e-6 });
  QUnit.almostEqual(assert, def.origin.y, 0,  'origin y = -cy', { tolerance: 1e-6 });
  // Pin 1 is at the footprint origin, so its offset = origin.
  QUnit.almostEqual(assert, def.pins[0].x, -2, 'pad 1 sits at the origin', { tolerance: 1e-6 });
});

QUnit.test('non-footprint text is rejected', assert => {
  assert.throws(() => kicadModToDef('(symbol "X")'), /KiCad footprint/,
    'rejects a .kicad_sym / foreign s-expr');
});

QUnit.testWithAwait('imported def registers and instantiates as a component', async assert => {
  const site = getSite();
  assert.strictEqual(typeof site.importKicad, 'function', 'importer wired on site');

  const def = kicadModToDef(SAMPLE);
  site.componentLibrary.addCustom({
    id: def.id, name: def.name, meta: def.meta, icon: def.icon,
    category: def.category, def,
  });
  assert.ok(site.componentLibrary.list().some(e => e.id === def.id),
    'registered in the Custom catalog');

  const inst = await site.componentLibrary.instantiate(def.id);
  site.fabric.add(inst.shape);
  assert.strictEqual(inst.shape.entity?.constructor?.kind, 'component',
    'instantiates as a Component');
  const pins = inst.shape.getObjects().filter(o => o.data?.kind === 'pin');
  assert.strictEqual(pins.length, 2, 'both pads present');
  const label = inst.shape.getObjects().find(o => o.data?.kind === 'text');
  assert.strictEqual(label.text, 'REF**', 'ref label interpolated from default param');
});
