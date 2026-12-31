# PaperPCB

The Firebase site at paperpcb.org: open source tools and docs for making circuit boards with a desktop cutting machine. **How work is run is in `research/GROUND_RULES.md`: follow it.** The current phases, and what was decided for them, are in `research/PLAN.md`; what's waiting is in `research/BACKLOG.md`; what each word means (board, object, part, trace, flavor…) is in `research/VOCAB.md`.

## Layout

Where everything lives, and how the build reads it, is in `research/STRUCTURE.md`. In short:

* `content/`: the site, mirrored: where a file sits is its URL. `.md` and `.ejs` files (and `.html` with front matter) are pages; everything else is copied as is.
* `www/`: the build's output, which Firebase Hosting serves. Generated and gitignored: never edit it by hand, and neither `node_modules/`.
* `scripts/`: the build (`build.mjs`) and its tests. `layouts/`: the EJS layouts and partials every page is rendered into.
* `nav.mjs`: the header's links and the docs' chapters. The build fails when it and `content/docs/` disagree. A page that isn't written yet is a `draft: true` page that says "coming soon".
* `content/studio/`: Studio, the board editor, at `/studio/`, with its tests at `/studio/tests/`. The build copies the folder untouched. How it works is in `research/studio/` (ARCHITECTURE, DATA, SECURITY, UI, TESTING, COMPONENTS, TRACES, KICAD).
* `content/tools/`: Scott's quick proofs of concept, one folder each, deployed with the site (`content/tools/README.md`). The build copies the folder untouched. They aren't held to the rules below: don't tidy them unless asked, and nothing outside the folder imports from it. `PcbMaker/` converts Gerber zips and PSDs into per-layer SVG, PNG, STL and STEP; Studio's import and export are built from copies of its parsers.
* `rules/`: the database rules. Edit `rules/database.rules.src`, then `node rules/build.mjs` writes `database.rules.json`, which is committed. Never edit the built file.
* `research/`: the plan, the backlog, the ground rules, the vocabulary, and the as-built docs. `research/design/` holds source artwork (PSDs). Never served.

## Commands

* `npm run build`: builds `content/` into `www/`, and fails on a broken link, a missing image, or a docs page and `nav.mjs` that disagree.
* `npm run dev`: rebuilds on every change and serves `www/` with `firebase serve` at http://localhost:5070. `npm run watch` only rebuilds.
* `npm test`: the build's tests (`node --test`), and that `database.rules.json` is up to date.
* `npm run emulators`: the Auth, database and Storage emulators (ports 9199, 9110 and 9299), for http://localhost:5070/studio/?emulator. `npm run test:emulator`: the rules' tests, run against them. Studio's tests run in the browser, at http://localhost:5070/studio/tests/ (`research/studio/TESTING.md`).

## Process

* Follow `research/GROUND_RULES.md`: grill a phase, write it into `research/PLAN.md` with checkboxes, and **stop after each phase for Scott's code review** unless he waives it, leaving `npm run dev` running so he can review the site in the browser too. When a phase is done, fold its lasting facts into the as-built docs and delete it from `PLAN.md`; anything left undone goes to `research/BACKLOG.md`. The docs hold no history: git does.
* Never commit or push unless Scott asks for that commit in so many words; nothing else (a finished phase, a release, a doc that says "commit") is a reason to. Until he asks, leave every change unstaged: no `git add`, `git mv` or `git rm`.
* Deploy only on an explicit OK, and always name the target (`firebase deploy --only hosting`, `--only database`, `--only storage`). Never a bare `firebase deploy`. The Firebase project is `paperpcb`.
* When the code changes how something works, update its topic doc in `research/` in the same change, and keep every heading that code comments cite (`research/studio/X.md "Section"`).

## Code style

For Studio and anything new in the browser, but not `tools/`. The build's scripts are plain JS with JSDoc `/** ... */` above each function.

* Plain ES6 classes, one class per `.mjs` file, exported by name or as the default. No build step for development: the browser loads the source modules. Classes are `PascalCase.mjs`, other modules lowercase. **Two file names must never differ only by case** (`Shell.mjs` vs `shell.mjs`): the Mac filesystem treats them as one file and silently overwrites. Check `ls` before creating a class file.
* Importing a class file has no side effects. Each HTML page has a tiny entry module that creates the page's class and starts it, and it cannot share its class's name. Views are classes too: `new View({element, app, window})`, `start()`, `stop()`.
* Classes take their dependencies (store, clock, document) in the constructor so tests can pass mocks. In Studio's editor that is one `{site}`: every manager, tool and entity is made with `new Thing({site})` and reaches shared state through it (`research/studio/ARCHITECTURE.md` "The site object").
* The product's name comes from `config.mjs`, never a literal in code.
* JSDoc on classes and public methods. Comments explain why, not what.
* Comments cite the as-built docs (`research/studio/X.md "Section"`, `research/VOCAB.md`), **never PLAN.md**: a phase is deleted from PLAN.md when it ends, and the citation would point at nothing.
* Third-party code is imported only through `deps.mjs`, at pinned versions, and Firebase through `firebasedeps.mjs`, kept apart so a page loads it only when there is something to sign in to. Firebase is imported only by `Store.mjs` and `Auth.mjs`, through `firebaseapp.mjs`'s one app; everything else gets a `Store` or an `Auth`.
* UI renders from store state: a click writes to the store, the DOM updates when the change comes back. The drawing is the exception: the canvas and the command stack are its truth, and anything undoable goes through `site.commandStack`.
* Strings from a person or a file (a board's name, a file name, a layer name) reach the DOM only through `textContent` or a property, never `innerHTML`. Addresses, enum-like values and numbers go through a check, an allowlist or a clamp before they touch `src`, a class name or a `data-` attribute: `text.mjs` has the checks, and `documentcheck.mjs` holds an opened file to what the editor writes (`research/studio/SECURITY.md`).

## HTML and CSS

* No inline styles, ever, including from JavaScript. Toggle classes or data attributes instead. The one exception: JavaScript may write a CSS custom property for a value only known at run time (a position, the grid's size), and the stylesheet uses it.
* Minimal semantic markup, one class per thing, no wrapper soup.
* **CSS class names are lowercase with dashes between words**: `layer-list`, `drop-zone`. Not `layerlist`, not `layerList`. Studio's start with `pcb-`.
* Element ids are camelCase (`boardName`, `btnSave`).
* CSS custom properties for any colour or size that repeats.
* The site's pages are Pico, with our own additions in `content/css/site.css`. Studio is Shoelace for menus, dialogs and form controls, with plain HTML and CSS around them, and no Pico.

## Testing

* **Browser testing and checks use the chrome-devtools MCP (`mcp__chrome-devtools__*`), never claude-in-chrome.** The regular Chrome profile reuses its cache and shows stale modules as failures; a chrome-devtools page in an `isolatedContext` starts with an empty cache, and reloads there take `ignoreCache`.
* **Serve locally with `firebase serve --only hosting`**, never a plain static server and not `firebase emulators:start`: it applies `firebase.json`'s clean URLs, redirects and headers, as the live site does. `npm run dev` runs it on port 5070 beside the watcher; on its own it needs a build first (`npm run build && firebase serve --only hosting --port 5070`). It reads `firebase.json` only when it starts.
* Logic with edge cases gets tests in the same phase it is written. Tests never load Firebase: they use mocks. A change to the rules gets a test in `rules/tests/`.
* **Keep the chrome-devtools windows few.** Reuse one working page with `navigate_page` instead of opening another per check. Before handing work back, `list_pages` and close every page Claude opened that isn't still needed. Never close pages Scott opened, and never the last page.
* `npm test` runs the build's tests. A change to `scripts/` gets a test there.
* Studio's QUnit suites run at `/studio/tests/`: 279 tests against the real editor in an iframe, with a `FakeAuth` and a `MockStore`. Run them after any change to `content/studio/`, in a fresh isolated context (`research/studio/TESTING.md`).

## Data

* Realtime Database and Storage, project `paperpcb` (`research/studio/DATA.md`): `accounts/{uid}`; `boards/{uid}/{boardId}`, the list of a person's boards; `boardObjects/{uid}/{boardId}/{objectId}`, one record per top-level object, its JSON as a string; and in Storage `images/{uid}/{hash}` and `thumbnails/{uid}/{boardId}`. A person reads and writes only under their own uid (`research/studio/SECURITY.md` "Rules").
* Only `Store.mjs` talks to the database and Storage. A saved board holds its images by hash, never embedded and never as an address; on the canvas and in a file they are data URLs.
* Storage's rules are `storage.rules`, deployed with `firebase deploy --only storage`. Its CORS setting is `storage.cors.json`, set with `gsutil` (`research/STRUCTURE.md` "Storage's CORS setting").
