// kind → Entity-subclass registry. Subclasses self-register at module load.
// The Clipboard calls adopt() on each enlivened fabric shape; if the shape
// carries a known `data.kind`, we wrap it in the matching Entity subclass
// and re-apply runtime-only state (control visibility) that doesn't survive
// JSON serialization.

const byKind = new Map();

export function register(kind, EntityClass) {
  byKind.set(kind, EntityClass);
}

export function getEntityClass(kind) {
  return byKind.get(kind);
}

// Recurse into Fabric Group children so a pasted group of Pins (or any
// other registered entities) rebinds each leaf to its Entity wrapper. The
// group itself is not a registered kind — it's a pure Fabric construct —
// so we still walk its children even when the group has no `data.kind`.
export function adopt(shape, site) {
  if (!shape) return null;
  if (Array.isArray(shape._objects)) {
    for (const child of shape._objects) adopt(child, site);
  }
  const kind = shape?.data?.kind;
  const Ctor = kind && byKind.get(kind);
  if (!Ctor) return null;
  return Ctor.adopt(shape, site);
}
