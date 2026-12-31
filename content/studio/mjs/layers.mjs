// Render-layer model. Fabric draws objects in stack (array) order with
// `preserveObjectStacking: true`, so "what's on top" is purely the order of
// canvas.getObjects(). We give every object a logical layer via
// `data.layer` and keep the canvas stack sorted by layer rank
// (EditorSite.restackByLayer), so traces always render above components.
//
// The order is intentionally extensible: a real PCB has front- and
// back-copper. Today only `backTraces` is produced (PCBs route on the back
// by default) and both trace layers sit above `components`; when a
// front/back UI lands, `frontTraces` is already ranked above `backTraces`
// with no restack-logic changes — just start tagging traces with it.

export const LAYER_ORDER = ['components', 'backTraces', 'frontTraces'];

const RANK = new Map(LAYER_ORDER.map((name, i) => [name, i]));

// Base layer for anything without an explicit `data.layer` (pins,
// components, raster images, plain groups).
export const BASE_LAYER = 'components';

export function layerOf(obj) {
  return obj?.data?.layer ?? BASE_LAYER;
}

// Numeric rank for sorting. Unknown layer names sink to the base layer so a
// stray value can never float content above the traces unexpectedly.
export function layerRank(obj) {
  const r = RANK.get(layerOf(obj));
  return r == null ? 0 : r;
}
