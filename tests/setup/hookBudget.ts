/**
 * Fails a test file that puts load-sized work under a hook or a test. Three things are counted, over the suite hooks
 * preceding a test (a `beforeAll` of any enclosing suite, an `afterAll` of one just left) and over each test: project
 * modules evaluated for the first time, files Node reads from packages, and, for suite hooks only, steps of the fake
 * clock. The limits are in budgetVerdict.ts. The one-file build of Cesium counts as many files as its sources.
 *
 * Vitest wraps every hook in a wall-clock timeout (`hookTimeout`) and runs a file's top level with no timeout at
 * all, so seconds of work under a hook are a bound a passing run must beat on a busy machine, while the same work
 * at the file's top level never is. This check counts the work, never a time, so neither machine load nor the
 * processor's speed can turn it red or green.
 *
 * It reads Vitest's internal `__vitest_worker__` (5.1.2); the guard below names this file when that changes.
 */
import * as nodeModule from 'node:module'
import { afterAll, beforeAll, beforeEach, vi } from 'vitest'
import { judgeHookBudget, overLimit } from './budgetVerdict'
import { countPackageFiles, createLoadCounter, type ModuleMap, settledReset } from './moduleLoads'

interface VitestWorker {
  evaluatedModules: { idToModuleMap: ModuleMap }
}

const worker = (globalThis as unknown as { __vitest_worker__?: VitestWorker }).__vitest_worker__
if (!worker?.evaluatedModules?.idToModuleMap) {
  throw new Error(
    "hookBudget: Vitest's __vitest_worker__.evaluatedModules is missing (Vitest internals changed); update tests/setup/hookBudget.ts",
  )
}
if (!('registerHooks' in nodeModule)) {
  throw new Error('hookBudget: node:module has no registerHooks, which counts package files; use Node 22.15 or later, or 23.5 or later')
}
// A reset clears every module's exports, so the loads are counted first. `vi` can outlive a test file, so it keeps
// the unwrapped functions and wrappers never stack.
const utils = vi as typeof vi & {
  unwrappedResetModules?: typeof vi.resetModules
  unwrappedSetSystemTime?: typeof vi.setSystemTime
}
utils.unwrappedResetModules ??= vi.resetModules
utils.unwrappedSetSystemTime ??= vi.setSystemTime
const setSystemTime = utils.unwrappedSetSystemTime
const loadCounter = createLoadCounter(worker.evaluatedModules.idToModuleMap, new Set())
const packageFiles = countPackageFiles()
vi.resetModules = settledReset(loadCounter, utils.unwrappedResetModules)
let clockSteps = 0
vi.setSystemTime = function (this: typeof vi, time) {
  clockSteps++
  return setSystemTime.call(this, time)
}

const problems: string[] = []
let filesAtStart = 0

function startUnit(): void {
  loadCounter.start()
  filesAtStart = packageFiles()
  clockSteps = 0
}

function judgeUnit(what: string, steps: number): void {
  loadCounter.settle()
  const work = { modules: loadCounter.total(), packageFiles: packageFiles() - filesAtStart, clockSteps: steps }
  const problem = overLimit(what, work)
  if (problem) problems.push(problem)
}

// From a setup file: beforeAll/beforeEach run before the file's own, afterAll after them,
// and onTestFinished after the test's afterEach hooks.
beforeAll(startUnit)

beforeEach((context) => {
  // Everything since the previous test finished: the suite hooks a test file runs between two tests.
  judgeUnit(`suite hooks before "${context.task.name}"`, clockSteps)
  startUnit()
  context.onTestFinished(() => {
    // A test may draw as many frames as it likes; only its loads are judged.
    judgeUnit(`"${context.task.name}"`, 0)
    startUnit()
  })
})

afterAll(() => {
  judgeHookBudget(problems)
})
