// Icon library registration for <sl-icon>.
//
// Shoelace ships with Bootstrap Icons as its default `library`. We swap
// the default over to Material Symbols Outlined (fetched as per-icon SVGs
// from jsDelivr), and keep Bootstrap Icons registered under
// library="bootstrap" as an escape hatch for one-offs Material doesn't
// cover (e.g. the Discord logo).
//
// This module must be imported before any <sl-icon> is parsed; index.html
// loads it ahead of the EditorSite bootstrap script.

import { registerIconLibrary } from
  'https://cdn.jsdelivr.net/npm/@shoelace-style/shoelace@2.12.0/cdn/utilities/icon-library.js';

registerIconLibrary('default', {
  resolver: (name) =>
    `https://cdn.jsdelivr.net/npm/@material-symbols/svg-600@latest/outlined/${name}.svg`,
  mutator: (svg) => svg.setAttribute('fill', 'currentColor'),
});

registerIconLibrary('bootstrap', {
  resolver: (name) =>
    `https://cdn.jsdelivr.net/npm/bootstrap-icons@1.11.0/icons/${name}.svg`,
  mutator: (svg) => svg.setAttribute('fill', 'currentColor'),
});
