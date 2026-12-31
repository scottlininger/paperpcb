# Plan

The current work, with checkboxes. Moving the site to a build and a stricter code style, then making Studio real: sign-in and saved boards.

How it's run: [GROUND_RULES.md](GROUND_RULES.md). What's waiting: [BACKLOG.md](BACKLOG.md). What each word means: [VOCAB.md](VOCAB.md).

## Where it stands

Audited 2026-12-31.

* **The site** is a single-page app: Navigo routes every path to `www/index.html`, which fetches `.ejs` files and renders them in the browser through `www/mjs/util/pour.mjs` (a bundled EJS 3.1.9). No page has content until JavaScript has run. About 900 lines of shell.
* **The docs**: `nav.mjs` lists 44 links; three pages are written (`docs.ejs`, `docs/getting-started/what-you-need.ejs`, `docs/about.ejs`). `home.ejs` holds real copy, and a leftover Pico form demo in its hero.
* **The CSS** is Pico with `docs.css` and `landings.css`.
* **PcbMaker** (`www/tools/PcbMaker/`, about 2,250 lines) is the product so far: Gerber zips and PSDs in; per-layer SVG, PNG, STL and STEP out. `parseGerber.js`, `parsePsd.js`, `svgUtils.js`, `export3d.js` and `dropHandler.js` are worth keeping. `pcb-maker.js` (895 lines) is module-level state, a UI built with `innerHTML`, and about 230 lines that draw into SketchUp.
* **Not there yet**: board flavors, the printable PDF, the combined cut SVG; `/studio`, which the home page links to; any tests; any build.
* **Firebase**: Hosting only, project `paperpcb`. paperpcb.org serves a deploy from 2026-02-08, older than the docs site.
* **To tidy**: unpinned esm.sh imports (`navigo`, `replicad`, `polygon-clipping`).

## Decided

Grilled 2026-12-31.

### The site

* **A short Node build**: `scripts/` (with `node --test` tests) renders Markdown and EJS through `layouts/` ahead of time; four dependencies (`ejs`, `marked`, `highlight.js`, `yaml`). EJS stays, but only in the build.
* **`content/` is the source and mirrors the site; `www/` is generated** and gitignored. Today's `www/` becomes `content/`.
* **Docs are Markdown.** `index.ejs` (the landing page) stays EJS.
* **Runtime rendering goes**: `pour.mjs`, `route.mjs`, `parseHash.mjs`, the page classes, Navigo.
* **The whole nav stays**, as Scott's work list. Every link without a page gets a `draft: true` page with a short "coming soon" message.
* **Noindex until a launch Scott calls**: an `X-Robots-Tag` header on every path and a `robots.txt` that disallows everything. Deploys on Scott's "deploy" are still fine.
* **Colors stay violet** (`pico.violet.colors.css`).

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

## Phase 1: the site build

The build. The site is static HTML with its navigation in each page's source.

- [ ] Move `www/` to `content/` (a plain `mv`: nothing is staged); `www/` gitignored, and marked for Dropbox to skip (`xattr -w com.dropbox.ignored 1 www node_modules`)
- [ ] `package.json`, `scripts/` and their tests, `layouts/`; `SITE` in `build.mjs` is PaperPCB's
- [ ] `nav.mjs` to the repo root, as `header`, `chapters` and `elsewhere`, with every link under `/docs` so the nav check covers it; fix "layer naming" (a space in its path)
- [ ] `header.ejs`, `footer.ejs` and the sidebar: PaperPCB's logo, links and footer, as partials
- [ ] CSS: `site.css` for our own additions, `docs.css` and `landings.css` fixed to match, with `pico.violet.colors.css`; drop `studio.css` if nothing uses it
- [ ] `content/index.ejs` from `home.ejs`; the hero's Pico form demo becomes an image slot
- [ ] The three written pages become Markdown: `docs/index.md`, `docs/getting-started/what-you-need.md`, `docs/about.md`
- [ ] A `draft: true` "coming soon" page for every other nav link
- [ ] `content/404.md`
- [ ] The build copies `content/tools/` as it is: nothing in it is a page, its `README.md` included, and its links aren't checked
- [ ] Delete `content/ejs/`, `content/mjs/` (all but the new `site.mjs`) and the old `index.html`
- [ ] `firebase.json`: `cleanUrls`, no trailing slashes, the predeploy build, the noindex header, no catch-all rewrite; the hosting emulator on its own port
- [ ] `robots.txt` that disallows everything
- [ ] `research/STRUCTURE.md`: where everything lives and how the build reads it
- [ ] `npm run build` and `npm test` pass; every page looked at in the browser, on a phone width too
- [ ] **Scott's review**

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
