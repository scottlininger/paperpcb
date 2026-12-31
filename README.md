# PaperPCB

Open source tools for making printed circuit boards with Cricut, Silhouette and other cutting machines. The site is [paperpcb.org](https://paperpcb.org).

Draw a board in KiCad, EasyEDA or Photoshop, and PaperPCB turns it into files a desktop cutter can cut from copper tape and paper. No acids, no waiting on a fab.

## What's here

* `content/`: the site: the landing page, the docs (Markdown), and the tools. A short Node script builds it into `www/`, which Firebase Hosting serves.
* `scripts/`, `layouts/`, `nav.mjs`: the build, its page layouts, and the navigation.
* `content/studio/`: PaperPCB Studio, the board editor, at `/studio/`.
* `content/tools/`: quick proofs of concept, deployed as they are ([README](content/tools/README.md)). `PcbMaker/` reads Gerber zips and PSDs and exports each layer as SVG, PNG, STL or STEP. PaperPCB Studio's import and export will be built from it.
* `research/`: the plan and the notes on how the project is built, with source artwork in `research/design/`.

It's early: most of the docs are still to be written. What's next is in `research/PLAN.md`, and how the repo is laid out in `research/STRUCTURE.md`.

## Running it

With Node 20 or later and the [Firebase CLI](https://firebase.google.com/docs/cli):

```sh
npm install
npm run dev
```

Then open http://localhost:5070. It rebuilds when a file changes; refresh to see it. `npm run build` builds once, and `npm test` runs the build's tests.

## AI disclosure

Parts of this project are written with help from Claude, Anthropic's AI model, and reviewed by Scott.

## License

MIT. See [LICENSE](LICENSE).
