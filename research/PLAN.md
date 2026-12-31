# Plan

The current work, with checkboxes. Bringing the board editor in as Studio, then making it real: sign-in, saved boards, export, import and the cutter recipe.

How it's run: [GROUND_RULES.md](GROUND_RULES.md). What's waiting: [BACKLOG.md](BACKLOG.md). What each word means: [VOCAB.md](VOCAB.md).

## Where it stands

* **The site** is static HTML, built from `content/` into `www/` by a short Node script (`research/STRUCTURE.md`). Two docs pages are written; the other 41 in the nav are drafts.
* **Studio** (`content/studio/`, about 6,400 lines with 143 QUnit tests) is a 2D board editor on Fabric and Shoelace, served at `/studio/`. It places parts, pins and pin-to-pin traces, has undo, a parts library, KiCad footprint import, and saves a `.paperpcb.json` file to disk (`research/studio/`). It has no export, no sign-in and no cloud saving, and isn't yet in line with `CLAUDE.md`'s code style.
* **PcbMaker** (`content/tools/PcbMaker/`, about 2,250 lines) converts finished designs: Gerber zips and PSDs in; per-layer SVG, PNG, STL and STEP out. `parseGerber.js`, `parsePsd.js`, `svgUtils.js` and `export3d.js` are what Studio's import and export will be built from. Its esm.sh imports of `replicad` and `polygon-clipping` are unpinned.
* **Not there yet**: export and import in Studio; board flavors, the printable sheet, the combined cut SVG.
* **Firebase**: Hosting only, project `paperpcb`. paperpcb.org serves a deploy from 2026-02-08, older than the docs site.

## Decided

Grilled 2026-12-31.

### Studio

* **Studio is the editor.** It lives at `/studio`, in `content/studio/`, with its own `mjs/`, `css/`, `components/` and `tests/`. Its page has no front matter, so the build copies it untouched. Full window, its own dark Shoelace chrome, no Pico and no site header.
* **Moved unchanged first, conformed second**, so a failing test points at one cause. The move is done; the 143 tests are the safety net for the conforming.
* **What the editor keeps that our rules didn't allow**, and the rules change to match:
  * `export default` classes.
  * Every class takes `{site}` and reaches shared state through it.
  * The canvas and the command stack are the truth for the drawing. "UI renders from store state" applies to accounts and the board list.
  * JavaScript may write CSS custom properties (`--pcb-grid-size`); it still writes no other style.
  * The `.pcb-*` class prefix.
* **What changes in the editor**: third-party imports through one `deps.mjs`, pinned; an entry module that creates the class and starts it; the product's name from `config.mjs`; camelCase ids; no inline `<style>`; strings from a file reach the DOM through `textContent`.
* **PcbMaker's parsers become Studio's import, and its exporter Studio's export.** PcbMaker itself stays in `tools/` as it is, and Studio never imports from that folder: the code is copied over and conformed.
* **`tools/` is Scott's proofs of concept**: quick, rough, deployed with the site, held to none of its rules (`tools/README.md`).
* **No bundling at first.** The browser loads the source modules, and `/studio/mjs/**` is served `no-cache`.
* **Works signed out**: drawing, the parts library, download and open from file, and every export, with nothing uploaded. Signing in adds saving.

### Firebase

* **One project, `paperpcb`**, gaining Auth, Realtime Database and Storage. Blaze plan (Scott believes it's already on).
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

## Phase 3: conform

The editor and `CLAUDE.md` agree, with the tests green throughout.

- [ ] `CLAUDE.md` gains the editor's exceptions listed under "Decided"
- [ ] `deps.mjs`: Fabric, Shoelace and the icon sets, each pinned; nothing else imports from a CDN
- [ ] `startstudio.mjs` creates the app class and calls `start()`; the constructor no longer starts anything; `window.site` stays only if the tests need it
- [ ] `config.mjs`: the product's name, never a literal
- [ ] Element ids to camelCase, in the code, the stylesheet and the tests
- [ ] The boot overlay's inline `<style>` into the stylesheet
- [ ] The `innerHTML` audit: every string from a file or a person (a part's name, a KiCad footprint, a board's name, a label) reaches the DOM through `textContent`; `text.mjs` if a helper is wanted; a test with a hostile part name
- [ ] Check an opened file before it is loaded: object kinds from an allowlist, image addresses that are data URLs only, numbers clamped
- [ ] Two file names that differ only by case: none
- [ ] `research/studio/SECURITY.md` ("User content")
- [ ] **Scott's review**

## Phase 4: accounts

A person can sign up, sign in and sign out in Studio.

- [ ] Check the `paperpcb` project is on Blaze (Scott)
- [ ] In the Firebase console: Auth with Google and email/password, the authorized domains, a Realtime Database, a web app for its config, a Google client id for One Tap (Scott, with a checklist from Claude)
- [ ] `deps.mjs` gains Firebase, pinned; `firebaseapp.mjs` with the `?emulator` switch
- [ ] `Auth.mjs`, `signinflow.mjs`, `GoogleIdentity.mjs`, the sign-in panel and its CSS, restyled to the editor's dark palette
- [ ] After sign-in the client writes `accounts/{uid}` (createdAt only the first time)
- [ ] The header's avatar becomes the account button: sign in, who is signed in, sign out
- [ ] `rules/` and `rules/build.mjs`; `database.rules.json` with `accounts/{uid}`, readable and writable only by that uid, every field validated
- [ ] `firebase.json`: the database and its predeploy check, the Auth and database emulators on their own ports
- [ ] Tests: the sign-in flow and panel with `FakeAuth`; an emulator suite for the rules
- [ ] `research/studio/SECURITY.md` ("Accounts", "Rules")
- [ ] Deploy the rules and the site, on Scott's OK; sign in on paperpcb.org
- [ ] **Scott's review**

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
- [ ] **Scott's review**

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
