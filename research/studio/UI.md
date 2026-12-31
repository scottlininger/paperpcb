# Studio: the look

Studio's design system. The site's pages don't use it: they are Pico (`content/css/site.css`).

## The idea

The UI is a carved physical space, not a flat page: a dark tonal range like a photo editor's, so attention stays on the board. Tools are direct and quiet. Technical detail sits back; the canvas leads.

## Colours

* **Background**: `#10131b`.
* **Accent**: `#b290d9`, for active states and the main action.
* **Text**: `#c2c7d0`.

### Surfaces

Depth comes from stacking tones, not from shadows:

| Level | What | Colour |
|---|---|---|
| 0 | The canvas, the deepest part | `#0b0e16` |
| 1 | The app shell | `#10131b` |
| 2 | Panels: the sidebar, fixed tools | `#1c1f28` |
| 3 | Pop-overs: tooltips, menus | `#32353d` |

### No lines

Large regions are not separated by 1px borders. A boundary is a change of background, or one surface nested in another. Where a border is needed for accessibility (an input), it is `#4a454f` at 20% opacity: felt, not seen.

### Glass and gradient

* **Floating palettes** over the canvas: the bright surface at 80% opacity with a 15px backdrop blur.
* **The main action button**: a linear gradient from `#dab9ff` to `#b290d9` at 135 degrees.
* **A floating window's shadow**: `0 20px 40px rgba(0, 0, 0, 0.4)`. No ordinary drop shadows.

## Type

Inter throughout.

* **Title** (1.375rem to 1rem): panel headers.
* **Body** (1rem to 0.75rem): settings and descriptions.
* **Label** (0.75rem to 0.6875rem): coordinates, part ids, pin counts, often in `#ccc3d0` so they sit back.

Headlines are tracked at -0.02em; labels at 0 to +0.01em.

## Components

* **Buttons**: primary is the gradient with a 4px radius; secondary is the highest surface with accent text and no border; tertiary has no background and no border.
* **Inputs**: a low surface with the ghost border. Focus is a 1px accent underline, never a glow around the box.
* **Cards and palettes**: no divider lines. Separate with 32px of space or by nesting surfaces.
* **A selected tool or part**: a 2px accent border on its left, not a change of background.
* **The Inspector's rows**: zebra stripes of two surfaces, not grid lines.

## My boards

File ▸ Open, and My boards in the account menu, open a dialog over the editor (`BoardList.mjs`): a grid of cards, the board saved last first. A card is the board's thumbnail, its name and when it was saved, and clicking it opens the board. The open board's card has an outline. Each card has two small actions: Rename swaps the name for a field (Enter keeps it, Escape leaves it), and Delete turns into "Delete?" and deletes on the second click. With nobody signed in, sign-in opens instead.

Beside the board's name in the header, a quiet line says whether the open board is saved (DATA.md "Saving").

## Do

* Lift a button 1px on hover.
* Give dense data room: 0.75rem between unrelated groups of tools.
* Keep small labels legible against the canvas.

## Don't

* Pure black (`#000`): it flattens the depth.
* Fully opaque borders.
* Sharp corners: the radius is 4px.

## Icons

Material Symbols Outlined, fetched one SVG at a time through Shoelace's icon-library mechanism, with Bootstrap Icons registered as `library="bootstrap"` for the few that have no Material equivalent (`mjs/icons.mjs`). `startstudio.mjs` calls `registerIcons()` before the editor writes any `<sl-icon>`, so the first paint finds the right set. An icon set fetches nothing for a name that isn't one (SECURITY.md "Icon names").

## CSS

One stylesheet, `css/editor-site.css`, on semantic `.pcb-*` class names, with its variables at `:root`. No inline `style` attributes. JavaScript writes no other style either. What it knows only at run time it writes as a CSS custom property, and the stylesheet uses it: a variable is state, not a new rule.

* `--pcb-grid-size`, the grid's offsets, opacity and dot radius, on `.pcb-canvas` (`EditorSite._syncGrid()`); the gradient itself is in the CSS.
* `--pcb-menu-x` and `--pcb-menu-y`: where the right-click menu sits.
* `--pcb-ghost-x` and `--pcb-ghost-y`: where the chip sits while a part is dragged from the sidebar.

Everything else is a class, an attribute or `hidden`: the pan cursor is `data-cursor="grab"` or `"grabbing"` on `.pcb-canvas`.

Element ids are camelCase (`boardName`, `btnExport`, `componentList`).
