# Vocabulary

What each word means in PaperPCB's code, data and docs. One meaning per word: when a new notion needs a name, it is added here first.

## Boards

- **Board:** one circuit board design a person is drawing in Studio: the objects on its canvas. Signed in, it is saved (`boards/{uid}/{boardId}` for its name and dates, `boardObjects/{uid}/{boardId}` for its drawing). Not "project", not "design", not "document".
- **Object:** one thing on a board's canvas: a part, a pin, a trace, a text or an image. Each top-level object is saved as its own record.
- **Part:** a component placed on a board (a resistor, a USB-C socket): an image, its pins and its labels. Its definition is in the parts library; a placed part keeps its own copy, so it reopens the same forever.
- **Pin:** a copper pad a trace can attach to.
- **Trace:** a copper wire between two pins. It cannot exist unattached, and it follows its pins when they move.
- **Import:** bringing a finished design (a Gerber zip, a PSD, a KiCad footprint) onto the canvas, where it becomes objects. The file itself is not kept.
- **Layer:** one part of an imported design, read out of its file as a shape: one Gerber file in a zip, or one layer of a PSD.
- **Role** (of a layer): what a layer is for: copper, solder mask, solder paste, silkscreen, drill, outline, drawing or board.
- **Flavor:** the kind of board to make from a design (one-sided with no mask, two-layer, flexible…), which decides what Studio outputs. The list is set when the cutter recipe is built.
- **Export:** a file Studio makes from a board for download: an SVG or PNG of its copper or outline, or the board's STL or STEP. Made fresh each time, never stored.

## The site

- **Studio:** the app at `/studio`, where a board is drawn and turned into files for a cutting machine. PaperPCB Studio in full.
- **Tool:** a quick proof of concept in `tools/`, deployed but not linked to and not held to the site's rules.
- **PcbMaker:** the tool that converts Gerber zips and PSDs (`tools/PcbMaker/`). Studio's import and export are built from its parsers. Not a name people see.
- **Draft:** a docs page marked `draft: true`: it's in the nav, and says "coming soon".

## People

- **Account:** a person's sign-in: Google, or email and a password (`accounts/{uid}`). Studio works without one; saving needs one.
