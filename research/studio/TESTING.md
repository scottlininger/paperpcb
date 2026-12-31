# Studio: testing

Studio's tests are QUnit suites that run in the browser at http://localhost:5070/studio/tests/ (`npm run dev`). There are 159 tests with 663 assertions. The build's own tests are separate (`npm test`).

## How the page works

The test page is a thin QUnit harness. It mounts the real editor in a hidden iframe (`../`, the Studio page), so the editor writes into its own document, `InputManager`'s listeners are scoped to the iframe, and Fabric runs against a real canvas. Nothing is mocked.

QUnit is held (`autostart = false`) until the iframe's `window.site.ready` resolves. The suites are imported after that, so none sees a half-started editor.

## Helpers

* **`tests/host.mjs`**: `getSite()`, `waitForReady()`, and `resetSite()`, which clears the canvas, the history and the tool between tests.
* **`tests/sim.mjs`**: keyboard and mouse simulation, all async: `sim.keyPress`, `sim.click`, `sim.drag`, `sim.canvas.drag(x1, y1, x2, y2)`, `sim.canvas.rightClick(x, y)`, `sim.contextMenu.items()` and `.click(label)`, and for timing `sim.tick()` (one animation frame), `sim.ticks(n)`, `sim.sleep(ms)` and `sim.waitFor(predicate, opts)`.
* **Added to QUnit** in `tests/index.html`: `QUnit.almostEqual(assert, a, b, desc, { tolerance })` for millimetre maths, and `QUnit.testWithAwait(name, async fn)`.

Tests read like what a person does, in millimetres and grid cells. `resetSite()` turns grid snap on, so starting points must be multiples of the grid.

## Adding a suite

Copy one of the `*Tests.mjs` files, and add `await import('./newTests.mjs' + v);` to the module script at the bottom of `tests/index.html`. Use `QUnit.module(...)` with a `beforeEach` that calls `resetSite()` when the suite touches the editor.

## Two things that bite

* **Stale modules.** The page adds `?v=<now>` to every suite it imports, because the browser keeps modules by address and would serve an old suite after an edit. Always keep the `+ v`. The source modules under `mjs/` are not stamped: after editing one, run the tests in a fresh browser context, not a reload.
* **Two copies of a class.** A suite that imports a source module gets its own copy, stamped, while the editor in the iframe has the unstamped one. They are different classes, so `instanceof` between them is always false. Test the kind instead:
  ```js
  assert.strictEqual(shape.entity?.constructor?.kind, 'pin');
  ```

## QUnit

QUnit 2.19.4 is loaded by the test page from its own CDN, as a classic script. It is the one third-party address outside `mjs/deps.mjs`, and only the test page uses it.

## What is tested by hand

Pasting between two tabs through the system clipboard, and how the hover highlight and the drag colours of a trace look.

## Running them

Open the page in a chrome-devtools page with a fresh `isolatedContext`, wait for QUnit's summary line, and close the page when the run is done. The clipboard tests need the page to have focus and clipboard permission, which a normal window has.
