# Studio: security

What Studio trusts and what it checks. Accounts and database rules are added to this page when they are built.

## User content

A string that comes from a person or a file is never parsed as markup. That covers a board's name, a part's name, meta, labels, parameter names, option texts and values, and anything read from a KiCad footprint.

* **Text goes in as text.** The parts list, the drag preview, the toolbar and the Inspector's form are built with `createElement` and `textContent` or a property (`value`, `checked`). `innerHTML` is used only for templates written in the code, with nothing from outside in them.
* **Text on the canvas** is drawn by Fabric as pixels, not as HTML.
* **A downloaded file's name** is the board's name with everything but letters, digits, dots and dashes replaced (`EditorSite._projectName()`).
* **A toast's message** is set as text.

`tests/userContentTests.mjs` puts a part with markup for a name through the parts list and the Inspector and checks that it shows character for character and that nothing runs.

## Icon names

An icon's name becomes part of the address its SVG is fetched from, and Shoelace puts the SVG it gets into the page. The icon sets are on a CDN that also serves other people's files, so a name such as `../../gh/someone/repo/evil` would fetch and insert an SVG of someone else's choosing.

Two checks, both in `mjs/text.mjs`:

* `safeIconName(name)`: where a part's icon is drawn (the parts list, the drag preview), a name that isn't lowercase letters, digits and underscores becomes the fallback icon.
* `isIconName(name)`: the icon sets themselves (`mjs/icons.mjs`) answer any name with a dot or a slash in it with an empty address, whoever asked.

## Image addresses

The only image address a file or the clipboard may carry is an image embedded as a data URL (`isImageDataUrl` in `mjs/text.mjs`: PNG, JPEG, GIF, WebP or SVG). An SVG is loaded as an image, where scripts in it don't run. A remote address is refused: opening a file must not make the browser fetch something from a server of the file's choosing.

The library's own definitions name their images by path. Those paths are resolved against the library's folder and never come from a file: `documentcheck.mjs` drops a path and a base address from any part that arrives in one.

## Opened files

Fabric rebuilds whatever a file describes. So before Fabric sees it, a board's objects are held to what the editor itself writes (`mjs/documentcheck.mjs`, `checkObjects`), in two places: File ▸ Open (`EditorSite.loadDocument`), and a paste whose payload came from the system clipboard (`Clipboard._onPaste`), which another tab or another program could have written.

A file is refused, whole, at the first of these:

* **A type the editor doesn't make.** The Fabric types are rect, circle, text, group, image and polyline; the entity kinds are pin, trace, component, raster-image and text.
* **A number that isn't a finite number** within a million millimetres of zero: positions, sizes, scales, angles, stroke widths, points.
* **A colour that isn't a plain string.** A pattern fill can name an address to load.
* **A clip path, or filters on an image.** The editor writes neither.
* **An image that isn't embedded**, on an image object or in a part's definition.
* **Too much**: more than 20,000 objects, groups nested more than 8 deep, a text over 10,000 characters, a line with more than 10,000 points.

A refused file leaves the open board as it was: the check runs before the canvas is cleared. `tests/documentCheckTests.mjs` covers each rule, and that what the editor saves, it opens.

The check is about the file's shape. It does not decide whether a board makes sense: a trace whose pins are missing is dropped later, by the loader (TRACES.md "Pin ids").

## Third-party code

Every module comes from a pinned version through `mjs/deps.mjs` (ARCHITECTURE.md "Third-party code"). They are loaded from public CDNs at run time, with no integrity hashes: a compromised CDN would be a compromised Studio. Serving them from this site is the fix, and is in the backlog with self-hosted fonts.
