import Entity from './Entity.mjs';
import { register } from './registry.mjs';

// A text label. Wraps a fabric.Text (composition, like every Entity). Used
// today only as a component child (silkscreen / reference designator), so it
// is non-interactive on its own — the enclosing component owns placement.
// A future inline-editable text tool can grow its own subclass or relax the
// control policy; kept deliberately minimal until that's a real need.

const DEFAULT_FILL = '#e0e2ed';
const DEFAULT_FONT = 'Inter, sans-serif';

export default class Text extends Entity {
  static kind = 'text';

  constructor({ site, Fabric, x = 0, y = 0, text = '', fontSize = 3, data = {} }) {
    super({ site, data: { text, fontSize, fill: DEFAULT_FILL, ...data } });
    const shape = new Fabric.Text(this.data.text, {
      left: x, top: y,
      fontSize: this.data.fontSize,
      fill: this.data.fill,
      fontFamily: DEFAULT_FONT,
      originX: 'center', originY: 'center',
    });
    this._bindShape(shape);
    this.applyControlPolicy();
  }

  static adopt(shape, site) {
    const inst = Object.create(Text.prototype);
    inst.site = site;
    inst.data = shape.data ?? { kind: 'text' };
    inst._bindShape(shape);
    inst.applyControlPolicy();
    return inst;
  }
}

register(Text.kind, Text);
