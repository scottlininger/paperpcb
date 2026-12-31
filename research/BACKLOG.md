# Backlog

Everything not started yet. The current work is in [PLAN.md](PLAN.md).

## Before launch

* **Caps**: a size limit per image, an object count per board and a board count per account, in the Storage and database rules.
* **The launch checklist**: put the landing page back at `/` (`content/home.ejs` becomes `index.ejs`, `nav.mjs`'s `home` becomes `/`, the 404 goes back to the plain layout with links to the docs and home, and `layouts/soon.ejs`, its branch in `base.ejs` and its CSS go); take out the noindex header; a `robots.txt` that allows crawling and names `sitemap.xml`; no draft left in the nav that shouldn't be; the home page's hero image; "Edit this page on GitHub".

## Studio

* **Images nobody uses**: an image stays in Storage after the last board that used it is deleted. Sweep them, or count their uses.
* **A live test page**: Studio's saving, run in the browser against the real project under boards made for the test. The rules are tested against the emulators, and saving against a mock.
* **Text that edits in place**: the Text tool drops a text but doesn't start editing; clicking an existing text should edit it, and clicking away commit it.
* **What is only drawn**: the Grid Visibility toggle, the sidebar's view toggles, a minimap.
* **SVG as an image**: paste or import an SVG as its own kind of object, at its real size (a pasted bitmap is assumed to be 300 DPI). Share a base with the bitmap image only once both exist.
* **Refresh a placed part** from a newer definition, as something a person opts into. `libraryId` is already kept.
* **Custom parts that last**: converted and imported parts are gone on reload. Save them to the account.
* **Convert to Component on nested groups.** Today it handles flat selections.
* **KiCad parts, the open questions** (`research/studio/KICAD.md` "Undecided"): the footprint question (one true footprint with cutter copper derived, two, or cutter-first), whether to host a copy of the library, how much of it, and a test cut for the cutter's limits. Part files finer than one per library.
* **More of KiCad**: `.kicad_sym`, zones, and the rest of what `research/studio/KICAD.md` lists as not read or undecided.
* **A parts search** over a web API, if the library grows large.
* **Copper pads drawn by hand** that traces can attach to.
* **Selecting a trace by its copper, not its box** (research/studio/TRACES.md "Selecting one"). A geometric hit test was written and shelved: Fabric 6 only consults a private canvas method for clicks, and patching a private method could break on an upgrade. Find a public hook first; then settle the margin, since one screen pixel may be too strict for a thin trace.
* **Smarter routing**: traces that avoid other pins.
* **Front and back copper**: a layer picker. `frontTraces` is already ranked.
* **Nets**: a graph of pins and segments, for rule checks, T-junctions and fan-out. Until then, duplicate traces between two pins are allowed.
* **A trace's width** in the Inspector.
* **A Layer Manager** panel.
* **Live editing**: listen to a board's objects and apply remote changes to the canvas, with rules for undo and for two writers. The data is already one record per object (`research/studio/DATA.md` "Saving"); until this, the last write wins. Comes with sharing.
* **Self-hosted fonts, icons and libraries**: Inter, the icon sets, Fabric and Shoelace come from other people's servers at run time, with no integrity hashes (research/studio/SECURITY.md "Third-party code").
* **Cutter hardware**: a section for a home-built trace cutter and its firmware, if it comes to that.
* **Share a board by link**: a `public` flag in the rules, and either the owner in the link or a `shared/{shareId}` branch that points at the board.
* **Email verification**: needed once a board can be shared with a named person.
* **Bundling**: rollup, terser and `?v=` stamps, when load time calls for it.
* **Cloud Functions**: only when something can't be done from the client under rules.

## The docs

* **Write the pages** behind the "coming soon" drafts. `nav.mjs` is the list.
