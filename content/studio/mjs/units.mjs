// Studio's native stored unit is millimeters (floats).
//
// Fabric's canvas is mounted with a viewport transform whose base scale is
// PX_PER_MM, so every Fabric coordinate the tools see — rect.left, top,
// width, getPointer(), etc. — is already in mm. The user-facing zoom slider
// composes on top of this base scale; it never resets to the identity
// transform.
//
// Display unit (what the user sees in readouts) is independent and toggled
// via site.setDisplayUnit('mm' | 'in').

export const PX_PER_MM = 4;
export const MM_PER_IN = 25.4;

// 2.54mm == 0.1in == standard through-hole / perfboard pitch.
export const DEFAULT_GRID_MM = 2.54;

// Default user-zoom multiplier applied on top of PX_PER_MM. Used for both
// the initial canvas mount and Reset Zoom / Reset View — 1.5 (= 150%)
// reads as a comfortable design size. Tune here.
export const DEFAULT_ZOOM = 1.5;

export function mmToPx(mm) { return mm * PX_PER_MM; }
export function pxToMm(px) { return px / PX_PER_MM; }
export function mmToIn(mm) { return mm / MM_PER_IN; }
export function inToMm(inches) { return inches * MM_PER_IN; }

// Format a length stored in mm for display. Inches get 3 decimals (mil-ish
// resolution); mm get 2.
export function formatLength(mm, unit = 'mm') {
  if (unit === 'in') return `${mmToIn(mm).toFixed(3)}in`;
  return `${mm.toFixed(2)}mm`;
}
