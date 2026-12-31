import Component from './entities/Component.mjs';      // registers kind 'component'
import './entities/component/constructors.mjs';        // registers builders

// Loads the component catalog: an index.json manifest of part metadata plus
// one JSON file per definition under src/components/. The manifest is read
// once at boot; individual defs are fetched + cached lazily on first use.
// Assets stay as small relative `src` paths on disk and are inlined when an
// instance is created (see buildComponentDefinition). A future bundling /
// web-API step can
// replace load()/get() without touching callers.

export default class ComponentLibrary {
  constructor({ site }) {
    this.site = site;
    this.baseURL = new URL('../components/', import.meta.url);
    this.manifest = [];
    this._defs = new Map();
    this._custom = [];   // runtime-only defs (Convert to Component, Phase 5)
  }

  async load() {
    try {
      const res = await fetch(new URL('index.json', this.baseURL));
      this.manifest = await res.json();
    } catch (err) {
      console.warn('[components] manifest load failed', err);
      this.manifest = [];
    }
  }

  // Catalog entries for the sidebar (manifest + any runtime custom defs).
  list() {
    return [...this.manifest, ...this._custom];
  }

  // Register a runtime-only definition (Convert to Component). The entry
  // carries its resolved def inline (entry.def) so get() needs no fetch.
  addCustom(entry) {
    this._custom = this._custom.filter(e => e.id !== entry.id);
    this._custom.push(entry);
    this._defs.delete(entry.id);
  }

  async get(id) {
    if (this._defs.has(id)) return this._defs.get(id);
    const entry = this.list().find(m => m.id === id);
    if (!entry) throw new Error(`Unknown component: ${id}`);
    let def;
    if (entry.def) {
      def = entry.def;                       // custom: def travels in the entry
    } else {
      const fileURL = new URL(entry.file, this.baseURL);
      def = await (await fetch(fileURL)).json();
      def._baseURL = fileURL;                // for relative asset resolution
    }
    def.id = entry.id;
    this._defs.set(id, def);
    return def;
  }

  async instantiate(id, params = {}) {
    const def = await this.get(id);
    return Component.create({
      site: this.site, Fabric: this.site.Fabric, def, params,
    });
  }
}
