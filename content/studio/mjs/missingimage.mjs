/**
 * @fileoverview The picture shown in place of an image a saved board names
 * but Storage does not have (research/studio/DATA.md "Images"): hatched,
 * the size of the image it stands for, and marked with the start of that
 * image's hash, so two missing images never share a placeholder.
 */

/** The largest placeholder, in pixels a side, and the size of one whose image's size isn't known. */
const MAX_SIZE = 2048;
const DEFAULT_SIZE = 256;

function sizeOf(value) {
  return Number.isFinite(value) && value >= 1 ? Math.min(Math.round(value), MAX_SIZE) : DEFAULT_SIZE;
}

/**
 * @param {string} hash The missing image's hash.
 * @param {!Object} holder The serialized object the image is in: a Fabric
 *     image has the width and height of its bitmap.
 * @param {!Document=} doc
 * @return {string} A PNG data URL.
 */
export function missingImage(hash, holder, doc = document) {
  const canvas = doc.createElement('canvas');
  canvas.width = sizeOf(holder && holder.width);
  canvas.height = sizeOf(holder && holder.height);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#32353d';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.strokeStyle = '#ffb4ab';
  ctx.lineWidth = Math.max(2, Math.round(Math.min(canvas.width, canvas.height) / 60));
  const step = ctx.lineWidth * 8;
  ctx.beginPath();
  for (let x = -canvas.height; x < canvas.width; x += step) {
    ctx.moveTo(x, 0);
    ctx.lineTo(x + canvas.height, canvas.height);
  }
  ctx.stroke();
  ctx.strokeRect(0, 0, canvas.width, canvas.height);
  const size = Math.max(10, Math.round(Math.min(canvas.width, canvas.height) / 8));
  ctx.font = `600 ${size}px sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const label = 'Missing ' + hash.slice(0, 8);
  const width = ctx.measureText(label).width;
  ctx.fillStyle = '#10131b';
  ctx.fillRect((canvas.width - width) / 2 - size / 2, canvas.height / 2 - size, width + size, size * 2);
  ctx.fillStyle = '#ffb4ab';
  ctx.fillText(label, canvas.width / 2, canvas.height / 2, canvas.width);
  return canvas.toDataURL('image/png');
}
