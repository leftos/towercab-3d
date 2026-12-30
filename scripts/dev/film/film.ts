import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { basename, dirname, extname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { cleanup, errorText, isMainModule, runtimeState, scrub } from '../stills/browser.ts'
import { buildStillsMetar } from '../stills/plan.ts'
import type { ViewPlan } from '../stills/plan.ts'
import { arriveAtView, drainLogSafe, settleView } from '../stills/session.ts'
import { runExitCode } from '../stills/shoot.ts'
import { attachedApp, complain, createInterrupt, ownApp, readBuild, warnModels, warnReplayLoss, withPutBack } from './filmApp.ts'
import type { FilmApp, Interrupt } from './filmApp.ts'
import { removeBuildFolder } from './filmBuild.ts'
import { pathPoseAt } from './filmPath.ts'
import { parseFilmCli, renderSizeProblem, selectTakes, validateFilmPlan } from './filmPlan.ts'
import type { FilmOptions, FilmPlan, TakePlan } from './filmPlan.ts'
import { removeClips, renderFrames } from './filmRender.ts'
import type { RenderStats } from './filmRender.ts'
import { readReplays } from './filmReplay.ts'
import type { ReplayFile } from './filmReplay.ts'
import type { FilmMark } from './filmTake.ts'

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')

/** Light that is not worked out within this time is taken as hung. */
const LIGHT_HUNG_MS = 60_000

/** Aircraft models that have not loaded within this time are taken as hung. */
const AIRCRAFT_HUNG_MS = 120_000

/** An aircraft model that failed is waited for this long when the app asks for it again. */
const AIRCRAFT_RETRY_MS = 10_000

/** The moments of a take --pictures holds, as shares of its time. */
const PICTURES = [
  ['start', 0],
  ['mid', 0.5],
  ['end', 1],
] as const

interface PageReport {
  slates: FilmMark[]
  start?: FilmMark | null
  end?: FilmMark | null
  cues?: (FilmMark & { at: number })[]
  /** The app's clock, as ISO times */
  clockStart?: string | null
  clockEnd?: string | null
  frames?: number
  longestGapMs?: number
  foreignFrames?: number
  released: boolean
}

interface TakeReport extends Partial<PageReport> {
  name: string
  seconds: number
  pictures?: string[]
  settled: boolean
  /** Of a take drawn frame by frame */
  render?: RenderStats
  errors: string[]
  warnings: string[]
  failed?: boolean
  error?: string
}

interface Prepared {
  options: FilmOptions
  plan: FilmPlan
  takes: TakePlan[]
  /** By the name of the take */
  replays: Map<string, ReplayFile>
  outDir: string
  planName: string
  /** The model files the run has warned about */
  warned: Set<string>
}

/** The stills view a take starts from: its state, with the camera at the path's start. */
function viewOf(take: TakePlan): ViewPlan {
  const { lat, lon, heightM } = take.path.from
  const { heading, pitch } = pathPoseAt(take.path, 0)
  const { seconds: _seconds, path: _path, clock: _clock, cues: _cues, rehearse: _rehearse, replay: _replay, ...view } = take
  return { ...view, camera: { lat, lon, heightM, heading, pitch } }
}

/** Gives the page one take's cues; one that is no JavaScript is named by its number. */
async function sendCues(take: TakePlan, app: FilmApp): Promise<void> {
  for (const [index, { at, run }] of (take.cues ?? []).entries()) {
    try {
      await app.session.evaluate(`window.__film.addCue(${at}, async () => {\n${run}\n})`)
    } catch (error) {
      throw new Error(`cue ${index + 1} (at ${at} s): ${errorText(error)}`)
    }
  }
}

/** Holds the take at a share of its time and settles it as a still, once more when the camera was moved. */
async function settleHeld(take: TakePlan, view: ViewPlan, share: number, app: FilmApp): Promise<boolean> {
  const { call } = app.session
  const expected = view.weather ? buildStillsMetar(view.weather) : null
  await app.film('hold', [take, share, view, expected])
  let settled = await settleView(view, expected, call)
  if (await app.film('holdProblem')) {
    await app.film('listen')
    settled = await settleView(view, expected, call)
    const problem = await app.film('holdProblem')
    if (problem) throw new Error(String(problem))
  }
  const wetness = (await call('checkWetness', [], 30000)) as { ok: boolean; problem?: string }
  if (!wetness.ok) throw new Error(wetness.problem ?? 'the ground wetness does not match the plan')
  const canvasProblem = await call('canvasProblem', [view], 30000)
  if (canvasProblem) throw new Error(String(canvasProblem))
  const stormProblem = await app.film('stormProblem', [view])
  if (stormProblem) throw new Error(String(stormProblem))
  await app.film('awaitAircraft', [AIRCRAFT_HUNG_MS, AIRCRAFT_RETRY_MS], 2 * AIRCRAFT_HUNG_MS + AIRCRAFT_RETRY_MS + 30_000)
  await app.film('relight', [LIGHT_HUNG_MS], LIGHT_HUNG_MS + 30_000)
  return settled
}

async function takePictures(take: TakePlan, view: ViewPlan, app: FilmApp, outDir: string): Promise<Partial<TakeReport>> {
  const pictures: string[] = []
  let settled = true
  for (const [moment, share] of PICTURES) {
    settled = (await settleHeld(take, view, share, app)) && settled
    const name = `${take.name}-${moment}.png`
    writeFileSync(join(outDir, name), Buffer.from(await app.session.screenshot(), 'base64'))
    pictures.push(name)
  }
  return { settled, pictures }
}

type RunReport = PageReport & { error: string | null }

/** Draws the held take frame by frame; the page's clock runs on in real time afterwards, also when a frame fails. */
async function renderTake(take: TakePlan, view: ViewPlan, app: FilmApp, fps: number, outDir: string): Promise<Partial<TakeReport>> {
  const expected = view.weather ? buildStillsMetar(view.weather) : null
  const { name, seconds } = take
  let report: RunReport | null = null
  let render: RenderStats
  try {
    await app.film('startRender', [view, expected, fps])
    render = await renderFrames(app, { name, seconds, fps, outDir })
  } finally {
    report = (await app.film('endRender')) as RunReport | null
  }
  if (!report) throw new Error('the take gave no report')
  const { error, ...marks } = report
  return { ...marks, frames: render.frames, render, ...(error ? { failed: true, error: scrub(error) } : {}) }
}

/** Runs the held take in real time, slate to slate. */
async function playTake(take: TakePlan, view: ViewPlan, app: FilmApp): Promise<Partial<TakeReport>> {
  const expected = view.weather ? buildStillsMetar(view.weather) : null
  const { error, ...report } = (await app.film('run', [view, expected], take.seconds * 1000 + 65000)) as RunReport
  return { ...report, ...(error ? { failed: true, error: scrub(error) } : {}) }
}

async function runTake(take: TakePlan, view: ViewPlan, app: FilmApp, { options, outDir }: Prepared): Promise<Partial<TakeReport>> {
  await sendCues(take, app)
  let settled = await settleHeld(take, view, 0, app)
  if (take.rehearse) {
    await app.film('rehearse', [], take.seconds * 1000 + 60000)
    settled = await settleHeld(take, view, 0, app)
  }
  console.log(`film: ${take.name} starts, ${take.seconds} s`)
  const { render } = options
  const report = render === undefined ? await playTake(take, view, app) : await renderTake(take, view, app, render, outDir)
  return { ...report, settled }
}

/** Warns about the models of a take that failed; the names of their files are no secrets, and scrub would cut long ones. */
async function readModelWarnings(take: TakePlan, app: FilmApp, warned: Set<string>): Promise<string[]> {
  try {
    const notes = (await app.film('takeNotes')) as { file: string; text: string }[]
    return warnModels(notes, warned, (line) => console.error(`film: ${take.name}: ${line}`))
  } catch (error) {
    return [`could not read which models failed: ${scrub(errorText(error))}`]
  }
}

/** Lets the page end what is left of a take; what still runs is said and returned. */
async function leaveTake(take: TakePlan, app: FilmApp): Promise<string[]> {
  try {
    const stuck = (await app.film('leave')) as string[]
    const lines = stuck.map((label) => `${label} was still running 10 s after the take`)
    for (const line of lines) complain(`${take.name}: ${line}`)
    return lines
  } catch (error) {
    return [`could not end the take in the page: ${errorText(error)}`]
  }
}

/** Brings the page to a take's place, state and traffic, and runs its prepare. */
async function goToTake(view: ViewPlan, replay: ReplayFile | undefined, app: FilmApp): Promise<void> {
  const expected = view.weather ? buildStillsMetar(view.weather) : null
  await app.session.call('setState', [view, expected], 60000)
  await arriveAtView(view, app.session.call)
  await app.film('arrive', [view, expected])
  if (replay) await app.film('loadReplay', [replay])
  if (view.prepare) await app.session.evaluate(`window.__film.prepare(async () => {\n${view.prepare}\n})`, 120000)
}

async function filmTake(take: TakePlan, app: FilmApp, prepared: Prepared): Promise<{ report: TakeReport; threw: boolean }> {
  const view = viewOf(take)
  let result: Partial<TakeReport>
  try {
    await goToTake(view, prepared.replays.get(take.name), app)
    result = prepared.options.pictures ? await takePictures(take, view, app, prepared.outDir) : await runTake(take, view, app, prepared)
  } catch (error) {
    result = { failed: true, error: scrub(errorText(error)) }
  }
  const modelWarnings = await readModelWarnings(take, app, prepared.warned)
  const stuck = await leaveTake(take, app)
  const log = await drainLogSafe(app.session.call)
  const report: TakeReport = {
    name: take.name,
    seconds: take.seconds,
    settled: false,
    ...result,
    errors: [...stuck, ...log.errors, ...log.thrown].map(scrub),
    warnings: [...modelWarnings, ...log.warnings.map(scrub)],
  }
  return { report, threw: log.threw || log.thrown.length > 0 }
}

function printTake(report: TakeReport): void {
  const status = report.failed ? 'failed' : report.settled ? 'done' : 'done, but did not settle'
  const { render } = report
  if (render) {
    const { medianFrameMs, medianDrawMs, medianPictureMs, longestFrameMs, waitedFrames } = render
    const times = `a frame takes ${medianFrameMs} ms (draw ${medianDrawMs}, picture ${medianPictureMs}), longest ${longestFrameMs} ms`
    console.log(`film: ${report.name} drew ${render.frames} frames (${render.seconds} s), ${times}, ${waitedFrames} waited for loading`)
  }
  const frames = report.frames === undefined ? '' : `, ${report.frames} frames, longest gap ${Math.round(report.longestGapMs ?? 0)} ms`
  console.log(`film: ${report.name} ${status}${frames} (${report.errors.length} errors, ${report.warnings.length} warnings)`)
  if (report.error) console.error(`film: ${report.name} failed: ${report.error}`)
}

async function filmTakes(app: FilmApp, prepared: Prepared, interrupt: Interrupt): Promise<number> {
  const { plan, planName, outDir, options } = prepared
  await app.begin()
  const before = await drainLogSafe(app.session.call)
  let anyThrew = before.threw || before.thrown.length > 0
  const run = {
    plan: planName,
    size: plan.size,
    browser: app.session.browser,
    build: await readBuild(app),
    pictures: options.pictures,
    pageErrors: before.thrown.map(scrub),
    takes: [] as TakeReport[],
  }
  console.log(`film: the page says ${JSON.stringify(run.build)}`)
  warnReplayLoss(app, prepared.takes, complain)
  for (const take of prepared.takes) {
    interrupt.check()
    const { report, threw } = await filmTake(take, app, prepared)
    run.takes.push(report)
    anyThrew = anyThrew || threw
    writeFileSync(join(outDir, 'takes.json'), `${JSON.stringify(run, null, 2)}\n`)
    printTake(report)
    interrupt.check()
    const lost = await app.lost()
    if (lost) throw new Error(report.error ? `${lost}: ${report.error}` : lost)
  }
  if (anyThrew) console.log('film: the page threw during the run')
  console.log(`film: wrote ${outDir} (${run.takes.length} takes, takes.json)`)
  return runExitCode(run.takes, anyThrew)
}

function printErrors(errors: string[]): null {
  for (const line of errors) console.error(`film: ${line}`)
  return null
}

function prepare(argv: string[]): Prepared | null {
  const cli = parseFilmCli(argv)
  if ('errors' in cli) return printErrors(cli.errors)
  const { options } = cli
  const planPath = resolve(process.cwd(), options.planPath)
  let raw: unknown
  try {
    raw = JSON.parse(readFileSync(planPath, 'utf8'))
  } catch (error) {
    return printErrors([`cannot read plan ${planPath}: ${errorText(error)}`])
  }
  const validated = validateFilmPlan(raw)
  if ('errors' in validated) return printErrors(validated.errors)
  const oddSize = renderSizeProblem(validated.plan.size, options.render)
  if (oddSize) return printErrors([oddSize])
  const selected = selectTakes(validated.plan, options.only)
  if ('errors' in selected) return printErrors(selected.errors)
  const read = readReplays(selected.takes, (path) => readFileSync(resolve(REPO_ROOT, path), 'utf8'))
  if ('errors' in read) return printErrors(read.errors)
  const planName = basename(planPath, extname(planPath))
  const outDir = options.out ? resolve(process.cwd(), options.out) : join(REPO_ROOT, '.tmp', 'routed', 'film', planName)
  return { options, plan: validated.plan, takes: selected.takes, replays: read.replays, outDir, planName, warned: new Set() }
}

/** Removes what this run writes anew: takes.json and the pictures or the clips it makes of the selected takes. */
function clearStaleOutputs({ outDir, takes, options }: Prepared): void {
  const pictures = (options.pictures ? takes : []).flatMap(({ name }) => PICTURES.map(([moment]) => `${name}-${moment}.png`))
  for (const name of [...pictures, 'takes.json']) {
    const path = join(outDir, name)
    if (existsSync(path)) rmSync(path)
  }
  if (options.render !== undefined) removeClips(outDir, takes.map(({ name }) => name))
}

/** Stops what this process started and removes what it built, which the stopped server no longer holds open. */
function endRun(): void {
  cleanup()
  removeBuildFolder()
}

async function execute(prepared: Prepared, interrupt: Interrupt): Promise<number> {
  const { plan, planName, takes, options } = prepared
  mkdirSync(prepared.outDir, { recursive: true })
  clearStaleOutputs(prepared)
  console.log(`film: plan ${planName}, ${plan.size[0]}x${plan.size[1]}, ${takes.length} take(s)`)
  const { port } = options
  const own = { isRender: options.render !== undefined, isDevServer: options.devServer === true }
  const app = await interrupt.race(port === undefined ? ownApp(plan.size, REPO_ROOT, own) : attachedApp(port, plan.size))
  const work = (): Promise<number> => interrupt.race(filmTakes(app, prepared, interrupt))
  const code = app.putBack ? await withPutBack(work, app.putBack, complain) : await work()
  await app.session.close()
  return code
}

async function entry(interrupt: Interrupt): Promise<void> {
  let code = 1
  try {
    const prepared = prepare(process.argv.slice(2))
    if (prepared) code = await execute(prepared, interrupt)
  } catch (error) {
    complain(`stopped: ${errorText(error)}`)
  } finally {
    endRun()
  }
  await new Promise<void>((done) => process.stdout.write('', () => done()))
  process.exit(interrupt.isTripped() ? 130 : code)
}

if (isMainModule(import.meta.url)) {
  runtimeState.label = 'film'
  const interrupt = createInterrupt()
  const stop = (): void => {
    if (interrupt.isTripped()) {
      endRun()
      process.exit(130)
    }
    console.error('film: stopping; a second Ctrl+C stops at once, without putting an attached app back')
    interrupt.trip()
  }
  process.on('SIGINT', stop)
  process.on('SIGTERM', stop)
  void entry(interrupt)
}
