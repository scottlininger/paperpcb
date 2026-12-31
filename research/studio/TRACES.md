# Studio: traces

How a trace works. A trace is a copper wire between two pins ([VOCAB.md](../VOCAB.md)).

## The rules

* **Strictly pin to pin.** Every trace is attached to exactly two different pins. A trace that isn't attached cannot exist.
* **Its shape is derived, not stored.** A trace's path is worked out from where its two pins are, every time one of them moves or rotates and every time a board is loaded. There are no stored coordinates to go stale.
* **Any two different pins**, including two on the same part. More than one trace between the same pair is allowed.
* **When a pin goes, its traces go.** Deleting, cutting or converting a pin deletes the traces attached to it, in the same undo step.

## The data

```js
// a trace
{
  kind: 'trace',
  layer: 'backTraces',
  width: 1.0,                          // mm
  leadingAxis: 'x' | 'y',              // which way the elbow goes, set when it is drawn
  endpoints: [{ pinId }, { pinId }],   // the truth
  edited                               // true once a person has bent it
}

// a pin
{ kind: 'pin', id, diameter: 1.3 }
```

`endpoints[].pinId` is the source of truth for what a trace is attached to. Any stored list of vertices is a cache, worked out again on load.

The path is `routeOrthogonal(pinA's centre, pinB's centre, leadingAxis)`: right-angled segments between the two pins' centres in board coordinates. An endpoint is always exactly at its pin's centre, on the grid or off it. Grid snap applies to placing a pin, never to a trace's end.

## Bonds

`BondRegistry` is a runtime index of which traces are attached to which pin, rebuilt from the traces' data (`rebuildFromData()`). It finds a pin's shape by id, works out a pin's centre through whatever groups and rotation it sits in, and hooks the canvas's moving, rotating and modified events so that attached traces follow. Undo and redo of a move or a rotation re-derive them too.

## Drawing one

There is no trace tool. With Select current, a pin highlights under the pointer; press on it, drag, and release on another pin.

* In the air the wire is translucent copper; over a pin it can attach to, it turns solid.
* Releasing anywhere but on a pin discards it. So does Escape, and so does releasing on the pin it started from.

## Bending one

A trace is routed automatically when drawn, and its path can then be bent by dragging the handle at the middle or the quarter of a segment. Its ends have no handles: the pins own them.

When a pin moves after a trace has been bent, only the segment touching that pin is routed again. The bends in between stay where they were put.

## Pin ids

* **Save and load keep pin ids**, and bonds are rebuilt from each trace's endpoints. A trace whose two pins aren't both in the file is dropped.
* **Paste makes new pin ids** and rewrites the pasted traces' endpoints to match, so a copy is attached to its own pins and not the originals.
* **A trace travels through the clipboard only when both its pins are selected.** Copying a trace alone does nothing.

## Layers

A trace is on `backTraces`, which draws above `components` (ARCHITECTURE.md "Layers"). `frontTraces` is reserved, with nothing in the UI to choose it.

## Selecting one

Fabric decides what was clicked by an object's bounding box, and an L-shaped trace's box includes the empty corner of the L. Traces set `perPixelTargetFind` with a tolerance to narrow that, which is unreliable: it works only while object caching is on, its tolerance is in screen pixels, and the tolerance is lost in a round trip through JSON. A proper fix is in the backlog.
