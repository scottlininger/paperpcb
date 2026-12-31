// Import KiCad (File menu): reads one .kicad_mod footprint from a file into
// a part under Custom. The reading itself is kicadfootprint.mjs, which the
// parts search shares (research/studio/KICAD.md).

import { footprintToDef, parseSexpr, readFootprint } from './kicadfootprint.mjs';

export { parseSexpr };

// A part definition from a footprint's text.
export function kicadModToDef(text, fallbackName = 'KiCad Part') {
  const footprint = readFootprint(text);
  if (!footprint.name) footprint.name = fallbackName;
  const id = `kicad-${footprint.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${Date.now().toString(36)}`;
  return footprintToDef(footprint, { id, toBase64: (text) => btoa(text) });
}

export default class KicadImporter {
  constructor({ site }) { this.site = site; }

  open() {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.kicad_mod,.kicad_sym,text/plain';
    input.addEventListener('change', () => {
      const file = input.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const def = kicadModToDef(reader.result, file.name.replace(/\.\w+$/, ''));
          this.site.componentLibrary.addCustom({
            id: def.id, name: def.name, meta: def.meta, icon: def.icon,
            category: def.category, def,
          });
          this.site.refreshComponentCatalog?.();
          this.site.toast(`Imported ${def.name}`, 'memory');
        } catch (err) {
          console.warn('[kicad] import failed', err);
          this.site.toast('Could not import that footprint', 'error');
        }
      };
      reader.readAsText(file);
    });
    input.click();
  }
}
