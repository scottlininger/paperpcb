# tools

Quick, rough proofs of concept: things Scott builds or tries by hand before they earn a place in the site. Each one is a folder.

* **They're deployed** with the rest of the site, at `/tools/<folder>/`, so they can be tried on any machine. Nothing on the site links to them.
* **The build copies this folder as it is**, this file included: nothing here is turned into a page.
* **They aren't held to the site's rules.** No tests, no code style, no promise they still work. Don't tidy them unless asked.
* **Nothing else may depend on them.** When an idea is ready, it's rebuilt properly where it belongs; the proof of concept stays here as it was.
* **Nothing private goes in here**: every file is public once deployed.

## What's here

* `PcbMaker/`: reads a Gerber zip or a PSD and exports each layer as SVG, PNG, STL or STEP. Studio's import and export are built from copies of its parsers.
* `CricutTest/`: cutting tests, with a sample board's layers as SVG, PNG and PSD.
