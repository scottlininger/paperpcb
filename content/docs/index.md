---
description: Make printed circuit boards at home in minutes, with copper tape, paper and a desktop cutting machine. No acids or chemicals.
---
Yup, it's possible, at least for simple projects. Whether you're an electronics newb,
Arduino nut, or makerspace mama, these techniques might be for you. No nasty acids or chemicals!
(Though maybe a few paper cuts.)

<pre class="image-slot">(image of the layers)</pre>

#### Make printed circuit boards in minutes:

Visual learner? Watch the [getting started video](#).

## 1. Design it

Using your favorite design tool (KiCad, EasyEDA, Photoshop, InkSpace, GIMP, etc.) draw your
circuit board. Save your [layers](/docs/designing/layer-naming) as `Gerber`, `PSD`,
`PNG`, or `SVG`.

<pre class="image-slot">(kicad I guess? export arrow to gerber etc. ms paint joke?)</pre>

Your design can be "just traces",
single or double sided, solder masked, flexible, transparent, and more. See the
[Designing](/docs/designing) section for all the options.

## 2. Convert it

Drag your files into the free [PaperPCB Studio](/docs/getting-started/paperpcb-studio) and tell it
what kind of board you want.

<pre class="image-slot">(image of the design tool, drag in, export out)</pre>

The software aligns everything nicely, then exports a printable `PDF`
and cutable `SVG`.

## 3. Print it

This step is optional, but if you have a laser or inkjet printer, this is how
you get graphics on your board. Print the `PDF` you downloaded a second ago.

<pre class="image-slot">(printer output example)</pre>

In addition to your jazzy art, the page includes registration marks
so the cutting will be pixel-perfect. It also does some folding tricks to help
align two-sided boards.

If you don't have a printer, no worries. You can use blank paper, cardstock,
kapton tape, etc.

## 4. Copper it

This is the step that adds the spark. Peel and stick some copper tape
to your page. (See the [what you need](/docs/getting-started/what-you-need)
page for tips on buying the stuff.)

<pre class="image-slot">(photo or video of applying copper)</pre>

If you printed in step #3, the copper areas will be nicely marked.
If you didn't, you'll have to eyeball it. It's not too hard.

## 5. Cut it

At this point, you'll have some coppered paper and the `SVG` file
you got from Studio. Import it into your cutter's control software and get cutting!

<pre class="image-slot">(cutting cricut video)</pre>

The printable page will include some instructions, or check out the
[Machines](/docs/machines) section for the best settings to use.

## 6. Weed it

Cutting's done! Carefully pick away the unwanted copper to leave your
traces, then peel-and-stick your solder mask (if any.)

<pre class="image-slot">(weeding img or video)</pre>

This step requires a steady hand and a little patience, but if you choose
the right papers, it'll go great.
See the [Materials](/docs/materials/copper-tape) section for links to recommended products.

## 7. Stab it

If your design has holes or vias, poke them out with
a needle or punch. (Of course, if your design is all surface-mount, you can skip this step.)

<pre class="image-slot">(stabbing img or video)</pre>

Since most pin-based modules are designed for breadboards, the holes
have standard tenth-inch spacing. Save time by 3d printing the official
PaperPCB tool, [Mr. Stabby](/docs/getting-started/mr-stabby). He's fun and only a little dangerous.

## That's it!

Or at least... that's the basic idea. Now go [solder up your board](/docs/soldering/pins-and-vias)
and test it! If you're like me, your design will need a LOT of iteration. I hope
PaperPCB helps with that.
