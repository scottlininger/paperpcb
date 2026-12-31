# Studio: architecture

How the board editor at `/studio/` is put together, and how to add to it. What each word means is in [VOCAB.md](../VOCAB.md); the parts library is in [COMPONENTS.md](COMPONENTS.md), traces in [TRACES.md](TRACES.md), the look in [UI.md](UI.md), the tests in [TESTING.md](TESTING.md).

## The files

```
content/studio/
├── index.html            The fonts, Shoelace's theme, the stylesheet, and one script: startstudio.mjs.
├── css/editor-site.css   Every style, on semantic .pcb-* class names. Variables at :root.
├── img/                  The logo.
├── components/           The parts library: index.json and one JSON file per part (COMPONENTS.md).
├── tests/                The QUnit suites and their runner (TESTING.md).
└── mjs/
    ├── startstudio.mjs   The entry module: registers the icons, creates EditorSite, starts it.
    ├── deps.mjs          Every third-party module, pinned. Nothing else names a CDN,
    │                     but firebasedeps.mjs: Firebase, apart so it loads only when needed.
    ├── config.mjs        The product's name and the addresses Studio links to.
    ├── EditorSite.mjs    The top-level class. start() writes the DOM and wires everything.
    ├── emulator.mjs, firebaseapp.mjs, Auth.mjs, GoogleIdentity.mjs, signinflow.mjs,
    │   SignInPanel.mjs, AccountButton.mjs
    │                     Accounts (SECURITY.md "Accounts").
    ├── Store.mjs, storeKeys.mjs, Boards.mjs, ImageStore.mjs, imagerefs.mjs, boarddiff.mjs,
    │   BoardSaver.mjs, BoardList.mjs, thumbnail.mjs, missingimage.mjs
    │                     Saved boards (DATA.md).
    ├── text.mjs          Checks for strings from a file: icon names, image addresses.
    ├── documentcheck.mjs What an opened file or a pasted payload may contain (SECURITY.md).
    ├── menus.mjs         The menus, as data: File, Edit, View, Insert, Help.
    ├── tools.mjs         The toolbar, as an ordered map of id to tool class.
    ├── layers.mjs        The order objects are drawn in: components, then traces.
    ├── units.mjs         Millimetres, inches and the grid.
    ├── icons.mjs         registerIcons(): the icon sets <sl-icon> draws from.
    ├── InputManager.mjs  Parses shortcuts and routes keys and canvas pointer events.
    ├── CommandStack.mjs  Undo and redo.
    ├── BondRegistry.mjs  Which trace is attached to which pin (TRACES.md).
    ├── Clipboard.mjs     Copy, cut and paste.
    ├── ComponentLibrary.mjs, DragController.mjs, ConvertToComponent.mjs, KicadImport.mjs
    │                     The parts library, dragging a part in, making one, importing one.
    ├── Inspector.mjs     The panel that shows and edits the selection.
    ├── ContextMenu.mjs, Modal.mjs, AboutModal.mjs, SettingsModal.mjs,
    │   ShortcutsModal.mjs, VideoModal.mjs
    ├── lengthInput.mjs, formatShortcut.mjs
    ├── entities/         Entity.mjs and its kinds: Pin, Trace, Component, RasterImage, Text.
    │   ├── registry.mjs  kind to class; adopt() re-binds an entity after paste or load.
    │   └── component/    Builds a part's definition and its group.
    └── tools/            Tool.mjs and one file per tool.
```

## The site object

`EditorSite` is the app. Every manager and tool is made with `new Thing({ site })` and reaches shared state through it: `site.fabric` (the canvas), `site.Fabric` (the library), `site.commandStack`, `site.tools`, `site.currentTool`, `site.bondRegistry`, `site.inspector`.

Creating an `EditorSite` starts nothing. `startstudio.mjs` creates it with `new EditorSite({auth})`, where `auth` is an `Auth` or null when there is nothing to sign in to, and calls `site.start()`, which runs `init()` once and keeps its promise as `site.ready`. The tests have their own entry module, which passes a `FakeAuth` (TESTING.md "How the page works").

## Third-party code

All of it comes through `mjs/deps.mjs`, pinned: Fabric 6.0.2, Shoelace 2.12.0 (its autoloader, which registers a component the first time its tag appears), Material Symbols and Bootstrap Icons. Firebase 12.19.0 is in `mjs/firebasedeps.mjs`, apart, because every page imports `deps.mjs` and Firebase should only load when there is something to sign in to; only `Auth.mjs` and `firebaseapp.mjs` import it. Google's One Tap script is served unversioned only, and is loaded on demand. Two things can't come through a module and are pinned in `index.html`: Shoelace's dark theme stylesheet, which must match `deps.mjs`'s version, and the Inter font.

Shoelace's autoloader finds where to fetch components from by looking for its own `<script>` tag. Imported as a module it has none, so `deps.mjs` calls `setBasePath`.

The product's name and the addresses Studio links to (the docs, Discord, the welcome video) are in `mjs/config.mjs`.

## Data-driven UI

Menus, tools and parts are plain data, rendered once. To add a menu item or a part, edit the data: no HTML is written by hand.

## Millimetres

The native unit is the millimetre. The canvas is mounted with a viewport transform whose base scale is `PX_PER_MM` (`units.mjs`), so every coordinate a tool sees (`rect.left`, `getPointer()`, `width`, `fontSize`) is already in millimetres. Zoom composes on top of that base scale, and Reset View returns to it, not to the identity transform.

What a person sees (mm or inches) is separate: `site.setDisplayUnit('mm' | 'in')`. Storage is always millimetres.

## The grid

The grid step is `DEFAULT_GRID_MM` (2.54 mm) and lives on the site. Everything that snaps goes through `site.snapValue`, `site.snapPoint` or `site.snapDelta`: placing a pin or a box, moving and scaling in the Select tool, paste, and dropping a part.

A tool that wants a different step while it is current sets it in its lifecycle hooks, and clears it with `null`:

```js
activate()   { this.site.setGridSnapOverrideMm(DEFAULT_GRID_MM / 2); }
deactivate() { this.site.setGridSnapOverrideMm(null); }
```

## Tools

One file per tool in `mjs/tools/`, extending `Tool`, with its `id`, `label`, `icon` and `shortcut` set in the constructor. The toolbar renders `tools.mjs` in order.

To add one:

1. Create `mjs/tools/FooTool.mjs`:
   ```js
   import Tool from './Tool.mjs';
   export default class FooTool extends Tool {
     constructor(opts) {
       super(opts);
       this.id = 'foo';
       this.label = 'Foo';
       this.icon = 'foo_icon';        // a Material Symbols Outlined name
       this.shortcut = 'F';           // or ['F', 'Ctrl+F']
     }
     activate()        {}
     deactivate()      {}             // clean up any drag in flight
     onMouseDown(opts) {}             // opts.e, opts.target
     onMouseMove(opts) {}
     onMouseUp(opts)   {}
     onKeyDown(e)      {}             // Delete, Escape: keys that aren't shortcuts
   }
   ```
2. Add it to `mjs/tools.mjs`.

A tool that fires once and doesn't become the current tool (Undo, Redo) sets `momentary = true` and overrides `perform()`.

### Service tools

Zoom and Pan react to gestures (wheel, pinch, spacebar-drag, middle mouse, two fingers) whatever tool is current. They live in `mjs/tools/` but are not in `tools.mjs` and do not extend `Tool`: `EditorSite.init()` creates them as `site.zoom` and `site.pan`, and `InputManager` sends them gesture events alongside the pointer events it sends the current tool.

Traces are not a tool either: with Select current, dragging from one pin to another lays a trace (TRACES.md).

## Shortcuts

A shortcut is a short string, `'V'` or `'Ctrl+Shift+Z'`, or an array of them. `InputManager` parses them once at startup. `Ctrl` also matches `Cmd` on a Mac. Shortcuts are ignored while the focus is in an input.

## Menus

`mjs/menus.mjs`. Each entry is `{ label, icon, shortcut?, action?, enabled? }` under its menu's `items`. With no `action` it logs its label. `{ separator: true }` is a divider. `enabled(site)` greys the item out when it returns false.

```js
DoThing: {
  label: 'Do Thing',
  icon: 'settings',
  shortcut: 'Ctrl+Shift+D',
  action: (site) => site.doThing(),
},
```

## Commands

Everything a person would expect Ctrl+Z to undo goes through the command stack. A tool applies its change, then pushes the pair that reverses and repeats it:

```js
site.commandStack.push({
  label: 'Rotate 90°',
  do:   () => apply(newState),
  undo: () => apply(oldState),
});
```

The change has already happened when the command is pushed, so `do()` runs only on redo. Keep it idempotent.

## Entities

Anything on the canvas that is part of the board (a pin, a trace, a part, an image, a text) is an `Entity` that owns a Fabric shape. It is composition, not inheritance: the shape points back at its entity (`shape.entity`), and the entity's data lives on the shape as `shape.data = { kind, ...attrs }`, which is what survives copy, paste, save and load.

* **`entities/Entity.mjs`**: the base class. A subclass declares `static kind`, builds its shape in the constructor and calls `_bindShape(shape)`. The default `applyControlPolicy()` locks scaling and rotation and hides every handle, which is right for fixed-size things.
* **`entities/registry.mjs`**: `register(kind, Class)` and `adopt(shape, site)`. After a paste or a load, Fabric rebuilds the shapes and `adopt` wraps each one in its entity again.

To add a kind:

1. Subclass `Entity`, with a static `adopt`:
   ```js
   export default class Capacitor extends Entity {
     static kind = 'capacitor';
     constructor({ site, Fabric, x, y, data = {} }) {
       super({ site, data: { value: '0.1uF', ...data } });
       this._bindShape(new Fabric.Rect({ /* ... */ }));
       this.applyControlPolicy();
     }
     static adopt(shape, site) {
       const inst = Object.create(Capacitor.prototype);
       inst.site = site;
       inst.data = shape.data ?? { kind: 'capacitor' };
       inst._bindShape(shape);
       inst.applyControlPolicy();
       return inst;
     }
   }
   register(Capacitor.kind, Capacitor);
   ```
2. Build a tool that creates it (`PinTool.mjs` is the model) and add the tool to `tools.mjs`.
3. Leave `Clipboard.mjs` alone: it already keeps `data` and calls `adopt`.

`adopt` skips the constructor on purpose, because the shape already exists. It assigns fields directly: an ES6 class constructor cannot be called without `new`.

## Layers

Fabric draws objects in the order of its list. Each object has a layer (`data.layer`, `components` when absent), and `site.restackByLayer()` keeps the list sorted by `LAYER_ORDER` (`layers.mjs`): `components`, `backTraces`, `frontTraces`. Traces are on `backTraces`, so they always draw above parts. `frontTraces` is reserved and nothing produces it yet.

## The file

File ▸ Download a File downloads `{name}.paperpcb.json`, and File ▸ Open a File reads one back. (File ▸ Save and Open are the person's saved boards, DATA.md; with no account to save to, they are the file too.)

```js
{ format: 'paperpcb', version: 1, unit: 'mm', objects: [ /* each canvas object, with its data */ ] }
```

A file is checked before it is loaded, and one that holds anything the editor would not have written is refused, leaving the open board as it was (SECURITY.md "Opened files").

The file is self-contained. A placed part carries its whole definition with its image embedded as a data URL, and a pasted image keeps its bitmap the same way, so a file opens with no library. Opening a file starts a clean undo history, as a local drawing that is not saved to the account until Save. There is one version, 1, and a file of any other is refused: no older format is read. Every top-level object carries its id (`data.oid`, DATA.md "Ids"), and a trace names the two pins it joins; a trace whose pins aren't both in the file is dropped.

## What works, and what is only drawn

* **Works**: the Select, Box, Pin and Text tools, undo and redo; group and ungroup; copy, cut and paste; the parts library, with drag onto the canvas, the Inspector's parameters, Convert to Component and Import KiCad; smart traces; pasting a PNG or JPEG from the system clipboard (sized at 300 DPI); the grid and its snap; zoom by wheel, pinch and Ctrl +, - and 0; Settings (grid snap, units, Reset View); save to and open from a file; accounts, saved boards with autosave, and My boards.
* **Only drawn**: Share and Export in the header; the Grid Visibility toggle; the sidebar's view toggles. The Text tool drops a text but doesn't start editing it.
