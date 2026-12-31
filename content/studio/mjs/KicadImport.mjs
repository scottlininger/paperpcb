// KiCad footprint (.kicad_mod) import — a spike, deliberately a small,
// well-bounded subset:
//   - pads (smd / thru-hole / np) -> Pin entities, keyed by pad name
//   - fp_line / fp_circle on any layer -> silkscreen drawn into a generated
//     SVG (which is just an embedded image, so it fits the image+pins+text
//     model with no new primitive language)
//   - reference designator (fp_text reference) -> a Text label + `ref` param
// Units in .kicad_mod are mm, matching our native unit. Deferred (see
// COMPONENTS_PLAN open questions): fp_arc/fp_poly, pad rotation in the
// bbox, layer-aware colouring, .kicad_sym schematic symbols.

const COPPER = '#c87533';
const SILK = '#c9c9c9';

function tokenize(s) {
  const out = [];
  let i = 0;
  while (i < s.length) {
    const c = s[i];
    if (c === '(' || c === ')') { out.push(c); i++; }
    else if (c === '"') {
      let j = i + 1, str = '';
      while (j < s.length && s[j] !== '"') {
        if (s[j] === '\\') { str += s[j + 1]; j += 2; }
        else { str += s[j]; j++; }
      }
      out.push(str); i = j + 1;
    } else if (/\s/.test(c)) { i++; }
    else {
      let j = i;
      while (j < s.length && !/\s/.test(s[j]) && s[j] !== '(' && s[j] !== ')') j++;
      out.push(s.slice(i, j)); i = j;
    }
  }
  return out;
}

export function parseSexpr(str) {
  const t = tokenize(str);
  let i = 0;
  function node() {
    i++; // consume '('
    const arr = [];
    while (i < t.length && t[i] !== ')') {
      if (t[i] === '(') arr.push(node());
      else arr.push(t[i++]);
    }
    i++; // consume ')'
    return arr;
  }
  while (i < t.length && t[i] !== '(') i++;
  return node();
}

const kids = (n, tag) => n.filter(c => Array.isArray(c) && c[0] === tag);
const kid  = (n, tag) => kids(n, tag)[0];
const num  = x => parseFloat(x);

export function kicadModToDef(text, fallbackName = 'KiCad Part') {
  const root = parseSexpr(text);
  if (root[0] !== 'footprint' && root[0] !== 'module') {
    throw new Error('Not a KiCad footprint');
  }
  const name = (typeof root[1] === 'string' && root[1]) || fallbackName;

  const pads = kids(root, 'pad').map(p => {
    const at = kid(p, 'at') || ['at', 0, 0];
    const size = kid(p, 'size') || ['size', 1, 1];
    return {
      key: String(p[1]),
      x: num(at[1]), y: num(at[2]),
      w: num(size[1]), h: num(size[2]),
    };
  });

  const lines = kids(root, 'fp_line').map(l => {
    const s = kid(l, 'start'), e = kid(l, 'end');
    return { x1: num(s[1]), y1: num(s[2]), x2: num(e[1]), y2: num(e[2]) };
  });
  const circles = kids(root, 'fp_circle').map(cc => {
    const ctr = kid(cc, 'center'), e = kid(cc, 'end');
    const cx = num(ctr[1]), cy = num(ctr[2]);
    return { cx, cy, r: Math.hypot(num(e[1]) - cx, num(e[2]) - cy) };
  });

  // Reference designator -> a label + a `ref` param.
  const refText = kids(root, 'fp_text').find(t => t[1] === 'reference');
  let ref = null;
  if (refText) {
    const at = kid(refText, 'at') || ['at', 0, 0];
    ref = { value: String(refText[2] || 'REF'), x: num(at[1]), y: num(at[2]) };
  }

  // Bounding box over pads + graphics.
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  const grow = (x, y) => {
    minX = Math.min(minX, x); minY = Math.min(minY, y);
    maxX = Math.max(maxX, x); maxY = Math.max(maxY, y);
  };
  for (const p of pads) {
    grow(p.x - p.w / 2, p.y - p.h / 2);
    grow(p.x + p.w / 2, p.y + p.h / 2);
  }
  for (const l of lines) { grow(l.x1, l.y1); grow(l.x2, l.y2); }
  for (const c of circles) { grow(c.cx - c.r, c.cy - c.r); grow(c.cx + c.r, c.cy + c.r); }
  if (!Number.isFinite(minX)) { minX = -0.5; minY = -0.5; maxX = 0.5; maxY = 0.5; }
  const w = maxX - minX, h = maxY - minY;

  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" ` +
    `viewBox="${minX} ${minY} ${w} ${h}">` +
    pads.map(p =>
      `<rect x="${p.x - p.w / 2}" y="${p.y - p.h / 2}" width="${p.w}" ` +
      `height="${p.h}" rx="${Math.min(p.w, p.h) * 0.25}" fill="${COPPER}"/>`).join('') +
    lines.map(l =>
      `<line x1="${l.x1}" y1="${l.y1}" x2="${l.x2}" y2="${l.y2}" ` +
      `stroke="${SILK}" stroke-width="0.12" stroke-linecap="round"/>`).join('') +
    circles.map(c =>
      `<circle cx="${c.cx}" cy="${c.cy}" r="${c.r}" fill="none" ` +
      `stroke="${SILK}" stroke-width="0.12"/>`).join('') +
    `</svg>`;

  const cx = minX + w / 2, cy = minY + h / 2;
  const def = {
    id: `kicad-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${Date.now().toString(36)}`,
    name,
    meta: 'KiCad',
    icon: 'memory',
    category: 'custom',
    image: { embed: 'data:image/svg+xml;base64,' + btoa(svg), w, h },
    // Local frame is centered on the bbox; the KiCad footprint's own
    // (0,0) maps to local (-cx,-cy) — use that as the logical origin.
    origin: { x: -cx, y: -cy },
    rotationSnap: 90,
    pins: pads.map(p => ({
      key: p.key, x: p.x - cx, y: p.y - cy, d: Math.min(p.w, p.h),
    })),
    labels: ref ? [{
      x: ref.x - cx, y: ref.y - cy, text: '${ref}', fontSize: 1,
    }] : [],
    params: ref ? [{ key: 'ref', type: 'text', default: ref.value, label: 'Reference' }] : [],
  };
  return def;
}

export default class KicadImporter {
  constructor({ site }) { this.site = site; }

  open() {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.kicad_mod,.kicad_sym,text/plain';
    input.addEventListener('change', () => {
      const file = input.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const def = kicadModToDef(reader.result, file.name.replace(/\.\w+$/, ''));
          this.site.componentLibrary.addCustom({
            id: def.id, name: def.name, meta: def.meta, icon: def.icon,
            category: def.category, def,
          });
          this.site.refreshComponentCatalog?.();
          this.site.toast(`Imported ${def.name}`, 'memory');
        } catch (err) {
          console.warn('[kicad] import failed', err);
          this.site.toast('Could not import that footprint', 'error');
        }
      };
      reader.readAsText(file);
    });
    input.click();
  }
}
