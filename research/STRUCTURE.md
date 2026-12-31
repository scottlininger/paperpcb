# Folder structure

How the repo is laid out, how the site is built from it, and why.

What it gives us:

- Static HTML on Firebase Hosting, with the navigation (header, footer, sidebar) in each page's source, so crawlers see it and nothing waits on JavaScript.
- Docs written in Markdown, with a sidebar, "Jump to", and Pico's look.
- Apps and experiments that are their own HTML, CSS and JS, served untouched.

## The repo

```
paperpcb/
├── README.md
├── CLAUDE.md             The rules for working here. AGENTS.md points at it.
├── research/             PLAN, BACKLOG, GROUND_RULES, VOCAB, STRUCTURE (this),
│                         and design/ (source artwork, never served).
├── package.json          Scripts (build, watch, dev, test), Node 20+, four dependencies.
├── package-lock.json
├── firebase.json         public: "www", cleanUrls, the noindex header, a predeploy
│                         build.
├── .firebaserc           The Firebase project: paperpcb.
├── nav.mjs               The navigation, by hand: the header's links and the docs' chapters.
│
├── scripts/              The build, plain JS with JSDoc. `scripts/kicad/` is apart from it: research/studio/KICAD.md.
│   ├── build.mjs         Entry point: sorts content/ into pages and files, renders, checks.
│   ├── markdown.mjs      Front matter; Markdown to sections, anchors and "Jump to";
│   │                     highlight.js at build time.
│   ├── images.mjs        Image sizes (SVG, PNG, JPEG, GIF), added to each <img>.
│   ├── links.mjs         Off-site links open in a new tab.
│   ├── checks.mjs        Paths to URLs, the nav check, the link check.
│   ├── watch.mjs         Rebuilds on change (npm run watch); --serve runs firebase serve too.
│   └── tests/            node --test, one file per module (npm test).
│
├── layouts/              EJS. A page names its layout in front matter;
│   │                     under /docs the default is docs, elsewhere page.
│   ├── base.ejs          Every page: <head>, then header, the layout, footer.
│   ├── docs.ejs          Sidebar, chapter and title, "Jump to", sections,
│   │                     "Edit this page on GitHub", previous/next.
│   ├── landing.ejs       The landing page's own markup, with landings.css.
│   ├── soon.ejs          The coming-soon page: no header, no footer.
│   ├── app.ejs           A page inside the header and footer, full width, no sidebar.
│   ├── page.ejs          A plain page outside the docs, like the 404.
│   └── partials/
│       ├── header.ejs    The logo, nav.mjs's header links, GitHub, YouTube, Discord.
│       ├── footer.ejs    A column for each chapter marked `footer: true`, the license.
│       └── sidebar.ejs   The breadcrumb and the docs menu.
│
├── content/              The site, mirrored: where a file sits is its URL.
│   ├── index.ejs         → /             Coming soon, until launch.
│   ├── home.ejs          → /home         The landing page.
│   ├── 404.md            → /404.html     Firebase serves it for any missing page.
│   ├── robots.txt        No crawling until launch.
│   ├── site.webmanifest
│   ├── docs/
│   │   ├── index.md      → /docs
│   │   ├── machines/index.md             → /docs/machines
│   │   ├── materials/vinyl.md            → /docs/materials/vinyl
│   │   └── …
│   ├── studio/           → /studio/      Studio, the board editor, copied as it is
│   │                     (research/studio/ARCHITECTURE.md). Its tests are at /studio/tests/.
│   ├── tools/            → /tools/…      Proofs of concept, copied as they are.
│   ├── css/              pico.base.css, pico.violet.colors.css (every color), docs.css,
│   │                     landings.css, and site.css (our own additions).
│   ├── mjs/site.mjs      The only script every page loads: the phone menu, and the
│   │                     current section in "Jump to".
│   ├── img/              Every image, in one flat folder.
│   └── fonts/            Figtree and Fira Code.
│
├── rules/                The database rules: database.rules.src, build.mjs, which builds
│                         database.rules.json from it, and tests/ for the emulator suite
│                         (research/studio/SECURITY.md "Rules").
├── database.rules.json   Built and committed: exactly what is deployed.
├── storage.rules         Storage's rules, written by hand.
├── storage.cors.json     The bucket's CORS setting, which lets Studio read an image's bytes.
│                         Not deployed by Firebase: set once with gsutil (below).
├── node_modules/         gitignored.
└── www/                  gitignored. The build's output; Firebase serves this folder.
```

## How the build reads content/

- **Pages**: every `.md` and `.ejs`, and an `.html` that starts with front matter. Each is rendered into its layout, then into `base.ejs`.
- **Everything else is copied as is**, including an `.html` with no front matter, so a raw page can be served untouched.
- **Front matter** is only for what isn't navigation: `layout`, `title` (overrides nav.mjs's label), `description`, `draft`, and an app page's `styles` and `scripts`.
- **Markdown** becomes the structure `docs.css` expects: each `<h2>` and what follows it in a `<section>` (the text before the first `<h2>` gets one too), each `<h2>` with a `#` anchor, and one "Jump to" entry per `<h2>` ("1. Design it" is listed as "Design it"). Code fences are highlighted at build time; `js`, `html`, `css`, `sh`, `json` and `cpp`/`arduino` are known.
- **Images** get their `width` and `height` from the file, so pages don't jump as they load. An `<img>` that already has either is left alone.
- **Off-site links** open in a new tab.
- **`sitemap.xml`** lists every page but the 404.

## URLs

- **A page has no `.html` and no slash after it**: `/docs`, `/docs/machines`, `/docs/materials/vinyl`. Firebase's `cleanUrls` drops the `.html`.
- **A folder's index page is written beside the folder**, not in it: `content/docs/index.md` becomes `www/docs.html`, and `content/docs/machines/index.md` becomes `www/docs/machines.html`. That is what lets Firebase serve it at `/docs` with no slash while raw folders keep theirs.
- **A raw folder keeps its `index.html` and its slash**: `/tools/PcbMaker/`, `/studio/`. Its relative links (`pcb-maker.js`, `./css/editor-site.css`) need the slash to resolve inside the folder.
- **A board's address, `/studio/{boardId}`, is Studio's page**, by a rewrite in `firebase.json` that matches only an id's fourteen characters. The page's links are relative, so they still lead into `/studio/`.
- **Studio's address typed without the slash is sent on with it** (`/studio` to `/studio/`, `/studio/tests` to `/studio/tests/`), by a redirect in `firebase.json`. Without it Firebase serves the page at `/studio` and every relative link in it breaks.
- **A docs address typed with a slash is sent on without it** (`/docs/` to `/docs`), by a redirect in `firebase.json`.
- Why not `trailingSlash: false`: it strips the slash from raw folders too, and every relative link in a tool breaks.

## What fails the build

It lists every problem and exits with 1:

- a page under `/docs` with no link in `nav.mjs`, a link in `nav.mjs` with no page, or a link listed twice
- any `href` or `src`, on any page, that leads to a file that isn't there, whether absolute or relative (resolved as the browser would)
- a template that throws

After each build it lists the pages still marked `draft: true`.

## The navigation

`nav.mjs`, by hand, is the whole site's order and labels in one file:

- **`header`**: the links across the top.
- **`chapters`**: the sidebar, in order. Each link's `path` is under `/docs`. A chapter's first link is where the chapter starts. `footer: true` lists the chapter in the footer too.
- **`elsewhere`**: off-site addresses (GitHub, YouTube, Discord).

A docs page's chapter, title and previous/next links come from it.

## Drafts

`nav.mjs` lists every page the docs are meant to have, as a work list. A page that isn't written yet exists anyway, with `draft: true` in its front matter and a line that says it's coming soon. To write one, replace the line and take `draft: true` out.

## studio/

`content/studio/` is Studio. The build copies the folder as it is, like `tools/`: nothing in it is a page and its links aren't checked. The browser loads its source modules directly, so `firebase.json` serves everything under `/studio/` with `Cache-Control: no-cache`, and an edit shows on the next load.

## tools/

`content/tools/` holds quick proofs of concept (`content/tools/README.md`). The build copies the folder as it is: nothing in it is a page, whatever its extension, and its links aren't checked. It's deployed with the site.

## Working locally

Node builds; Firebase serves.

- **`npm run dev`**: builds, watches `content/`, `layouts/`, `scripts/` and `nav.mjs`, rebuilds 100 ms after the last change, and runs `firebase serve --only hosting` at http://localhost:5070. Each rebuild is a fresh process, so changes to `nav.mjs` and the build's own scripts count too. A build takes about half a second, most of it copying `tools/`.
- **`firebase serve` follows `firebase.json`**, so clean URLs, the 404 page, redirects and headers behave as they will in production. It reads files from disk on each request, so a rebuild shows on the next refresh. It reads `firebase.json` only when it starts.
- **No automatic reload**; refresh after saving.
- **`npm run build`** and **`npm test`** on their own.
- **The port is 5070**, set in `scripts/watch.mjs`, because Chrome refuses some ports outright (5060 is one).
- **Dropbox** would sync `www/` and `node_modules/` on every change; they're marked with `xattr -w com.dropbox.ignored 1 www node_modules`. The build empties `www/` but keeps the folder, so the mark stays.

## Decisions

- **`content/` mirrors the site**, rather than splitting pages from a `static/` folder. One rule: pages are rendered, everything else is copied.
- **`www/` is the output**, generated and gitignored.
- **One flat `content/img/`** until there's a reason for more.
- **`nav.mjs` by hand**, not built from front matter: it can grow new abilities (a "new" badge, a hidden page) without touching the pages.
- **Colors live in one file**, `pico.violet.colors.css`.
- **`docs.css` and `landings.css` are Pico's docs site's own**, with a few changes of ours in `docs.css` (the docs layout applies only to `main.docs-page`). They still carry rules for pages we don't have; trimming them can wait.
- **The browser does almost nothing.** Every page is built ahead of time; only the phone menu and "Jump to" highlighting run there.
- **Four dependencies** (`ejs`, `marked`, `highlight.js`, `yaml`) and no framework. A new one has to earn its place.

## Storage's CORS setting

Studio reads an image's bytes from Storage with a request from the page, which the bucket allows only for the origins in `storage.cors.json` (paperpcb.org, the project's two Firebase addresses, and localhost:5070). Firebase does not deploy it. After a change to that file:

```
gsutil cors set storage.cors.json gs://paperpcb.firebasestorage.app
```

## Before launch

The site is deployed but kept out of search until Scott calls a launch:

- an `X-Robots-Tag: noindex, nofollow` header on every path, in `firebase.json`
- a `robots.txt` with `Disallow: /`

- a coming-soon page at `/` (`content/index.ejs`, in the `soon` layout, which has no header or footer), so the address itself shows nothing of the site. The landing page is `content/home.ejs`, at `/home`; `nav.mjs`'s `home` is where the header's logo leads. The 404 page is in the `soon` layout too, with no links, so a mistyped address shows nothing of the site either. Every other page is at its real address for anyone who knows it.

None of this is security: nothing secret goes on the site. The launch checklist is in `BACKLOG.md`.
