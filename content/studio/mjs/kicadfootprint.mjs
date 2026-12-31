/**
 * @fileoverview Reads a KiCad footprint (.kicad_mod) into a plain model, and
 * turns that model into a picture, some measurements and a part definition
 * (research/studio/KICAD.md). Pure: no DOM, no Fabric, no fetch, so the
 * editor and the scripts in scripts/kicad/ share it. Lengths are
 * millimetres, as in the file. Y grows downwards, as in the file.
 */

/** Colours of the generated picture. */
const COPPER = '#c87533';
const SILK = '#c9c9c9';
const FAB = '#5f6675';
const HOLE = '#10131b';

/** Top-level entries a footprint may have that hold nothing we draw. */
const IGNORED = new Set([
  'version', 'generator', 'generator_version', 'layer', 'tedit', 'tstamp', 'uuid', 'descr', 'tags',
  'property', 'attr', 'pad', 'model', 'embedded_fonts', 'duplicate_pad_numbers_are_jumpers',
  'solder_mask_margin', 'solder_paste_margin', 'solder_paste_ratio', 'solder_paste_margin_ratio',
  'clearance', 'zone_connect', 'thermal_width', 'thermal_gap', 'net_tie_pad_groups', 'private_layers',
  'path', 'sheetname', 'sheetfile', 'autoplace_cost90', 'autoplace_cost180', 'locked', 'placed',
  'fp_text', 'fp_line', 'fp_rect', 'fp_circle', 'fp_arc', 'fp_poly',
]);

function tokenize(text) {
  const out = [];
  let i = 0;
  while (i < text.length) {
    const c = text[i];
    if (c === '(' || c === ')') {
      out.push(c);
      i++;
    } else if (c === '"') {
      let j = i + 1;
      let str = '';
      while (j < text.length && text[j] !== '"') {
        if (text[j] === '\\') {
          str += text[j + 1];
          j += 2;
        } else {
          str += text[j];
          j++;
        }
      }
      // A quoted string is kept apart from a bare word, so "" is not lost.
      out.push({str});
      i = j + 1;
    } else if (c <= ' ') {
      i++;
    } else {
      let j = i;
      while (j < text.length && text[j] > ' ' && text[j] !== '(' && text[j] !== ')') j++;
      out.push(text.slice(i, j));
      i = j;
    }
  }
  return out;
}

/**
 * Parses KiCad's s-expressions into nested arrays of strings.
 * @param {string} text
 * @return {!Array} The first list in the text.
 */
export function parseSexpr(text) {
  const tokens = tokenize(text);
  const stack = [];
  let current = null;
  for (const token of tokens) {
    if (token === '(') {
      const list = [];
      if (current) {
        current.push(list);
        stack.push(current);
      }
      current = list;
    } else if (token === ')') {
      if (!stack.length) return current;
      current = stack.pop();
    } else if (current) {
      current.push(typeof token === 'string' ? token : token.str);
    }
  }
  return current || [];
}

const kids = (node, tag) => node.filter((c) => Array.isArray(c) && c[0] === tag);
const kid = (node, tag) => node.find((c) => Array.isArray(c) && c[0] === tag);
const num = (value, fallback = 0) => {
  const n = parseFloat(value);
  return Number.isFinite(n) ? n : fallback;
};
const point = (node) => (node ? {x: num(node[1]), y: num(node[2])} : {x: 0, y: 0});
const layerOf = (node) => String((kid(node, 'layer') || [])[1] || '');

function strokeWidth(node) {
  const stroke = kid(node, 'stroke');
  const width = stroke ? kid(stroke, 'width') : kid(node, 'width');
  return num(width && width[1], 0.12);
}

function isFilled(node) {
  const fill = kid(node, 'fill');
  if (!fill) return false;
  const value = Array.isArray(fill[1]) ? fill[1][1] : fill[1];
  return value === 'yes' || value === 'solid';
}

/** The circle through three points, or null when they are in a line. */
function circleThrough(a, b, c) {
  const d = 2 * (a.x * (b.y - c.y) + b.x * (c.y - a.y) + c.x * (a.y - b.y));
  if (Math.abs(d) < 1e-9) return null;
  const a2 = a.x * a.x + a.y * a.y, b2 = b.x * b.x + b.y * b.y, c2 = c.x * c.x + c.y * c.y;
  const x = (a2 * (b.y - c.y) + b2 * (c.y - a.y) + c2 * (a.y - b.y)) / d;
  const y = (a2 * (c.x - b.x) + b2 * (a.x - c.x) + c2 * (b.x - a.x)) / d;
  return {x, y, r: Math.hypot(a.x - x, a.y - y)};
}

function readArc(node) {
  const start = point(kid(node, 'start'));
  const end = point(kid(node, 'end'));
  const mid = kid(node, 'mid');
  if (mid) return {start, mid: point(mid), end};
  // The old form: start is the centre, end is where the arc begins, and
  // angle is how far it turns, clockwise on the screen.
  const angle = num((kid(node, 'angle') || [])[1]) * Math.PI / 180;
  const turn = (p, by) => {
    const dx = p.x - start.x, dy = p.y - start.y;
    return {x: start.x + dx * Math.cos(by) - dy * Math.sin(by), y: start.y + dx * Math.sin(by) + dy * Math.cos(by)};
  };
  return {start: end, mid: turn(end, angle / 2), end: turn(end, angle)};
}

function readGraphic(node) {
  const base = {layer: layerOf(node), width: strokeWidth(node), fill: isFilled(node)};
  switch (node[0]) {
    case 'fp_line': return {...base, kind: 'line', start: point(kid(node, 'start')), end: point(kid(node, 'end'))};
    case 'fp_rect': return {...base, kind: 'rect', start: point(kid(node, 'start')), end: point(kid(node, 'end'))};
    case 'fp_circle': {
      const center = point(kid(node, 'center'));
      const end = point(kid(node, 'end'));
      return {...base, kind: 'circle', center, r: Math.hypot(end.x - center.x, end.y - center.y)};
    }
    case 'fp_arc': return {...base, kind: 'arc', ...readArc(node)};
    case 'fp_poly': {
      const pts = kid(node, 'pts') || [];
      return {...base, kind: 'poly', points: kids(pts, 'xy').map(point), hasArcs: kids(pts, 'arc').length > 0};
    }
    default: return null;
  }
}

function readPad(node) {
  const at = kid(node, 'at') || [];
  const size = kid(node, 'size') || [];
  const drillNode = kid(node, 'drill');
  let drill = null;
  if (drillNode) {
    const numbers = drillNode.slice(1).filter((v) => typeof v === 'string' && v !== 'oval').map((v) => num(v));
    const offset = kid(drillNode, 'offset');
    if (numbers.length) {
      drill = {w: numbers[0], h: numbers[1] ?? numbers[0], oval: drillNode.slice(1).includes('oval')};
      if (offset) drill.offset = point(offset);
    }
  }
  const layers = (kid(node, 'layers') || []).slice(1).map(String);
  const pad = {
    name: String(node[1] ?? ''),
    type: String(node[2] || ''),
    shape: String(node[3] || ''),
    x: num(at[1]), y: num(at[2]), rot: num(at[3]),
    w: num(size[1], 1), h: num(size[2], num(size[1], 1)),
    drill,
    layers,
    // Copper on either side: "F.Cu", "B.Cu", or "*.Cu" for both.
    copper: layers.some((layer) => /\.Cu$/.test(layer)),
  };
  if (pad.shape === 'roundrect') pad.rratio = num((kid(node, 'roundrect_rratio') || [])[1], 0.25);
  if (pad.shape === 'custom') {
    const primitives = kid(node, 'primitives') || [];
    pad.polys = kids(primitives, 'gr_poly').map((poly) => kids(kid(poly, 'pts') || [], 'xy').map(point));
    pad.otherPrimitives = primitives.filter((p) => Array.isArray(p) && p[0] !== 'gr_poly').length;
  }
  return pad;
}

/**
 * @param {string} text A .kicad_mod file.
 * @return {!Object} {name, descr, tags, attr, reference, pads, graphics,
 *     texts, unknown}: unknown lists the kinds of entry that were not read.
 */
export function readFootprint(text) {
  const root = parseSexpr(text);
  if (root[0] !== 'footprint' && root[0] !== 'module') throw new Error('Not a KiCad footprint');

  const properties = {};
  for (const property of kids(root, 'property')) properties[String(property[1])] = property;
  // Before version 8 the reference was a text, not a property.
  const oldReference = kids(root, 'fp_text').find((t) => t[1] === 'reference');
  const referenceNode = properties.Reference || oldReference;

  const graphics = [];
  const unknown = new Set();
  for (const node of root) {
    if (!Array.isArray(node)) continue;
    const graphic = readGraphic(node);
    if (graphic) graphics.push(graphic);
    else if (!IGNORED.has(node[0])) unknown.add(node[0]);
  }

  return {
    name: String(root[1] || ''),
    descr: String((kid(root, 'descr') || [])[1] || properties.Description?.[2] || ''),
    tags: String((kid(root, 'tags') || [])[1] || ''),
    attr: (kid(root, 'attr') || []).slice(1).map(String),
    reference: referenceNode ? {text: String(referenceNode[2] || 'REF**'), ...point(kid(referenceNode, 'at'))} : null,
    pads: kids(root, 'pad').map(readPad),
    graphics,
    unknown: [...unknown],
  };
}

/** A pad's width and height as they lie on the board, after its rotation. */
function padExtent(pad) {
  const a = pad.rot * Math.PI / 180;
  const cos = Math.abs(Math.cos(a)), sin = Math.abs(Math.sin(a));
  return {w: pad.w * cos + pad.h * sin, h: pad.w * sin + pad.h * cos};
}

/**
 * Measurements of a footprint, for searching and for judging whether a
 * cutter can make it.
 * @param {!Object} footprint From readFootprint().
 * @return {!Object} {pads, tht, smd, holes, w, h, minPad, minGap, minPitch}:
 *     counts, the size of the copper and silkscreen together, the narrowest
 *     pad, and the smallest gap and centre distance between two pads with
 *     different names (null with fewer than two).
 */
export function measureFootprint(footprint) {
  const copper = footprint.pads.filter((pad) => pad.copper);
  let minPad = Infinity, minGap = Infinity, minPitch = Infinity;
  const boxes = copper.map((pad) => ({pad, ...padExtent(pad)}));
  for (const box of boxes) minPad = Math.min(minPad, box.pad.w, box.pad.h);
  for (let i = 0; i < boxes.length; i++) {
    for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i], b = boxes[j];
      // Pads that share a name are one net: KiCad draws big pads from several.
      if (a.pad.name === b.pad.name) continue;
      const cx = Math.abs(a.pad.x - b.pad.x), cy = Math.abs(a.pad.y - b.pad.y);
      const dx = cx - (a.w + b.w) / 2, dy = cy - (a.h + b.h) / 2;
      const gap = dx > 0 && dy > 0 ? Math.hypot(dx, dy) : Math.max(dx, dy);
      minGap = Math.min(minGap, gap);
      minPitch = Math.min(minPitch, Math.hypot(cx, cy));
    }
  }
  const box = footprintBox(footprint);
  const finite = (value) => (Number.isFinite(value) ? Math.round(value * 1000) / 1000 : null);
  return {
    pads: copper.length,
    tht: copper.filter((pad) => pad.type === 'thru_hole').length,
    smd: copper.filter((pad) => pad.type === 'smd').length,
    holes: footprint.pads.filter((pad) => pad.drill).length,
    w: finite(box.maxX - box.minX), h: finite(box.maxY - box.minY),
    minPad: finite(minPad), minGap: finite(minGap), minPitch: finite(minPitch),
  };
}

/** Whether a graphic is part of the picture: the silkscreen and the body outline, front side. */
function isDrawn(graphic) {
  return graphic.layer === 'F.SilkS' || graphic.layer === 'F.Fab';
}

function graphicPoints(graphic) {
  switch (graphic.kind) {
    case 'line': case 'rect': return [graphic.start, graphic.end];
    case 'circle': return [{x: graphic.center.x - graphic.r, y: graphic.center.y - graphic.r}, {x: graphic.center.x + graphic.r, y: graphic.center.y + graphic.r}];
    case 'arc': return [graphic.start, graphic.mid, graphic.end];
    case 'poly': return graphic.points;
    default: return [];
  }
}

/** The box around a footprint's pads and its drawn graphics. */
export function footprintBox(footprint) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  const grow = (x, y) => {
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    maxX = Math.max(maxX, x);
    maxY = Math.max(maxY, y);
  };
  for (const pad of footprint.pads) {
    const {w, h} = pad.copper ? padExtent(pad) : {w: pad.drill?.w || 0, h: pad.drill?.h || 0};
    grow(pad.x - w / 2, pad.y - h / 2);
    grow(pad.x + w / 2, pad.y + h / 2);
  }
  for (const graphic of footprint.graphics) {
    if (!isDrawn(graphic)) continue;
    for (const p of graphicPoints(graphic)) grow(p.x, p.y);
  }
  if (!Number.isFinite(minX)) return {minX: -0.5, minY: -0.5, maxX: 0.5, maxY: 0.5};
  return {minX, minY, maxX, maxY};
}

const f = (n) => String(Math.round(n * 10000) / 10000);

function graphicSvg(graphic) {
  const colour = graphic.layer === 'F.SilkS' ? SILK : FAB;
  const paint = graphic.fill
    ? `fill="${colour}" stroke="none"`
    : `fill="none" stroke="${colour}" stroke-width="${f(graphic.width || 0.1)}" stroke-linecap="round" stroke-linejoin="round"`;
  switch (graphic.kind) {
    case 'line':
      return `<line x1="${f(graphic.start.x)}" y1="${f(graphic.start.y)}" x2="${f(graphic.end.x)}" y2="${f(graphic.end.y)}" ${paint}/>`;
    case 'rect': {
      const x = Math.min(graphic.start.x, graphic.end.x), y = Math.min(graphic.start.y, graphic.end.y);
      return `<rect x="${f(x)}" y="${f(y)}" width="${f(Math.abs(graphic.end.x - graphic.start.x))}" height="${f(Math.abs(graphic.end.y - graphic.start.y))}" ${paint}/>`;
    }
    case 'circle':
      return `<circle cx="${f(graphic.center.x)}" cy="${f(graphic.center.y)}" r="${f(graphic.r)}" ${paint}/>`;
    case 'arc': {
      const circle = circleThrough(graphic.start, graphic.mid, graphic.end);
      if (!circle) return `<line x1="${f(graphic.start.x)}" y1="${f(graphic.start.y)}" x2="${f(graphic.end.x)}" y2="${f(graphic.end.y)}" ${paint}/>`;
      // Two half arcs through the middle point, so neither is ever the long way round.
      const cross = (a, b) => (a.x - circle.x) * (b.y - circle.y) - (a.y - circle.y) * (b.x - circle.x);
      const sweep = cross(graphic.start, graphic.mid) > 0 ? 1 : 0;
      const r = f(circle.r);
      return `<path d="M${f(graphic.start.x)} ${f(graphic.start.y)}A${r} ${r} 0 0 ${sweep} ${f(graphic.mid.x)} ${f(graphic.mid.y)}A${r} ${r} 0 0 ${sweep} ${f(graphic.end.x)} ${f(graphic.end.y)}" ${paint}/>`;
    }
    case 'poly':
      return `<polygon points="${graphic.points.map((p) => f(p.x) + ',' + f(p.y)).join(' ')}" ${paint}/>`;
    default:
      return '';
  }
}

function padSvg(pad) {
  let shape = '';
  const x = -pad.w / 2, y = -pad.h / 2;
  if (pad.copper) {
    if (pad.shape === 'circle') {
      shape = `<circle r="${f(pad.w / 2)}" fill="${COPPER}"/>`;
    } else if (pad.shape === 'custom' && pad.polys?.length) {
      shape = pad.polys.map((poly) => `<polygon points="${poly.map((p) => f(p.x) + ',' + f(p.y)).join(' ')}" fill="${COPPER}"/>`).join('');
    } else {
      // An oval is a rectangle with fully round ends; a trapezoid is drawn
      // as its rectangle.
      const radius = pad.shape === 'oval' ? Math.min(pad.w, pad.h) / 2
        : pad.shape === 'roundrect' ? Math.min(pad.w, pad.h) * (pad.rratio ?? 0.25)
          : 0;
      shape = `<rect x="${f(x)}" y="${f(y)}" width="${f(pad.w)}" height="${f(pad.h)}" rx="${f(radius)}" fill="${COPPER}"/>`;
    }
  }
  if (pad.drill) {
    const ox = pad.drill.offset?.x || 0, oy = pad.drill.offset?.y || 0;
    shape += `<rect x="${f(-pad.drill.w / 2 - ox)}" y="${f(-pad.drill.h / 2 - oy)}" width="${f(pad.drill.w)}" height="${f(pad.drill.h)}" rx="${f(Math.min(pad.drill.w, pad.drill.h) / 2)}" fill="${HOLE}"/>`;
  }
  // KiCad turns a pad anticlockwise for a positive angle; SVG turns clockwise.
  const turn = pad.rot ? ` rotate(${f(-pad.rot)})` : '';
  return `<g transform="translate(${f(pad.x)} ${f(pad.y)})${turn}">${shape}</g>`;
}

/**
 * @param {!Object} footprint From readFootprint().
 * @return {{svg: string, box: !Object}} A picture of the footprint, one unit
 *     a millimetre: the body outline, the silkscreen, then the pads in
 *     their true shapes with their holes.
 */
export function footprintSvg(footprint) {
  const box = footprintBox(footprint);
  const w = box.maxX - box.minX, h = box.maxY - box.minY;
  const drawn = footprint.graphics.filter(isDrawn);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${f(w)}" height="${f(h)}" viewBox="${f(box.minX)} ${f(box.minY)} ${f(w)} ${f(h)}">`
    + drawn.filter((g) => g.layer === 'F.Fab').map(graphicSvg).join('')
    + drawn.filter((g) => g.layer === 'F.SilkS').map(graphicSvg).join('')
    + footprint.pads.map(padSvg).join('')
    + '</svg>';
  return {svg, box};
}

/**
 * Makes a part definition (research/studio/COMPONENTS.md "A definition")
 * from a footprint. The picture shows each pad's true shape; a pin is still
 * round, at the pad's centre, as wide as the pad's narrow side.
 * @param {!Object} footprint From readFootprint().
 * @param {!Object} settings
 * @param {string} settings.id The definition's id.
 * @param {function(string): string} settings.toBase64 btoa, or Node's
 *     equivalent.
 * @return {!Object} The definition.
 */
export function footprintToDef(footprint, settings) {
  const {svg, box} = footprintSvg(footprint);
  const w = box.maxX - box.minX, h = box.maxY - box.minY;
  const cx = box.minX + w / 2, cy = box.minY + h / 2;
  // A pin's key must be its own within the part: KiCad repeats a pad's
  // number for pads that are one net, and leaves mounting pads unnamed.
  const seen = new Map();
  const pins = [];
  for (const pad of footprint.pads) {
    if (!pad.copper) continue;
    const base = pad.name || 'MP';
    const count = (seen.get(base) || 0) + 1;
    seen.set(base, count);
    pins.push({key: count === 1 ? base : `${base}_${count}`, x: pad.x - cx, y: pad.y - cy, d: Math.min(pad.w, pad.h)});
  }
  const reference = footprint.reference;
  return {
    id: settings.id,
    name: footprint.name || 'KiCad part',
    meta: 'KiCad',
    icon: 'memory',
    category: 'custom',
    image: {embed: 'data:image/svg+xml;base64,' + settings.toBase64(svg), w, h},
    // The definition's frame is centred on the picture; the footprint's own
    // (0, 0), which KiCad places on the grid, is the part's origin.
    origin: {x: -cx, y: -cy},
    rotationSnap: 90,
    pins,
    labels: reference ? [{x: reference.x - cx, y: reference.y - cy, text: '${ref}', fontSize: 1}] : [],
    params: reference ? [{key: 'ref', type: 'text', default: reference.text, label: 'Reference'}] : [],
  };
}
