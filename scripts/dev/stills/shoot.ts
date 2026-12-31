import { existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { basename, dirname, extname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { cleanup, errorText, isMainModule, scrub } from './browser.ts'
import { pageScript } from './page.ts'
import { buildStillsMetar, parseCli, selectViews, validatePlan } from './plan.ts'
import type { CliOptions, StillsPlan, ViewPlan } from './plan.ts'
import { arriveAtView, drainLogSafe, openBrowser, sayWebCache, settleView, startServer } from './session.ts'
import type { BrowserSession } from './session.ts'

export { buildStillsMetar, parseCli, selectViews, validatePlan, wetnessToHold } from './plan.ts'
export type { StillsPlan, ViewPlan, WeatherPlan } from './plan.ts'
export { parseReadyPort } from './session.ts'
export { withoutIonToken } from '../childEnv.ts'

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')

/** Files in the output folder a run replaces: the selected views' PNGs and report.json. */
export function staleOutputFiles(viewNames: readonly string[]): string[] {
  return [...viewNames.map((name) => `${name}.png`), 'report.json']
}

export function costRefusal(env: NodeJS.ProcessEnv): string | null {
  const builderVariable = ['GATE_BOX_JOB', 'GATE_BOX_EXE'].find((name) => env[name] !== undefined)
  if (builderVariable) {
    return `--cost refused: this is a gate builder run (${builderVariable} is set); measure frame times on this PC`
  }
  if (env.TC3D_ION_TOKEN !== undefined) {
    return '--cost refused: TC3D_ION_TOKEN is set, which marks a routed builder run; measure frame times on this PC'
  }
  return null
}

interface CostStat {
  median: number
  p95: number
}

interface ViewReport {
  name: string
  settled: boolean
  ms: number
  errors: string[]
  warnings: string[]
  cost?: CostStat | null
  failed?: boolean
  error?: string
}

interface RunReport {
  plan: string
  size: [number, number]
  browser: string
  pageErrors: string[]
  views: ViewReport[]
}

interface RunContext {
  call: BrowserSession['call']
  runPrepare: (text: string) => Promise<void>
  screenshot: () => Promise<string>
  outDir: string
  cost: boolean
}

interface Prepared {
  options: CliOptions
  plan: StillsPlan
  views: ViewPlan[]
  outDir: string
  planName: string
}

export interface CameraCheckResult {
  ok: boolean
  problem?: string
}

export interface CameraOutcome {
  retries: 0 | 1
  settles: 1 | 2
  failure: string | null
}

/** Retries and full settles a camera check calls for, and the failure when it is still wrong. */
export function cameraOutcome(first: CameraCheckResult, afterReset?: CameraCheckResult): CameraOutcome {
  if (first.ok) return { retries: 0, settles: 1, failure: null }
  if (afterReset === undefined) return { retries: 1, settles: 2, failure: null }
  if (afterReset.ok) return { retries: 1, settles: 2, failure: null }
  return {
    retries: 1,
    settles: 2,
    failure: afterReset.problem ?? 'the camera does not match the plan after setting it again',
  }
}

async function applyView(view: ViewPlan, ctx: RunContext): Promise<{ settled: boolean }> {
  const expected = view.weather ? buildStillsMetar(view.weather) : null
  const setup = (await ctx.call('setState', [view, expected], 60000)) as { ok?: boolean } | undefined
  if (setup && setup.ok === false) throw new Error('could not set the view state')
  await arriveAtView(view, ctx.call)
  if (view.prepare) await ctx.runPrepare(view.prepare)
  let settled = await settleView(view, expected, ctx.call)
  const checkCamera = async (): Promise<CameraCheckResult> =>
    (await ctx.call('checkCamera', [], 60000)) as CameraCheckResult
  const first = await checkCamera()
  if (cameraOutcome(first).retries > 0) {
    await ctx.call('applyCamera', [], 30000)
    settled = await settleView(view, expected, ctx.call)
    const second = await checkCamera()
    const outcome = cameraOutcome(first, second)
    if (outcome.failure) throw new Error(outcome.failure)
  }
  const wetness = (await ctx.call('checkWetness', [], 30000)) as { ok: boolean; problem?: string }
  if (!wetness.ok) throw new Error(wetness.problem ?? 'the ground wetness does not match the plan')
  const canvasProblem = (await ctx.call('canvasProblem', [view], 30000)) as string | null
  if (canvasProblem) throw new Error(canvasProblem)
  const png = await ctx.screenshot()
  writeFileSync(join(ctx.outDir, `${view.name}.png`), Buffer.from(png, 'base64'))
  return { settled }
}

async function runView(
  view: ViewPlan,
  ctx: RunContext,
): Promise<{ report: ViewReport; failed: boolean; threw: boolean }> {
  const started = Date.now()
  let settled = false
  let failure: string | null = null
  let cost: CostStat | null | undefined
  let ms = 0
  try {
    const result = await applyView(view, ctx)
    settled = result.settled
    ms = Date.now() - started
    if (ctx.cost) cost = (await ctx.call('measureCost', [], 240000)) as CostStat | null
  } catch (error) {
    failure = scrub(errorText(error))
    ms = Date.now() - started
  }
  const log = await drainLogSafe(ctx.call)
  const report: ViewReport = {
    name: view.name,
    settled,
    ms,
    errors: [...log.errors, ...log.thrown].map(scrub),
    warnings: log.warnings.map(scrub),
  }
  if (ctx.cost) report.cost = cost ?? null
  if (failure) {
    report.failed = true
    report.error = failure
  }
  return { report, failed: failure !== null, threw: log.threw || log.thrown.length > 0 }
}

function printErrors(lines: string[]): void {
  for (const line of lines) console.error(`stills: ${line}`)
}

function prepare(argv: string[]): Prepared | null {
  const cli = parseCli(argv)
  if ('errors' in cli) {
    printErrors(cli.errors)
    return null
  }
  const { options } = cli
  if (options.cost) {
    const refusal = costRefusal(process.env)
    if (refusal) {
      console.error(`stills: ${refusal}`)
      return null
    }
  }
  const planPath = resolve(process.cwd(), options.planPath)
  let raw: unknown
  try {
    raw = JSON.parse(readFileSync(planPath, 'utf8'))
  } catch (error) {
    console.error(`stills: cannot read plan ${planPath}: ${errorText(error)}`)
    return null
  }
  const validated = validatePlan(raw)
  if ('errors' in validated) {
    printErrors(validated.errors)
    return null
  }
  const selected = selectViews(validated.plan, options.only)
  if ('errors' in selected) {
    printErrors(selected.errors)
    return null
  }
  const planName = basename(planPath, extname(planPath))
  const outDir = options.out ? resolve(process.cwd(), options.out) : join(REPO_ROOT, '.tmp', 'routed', 'stills', planName)
  return { options, plan: validated.plan, views: selected.views, outDir, planName }
}

function printViewLine(report: ViewReport, cost: boolean): void {
  const status = report.failed ? 'failed' : report.settled ? 'settled' : 'not settled'
  let line = `stills: ${report.name} ${status} in ${report.ms} ms (${report.errors.length} errors, ${report.warnings.length} warnings)`
  if (cost) line += report.cost ? ` cost median ${report.cost.median} ms p95 ${report.cost.p95} ms` : ' cost unavailable'
  console.log(line)
  if (report.failed && report.error) console.error(`stills: ${report.name} failed: ${report.error}`)
}

export function runExitCode(
  reports: readonly Pick<ViewReport, 'settled' | 'failed'>[],
  anyThrew: boolean,
): number {
  if (anyThrew) return 1
  return reports.some((report) => report.failed === true || !report.settled) ? 1 : 0
}

function clearStaleOutputs(outDir: string, views: readonly ViewPlan[]): void {
  for (const file of staleOutputFiles(views.map((view) => view.name))) {
    const path = join(outDir, file)
    if (!existsSync(path) || !statSync(path).isFile()) continue
    rmSync(path, { force: true })
  }
}

async function execute(prepared: Prepared): Promise<number> {
  const { plan, views, outDir, planName, options } = prepared
  mkdirSync(outDir, { recursive: true })
  clearStaleOutputs(outDir, views)
  console.log(`stills: plan ${planName}, ${plan.size[0]}x${plan.size[1]}, ${views.length} view(s)`)
  const server = await startServer(REPO_ROOT, [])
  const session = await openBrowser(plan.size, server.origin, pageScript())
  const preLog = await drainLogSafe(session.call)
  let anyThrew = preLog.threw || preLog.thrown.length > 0
  const pageErrors = preLog.thrown.map(scrub)
  const ctx: RunContext = {
    call: session.call,
    runPrepare: session.runPrepare,
    screenshot: session.screenshot,
    outDir,
    cost: options.cost,
  }
  const reports: ViewReport[] = []
  for (const view of views) {
    const result = await runView(view, ctx)
    reports.push(result.report)
    anyThrew = anyThrew || result.threw
    printViewLine(result.report, options.cost)
  }
  if (anyThrew) console.log('stills: the page threw during the run')
  const report: RunReport = {
    plan: planName,
    size: plan.size,
    browser: session.browser,
    pageErrors,
    views: reports,
  }
  writeFileSync(join(outDir, 'report.json'), `${JSON.stringify(report, null, 2)}\n`)
  console.log(`stills: wrote ${outDir} (${reports.length} views, report.json)`)
  await sayWebCache(server.origin)
  await session.close()
  return runExitCode(reports, anyThrew)
}

async function entry(): Promise<void> {
  let code = 0
  try {
    const prepared = prepare(process.argv.slice(2))
    code = prepared ? await execute(prepared) : 1
  } catch (error) {
    console.error(`stills: stopped: ${scrub(errorText(error))}`)
    code = 1
  } finally {
    cleanup()
  }
  await new Promise<void>((resolve) => process.stdout.write('', () => resolve()))
  process.exit(code)
}

if (isMainModule(import.meta.url)) {
  process.once('SIGINT', () => {
    cleanup()
    process.exit(130)
  })
  process.once('SIGTERM', () => {
    cleanup()
    process.exit(143)
  })
  void entry()
}