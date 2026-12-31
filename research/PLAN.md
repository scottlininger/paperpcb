# Plan

The current work, with checkboxes. Bringing the board editor in as Studio, then making it real: sign-in, saved boards, export, import and the cutter recipe.

How it's run: [GROUND_RULES.md](GROUND_RULES.md). What's waiting: [BACKLOG.md](BACKLOG.md). What each word means: [VOCAB.md](VOCAB.md).

## Where it stands

* **The site** is static HTML, built from `content/` into `www/` by a short Node script (`research/STRUCTURE.md`). Two docs pages are written; the other 41 in the nav are drafts.
* **Studio** (`content/studio/`, about 7,700 lines with 188 QUnit tests) is a 2D board editor on Fabric and Shoelace, served at `/studio/`. It places parts, pins and pin-to-pin traces, has undo, a parts library, KiCad footprint import, and saves a `.paperpcb.json` file to disk (`research/studio/`). It has sign-in (Google, One Tap, and email with a password), which writes the person's `accounts/{uid}` record (`research/studio/SECURITY.md` "Accounts"). It has no export and no cloud saving.
* **PcbMaker** (`content/tools/PcbMaker/`, about 2,250 lines) converts finished designs: Gerber zips and PSDs in; per-layer SVG, PNG, STL and STEP out. `parseGerber.js`, `parsePsd.js`, `svgUtils.js` and `export3d.js` are what Studio's import and export will be built from. Its esm.sh imports of `replicad` and `polygon-clipping` are unpinned.
* **Not there yet**: export and import in Studio; board flavors, the printable sheet, the combined cut SVG.
* **Firebase**, project `paperpcb`: Hosting, Auth and the Realtime Database are live, with the rules for `accounts/{uid}` deployed. Storage is on and unused. paperpcb.org shows a coming-soon page at `/`; the landing page is at `/home` and Studio at `/studio/` (`research/STRUCTURE.md` "Before launch").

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
* **The tree**:
  ```
  accounts/{uid}                            name, email, createdAt
  boards/{uid}/{boardId}                    name, createdAt, updatedAt, thumbnail, version
  boardObjects/{uid}/{boardId}/{objectId}   one object's JSON, as a string
  ```
  Storage: `images/{uid}/{hash}`, each image once, named by the hash of its bytes; and the board's thumbnail.
* **The index and the drawing are separate branches**, so the board list never downloads a drawing.
* **One record per top-level object, as a string.** A string avoids the database's limits on key characters and its handling of arrays. Every top-level object has a stable id.
* **Images are stored by address, not inside the drawing.** A saved object names its image's hash. A downloaded file and the clipboard still embed images, so they work with no account and no library.
* **Autosave writes only the objects that changed.** Opening a board reads its objects once.
* **Live editing is deferred, the data shape isn't.** Listening for remote changes comes with sharing. Until then two tabs on one board overwrite each other object by object, last write wins.
* **A person reads and writes only under their own uid.** Boards are private.
* **No size or count caps in the early phases.** They come before launch.

## Phase 5: saved boards

A board saved on one machine opens on another. Grill its details when it starts: what the open board does on sign-out and on sign-in, how the board list looks, what happens when an image is missing.

- [ ] Every top-level object gets a stable id, kept on save and load and remapped on paste, as pin ids are
- [ ] Images out of the saved object: an object names its image's hash; download to file and the clipboard still embed
- [ ] `Store.mjs` and `storeKeys.mjs`, with only what boards need; `MockStore` for tests
- [ ] The image store: hash the bytes, upload once to `images/{uid}/{hash}`, resolve a hash to an address on load
- [ ] Change tracking: which objects were added, changed or removed since the last save, from the command stack
- [ ] Autosave: a moment after an edit, write the changed objects and the index's `updatedAt`; a "saved" mark in the header
- [ ] Editing while signed out stays local; Save opens sign-in, then saves the board that's open
- [ ] "My boards": the list, open, rename, delete (the index, the objects and the thumbnail)
- [ ] A board's address (`/studio/{boardId}`), with its rewrite in `firebase.json`
- [ ] The rules: `boards/{uid}/{boardId}` with every field validated; `boardObjects/{uid}/{boardId}/{objectId}` a string under a length limit; `storage.rules` for `images/{uid}/**`
- [ ] The file format's version goes up; older files still open
- [ ] Tests: ids, the image store and change tracking with mocks; saving and opening with `MockStore`; the emulator suite for the rules; a live test page under a `debug-test-` board
- [ ] `research/studio/DATA.md`; `CLAUDE.md`'s "Data" section
- [ ] **Scott's review**, which also checks that Continue with Google works on paperpcb.org. At the end of the accounts phase it failed with `redirect_uri_mismatch` although `https://paperpcb.org/__/auth/handler` was among the Google client's authorized redirect URIs: most likely the change had not applied yet. If it still fails, compare the client's list with the address in the error, character for character

## Phase 6: export

A drawn board comes out as files that match it at true size. Grill its details when it starts: which layers a drawing has (copper, outline, holes), what a part's image contributes, where Export sits in the UI.

- [ ] PcbMaker's `svgUtils` and `export3d` copied into Studio as modules with no DOM in the geometry, their imports through `deps.mjs`, pinned; the replicad wasm in `studio/lib/`
- [ ] The copper as one merged shape: pins and traces
- [ ] SVG and PNG of the copper and the outline, in millimetres
- [ ] STL and STEP of the board, with its holes
- [ ] The header's Export button opens the choices; nothing is uploaded
- [ ] Tests: a small fixed drawing exports to known shapes and sizes
- [ ] **Scott's review**

## Phase 7: import

A finished design comes onto the canvas. Grill its details when it starts: what a Gerber layer becomes (traces and pins, locked shapes, or a flat image), and the same for a PSD layer.

- [ ] PcbMaker's `parseGerber` and `parsePsd` copied into Studio as modules with no DOM in the parsing, their imports pinned
- [ ] File ▸ Import Gerber and Import PSD, and dropping a file on the canvas
- [ ] A copy of the Space-Drop Gerber zip as a test fixture: layer detection, outline cleanup, polygon merging, drill sizes
- [ ] An imported board saves, reopens and exports like a drawn one
- [ ] **Scott's review**

## Phase 8: the cutter recipe

What the home page promises: pick a board flavor, get a printable sheet with registration marks and a cut-ready SVG.

Placeholder; to be grilled with Scott. Open: the flavors and what each one outputs, registration marks, folding for two-sided boards, output per cutting machine, where a flavor is stored in a board.
