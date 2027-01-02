# Testing conventions

What makes a test here worth running, in any language: the Vitest suite, the host's and the private crate's Rust tests, and the Python tests of the converter and the scenery checker. What belongs to Vitest and the browser is in [TS_CONVENTIONS.md](TS_CONVENTIONS.md); where the tests live is in [architecture.md](architecture.md), "Test locations"; how each suite is run is in [agents/orchestrator.md](agents/orchestrator.md), "Gates". Waiting, time and load are the `load-proof-tests` skill's.

The comment under each heading is the rule's name for the user-level `conventions-sync` skill, which carries these rules to the owner's other repos and back. A rule this repo does not follow yet says so.

No test is deleted, skipped or given fewer cases to save time, no timeout is raised and no assertion loosened, unless another named test is shown to fail on the same break.

## What a test checks

### Take an expected value from the requirement, never from what the code returns now
<!-- rule: expected-from-spec -->

The expected value comes from the issue, a recorded trace, a worked example or a hand calculation. A value copied from a run of the code pins whatever bug it has, and makes the later fix look like a regression: of tests agents generated for merged pull requests, 8 to 17% enforced a fault and 2.4 to 4.8% revealed one.

Writing the expected behaviour down first, and the test from that text alone, catches more than reading the code beside it. A test that pins old behaviour on purpose, before a refactor, says so in its name.

Source: https://arxiv.org/abs/2610.11835, https://arxiv.org/abs/2607.22883. Seen: 0 here (seeded from research).

### Freeze the failing test while the fix is made
<!-- rule: freeze-failing-test -->

Once the test is red for the reason the issue gives, the fix changes only the code. A test edited in the same breath as the fix can agree with its mistake. When the test itself turns out wrong, that is said, the test is corrected and shown red again, and then the fix goes on.

For a risky change a separate agent writes the test, never a weaker model than the one that writes the fix: weak tests lowered the share of solved tasks from 61.2% to 57.3%, strong ones raised it to 65.3%.

Source: https://arxiv.org/abs/2609.09133. Seen: 0 here (seeded from research).

### Strengthen the test that covers the behaviour before adding another
<!-- rule: strengthen-before-adding -->

Look for the test that already runs the changed behaviour, beside the unit or in `tests/`, and add the missing case or assertion there. A new test stays only when it fails on a break the others miss. Cases of one behaviour are rows of one `it.each` table; separate behaviours are separate tests, so that the red one names what broke.

Agents reach their scores by writing more tests, not stronger ones: one test of theirs caught 0.3 to 1.6 seeded faults on average, one written by a person 8.4. Every later run pays for each extra test.

Source: https://arxiv.org/abs/2611.21797. Seen: 0 here (seeded from research).

### Run the real collaborators in the smallest test that can hold them, and prefer a fake to a mock
<!-- rule: fake-before-mock -->

A test stays in one process with the real stores and services wherever they are fast and repeatable. What must be replaced (the host, RealTraffic, the filmed app) gets one small working fake that the tests share, such as `PretendRealTraffic` or `createFakeApp`, not a mock set up call by call in each test, which drifts from the real thing and passes on its own script.

Agents add mocks in 36% of their test commits against 26% for others, so a mock in a new test is the first thing to question. Risk that sits in wiring or configuration needs one larger test that runs the real parts, as `tests/devApi.vite.test.ts` does with a real Vite build.

Source: https://arxiv.org/abs/2602.00409, https://abseil.io/resources/swe-book/html/ch13.html. Seen: 0 here (seeded from research).

### Prove new tests by mutating the changed lines only
<!-- rule: mutate-the-diff -->

Where a mutation tool is at hand, run it on the diff, and treat each surviving mutant as a question: strengthen a test, or answer why the mutant changes nothing that matters. Never run it over the whole repo in a working session, and never make the score a target. No such tool is set up here, so the break is made by hand, seen red and undone by the inverse edit.

Google mutates only changed lines in review, and 70% of its high-priority bugs had a mutant that would have shown the gap.

Source: https://arxiv.org/abs/2102.11378, https://arxiv.org/abs/2103.07189. Seen: 0 here (seeded from research).

### Use coverage to find changed code no test runs, never as a target
<!-- rule: coverage-finds-gaps -->

Coverage shows what is not tested at all. It does not show that anything is checked: generated suites have reached 100% coverage with a mutation score of 4%. A threshold gets tests written to run lines.

Source: https://arxiv.org/abs/2506.02954, https://testing.googleblog.com/2020/08/code-coverage-best-practices.html. Seen: 0 here (seeded from research).

### Snapshot only what programs read, and never accept a snapshot in the run that checks it
<!-- rule: snapshots-for-machines -->

A snapshot fits a file format, generated code, protocol output or a serialized state, kept small enough to read. Text or a screen meant for people is never snapshotted whole. The frontend's tests use no snapshots.

Updating is its own step, for named tests, after reading the difference: an update flag on a red run turns the bug into the expected value.

Source: https://arxiv.org/abs/2610.29549, https://github.com/VerifyTests/Verify/blob/main/docs/ai-usage.md. Seen: 0 here (seeded from research).

### Keep everyday property runs small, and keep each shrunk failure as a plain test
<!-- rule: small-properties-keep-case -->

A new property runs tens of cases in the working loop and thousands in a separate long run: 76% of the faults that property tests found in one study fell within the first 20 inputs. A failure is shrunk and added as an ordinary test with its value written out, since a stored seed stops reproducing it once the generator changes.

The random runs that are here already, such as the `replayRelease` scenes, keep all their seeds: a long one is split over files, never cut.

Where no right answer is known (rendering, geometry, search, a simulation), check a relation between two runs instead: a moved scene, a reordered input, a doubled load. `replayRelease` does so: LIVE must leave what admitting every held sample leaves.

Source: https://doi.org/10.1145/3764068. Seen: 0 here (seeded from research).

## Speed

### Build expensive setup once as a read-only template, and give each test its own copy
<!-- rule: shared-template-own-copy -->

A folder of files, a git repository or a generated project is built once per run and copied, or opened read-only, by each test. Isolation stays, so the tests still run in parallel. Migrating a database once and copying it took one suite from 2,076 to 962 seconds.

State that tests only read needs no copy: it is built once and hands out values that nothing changes. In another project, two test classes that each played the same 80 game worlds took 25.6 s, and 11.7 once they shared them. Here the motion files fly each scenario once, at the top level, and their tests read the recorded frames.

State that a test changes is kept as bytes, and each test loads its own, as `signedListBytes` signs a scenery list once and hands out copies. One test holds the loaded state against the built one, since a saved state leaves out listeners and caches.

The template reaches as far as the state the tests start from, not only to the first expensive object: in another project, a suite that copied its git repository but cut a worktree from it in every test lost about 30% of its processor time once the template held the worktree too.

A template may hold absolute paths, which the copy rewrites and then checks for any it missed. A path inside something the copy cannot rewrite, such as a git commit, is made relative before it is committed.

Measure setup against test time first: a cheap setup is better rebuilt per test. Copying a prepared `.git` folder took 13 ms at the median where `git init` took 53, measured in another project.

Source: https://bksoftwaredevelopment.com/blog/fast-database-tests-migrate-a-template-once. Seen: 0 here (seeded from research).

### Run a test no further than the first moment that shows what it proves
<!-- rule: stop-at-first-proof -->

A test of a simulation or a long flow often runs on to a date that was handy when it was written. In another project a test ran 257 simulated days past the first day on which its light was on; looking on that first day took it from 40.6 to 1.7 s, with every assertion kept. Here the place to look is `tests/motion/`, where a scenario may fly on after the last frame its tests read.

Check that the earlier moment meets the same conditions, such as the phase and the delay the traffic is drawn with, and break the code to see the shorter test turn red. A test whose point is the long run keeps its length: a difference that only a later minute shows, or a state that lasts a few frames.

Source: measured in another project on a shared Windows build machine. Seen: 0 here (seeded from airport-life).

### Profile the tests' own stand-ins, not only the code under test
<!-- rule: profile-test-stand-ins -->

A stand-in written for clarity (a naive nearest point, a fake server, a brute-force oracle) may be called tens of thousands of times by the code it serves, and then it is the suite's cost, not the product. Profile one slow test by function before blaming the product. In another project's geometry suite a 20-line nearest-point helper took most of the time; computing per mesh what it had computed per call took about 40% off.

Check the faster stand-in against the old one on random inputs before swapping it, since the tests trust it.

Source: measured in another project's suite pass. Seen: 0 here (seeded from game-dev-tools).

### Split the file that ends the run before making the others cheaper
<!-- rule: split-what-ends-the-run -->

Where the runner hands whole files (classes, modules) to its workers, a run is never shorter than its longest file. Record when each file starts and ends: when the workers run dry while one file goes on, every other cure is invisible. Here loading a large package as one file took 23% off the summed time of all files and only 3% off the run, since one file went on alone for a third of it.

Splitting that file and the next longest, with every test kept, took 29% off the run. Split by whole groups of tests that share no state, move the set-up they share into a helper file, and compare the sorted test names before and after.

Look again after each split and after each large feature: the file that ended the run here did not exist when the pass began. Stop when the last files end close together and the sum of all files divided by the workers is near the length of the run; from there on only less work helps, or a better start order (fresh-longest-first-table).

Source: measured in this repo's suite pass, on a Windows builder held alone. Seen: 1 here.

### Compare alternating pairs, by process count and processor time, when the machine is shared
<!-- rule: cpu-time-on-shared-machines -->

Wall time on a machine that other runs use compares the load, not the change: in another project one unchanged test file took 72 s and 142 s within ten minutes. Alternate the old and the new version, and compare within each pair: the number of processes started, and the processor time of the run and its children, which the gate prints at the end of a routed run.

Here the whole suite of one worktree took three times as long as it had twenty minutes before, on the same builder with every slot taken. Its user processor time rose by 14% only, its system time more than threefold. So user time tells whether the suite itself grew, and it still moves with the load.

The process count did not move at all between equal runs there. Processor time did, from 56 to 118 s on a Mac builder, so a single before and a single after prove nothing there either, while the ratio within each of three pairs pointed the same way.

A wall time worth quoting needs the builder held alone ([agents/orchestrator.md](agents/orchestrator.md), "Gates"): two such runs of the whole suite differ by about 3%. Keep a switch that turns a cure off, as `TC3D_TEST_CESIUM=source` does, so that it can be timed again on today's tests, since a suite grows while the pass goes on.

A schedule (a start order, a split, a number of lanes) is compared on one recorded set of durations, never between two runs: on a shared machine the same tests of one suite held 8,600, 9,500 and 12,400 s of work in three runs, a wider spread than the gain of any schedule tried. Pack the recorded times under each schedule with a small script, and do it again with the times of a second and a third run, since the gain differs between them.

A wall time is quoted only beside the load it was taken under.

Source: measured in another project's suite pass, and in this repo's. Seen: 1 here (seeded from game-dev-tools).

### Choose tests by what the change reaches, and know what that misses
<!-- rule: know-what-selection-misses -->

A selection by build graph, imports or recorded coverage does not see a changed dependency version, a build setting, a data file or fixture a test reads, a folder a test lists, or a program a test starts. A change to one of those runs the whole suite. A test that failed last time always runs again. Here an item runs its own test files during a step and the whole suite once at the end.

A table kept by hand that says which tests a file reaches, such as the file lists in the architecture docs' Tasks tables, is checked against the code in both directions. In another repository a change of the text reader ran none of the tests that print through it, and for 18 of the 25 files of one folder the table sent a whole project whose tests cannot call them.

The calls show no constant, enum value, reflection or file read at run time: two of those 18 files turned out to be read that way and kept their rows.

The map from source to tests is also worth handing to an agent as a file: knowing which tests cover its change cut the existing tests it broke from 6.08% to 1.82%, in one small study.

Source: https://stripe.dev/blog/selective-test-execution-at-stripe-fast-ci-for-a-50m-line-ruby-monorepo, https://tuist.dev/blog/2026/12/17/test-selection, https://arxiv.org/abs/2603.17973. Seen: 0 here (seeded from research).

### Cap the workers of every layer together, since each defaults to the whole machine
<!-- rule: cap-workers-across-layers -->

The runner's processes, its threads and a property library's threads each default to about the number of cores, and they multiply. Set them so that their product fits the share of the machine the run has. No runner knows of the other sessions, so the gate queues whole suites and each suite stays inside its slot.

Not met here yet: Vitest starts one worker per core but one, whatever else runs on the builder, and several whole suites share one builder.

Of the flaky tests in one study of 52 projects, 46.5% failed more or less often depending on the processor time and memory they got. A test that only fails when starved can still show a real race, so it is reproduced before it is put down to load.

Source: https://arxiv.org/abs/2310.12132. Seen: 0 here (seeded from research).

### Start the real program, not a launcher in front of it
<!-- rule: real-program-not-launcher -->

On Windows a tool on PATH is often a small launcher that starts the real program and waits for it, so each call costs two processes. Git for Windows puts one in its `cmd` and `bin` folders; the real `git.exe` is in `ucrt64\bin`, `mingw64\bin` or `clangarm64\bin`. The tests here start Node by `process.execPath`, which is the real program.

Counting a full run's processes by parent showed it in another project: 51,163 of 167,774 processes were launchers, and with the real program's folder first on PATH the run started 124,788. Wall time did not move beyond the noise of a shared machine, so the gain is load, not seconds.

One test still goes through the launcher, as users do, and a launcher whose real program is not found fails the tests rather than falling back to it in silence: a first version looked in two folders, found nothing and stayed green.

Source: measured in another project's suite pass. Seen: 0 here (seeded from gate).

### Start the heaviest test groups first, from a table of times refreshed at every suite pass
<!-- rule: fresh-longest-first-table -->

Where the runner lets you order the groups it hands to its lanes (classes, files, modules), start the one with the most work first, so that no long one begins when the other lanes are running dry. That took one suite from 579 s to 521 and 531 on 64 lanes.

Not met here yet: Vitest starts the biggest files first, by their size on disk. Packing the recorded times of whole runs on a builder's workers, longest first, makes the run 21 to 24% shorter, which is modelled and not measured. Vitest's own stored times are no such table (stored-order-misses-top-level in [TS_CONVENTIONS.md](TS_CONVENTIONS.md)).

The table goes stale within a month. In that other suite 413 of some 1,830 groups were missing from it, and they held about half of the work. A group the table lacks starts first, which is right for one new class and wrong for hundreds, since the known heavy ones then wait behind them. Refreshing the table shortened the simulated run by 10 to 19% at 32 lanes and by 4 to 5% at 16, on the times of three runs.

So a script rebuilds the table from the runner's report, and each suite pass runs it, after the last split or merge of a group.

Source: measured in another project's suite pass. Seen: 0 here (seeded from yaat).

### Bring back the log, the report and a failure's evidence from a remote test run, never the build output
<!-- rule: no-build-output-back -->

A test run sent to another machine often copies every file it wrote back to the caller. Name what comes back: the log, the test report, and after a failure the dumps and pictures that explain it. The build folders stay where they are. In another project one suite's runs brought back 9.5 GB each and spent 70 of 1,110 s on it, for files nobody read. Here the gate is told that the Vitest suite brings nothing back but its log.

After a change of what comes back, check that a green run brings no build folder and that a red one still brings its evidence.

Source: measured in another project's suite pass. Seen: 0 here (seeded from yaat).

## Flakiness and hangs

### Group flaky failures by cause, and use a repeat to measure, never to pass
<!-- rule: flakes-by-cause -->

Flaky tests come in clusters: 75% of them shared their cause with others, 13.5 to a cluster on average. Compare the failures before fixing one, since the cause (a shared folder, a polluted setting, a service outside) usually clears several. A cheap check for pollution: note counts and a hash of the settings before each test, and fail the test that leaves them changed.

A run that passes on its second try stays recorded as a failure and gets its issue. Neither Vitest nor nextest retries here.

Source: https://arxiv.org/abs/2504.16777, https://doi.org/10.1145/3786583.3786891. Seen: 0 here (seeded from research).

### Set the runner's own hang guard, and check what it does by default
<!-- rule: hang-guard-per-run -->

Runners differ: some never end a hung test, others wait half an hour. Set a limit of minutes, far above the slowest test, that names the test and ends its whole process tree. It only ever means "hung", never "slow". Opt-in tests that run a real tool count as well when the limit is chosen.

Here the guards are `testTimeout` and `hookTimeout` in `vitest.config.ts` and `slow-timeout` in `src-tauri/.config/nextest.toml`. A Vitest file's top level has no limit of its own, so a hang there is ended by the gate.

Source: https://nexte.st/docs/features/slow-tests/, https://learn.microsoft.com/en-us/dotnet/core/testing/microsoft-testing-platform-crash-hang-dumps. Seen: 0 here (seeded from research).

### Pass in the clock and the seed, and test a stateful core in a seeded simulation
<!-- rule: seams-for-chance -->

Code that uses time, randomness, disk, network or scheduling takes them from outside, so a test waits for nothing and a failure replays from its seed. For a scheduler, a sync engine, a queue or a simulation, a seeded run of the whole core with injected faults finds orderings no hand-written test lists, as `tests/realTrafficRandom.test.ts` does for the RealTraffic poller. It does not cover the compiled program or its real drivers, which keep a few tests of their own.

Source: https://tigerbeetle.com/blog/2026-08-20-protocol-aware-dst/. Seen: 0 here (seeded from research).
