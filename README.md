# PaperPCB

Open source tools for making printed circuit boards with Cricut, Silhouette and other cutting machines. The site is [paperpcb.org](https://paperpcb.org).

Draw a board in KiCad, EasyEDA or Photoshop, and PaperPCB turns it into files a desktop cutter can cut from copper tape and paper. No acids, no waiting on a fab.

## What's here

* `www/`: the site, served by Firebase Hosting: the landing page, the docs, and the tools.
* `www/tools/`: quick proofs of concept, deployed as they are ([README](www/tools/README.md)). `PcbMaker/` reads Gerber zips and PSDs and exports each layer as SVG, PNG, STL or STEP; it's becoming PaperPCB Studio.
* `research/`: the plan and the notes on how the project is built, with source artwork in `research/design/`.

It's early: most of the docs are still to be written, and the layout is about to change (`research/PLAN.md`).

## Running it

With the [Firebase CLI](https://firebase.google.com/docs/cli):

```sh
firebase serve --only hosting
```

Then open http://localhost:5000. There's no build step.

## AI disclosure

Parts of this project are written with help from Claude, Anthropic's AI model, and reviewed by Scott.

## License

MIT. See [LICENSE](LICENSE).
