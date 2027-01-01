---
paths:
  - "tests/motion/**"
  - "tests/setup/**"
  - "src/renderer/hooks/useAircraftInterpolation.ts"
  - "src/renderer/hooks/interpolation/**"
---

# Aircraft motion regression suite

`tests/motion/` drives the interpolation hook, the timeline store, the phase detector and the gear and surface (spoiler, reverser, wheel) controllers with synthetic VATSIM (15 s), vNAS (1 Hz), RealTraffic and ADS-B (2 s) flights and compares each frame with truth. Run it with `pnpm vitest run tests/motion` through the gate. For the report, `.tmp/motion/report.txt`, run `pnpm exec vitest run tests/motion` with the gate's `--env MOTION_REPORT=1`: only that form brings the file back from the builder.

A phase test's shown observations carry their `source`: only `vnas`, `realtraffic` and `adsb` ones are labelled by the runway stay (`isReportedOften`), and any other takes the VATSIM rule.

A motion fix lands with a red-first assertion there, turning its finding's `it.todo` into an `it`.

A motion test file loads the store graph and runs its scenarios at the file's top level (`await import(...)`, top-level `const res = await runScenario(...)`), never in a hook or a test body, since collection has no timeout and a hook or test does. `tests/setup/hookBudget.ts` (a `setupFiles` entry in `vitest.config.ts`, so every test file) fails a file whose suite hooks or test load too many project modules or package files for the first time, or whose suite hooks step the fake clock too often; the limits are in `tests/setup/budgetVerdict.ts`. They are counts, the same on every machine, so it fails under CI too. Modules evaluated again after `vi.resetModules()` do not count. It cannot see a hook that only computes, reads files, or passes its own time to the store.

A test file in which the interpolation loop logs a failed frame fails (`tests/setup/interpolationFrames.ts`, a `setupFiles` entry too), since the loop goes on and no test would see it. A hand-made terrain sample carries `latitude`, `longitude` and `paired`.

Vitest hides a passing test's console output when it detects an agent environment; pass `--reporter=default` to see it, or write to a file.
