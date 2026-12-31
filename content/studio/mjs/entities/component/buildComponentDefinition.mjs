import { getConstructor } from './constructors.mjs';

// Turn a raw library definition + a (partial) params object into a fully
// resolved, render-ready definition the assembler (buildGroup) can build
// without any further I/O:
//   - fill missing params from the def's param-schema defaults
//   - run the builder class for `builder` defs; otherwise clone declarative
//   - inline the board image as a base64 data URL (so the resulting instance
//     is self-contained: survives copy/paste into another tab and master
//     save with no library access). Library JSON keeps the small `src` path.
//   - interpolate ${param} placeholders in label text
//   - normalize `origin` to a numeric {x,y} (default {0,0} = image center;
//     the component-local point that snaps to grid / is dragged from the
//     panel — see Component.getOrigin). `rotationSnap` passes through
//     unchanged via the `...def` spread (absent stays absent → free).
//
// Returns { resolved, params } — `params` is the fully-defaulted set.

export async function buildComponentDefinition({ def, params = {} }) {
  const defaults = {};
  for (const sp of def.params || []) defaults[sp.key] = sp.default;
  const full = { ...defaults, ...params };

  let resolved;
  if (def.builder) {
    const Builder = getConstructor(def.builder);
    if (!Builder) throw new Error(`Unknown component builder: ${def.builder}`);
    const built = Builder.buildDef(full);
    resolved = { ...def, image: { ...built.image },
      pins: built.pins || [], labels: built.labels || [] };
  } else {
    resolved = {
      ...def,
      image: { ...def.image },
      pins: (def.pins || []).map(p => ({ ...p })),
      labels: (def.labels || []).map(l => ({ ...l })),
    };
  }

  resolved.origin = def.origin
    ? { x: def.origin.x, y: def.origin.y }
    : { x: 0, y: 0 };

  if (!resolved.image.embed && resolved.image.src) {
    const url = new URL(resolved.image.src, def._baseURL);
    const blob = await (await fetch(url)).blob();
    resolved.image = {
      embed: await blobToDataURL(blob),
      w: resolved.image.w,
      h: resolved.image.h,
    };
  }

  resolved.labels = resolved.labels.map(l => ({
    ...l, text: interpolate(l.text, full),
  }));

  return { resolved, params: full };
}

function interpolate(s, p) {
  return String(s ?? '').replace(/\$\{(\w+)\}/g, (_, k) => p[k] ?? '');
}

function blobToDataURL(blob) {
  return new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(r.result);
    r.onerror = rej;
    r.readAsDataURL(blob);
  });
}
