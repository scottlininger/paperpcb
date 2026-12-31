// Render a shortcut string for display. Bindings stay platform-neutral
// ('Ctrl+Z'); on Mac we swap to ⌘⇧⌥ glyphs so the menus and tooltips look
// native. InputManager already treats Ctrl as ctrl-or-meta, so 'Ctrl+Z'
// works with both Cmd+Z and Ctrl+Z at the keyboard layer.

const IS_MAC = /Mac|iPhone|iPad/.test(navigator.platform || '');

export function formatShortcut(spec) {
  if (!spec) return '';
  const str = Array.isArray(spec) ? spec[0] : spec;

  return str.split('+').map(p => p.trim()).map(p => {
    const lo = p.toLowerCase();
    if (lo === 'delete') return 'DEL';
    if (!IS_MAC) return p;
    if (lo === 'ctrl' || lo === 'control' ||
        lo === 'cmd'  || lo === 'command' || lo === 'meta') return '⌘';
    if (lo === 'shift') return '⇧';
    if (lo === 'alt' || lo === 'option') return '⌥';
    return p.length === 1 ? p.toUpperCase() : p;
  }).join(IS_MAC ? '' : '+');
}
