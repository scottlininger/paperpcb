import Pin from '../Pin.mjs';
import Text from '../Text.mjs';

// The single component assembler: a resolved def -> one fabric.Group whose
// children are exactly (1) the board image scaled to its physical mm size,
// (2) one real Pin entity per pin (so traces attach with zero Trace changes),
// (3) one Text entity per label. Component-local mm coords, origin at center.
//
// Pin ids are namespaced `<instanceId>:<key>` so two copies of the same part
// don't collide in the BondRegistry. (Paste regenerates them again — bonds
// intentionally don't survive a clipboard round-trip; see TRACES_PLAN.md.)

export async function buildGroup({ site, Fabric, def, instanceId }) {
  const ImageCtor = Fabric.FabricImage ?? Fabric.Image;
  const img = await ImageCtor.fromURL(def.image.embed);
  img.set({
    originX: 'center', originY: 'center',
    left: 0, top: 0,
    scaleX: def.image.w / (img.width || 1),
    scaleY: def.image.h / (img.height || 1),
  });

  const children = [img];

  for (const p of def.pins || []) {
    const data = { id: `${instanceId}:${p.key}`, key: p.key };
    if (p.d != null) data.diameter = p.d;
    children.push(new Pin({ site, Fabric, x: p.x, y: p.y, data }).shape);
  }

  for (const l of def.labels || []) {
    children.push(new Text({
      site, Fabric, x: l.x, y: l.y,
      text: l.text, fontSize: l.fontSize ?? 3,
    }).shape);
  }

  return new Fabric.Group(children, {
    originX: 'center', originY: 'center',
    subTargetCheck: false,
  });
}
