# TypeScript conventions

Rules for the TypeScript of this repo that its linter and compiler do not hold. So far they are all about the tests: Vitest in `src/` and `tests/`, set up by `vitest.config.ts` and `tests/setup/`. What holds for tests in any language is in [TESTING_CONVENTIONS.md](TESTING_CONVENTIONS.md); how the suite is run is in [agents/orchestrator.md](agents/orchestrator.md), "Gates".

The comment under each heading is the rule's name for the user-level `conventions-sync` skill, which carries these rules to the owner's other repos and back. A rule this repo does not follow yet says so.

## Tests

### Let `vitest doctor` choose the pool, and turn isolation off for pure unit tests
<!-- rule: vitest-doctor-isolation -->

By default every test file gets a fresh process and window. On Vitest 5, run `vitest doctor` once on a quiet machine, and put files that touch no module state, globals, environment or `process` listeners in a project with `isolate: false`. The maintainers measured 80 React files at 8.31 s isolated and 1.32 s not.

The gain is in setup, not in tests: when the summary line shows that tests take most of the time, leave it alone. Not tried here: every file runs isolated, and Vitest's own estimate at the end of a whole run puts the gain near 5% of the summed import time.

Source: https://vitest.dev/guide/improving-performance. Seen: 0 here (seeded from research).

### Read Vitest's phase line before changing a slow suite
<!-- rule: read-the-phase-line -->

The summary splits the time into environment, import, transform, tests and setup, and each has its own cure. When import or transform leads, `--experimental.importDurations.print` names the slowest modules, and importing past a barrel file is usually the fix. Shared plugins go in the root config, so that projects share one server.

Import also holds whatever a file computes at its top level. The motion files fly their scenarios there, and the longest of them showed 44 s of import and 0.2 s of tests. So open the longest files before blaming a package: a file whose import is far above that of others with the same imports is computing.

Source: https://vitest.dev/guide/improving-performance; measured in this repo's suite pass. Seen: 1 here (seeded from research).

### Load a large package in the tests as its one-file build
<!-- rule: large-package-one-file -->

With a fresh process per test file, each one reads a large ES-module package again, source file by source file. Alias the package's bare name to its ready-made, unminified build of the same version. Here `cesiumAlias` in `vitest.config.ts` does it for Cesium, which half of the test files loaded: the whole run got 19% shorter and the summed time of all files 42%.

Take the ES-module build, not the CommonJS one beside it. The CommonJS build has no `import.meta.url`, works out its base address from `document` instead and turned tests red under node. Where the build's folder declares CommonJS, load a copy named `.mjs` that lies beside the original, as `cesiumBundlePath` makes it, written under another name and then renamed, so that two runs never read half a file.

The bundle is not the code the app ships, so a switch (`TC3D_TEST_CESIUM=source`) brings the sources back for the run before a release. A bundler may rename a class, and a test name that prints the class then changes.

First list, for each test file, which modules are its only way to the package. Here one utility module imported Cesium for functions nobody called, and for nearly half of the files that loaded Cesium it was the only way in. Deleting dead imports needs no alias; that step was not timed by itself.

Source: measured in this repo's suite pass, on a Windows builder held alone. Seen: 1 here.

### Count what a module reset in every test costs under a full run
<!-- rule: module-reset-per-test -->

`vi.resetModules()` before each test, followed by an `import()` of a service, loads the service's whole import graph again for every test. Alone that looks cheap; in a full run every worker asks the same Vite server at once. One file that did so for each of its tests took nearly nine times as long in the whole suite as beside two other files, and ended the run.

Give the service a way to start afresh (a factory, a reset function) where the test may do without the reset. Where the reset is the point, as in `tests/modelCacheRig.ts`, whose tests need a page that has just loaded, keep such files short and split them: splitting two of them took 29% off the whole run. Never judge such a file by its time alone.

Source: measured in this repo's suite pass, on a Windows builder held alone. Seen: 1 here.

### Do not count on Vitest's stored times to start the longest files first
<!-- rule: stored-order-misses-top-level -->

With a kept cache folder Vitest starts the files in order of their last times, longest first; without one it goes by file size. The stored time holds the tests alone, not the import, so a file that computes at its top level is stored as taking next to nothing and starts late.

Here that order made the whole run 4% slower than the order by size: one of the heaviest files began after two thirds of the run and ended it. Where files compute at their top level, order them by import and tests together, from a custom sequencer with its own table, or let them lie in the order by size.

Source: read in Vitest 5.1's `BaseSequencer`; measured in this repo's suite pass, on a Windows builder held alone. Seen: 1 here.

### Leave Node's compile cache off for a suite of short-lived workers
<!-- rule: no-compile-cache-for-workers -->

`NODE_COMPILE_CACHE` looks made for a suite whose workers each compile the same modules. It gained nothing here, neither with a large package read from its sources nor with its one-file build, and the run that filled the cache was 41% slower. Cut what each worker loads instead (large-package-one-file).

Source: measured in this repo's suite pass, on a Windows builder held alone. Seen: 1 here.

### Use node first, then a simulated DOM, then a real browser, by what the test asserts
<!-- rule: cheapest-dom -->

The tests run in node, and `tests/setup/hookRenderer.ts` runs a hook there without a DOM. happy-dom and jsdom return empty boxes for layout, and have no canvas without an adapter. Layout, scrolling, focus order, canvas, WebGL and real navigation go to a real browser, here the headless app driven through Playwright. Never stub `getBoundingClientRect` to make a layout test pass.

Source: https://github.com/jsdom/jsdom#readme, https://vitest.dev/guide/browser/why. Seen: 0 here (seeded from research).

### Await a retrying assertion, and let lint catch the one that is not awaited
<!-- rule: await-retrying-assertions -->

In Vitest use `expect.poll` or `vi.waitFor`, and await it. In a Playwright script use `await expect(locator).toBeVisible()`, never `expect(await locator.isVisible())`, which does not wait, and never wait for `networkidle`. Turn on the linter's rule against floating promises for test files: an assertion nobody awaits passes.

Not met here yet: Biome's `noFloatingPromises` is not on, and `files.includes` in `biome.json` leaves `tests/` out, so no lint reads the files there.

Source: https://playwright.dev/docs/best-practices, https://playwright.dev/docs/api/class-page. Seen: 0 here (seeded from research).

### Run the affected tests while editing, and the whole suite once at the end
<!-- rule: affected-then-whole -->

Run the item's own test files during a step, or `vitest run --since-last-run` (5.1, experimental), which picks by what each test loaded last time, without git; `--changed origin/main` suits a branch. Both options miss a file no test has loaded yet, and files reached through a built artefact or a spawned process. Always say `vitest run`: watch mode is the default.

Source: https://vitest.dev/guide/cli. Seen: 0 here (seeded from research).

### Test map and WebGL code in three layers
<!-- rule: map-and-webgl-layers -->

Projection, geometry and state are plain functions tested in node, and that is the bulk. A few render tests draw into a tiny canvas and check coarse facts, such as "not black". Full-frame screenshots are few, with the clock and randomness frozen, local assets, a tolerance, and one named machine that makes and compares them. CesiumJS tests itself this way.

Here the first layer is the suite and the third is the stills script with its comparison ([DRIVING_CONVENTIONS.md](DRIVING_CONVENTIONS.md), "Take app stills with the tracked script"). The second is not met yet: no test draws a shader.

Source: https://github.com/CesiumGS/cesium/blob/main/Documentation/Contributors/TestingGuide/README.md. Seen: 0 here (seeded from research).

### Mock HTTP with MSW, and fail on any request no handler expects
<!-- rule: msw-unhandled-fails -->

MSW's default only warns and lets the request out to the network. Set `onUnhandledFrame: "error"` on MSW 3 (`onUnhandledRequest` before). Assert on what the app does with the answer, not that the request was made; a one-way call such as analytics is the exception.

Not met here yet: the tests replace `fetch` by hand, file by file, and a request that no test expects goes out to the network.

Source: https://mswjs.io/docs/best-practices/avoid-request-assertions. Seen: 0 here (seeded from research).

### Find elements by role, and take a label from the product's own text
<!-- rule: query-by-role -->

This is for the scripts and agents that drive the app, since the Vitest tests have no page. A role query survives a change of markup. Its `name` pins the wording, so use the role alone when it is unique, read the name from the product's own text, or use a test id where copy changes often.

Source: https://testing-library.com/docs/queries/about, https://playwright.dev/docs/locators. Seen: 0 here (seeded from research).
