# KiCad parts

A research spike: whether Studio's parts could come from KiCad's open footprint library. It lives on the local branch `kicad-research`. Nothing here is decided, and "Undecided" at the end lists what would have to be before any of it ships.

## The library

* **Where**: `https://gitlab.com/kicad/libraries/kicad-footprints`. One folder per family (`Resistor_SMD.pretty`, `Package_SO.pretty`…), one `.kicad_mod` text file per footprint.
* **How big**: release 10.0.9 is a 12 MB archive, 180 MB unpacked: **15,472 footprints in 155 folders**, 149 MB of text.
* **No search service**: KiCad has no API. The library is files in a git repository, and a tool that wants to search it downloads it and builds its own index. (SnapMagic has an API, but it is commercial and by request; EasyEDA's is undocumented.)
* **Releases**: a tag about once a month (10.0.2 in May 2026 to 10.0.9 in December), and a new major version about once a year (11.0.0-rc1 is tagged). A point release changes little: 10.0.8 to 10.0.9 added 4 footprints, removed none and changed 4.
* **Licence**: CC-BY-SA 4.0, with an exception: a *design* made with the footprints is free of the licence, so a board drawn in Studio and its Gerbers are the person's own. But a copy of the library, or of part of it, changed or not, stays CC-BY-SA: it must name KiCad as the source, carry the licence, and say what was changed. Our index and part files are such a copy.

## What is in it

From `node scripts/kicad/survey.mjs`, release 10.0.9. Every footprint was read without an error.

| Kind | Footprints |
| --- | --- |
| Through-hole | 7,529 |
| Surface mount | 6,962 |
| Both | 743 |
| No copper (mounting holes, logos, fiducials' outlines) | 238 |

| Smallest gap between two pads | Footprints | Of them surface mount |
| --- | --- | --- |
| 1.5 mm and over | 4,780 | 1,428 |
| 0.8 to 1.5 mm | 3,096 | 975 |
| 0.4 to 0.8 mm | 2,801 | 1,717 |
| 0.2 to 0.4 mm | 2,720 | 1,784 |
| Under 0.2 mm | 1,403 | 899 |
| One pad or none | 672 | |

The gap is measured between the boxes of two pads with different names. Where a cutter's limit falls is not measured yet: the buckets are guesses. If it is near 0.8 mm, about half the library (8,500 footprints) is makeable as drawn, most of it through-hole; the rest needs its copper reshaped, or is out of reach.

What a reader has to understand:

* **Pads**: 387,000 of them. Shapes: circle 180,000, roundrect 104,000, rect 83,000, oval 19,000, custom 2,000, trapezoid 9. Types: `smd`, `thru_hole`, `np_thru_hole` (a hole with no copper), `connect`. 8,700 pads are turned, 95 of them by something other than a right angle.
* **Graphics**: lines 588,000, rectangles 28,000, circles 15,000, arcs 14,000, polygons 6,000. Nearly all on `F.SilkS` (silkscreen), `F.Fab` (the body's outline) and `F.CrtYd` (the courtyard: how close another part may come).
* **Text**: all but one footprint has a description, and all but 204 have tags. Both are good to search by.
* **Not read**: `zone` (229 footprints), `point` (617), `group`, `fp_text_box`, `dimension`; and in custom pads, primitives other than polygons (1,118 pads), which are drawn without them.
* **Pad numbers repeat**: a big pad is often several pads with one number, and mounting pads have none. A part's pins need keys of their own, so the reader numbers repeats (`2`, `2_2`) and names the unnamed `MP`.
* **The largest**: BGAs with 1,924 pads. 1,213 footprints have more than 64.

## The snapshot

`scripts/kicad/snapshot.mjs` names one release (`RELEASE`), and where it is unpacked: `~/.cache/paperpcb/kicad/footprints-{release}/`, outside the repository so that fifteen thousand files are neither committed nor synced. `PAPERPCB_KICAD_CACHE` moves it.

* `node scripts/kicad/fetch.mjs [release]` downloads and unpacks a release, unless it is there. It uses GitLab's own archive address: GitLab's API refuses the download from Node.
* `node scripts/kicad/survey.mjs [--json]` prints the tables above.
* `node scripts/kicad/build.mjs` writes `content/studio/kicad/`: what Studio searches.
* `node scripts/kicad/update.mjs` prints the pinned release and the newest; with two releases, what was added, removed and changed between them.

## What is built

`content/studio/kicad/` is **gitignored**, and `firebase.json` leaves it out of a deploy: it is a copy of the library, and whether to host one is undecided.

* `index.json`: every footprint as one row: library, name, description, tags, pad count, kind, width, height, smallest gap. 3.6 MB, 400 KB compressed. Loaded when the dialog first opens, and searched in the browser.
* `lib/{library}.json`: the footprints of one library, as `readFootprint()` returns them, less what is not drawn. Fetched when a part in it is first looked at. 113 MB in all; the largest is 7.6 MB (`Package_BGA`), most are under 1 MB.
* `LICENSE.md`: the library's own, which travels with any copy.

For a version that ships, a file per library is too coarse (looking at one BGA fetches 7.6 MB): a file per footprint, or libraries cut into pieces, with the big BGAs left out or made on request.

## Reading a footprint

`mjs/kicadfootprint.mjs` is pure (no DOM, no Fabric), so the scripts and the editor share it:

* `readFootprint(text)`: the name, description, tags, attributes, the reference (a `property` since KiCad 8, an `fp_text` before), the pads (type, shape, place, size, rotation, drill, layers, roundrect ratio, custom polygons) and the graphics (line, rect, circle, arc in both of its forms, polygon), and the kinds of entry it did not read.
* `measureFootprint(footprint)`: pad counts, size, the narrowest pad, the smallest gap and pitch.
* `footprintSvg(footprint)`: a picture, one unit a millimetre: the body outline and silkscreen, then each pad in its own shape, turned, with its hole. The courtyard is left out.
* `footprintToDef(footprint, {id, toBase64})`: a part definition ([COMPONENTS.md](COMPONENTS.md) "A definition"). Its origin is the footprint's own (0, 0).

**A pin is still round.** A definition's pin is a circle at the pad's centre, as wide as the pad's narrow side. The picture underneath shows the pad's true shape, but the copper Studio knows about, and would cut or export, is the circle. This is the heart of what is undecided.

Import KiCad (File menu) reads one `.kicad_mod` from a file through the same reader.

## Searching

`mjs/partsearch.mjs`, pure. `searchParts(index, {query, kind, minGap, maxPads}, limit)`: every word of the query must be somewhere in the part's name, library, description or tags. A word in the name ranks above one in the description; then the part with fewer pads comes first, so "sot-23" lists SOT-23 before SOT-23-5. A part with one pad passes any spacing filter.

## The prototype

`mjs/PartFinder.mjs`: **Find a part**, a dialog opened by the + beside Components and by Insert ▸ Component…

* On the left: a search field, two filters (through-hole or surface mount; the least spacing between pads), a count, and up to 150 results.
* On the right: the part's picture, name, library, description, and its measurements in the board's unit.
* **Place on the board** adds the part to Custom and puts one in the middle of the view, selected, as one undoable step; a double click on a result does the same. **Add to my parts** adds it to Custom and leaves the dialog open for the next.
* With no library built, the dialog says which two scripts to run.
* Text from the library reaches the page as `textContent`, and the picture as a checked data URL ([SECURITY.md](SECURITY.md) "User content").

A placed part is a snapshot, as every part is (COMPONENTS.md): it holds its own picture and pins, so a board never changes when the library does, and opens without the library.

## Keeping it up to date

Because a placed part is a snapshot, a new release can never break a board. Updating is only about what the search offers:

1. `node scripts/kicad/update.mjs` says whether there is a newer release.
2. `node scripts/kicad/fetch.mjs {new}` and `node scripts/kicad/update.mjs {old} {new}` show what it adds, removes and changes.
3. Change `RELEASE` in `snapshot.mjs`, run `build.mjs`, run `survey.mjs` and look at "Entries not read" for anything new.

Follow the stable tags, not the development branch. A point release is a few footprints; a major one (11.0.0) may change the file format, which the survey would show as entries not read. Once a quarter would be plenty, and it could be a scheduled job that opens a change when a release appears.

## Undecided

* **The footprint question.** KiCad's footprints are drawn for a fab. A cutter needs wider pads and gaps, and a Gerber export needs the true ones. Either a part holds one true footprint and the cutter's copper is derived from it by rules (with overrides for the parts where rules fail), or it holds two, or Studio's parts stay cutter-first and KiCad is only a reference. Until this is settled, pads stay round pins.
* **Whether to host a copy.** Hosting the index and part files makes us a redistributor under CC-BY-SA: an attribution in the dialog and on the site, the licence beside the files, and a note of what was changed. The alternative is to fetch footprints from GitLab as they are asked for, and host only the index, which is still a derived copy.
* **How much of it.** All 15,472, or what a cutter can make, or a chosen few hundred with cutter-ready copper.
* **Where a cutter's limits are**: the least gap and the narrowest pad that survive cutting and weeding. A test board would say.
* **3D models and symbols** are separate libraries (`kicad-packages3D`, `kicad-symbols`) and were not looked at.
