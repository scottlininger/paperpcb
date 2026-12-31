import { MM_PER_IN } from './units.mjs';

// Parse a user-typed length into canonical mm. Accepts a bare number
// (assumed mm), or a number with a unit suffix: mm, cm, in (or "), mil.
// Returns `fallback` (default null) for anything unparseable so callers can
// reject + revert. Storage is always mm; display formatting lives in
// units.formatLength().

const RE = /^\s*(-?\d*\.?\d+)\s*(mm|cm|in|mil|")?\s*$/i;

export function parseLength(str, fallback = null) {
  if (typeof str === 'number') return Number.isFinite(str) ? str : fallback;
  const m = RE.exec(String(str ?? ''));
  if (!m) return fallback;
  const n = parseFloat(m[1]);
  if (!Number.isFinite(n)) return fallback;
  switch ((m[2] || 'mm').toLowerCase()) {
    case 'mm':  return n;
    case 'cm':  return n * 10;
    case 'in':
    case '"':   return n * MM_PER_IN;
    case 'mil': return n * MM_PER_IN / 1000;
    default:    return fallback;
  }
}
