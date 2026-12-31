/**
 * @fileoverview A small picture of the board, for My boards
 * (research/studio/DATA.md "Thumbnails").
 */

/** The thumbnail's size in pixels, and what is behind the drawing. */
export const THUMBNAIL_WIDTH = 320;
export const THUMBNAIL_HEIGHT = 200;
const BACKGROUND = '#10131b';
// How much of the picture is left empty around the drawing.
const MARGIN = 0.08;

/**
 * @param {!Object} site The editor.
 * @return {!Promise<?Blob>} A PNG of everything on the canvas, fitted to
 *     the thumbnail's size, or null when the canvas is empty.
 */
export function makeThumbnail(site) {
  const canvas = site.fabric;
  const objects = canvas.getObjects();
  if (!objects.length) return Promise.resolve(null);

  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const object of objects) {
    const box = object.getBoundingRect();
    minX = Math.min(minX, box.left);
    minY = Math.min(minY, box.top);
    maxX = Math.max(maxX, box.left + box.width);
    maxY = Math.max(maxY, box.top + box.height);
  }
  // getBoundingRect is in millimetres; the crop is in the viewport's pixels.
  const zoom = canvas.getZoom();
  const [, , , , panX, panY] = canvas.viewportTransform;
  const width = Math.max(1, (maxX - minX) * zoom);
  const height = Math.max(1, (maxY - minY) * zoom);
  const fit = Math.min(
    THUMBNAIL_WIDTH * (1 - 2 * MARGIN) / width,
    THUMBNAIL_HEIGHT * (1 - 2 * MARGIN) / height);
  const drawing = canvas.toCanvasElement(fit, {
    left: minX * zoom + panX, top: minY * zoom + panY, width, height,
  });

  const out = canvas.getElement().ownerDocument.createElement('canvas');
  out.width = THUMBNAIL_WIDTH;
  out.height = THUMBNAIL_HEIGHT;
  const ctx = out.getContext('2d');
  ctx.fillStyle = BACKGROUND;
  ctx.fillRect(0, 0, out.width, out.height);
  ctx.drawImage(drawing, (out.width - drawing.width) / 2, (out.height - drawing.height) / 2);
  return new Promise((resolve) => out.toBlob(resolve, 'image/png'));
}
