import Entity from './Entity.mjs';
import { register } from './registry.mjs';
import { MM_PER_IN } from '../units.mjs';

// A pasted / imported bitmap. Wraps a fabric.FabricImage (composition, like
// every Entity). Clipboard images arrive as a re-encoded raw bitmap with no
// reliable physical-size metadata (PNG pHYs / JPEG JFIF density are stripped
// on clipboard capture, and the browser only exposes pixel dims anyway), so
// we assume a fixed DPI: an unscaled image renders `naturalWidth` mm wide
// (the Fabric viewport is pre-scaled to mm-space), and scaling by
// MM_PER_IN / DPI makes it land at its DPI-implied physical size.
//
// A future VectorImage (SVG → fabric.Group) is intentionally a separate
// class — SVG is a different Fabric primitive and carries its own real
// dimensions, so the DPI guess is raster-only. A shared base gets extracted
// from the two concrete classes later, once the shared custom-control
// surface is known rather than guessed.

export default class RasterImage extends Entity {
  static kind = 'raster-image';
  static DPI = 300;

  constructor({ site, data = {} }) {
    super({ site, data: { dpi: RasterImage.DPI, ...data } });
  }

  // Async because the bitmap has to decode. `dataURL` (not an object URL)
  // so the image's own `src` survives clipboard/JSON round-trips and
  // future persistence.
  static async fromDataURL({ site, Fabric, dataURL, data = {} }) {
    const ImageCtor = Fabric.FabricImage ?? Fabric.Image;
    const img = await ImageCtor.fromURL(dataURL);
    const dpi = data.dpi ?? RasterImage.DPI;
    const scale = MM_PER_IN / dpi;
    img.set({
      originX: 'center', originY: 'center',
      scaleX: scale, scaleY: scale,
    });
    const inst = new RasterImage({ site, data });
    inst._bindShape(img);
    inst.applyControlPolicy();
    return inst;
  }

  // Opposite of the Entity default (which locks scale+rotation and hides
  // every handle — right for fixed-footprint primitives like pins). A
  // placed image is freely movable / scalable / rotatable; re-asserted
  // here so it holds after a JSON round-trip too. Uniform-scale-only and
  // bespoke controls are a deliberate later iteration.
  applyControlPolicy() {
    this.shape.set({
      lockScalingX: false, lockScalingY: false, lockRotation: false,
    });
    this.shape.setControlsVisibility({
      tl: true, tr: true, bl: true, br: true,
      ml: true, mr: true, mt: true, mb: true,
      mtr: true,
    });
  }

  static adopt(shape, site) {
    const inst = Object.create(RasterImage.prototype);
    inst.site = site;
    inst.data = shape.data ?? { kind: RasterImage.kind, dpi: RasterImage.DPI };
    inst._bindShape(shape);
    inst.applyControlPolicy();
    return inst;
  }
}

register(RasterImage.kind, RasterImage);
