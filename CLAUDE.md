# PaperPCB

The Firebase site at paperpcb.org: open source tools and docs for making circuit boards with a desktop cutting machine. **How work is run is in `research/GROUND_RULES.md`: follow it.** The current phases, and what was decided for them, are in `research/PLAN.md`; what's waiting is in `research/BACKLOG.md`; what each word means (board, source file, layer, flavor…) is in `research/VOCAB.md`.

## Layout

As it is now. PLAN.md's Phase 1 replaces the site with a build (`content/` built into `www/`); update this section in the same change.

* `www/`: what Firebase Hosting serves (`firebase.json`). `index.html` is the one page of a single-page app: `mjs/` routes every path with Navigo and renders `ejs/` templates in the browser through `mjs/util/pour.mjs`. `css/` is Pico with `docs.css` and `landings.css`; `img/`, `fonts/`.
* `www/mjs/nav.mjs`: the docs' chapters and links. Most links have no page yet.
* `www/tools/`: Scott's quick proofs of concept, one folder each, deployed with the site (`www/tools/README.md`). They aren't held to the rules below: don't tidy them unless asked, and nothing outside the folder imports from it. `PcbMaker/` is the one Studio grows from: Gerber zips and PSDs in; per-layer SVG, PNG, STL and STEP out.
* `research/`: the plan, the backlog, the ground rules, the vocabulary, and the as-built docs as phases write them. `research/design/` holds source artwork (PSDs). Never served.

## Process

* Follow `research/GROUND_RULES.md`: grill a phase, write it into `research/PLAN.md` with checkboxes, and **stop after each phase for Scott's code review** unless he waives it. When a phase is done, fold its lasting facts into the as-built docs and delete it from `PLAN.md`; anything left undone goes to `research/BACKLOG.md`. The docs hold no history: git does.
* Never commit or push unless Scott asks for that commit in so many words; nothing else (a finished phase, a release, a doc that says "commit") is a reason to. Until he asks, leave every change unstaged: no `git add`, `git mv` or `git rm`.
* Deploy only on an explicit OK, and always name the target (`firebase deploy --only hosting`, `--only database`, `--only storage`). Never a bare `firebase deploy`. The Firebase project is `paperpcb`.
* When the code changes how something works, update its topic doc in `research/` in the same change, and keep every heading that code comments cite (`research/studio/X.md "Section"`).

## Code style

For Studio and anything new, but not `tools/`. The site's old single-page shell doesn't follow these, and goes in Phase 1.

* Plain ES6 classes, one class per `.mjs` file. No build step for development: the browser loads the source modules. Classes are `PascalCase.mjs`, other modules lowercase. **Two file names must never differ only by case** (`Shell.mjs` vs `shell.mjs`): the Mac filesystem treats them as one file and silently overwrites. Check `ls` before creating a class file.
* Importing a class file has no side effects. Each HTML page has a tiny entry module that creates the page's class and starts it, and it cannot share its class's name. Views are classes too: `new View({element, app, window})`, `start()`, `stop()`.
* Classes take their dependencies (store, clock, document) in the constructor so tests can pass mocks.
* The product's name comes from `config.mjs`, never a literal in code.
* JSDoc on classes and public methods. Comments explain why, not what.
* Comments cite the as-built docs (`research/studio/X.md "Section"`, `research/VOCAB.md`), **never PLAN.md**: a phase is deleted from PLAN.md when it ends, and the citation would point at nothing.
* Third-party code is imported only through `deps.mjs`, at pinned versions. Firebase is imported only by `Store.mjs` and `Auth.mjs`, through `firebaseapp.mjs`'s one app; everything else gets a `Store` or an `Auth`.
* UI renders from store state: a click writes to the store, the DOM updates when the change comes back.
* Strings from a person or a file (a board's name, a file name, a layer name) reach the DOM only through `textContent` or a property, never `innerHTML`. Addresses, enum-like values and numbers go through a check, an allowlist or a clamp before they touch `src`, a class name or a `data-` attribute.

## HTML and CSS

* No inline styles, ever, including from JavaScript. Toggle classes or data attributes instead.
* Minimal semantic markup, one class per thing, no wrapper soup.
* **CSS class names are lowercase with dashes between words**: `layer-list`, `drop-zone`. Not `layerlist`, not `layerList`.
* Element ids are camelCase (`boardName`, `btnSave`).
* CSS custom properties for any colour or size that repeats.
* The site's pages are Pico. Studio is Shoelace for menus, dialogs and form controls, with plain HTML and CSS around them, and no Pico.

## Testing

* **Browser testing and checks use the chrome-devtools MCP (`mcp__chrome-devtools__*`), never claude-in-chrome.** The regular Chrome profile reuses its cache and shows stale modules as failures; a chrome-devtools page in an `isolatedContext` starts with an empty cache, and reloads there take `ignoreCache`.
* **Serve locally with `firebase serve --only hosting`**, never a plain static server: it applies `firebase.json`'s rewrites and headers, as the live site does. The one exception is a folder `firebase.json` leaves out of hosting, served with `python3 -m http.server`.
* Logic with edge cases gets tests in the same phase it is written. Tests never load Firebase: they use mocks.
* **Keep the chrome-devtools windows few.** Reuse one working page with `navigate_page` instead of opening another per check. Before handing work back, `list_pages` and close every page Claude opened that isn't still needed. Never close pages Scott opened, and never the last page.
* There are no tests yet. The phase that adds a suite says here how to run it.

## Data

* None yet: Hosting only. PLAN.md "Decided" has the tree that Phases 3 and 4 build (`accounts/{uid}`, `boards/{uid}/{boardId}`, Realtime Database and Storage, a person reading and writing only under their own uid). When it's built, this section says where it lives and points at `research/studio/DATA.md`.
