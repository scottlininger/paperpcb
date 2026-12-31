// Name -> builder-class registry for the JS "escape hatch": a component
// definition whose JSON carries `builder: "<Name>"` (instead of declarative
// image/pins) is realised by the matching class here. A builder is NOT a
// drawing language — it returns the very same { image, pins, labels } shape
// a declarative def would, just computed from params. That keeps every
// downstream consumer (buildGroup, serialization, the Inspector) uniform.
//
// (The JSON key is `builder`, not `constructor`: `def.constructor` is always
// truthy via Object.prototype, which would mis-route every declarative def.)

const byName = new Map();

export function registerConstructor(name, BuilderClass) {
  byName.set(name, BuilderClass);
}

export function getConstructor(name) {
  return byName.get(name);
}

// Reference builder: a mounting screw post seen from the top — an annular
// ring whose outer size and bore are parametric. The bore is a real pin so
// a trace (or a future drill layer) can reference it.
class ScrewPost {
  static buildDef(p) {
    const od = Number(p.outerDiameter) || 6;     // mm, post outer diameter
    const hole = Number(p.holeDiameter) || 2.2;  // mm, bore diameter
    const r = od / 2;
    const hr = hole / 2;
    const svg =
      `<svg xmlns="http://www.w3.org/2000/svg" width="${od}" height="${od}" ` +
      `viewBox="0 0 ${od} ${od}">` +
      `<circle cx="${r}" cy="${r}" r="${r}" fill="#3a3f4b"/>` +
      `<circle cx="${r}" cy="${r}" r="${hr}" fill="#10131b"/></svg>`;
    return {
      image: { embed: 'data:image/svg+xml;base64,' + btoa(svg), w: od, h: od },
      pins: [{ key: 'mount', x: 0, y: 0, d: hole }],
      labels: [],
    };
  }
}

registerConstructor('ScrewPost', ScrewPost);
