# Plan

The current work, with checkboxes. Moving the site to a build and a stricter code style, then making Studio real: sign-in and saved boards.

How it's run: [GROUND_RULES.md](GROUND_RULES.md). What's waiting: [BACKLOG.md](BACKLOG.md). What each word means: [VOCAB.md](VOCAB.md).

## Where it stands

* **The site** is static HTML, built from `content/` into `www/` by a short Node script (`research/STRUCTURE.md`). Two docs pages are written; the other 41 in the nav are drafts.
* **PcbMaker** (`content/tools/PcbMaker/`, about 2,250 lines) is the product so far: Gerber zips and PSDs in; per-layer SVG, PNG, STL and STEP out. `parseGerber.js`, `parsePsd.js`, `svgUtils.js`, `export3d.js` and `dropHandler.js` are worth keeping. `pcb-maker.js` (895 lines) is module-level state, a UI built with `innerHTML`, and about 230 lines that draw into SketchUp. Its esm.sh imports of `replicad` and `polygon-clipping` are unpinned.
* **Not there yet**: board flavors, the printable PDF, the combined cut SVG; `/studio`; any tests of the parsers.
* **Firebase**: Hosting only, project `paperpcb`. paperpcb.org serves a deploy from 2026-02-08, older than the docs site.

## Decided

Grilled 2026-12-31.

### Studio

* **A new app at `/studio`**, in `content/studio/`: `index.html` with no front matter, so the build copies it untouched, with its own `mjs/`, `css/` and `tests/`. Full window, its own Shoelace chrome, no Pico and no site header.
* **PcbMaker's parsers come over; its UI doesn't.** The SketchUp code is dropped. PcbMaker stays in `tools/` as it is.
* **`tools/` is Scott's proofs of concept**: quick, rough, deployed with the site, held to none of its rules (`tools/README.md`). Studio never imports from it.
* **STL and STEP export stay** (replicad).
* **The code style**: plain ES6 classes, one per `.mjs` file; dependencies passed to constructors; third-party code only through `deps.mjs`, pinned; Firebase only in `Auth.mjs` and `Store.mjs`; UI renders from store state; no inline styles; user strings through `textContent`.
* **No bundling at first.** The browser loads the source modules, and `/studio/mjs/**` is served `no-cache`. Rollup and `?v=` stamps wait until load time calls for them.
* **Works signed out**: drop, preview, settings and every export, with nothing uploaded. Signing in adds saving.

### Firebase

* **One project, `paperpcb`**, gaining Auth, Realtime Database and Storage. Blaze plan (Scott believes it's already on).
* **Sign-in is Google and email with a password**, with a sign-in panel. No anonymous accounts.
* **No Cloud Functions to start.** The client writes its own `accounts/{uid}`; there is no `syncAccount`.
* **The word is "board".** A saved board is its inputs: the source files as dropped, and the settings. Layer SVGs, cut files, PDF, STL and STEP are made again each time it opens.
* **The tree**:
  ```
  accounts/{uid}             name, email, createdAt
  boards/{uid}/{boardId}     name, createdAt, updatedAt, settings, files, thumbnail
  ```
  Storage: `boards/{uid}/{boardId}/{filename}` for the source files and the thumbnail.
* **A person reads and writes only under their own uid.** Boards are private; sharing by link comes later.
* **No size or count caps in the early phases.** They come before launch.

## Phase 2: Studio, at PcbMaker's level

Studio does everything PcbMaker does, signed out, in the new code style. Grill its details when it starts: the layout, the look (colors, type, how close to the site), what the store holds.

- [ ] `content/studio/index.html`, `startstudio.mjs`, the app class, `config.mjs` (the product's name, never a literal)
- [ ] `deps.mjs`: Shoelace, JSZip, `@tracespace/core`, ag-psd, imagetracerjs, polygon-clipping and replicad, each pinned; the replicad wasm in `studio/lib/`
- [ ] A local store for the open board (sources, layers, settings); views render from it
- [ ] The parsers as modules: `parseGerber`, `parsePsd`, `svgUtils`, `export3d`, the drop handler; no DOM in the parsing
- [ ] QUnit at `/studio/tests/`, with a copy of the Space-Drop Gerber zip as a fixture: layer detection, outline cleanup, polygon merging, drill sizes
- [ ] Views: the drop zone, the layer list and preview, settings (layer colors, minimum hole diameter), export buttons (SVG, PNG, STL, STEP)
- [ ] Settings kept in `localStorage` while signed out, as PcbMaker does
- [ ] `text.mjs` for anything from a file that reaches the DOM (file and layer names)
- [ ] `/studio/mjs/**` and `/studio/index.html` served `no-cache`
- [ ] The home page's "Try it now" goes to `/studio`; a header link too
- [ ] `research/studio/ARCHITECTURE.md`, `UI.md`, `TESTING.md`
- [ ] **Scott's review**

## Phase 3: accounts

A person can sign up, sign in and sign out in Studio.

- [ ] Check the `paperpcb` project is on Blaze (Scott)
- [ ] In the Firebase console: Auth with Google and email/password, the authorized domains, a Realtime Database, a web app for its config, a Google client id for One Tap (Scott, with a checklist from Claude)
- [ ] `deps.mjs` gains Firebase, pinned; `firebaseapp.mjs` with the `?emulator` switch
- [ ] `Auth.mjs`, `signinflow.mjs`, `GoogleIdentity.mjs`, `SignInPanel.mjs` and the sign-in CSS
- [ ] After sign-in the client writes `accounts/{uid}` (createdAt only the first time)
- [ ] An account button in Studio's top bar: sign in, who is signed in, sign out
- [ ] `rules/` and `rules/build.mjs`; `database.rules.json` with `accounts/{uid}`, readable and writable only by that uid, every field validated
- [ ] `firebase.json`: the database and its predeploy check, the Auth and database emulators on their own ports
- [ ] Tests: the sign-in flow and panel with `FakeAuth`; an emulator suite for the rules
- [ ] `research/studio/SECURITY.md` ("Accounts", "Rules", "User content")
- [ ] Deploy the rules and the site, on Scott's OK; sign in on paperpcb.org
- [ ] **Scott's review**

## Phase 4: saved boards

A board saved on one machine opens on another. Grill its details when it starts: autosave or a Save button, what happens to the open board on sign-out, how a board with a missing source file opens.

- [ ] `Store.mjs` and `storeKeys.mjs`, with only what boards need; `MockStore` for tests
- [ ] `storage.rules`: `boards/{uid}/**` for that uid only
- [ ] The rules for `boards/{uid}/{boardId}`, every field validated; `settings` holds what Phase 2's settings hold
- [ ] Save: upload the source files, write the record, write a thumbnail
- [ ] Save while signed out opens sign-in, then saves the board that's open
- [ ] "My boards": the list, open, rename, delete (the record and its files)
- [ ] A board's address (`/studio/{boardId}`), with its rewrite in `firebase.json`
- [ ] Opening a board downloads its sources and parses them again
- [ ] Tests: saving and opening with `MockStore`; the emulator suite for the board rules; a live test page that runs the Store against the real database, under a `debug-test-` board
- [ ] `research/studio/DATA.md`
- [ ] **Scott's review**

## Phase 5: the cutter recipe

What the home page promises: pick a board flavor, get a printable PDF with registration marks and a cut-ready SVG.

Placeholder; to be grilled with Scott. Open: the flavors and what each one outputs, registration marks, folding for two-sided boards, output per cutting machine, how a flavor is stored in a board's settings.
