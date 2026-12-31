# Studio: parts

How the parts library and a placed part work. The code calls a part a component; the words are in [VOCAB.md](../VOCAB.md).

## Two things

* **A definition** is the library's description of a kind of part: a JSON file.
* **An instance** is one part placed on a board: a `Component` entity that owns a Fabric group.

The rule that shapes everything else: **a placed part remembers exactly what was placed and reopens the same forever.** The library can improve without changing any board already drawn. Refreshing a placed part from a newer definition would be something a person opts into; it isn't built.

## A definition

```js
{
  id, name, category, meta, icon, thumbnail?,
  image:  { src | embed, w, h },          // w and h in mm
  pins:   [{ key, x, y, d }],             // mm from the image's centre; d is the diameter
  labels: [{ x, y, text, fontSize }],     // optional; text may use ${param}
  params: [{ key, type, default, label }],
  builder?,                               // names a JS class for a parametric part
  origin?: { x, y },                      // the point that snaps to the grid
  rotationSnap?                           // absent: free. 0: none. N: snap to N degrees
}
```

A part is exactly three things, in millimetres from its centre: one board image, its pins, and optional labels. There is no language for drawing primitives.

* **`origin`** defaults to the image's centre. It is the point held under the cursor when a part is dragged in, and the point that snaps to the grid afterwards, whatever the part's rotation.
* **`rotationSnap`** uses Fabric's own `snapAngle`. New parts write `90`.
* **`builder`** is the escape hatch for a part whose shape depends on its parameters (the screw post). It names a class in `entities/component/constructors.mjs` that returns the same three things. The key is `builder` and not `constructor`, because every object has a `constructor`.
* **Parameter types**: `text`, `integer`, `number`, `length` (typed as mm, cm, in, `"` or mil, stored as mm: `lengthInput.mjs`), `boolean`, `enum`.

## The library

`content/studio/components/`: `index.json` lists every part, and each part is a JSON file in a folder by category, with its images under `assets/{id}/`. `ComponentLibrary` fetches the list when the editor starts, and fetches and caches a definition the first time it is needed.

A definition on disk names its image by path (`src`), which keeps the files small and readable.

The sidebar's tabs are All, Standard and Custom. Custom holds the parts made or imported in this session.

## An instance

`Component extends Entity`, `kind: 'component'`. Its group holds the image scaled to `w` by `h` millimetres, one real `Pin` entity per pin, and a `Text` entity per label. The group is what gets selected: its children are not selectable on their own.

The group's data is a self-contained snapshot:

```js
{ kind: 'component', libraryId, params, def }   // def has its image embedded
```

* **Pins are real pins**, so traces attach to a part with no special case. A pin's id is `{instanceId}:{pinKey}`, so two copies of a part don't collide.
* **`libraryId`** is kept for a future refresh and is otherwise unused.
* **`Component.adopt()`** rebuilds an instance from its data alone, with no library.

## Images: by path in the library, embedded in a copy

`buildComponentDefinition` turns a library definition into a resolved one: it fetches the image and embeds it as a data URL. The rule is "use `embed` if it is there, else fetch `src`". An instance, the clipboard and a saved file all carry the embedded form, which is why a paste into another tab and a file opened elsewhere need no library.

## Placing a part

Dragging from the sidebar builds the real instance as the drag starts and uses that same group as the preview under the cursor; dropping finishes it in place, with no rebuild. A plain placeholder covers the moment before the build resolves. `DragController` tracks which of the two is showing, and ignores a build that resolves after the drag was cancelled.

## Changing a part

With one part selected, the Inspector shows a control per parameter. A change calls `Component.reconfigure()`, which rebuilds the group's children in place, keeping its position, its angle and its instance id (so its traces stay attached), and pushes an undoable command. It fetches the library's definition again, so labels and parametric shapes recompute; when the library no longer has the part, it falls back to the snapshot.

## Making a part

* **Convert to Component** (right-click a selection of two or more objects, or a group): everything that isn't a pin or a text is flattened into one embedded PNG, the pins and texts keep their offsets, and the result is registered under Custom, swapped in for the selection (undoable) and offered as a JSON download. Its origin is the selection's top-left. Pins are found automatically. Only flat selections are handled: no nested groups.
* **Import KiCad** (File menu): reads a `.kicad_mod` footprint from a file. Each copper pad becomes a round pin; the body outline, the silkscreen and the pads' true shapes become a generated SVG image; the reference becomes a `${ref}` label and parameter. Its origin is the footprint's own (0, 0). How a footprint is read is in [KICAD.md](KICAD.md) "Reading a footprint".
* **Find a part** (the + beside Components, or Insert ▸ Component…): searches KiCad's footprint library and adds a footprint the same way (KICAD.md "The prototype"). A research spike.

Custom parts last for the session: they are not kept across a reload.
