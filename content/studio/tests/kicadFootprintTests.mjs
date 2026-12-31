// kicadfootprint.mjs: reading a KiCad footprint, measuring it, drawing it and
// making a part of it (research/studio/KICAD.md). Pure: no editor needed.

import { footprintSvg, footprintToDef, measureFootprint, parseSexpr, readFootprint } from '../mjs/kicadfootprint.mjs';

// As KiCad 8 and later write a footprint: the reference is a property.
export const SOT23 = `
(footprint "SOT-23"
  (version 20260206) (generator "kicad-footprint-generator") (layer "F.Cu")
  (descr "SOT, 3 Pin, JEDEC TO-236")
  (tags "SOT TO_SOT_SMD")
  (property "Reference" "REF**" (at 0 -2.4 0) (layer "F.SilkS"))
  (property "Value" "SOT-23" (at 0 2.4 0) (layer "F.Fab"))
  (attr smd)
  (fp_line (start 0 -1.56) (end 0.65 -1.56) (stroke (width 0.12) (type solid)) (layer "F.SilkS"))
  (fp_rect (start -0.65 -1.45) (end 0.65 1.45) (stroke (width 0.1) (type solid)) (fill no) (layer "F.Fab"))
  (fp_rect (start -1.92 -1.7) (end 1.92 1.7) (stroke (width 0.05) (type solid)) (fill no) (layer "F.CrtYd"))
  (fp_poly (pts (xy -1.2 -1.5) (xy -1.44 -1.83) (xy -0.96 -1.83)) (stroke (width 0.12) (type solid)) (fill yes) (layer "F.SilkS"))
  (pad "1" smd roundrect (at -1.1375 -0.95) (size 1.475 0.6) (layers "F.Cu" "F.Mask" "F.Paste") (roundrect_rratio 0.25))
  (pad "2" smd roundrect (at -1.1375 0.95) (size 1.475 0.6) (layers "F.Cu" "F.Mask" "F.Paste") (roundrect_rratio 0.25))
  (pad "3" smd roundrect (at 1.1375 0) (size 1.475 0.6) (layers "F.Cu" "F.Mask" "F.Paste") (roundrect_rratio 0.25))
)`;

const HEADER = `
(footprint "PinHeader_1x02_P2.54mm_Vertical" (layer "F.Cu")
  (attr through_hole)
  (pad "1" thru_hole rect (at 0 0) (size 1.7 1.7) (drill 1) (layers "*.Cu" "*.Mask"))
  (pad "2" thru_hole oval (at 0 2.54 90) (size 1.7 2.2) (drill oval 1 1.4) (layers "*.Cu" "*.Mask"))
  (pad "" np_thru_hole circle (at 5 0) (size 3 3) (drill 3) (layers "*.Mask"))
  (pad "2" smd rect (at 0 5) (size 1 1) (layers "F.Cu"))
  (pad "" smd rect (at 3 5) (size 1 1) (layers "F.Cu"))
  (pad "" smd rect (at 6 5) (size 1 1) (layers "F.Cu"))
)`;

const toBase64 = (text) => btoa(text);
const svgOf = (def) => atob(def.image.embed.split(',')[1]);

QUnit.module('kicadFootprint');

QUnit.test('an empty string is kept apart from nothing', assert => {
  assert.deepEqual(parseSexpr('(pad "" smd (at 1 2))'), ['pad', '', 'smd', ['at', '1', '2']]);
  assert.deepEqual(parseSexpr('(a "b \\"c\\"" (d))'), ['a', 'b "c"', ['d']]);
});

QUnit.test('a footprint is read with its text, pads and graphics', assert => {
  const fp = readFootprint(SOT23);
  assert.strictEqual(fp.name, 'SOT-23');
  assert.strictEqual(fp.descr, 'SOT, 3 Pin, JEDEC TO-236');
  assert.strictEqual(fp.tags, 'SOT TO_SOT_SMD');
  assert.deepEqual(fp.attr, ['smd']);
  assert.deepEqual(fp.reference, { text: 'REF**', x: 0, y: -2.4 }, 'the reference, from its property');
  assert.strictEqual(fp.pads.length, 3);
  assert.deepEqual([fp.pads[0].type, fp.pads[0].shape, fp.pads[0].w, fp.pads[0].h, fp.pads[0].rratio], ['smd', 'roundrect', 1.475, 0.6, 0.25]);
  assert.true(fp.pads.every(p => p.copper));
  assert.deepEqual(fp.graphics.map(g => g.kind), ['line', 'rect', 'rect', 'poly']);
  assert.true(fp.graphics[3].fill, 'a filled polygon');
  assert.deepEqual(fp.unknown, [], 'nothing it did not understand');
});

QUnit.test('the old way of writing the reference is read too', assert => {
  const fp = readFootprint('(module "Old" (fp_text reference "U1" (at 1 2) (layer "F.SilkS")) (pad "1" smd rect (at 0 0) (size 1 1) (layers "F.Cu")))');
  assert.deepEqual(fp.reference, { text: 'U1', x: 1, y: 2 });
});

QUnit.test('something that is not a footprint is refused, and an unknown entry is reported', assert => {
  assert.throws(() => readFootprint('(symbol "X")'), /KiCad footprint/);
  assert.deepEqual(readFootprint('(footprint "X" (zone (net 0)) (fp_curve (pts)))').unknown.sort(), ['fp_curve', 'zone']);
});

QUnit.test('holes, ovals and rotation are read', assert => {
  const fp = readFootprint(HEADER);
  assert.deepEqual(fp.pads[0].drill, { w: 1, h: 1, oval: false });
  assert.deepEqual(fp.pads[1].drill, { w: 1, h: 1.4, oval: true });
  assert.strictEqual(fp.pads[1].rot, 90);
  assert.false(fp.pads[2].copper, 'a hole with no copper');
});

QUnit.test('measurements: the gap is between pads of different names, after rotation', assert => {
  const m = measureFootprint(readFootprint(SOT23));
  assert.deepEqual([m.pads, m.smd, m.tht, m.holes], [3, 3, 0, 0]);
  QUnit.almostEqual(assert, m.minPad, 0.6, 'the narrowest pad');
  // Pads 1 and 3 are 0.8 apart across and 0.35 apart down: corner to corner.
  QUnit.almostEqual(assert, m.minGap, Math.hypot(0.8, 0.35), 'pads 1 and 3, corner to corner', { tolerance: 1e-3 });
  QUnit.almostEqual(assert, m.minPitch, 1.9, 'pads 1 and 2', { tolerance: 1e-3 });

  const header = measureFootprint(readFootprint(HEADER));
  assert.deepEqual([header.pads, header.tht, header.smd, header.holes], [5, 2, 3, 3], 'the bare hole is no pad, but is a hole');
  // Pad 2 is 1.7 by 2.2 turned a quarter: 2.2 wide and 1.7 tall on the board.
  QUnit.almostEqual(assert, header.minGap, 2.54 - 1.7, 'pads 1 and 2 down the row', { tolerance: 1e-3 });
  assert.strictEqual(measureFootprint(readFootprint('(footprint "One" (pad "1" smd rect (at 0 0) (size 1 1) (layers "F.Cu")))')).minGap, null, 'one pad has no gap');
});

QUnit.test('the picture draws pads in their own shapes, and leaves the courtyard out', assert => {
  const { svg, box } = footprintSvg(readFootprint(SOT23));
  assert.true(svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg"'));
  assert.strictEqual((svg.match(/fill="#c87533"/g) || []).length, 3, 'three copper pads');
  assert.true(svg.includes('rx="0.15"'), 'rounded by the pad\'s own ratio');
  assert.true(svg.includes('<polygon'), 'the pin 1 mark');
  QUnit.almostEqual(assert, box.maxX - box.minX, 3.75, 'as wide as the pads, not the courtyard', { tolerance: 1e-3 });

  const header = footprintSvg(readFootprint(HEADER)).svg;
  assert.true(header.includes('rotate(-90)'), 'a turned pad is drawn turned');
  assert.strictEqual((header.match(/fill="#10131b"/g) || []).length, 3, 'three holes');
});

QUnit.test('an arc is drawn through its middle point, in either way of writing it', assert => {
  const modern = footprintSvg(readFootprint('(footprint "A" (fp_arc (start 1 0) (mid 0 1) (end -1 0) (stroke (width 0.1)) (layer "F.SilkS")))')).svg;
  assert.true(/<path d="M1 0A1 1 0 0 1 0 1A1 1 0 0 1 -1 0"/.test(modern), modern);
  // The old form: a centre, a start, and a quarter turn clockwise on the screen.
  const old = footprintSvg(readFootprint('(module "A" (fp_arc (start 0 0) (end 1 0) (angle 90) (layer "F.SilkS") (width 0.1)))')).svg;
  assert.true(/<path d="M1 0A1 1 0 0 1 [0-9.]+ [0-9.]+A1 1 0 0 1 0 1"/.test(old), old);
});

QUnit.test('a part made from a footprint has a pin per copper pad, each with its own key', assert => {
  const def = footprintToDef(readFootprint(HEADER), { id: 'x', toBase64 });
  assert.deepEqual(def.pins.map(p => p.key), ['1', '2', '2_2', 'MP', 'MP_2'], 'repeats and unnamed pads are told apart; the bare hole is no pin');
  assert.strictEqual(def.id, 'x');
  assert.strictEqual(def.category, 'custom');
  assert.strictEqual(def.rotationSnap, 90);
  assert.true(svgOf(def).includes('<svg'), 'with its picture embedded');
});

QUnit.test('the part\'s origin is the footprint\'s own zero', assert => {
  const def = footprintToDef(readFootprint(SOT23), { id: 'sot', toBase64 });
  assert.strictEqual(def.name, 'SOT-23');
  // The picture is centred on its box; (0, 0) of the footprint is -centre.
  const pin1 = def.pins[0];
  QUnit.almostEqual(assert, pin1.x - def.origin.x, -1.1375, 'pad 1 is where KiCad put it, from the origin', { tolerance: 1e-6 });
  QUnit.almostEqual(assert, pin1.y - def.origin.y, -0.95, '', { tolerance: 1e-6 });
  QUnit.almostEqual(assert, pin1.d, 0.6, 'a pin as wide as the pad\'s narrow side');
  assert.deepEqual(def.params, [{ key: 'ref', type: 'text', default: 'REF**', label: 'Reference' }]);
});
