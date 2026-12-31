# Plan

The current work, with checkboxes. Bringing the board editor in as Studio, then making it real: sign-in, saved boards, export, import and the cutter recipe.

How it's run: [GROUND_RULES.md](GROUND_RULES.md). What's waiting: [BACKLOG.md](BACKLOG.md). What each word means: [VOCAB.md](VOCAB.md).

## Where it stands

* **The site** is static HTML, built from `content/` into `www/` by a short Node script (`research/STRUCTURE.md`). Two docs pages are written; the other 41 in the nav are drafts.
* **Studio** (`content/studio/`, about 8,700 lines with 250 QUnit tests) is a 2D board editor on Fabric and Shoelace, served at `/studio/`. It places parts, pins and pin-to-pin traces, has undo, a parts library, KiCad footprint import, and saves a `.paperpcb.json` file to disk (`research/studio/`). It has sign-in (Google, One Tap, and email with a password), and saved boards: a board autosaves to the person's account, object by object, with its images in Storage, and opens from My boards or its own address (`research/studio/DATA.md`). It has no export.
* **PcbMaker** (`content/tools/PcbMaker/`, about 2,250 lines) converts finished designs: Gerber zips and PSDs in; per-layer SVG, PNG, STL and STEP out. `parseGerber.js`, `parsePsd.js`, `svgUtils.js` and `export3d.js` are what Studio's import and export will be built from. Its esm.sh imports of `replicad` and `polygon-clipping` are unpinned.
* **Not there yet**: export and import in Studio; board flavors, the printable sheet, the combined cut SVG.
* **Firebase**, project `paperpcb`: Hosting, Auth and the Realtime Database are live, with the rules for `accounts/{uid}` deployed. The rules for boards and Storage's rules are deployed, and the bucket's CORS setting is applied. paperpcb.org shows a coming-soon page at `/`; the landing page is at `/home` and Studio at `/studio/` (`research/STRUCTURE.md` "Before launch").

## Decided

Grilled 2026-12-31.

### Studio

* **Studio is the editor.** It lives at `/studio`, in `content/studio/`, with its own `mjs/`, `css/`, `components/` and `tests/`. Its page has no front matter, so the build copies it untouched. Full window, its own dark Shoelace chrome, no Pico and no site header.
* **The editor's own ways are in `CLAUDE.md`**: `export default` classes, `{site}` for shared state, the canvas and the command stack as the drawing's truth, CSS custom properties written from JavaScript, the `.pcb-*` class prefix. "UI renders from store state" applies to accounts and the board list.
* **PcbMaker's parsers become Studio's import, and its exporter Studio's export.** PcbMaker itself stays in `tools/` as it is, and Studio never imports from that folder: the code is copied over and conformed.
* **`tools/` is Scott's proofs of concept**: quick, rough, deployed with the site, held to none of its rules (`tools/README.md`).
* **No bundling at first.** The browser loads the source modules, and `/studio/mjs/**` is served `no-cache`.
* **Works signed out**: drawing, the parts library, download and open from file, and every export, with nothing uploaded. Signing in adds saving.

### Firebase

* **One project, `paperpcb`**, on the Blaze plan: Auth, Realtime Database and Storage.
* **Sign-in is Google and email with a password**, with a sign-in panel. No anonymous accounts.
* **No Cloud Functions to start.** The client writes its own `accounts/{uid}`.
* **The word is "board".** A saved board is its drawing: the objects on the canvas.
* **The tree, ids, saving and images** are as built in `research/studio/DATA.md`: one record per top-level object, as a string; images by hash in Storage; autosave of what changed.
* **Live editing is deferred, the data shape isn't.** Listening for remote changes comes with sharing. Until then two tabs on one board overwrite each other object by object, last write wins.
* **A person reads and writes only under their own uid.** Boards are private.
* **No size or count caps in the early phases.** They come before launch.

## Phase 6: KiCad parts, a research spike

Whether Studio's parts could come from KiCad's open footprint library, tried far enough to decide. On the local branch `kicad-research`, not pushed: nothing here is decided, and the branch may be thrown away. What was learned is in `research/studio/KICAD.md`.

- [x] A survey of the library: how many footprints, of what kinds, what a reader must understand, how many a cutter could make
- [x] Scripts that fetch a pinned release, build a search index from it, and say what a newer release changes
- [x] A reader for footprints, shared by the scripts and the editor, with tests
- [x] A prototype in Studio: search the library, look at a footprint, add it to the parts
- [x] `research/studio/KICAD.md`: what was learned, how a snapshot is kept up to date, what is undecided
- [ ] **Scott's review**: pursue it or not, and the footprint question (one true footprint, two, or cutter-first)

## Phase 7: UI tweaks

The many small things in Studio's look and behaviour that Scott wants to mock up and go through. A placeholder: the list is made when the phase starts.

- [ ] UI tweaks, to be vibe coded
- [ ] **Scott's review**

## Phase 8: export

A drawn board comes out as files that match it at true size. Grill its details when it starts: which layers a drawing has (copper, outline, holes), what a part's image contributes, where Export sits in the UI.

- [ ] PcbMaker's `svgUtils` and `export3d` copied into Studio as modules with no DOM in the geometry, their imports through `deps.mjs`, pinned; the replicad wasm in `studio/lib/`
- [ ] The copper as one merged shape: pins and traces
- [ ] SVG and PNG of the copper and the outline, in millimetres
- [ ] STL and STEP of the board, with its holes
- [ ] The header's Export button opens the choices; nothing is uploaded
- [ ] Tests: a small fixed drawing exports to known shapes and sizes
- [ ] **Scott's review**

## Phase 9: import

A finished design comes onto the canvas. Grill its details when it starts: what a Gerber layer becomes (traces and pins, locked shapes, or a flat image), and the same for a PSD layer.

- [ ] PcbMaker's `parseGerber` and `parsePsd` copied into Studio as modules with no DOM in the parsing, their imports pinned
- [ ] File ▸ Import Gerber and Import PSD, and dropping a file on the canvas
- [ ] A copy of the Space-Drop Gerber zip as a test fixture: layer detection, outline cleanup, polygon merging, drill sizes
- [ ] An imported board saves, reopens and exports like a drawn one
- [ ] **Scott's review**

## Phase 10: the cutter recipe

What the home page promises: pick a board flavor, get a printable sheet with registration marks and a cut-ready SVG.

Placeholder; to be grilled with Scott. Open: the flavors and what each one outputs, registration marks, folding for two-sided boards, output per cutting machine, where a flavor is stored in a board.
