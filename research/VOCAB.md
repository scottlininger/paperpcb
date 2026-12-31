# Vocabulary

What each word means in PaperPCB's code, data and docs. One meaning per word: when a new notion needs a name, it is added here first.

## Boards

- **Board:** one circuit board design a person is working on in Studio: its source files and its settings. Signed in, it can be saved (`boards/{uid}/{boardId}`). Not "project", not "design".
- **Source file:** a file a person dropped into Studio, kept as it arrived: a Gerber zip, a PSD, a PNG or an SVG. A saved board keeps its source files and nothing made from them.
- **Layer:** one part of a board, read out of a source file as a shape: one Gerber file in a zip, or one layer of a PSD.
- **Role** (of a layer): what a layer is for: copper, solder mask, solder paste, silkscreen, drill, outline, drawing or board.
- **Settings:** what a person chose for a board: its layer colors, its smallest hole, and later its flavor.
- **Flavor:** the kind of board to make from a design (one-sided with no mask, two-layer, flexible…), which decides what Studio outputs. The list is set when the cutter recipe is built.
- **Export:** a file Studio makes from a board for download: a layer's SVG or PNG, or the board's STL or STEP. Made fresh each time, never stored.

## The site

- **Studio:** the app at `/studio`, where a board is turned into files for a cutting machine. PaperPCB Studio in full.
- **Tool:** a quick proof of concept in `tools/`, deployed but not linked to and not held to the site's rules.
- **PcbMaker:** the tool Studio grew from (`tools/PcbMaker/`). Not a name people see.
- **Draft:** a docs page marked `draft: true`: it's in the nav, and says "coming soon".

## People

- **Account:** a person's sign-in: Google, or email and a password (`accounts/{uid}`). Studio works without one; saving needs one.
