import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { basename, extname, join, resolve } from 'node:path'
import {
  attachPage,
  chooseBrowser,
  cleanup,
  errorText,
  forwardLines,
  isMainModule,
  launchBrowser,
  makeEvaluate,
  pollUntil,
  readHealth,
  runtimeState,
  scrub,
  sleep,
  startInOrder,
  whenSpawned,
  // @ts-expect-error Node runs this script directly and needs the explicit .ts extension
} from './browser.ts'
import type { Cdp } from './browser.ts'
// @ts-expect-error Node runs this script directly and needs the explicit .ts extension
import { buildStillsMetar, SETTINGS_SETTERS, validatePlan, VIEW_KEYS } from './plan.ts'
import type { CameraOverride, StillsWeatherMetar, ViewPlan, WeatherPlan } from './plan.ts'
// @ts-expect-error Node runs this script directly and needs the explicit .ts extension
import { parseServeTagPort } from './serveTag.ts'

const USAGE = [
  'usage: node scripts/dev/stills/compare.ts <plan.json> --builds <label>=<tree>[,<label>=<tree>...]',
  '         [--take <label>] [--only <view>,...] [--out <folder>]',
  '       node scripts/dev/stills/compare.ts --join <folder>',
].join('\n')

const SIZE: [number, number] = [1920, 1080]
const FIRST_PORT = 5190
const FOV_DEG = 60
const DEFAULT_OUT = join('.tmp', 'routed', 'release-stills')
const DEFAULT_WAIT_MS = 12000
const HEALTH_WAIT_MS = 60000

export interface Build {
  label: string
  tree: string
}

interface TakeOptions {
  mode: 'take'
  planPath: string
  builds: Build[]
  take?: string
  only?: string[]
  out?: string
}

interface JoinOptions {
  mode: 'join'
  dir: string
}

type WindState = Partial<WeatherPlan['wind']>

interface InsetPlan {
  camera: CameraOverride
  layout: { x: number; y: number; width: number; height: number }
}

/** One view of a compare plan: the still script's fields it shares, and this script's own. */
export interface CompareView {
  name: string
  airport: string
  hour: number
  camera: CameraOverride
  weather: WeatherPlan
  settings?: ViewPlan['settings']
  /** The shortest wait for tiles and weather before the picture. */
  waitMs?: number
  /** The line under the joined picture. */
  caption: string
  /** The first build the view is taken in; every build when it is left out. */
  since?: string
  /** Whether the view shows the airport's official scenery. */
  scenery?: boolean
  inset?: InsetPlan
  /** For the plan's reader; the script does not use it. */
  note?: string
}

export interface ComparePlan {
  /** The page's clock when it loads, as an ISO time. */
  date: string
  views: CompareView[]
}

interface PageCamera extends CameraOverride {
  fov: number
}

interface PageState {
  airport: string | null
  utc: string
  hour: number
  camera: PageCamera
  insetCamera: PageCamera | null
  clouds: number
  precipitation: boolean
  visibilitySM: number | null
  wind?: WindState
  /** How many viewports the page has, and the first one's view mode; null without the viewport store. */
  viewports: number | null
  viewMode: string | null
  settings: Record<string, Record<string, unknown>>
  cesium: string
  gpu: string
  browser: string
}

export interface PictureReport {
  view: string
  build: string
  /** The picture's path from the report's folder, or null when none was taken. */
  file: string | null
  settled: boolean
  /** What the page held when the picture was taken. */
  state: PageState | null
  /** Parts of the view this build does not have, drawn without. */
  missing: string[]
  /** What went wrong; any of these makes the run exit 1. */
  problems: string[]
  /** Uncaught errors of the page. */
  thrown: string[]
}

export interface CompareReport {
  plan: string
  date: string
  builds: string[]
  views: { name: string; caption: string }[]
  pictures: PictureReport[]
}

type Checked<T> = T | { errors: string[] }

interface RawArguments {
  positional: string[]
  values: Partial<Record<string, string>>
  errors: string[]
}

const VALUE_OPTIONS = ['--builds', '--take', '--only', '--out', '--join']

function readArguments(argv: readonly string[]): RawArguments {
  const raw: RawArguments = { positional: [], values: {}, errors: [] }
  for (let index = 0; index < argv.length; index++) {
    const arg = argv[index]
    if (!arg.startsWith('--')) {
      raw.positional.push(arg)
    } else if (!VALUE_OPTIONS.includes(arg)) {
      raw.errors.push(`unknown option: ${arg}`)
    } else if (argv[index + 1] === undefined || argv[index + 1].startsWith('--')) {
      raw.errors.push(`${arg}: missing value`)
    } else {
      raw.values[arg] = argv[++index]
    }
  }
  return raw
}

function parseBuilds(text: string | undefined, errors: string[]): Build[] {
  if (text === undefined) {
    errors.push('--builds: required')
    return []
  }
  const builds: Build[] = []
  for (const entry of text.split(',')) {
    const [label, ...rest] = entry.split('=')
    const tree = rest.join('=').trim()
    if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(label)) {
      errors.push(`--builds: label "${label}" must match [A-Za-z0-9][A-Za-z0-9._-]*`)
    } else if (tree === '') {
      errors.push(`--builds: "${label}" has no tree; write ${label}=<tree>`)
    } else if (builds.some((build) => build.label === label)) {
      errors.push(`--builds: label "${label}" is given twice`)
    } else {
      builds.push({ label, tree })
    }
  }
  return builds
}

function parseTake(raw: RawArguments): Checked<{ options: TakeOptions }> {
  const { positional, values } = raw
  const errors = [...raw.errors]
  if (positional.length !== 1) errors.push(USAGE)
  const builds = parseBuilds(values['--builds'], errors)
  const take = values['--take']
  if (take !== undefined && !builds.some((build) => build.label === take)) {
    const known = builds.map((build) => build.label).join(', ')
    errors.push(`--take: unknown build "${take}" (--builds has: ${known})`)
  }
  if (errors.length > 0) return { errors }
  const only = values['--only']?.split(',').map((name) => name.trim())
  return { options: { mode: 'take', planPath: positional[0], builds, take, only, out: values['--out'] } }
}

/** The command line: pictures to take from a plan and builds, or a folder of pictures to join. */
export function parseCompareCli(argv: readonly string[]): Checked<{ options: TakeOptions | JoinOptions }> {
  const raw = readArguments(argv)
  const dir = raw.values['--join']
  if (dir === undefined) return parseTake(raw)
  const alone = raw.positional.length === 0 && Object.keys(raw.values).length === 1
  const errors = alone ? raw.errors : [...raw.errors, `--join: takes only a folder\n${USAGE}`]
  return errors.length > 0 ? { errors } : { options: { mode: 'join', dir } }
}

type Fields = Record<string, unknown>

const SHARED_VIEW_KEYS = ['name', 'airport', 'hour', 'camera', 'weather', 'settings', 'waitMs']
const OWN_VIEW_KEYS = ['caption', 'since', 'scenery', 'inset', 'note']

function isFields(value: unknown): value is Fields {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function unknownKeys(value: Fields, allowed: readonly string[], base: string): string[] {
  const extra = Object.keys(value).filter((key) => !allowed.includes(key))
  return extra.map((key) => `${base}.${key}: unknown field`)
}

/** Errors of a held camera, found by the still script's own check. */
function cameraErrors(camera: unknown, path: string): string[] {
  if (!isFields(camera) || !('lat' in camera)) return [`${path}: must give lat, lon, heightM, heading and pitch`]
  const probe = { size: SIZE, views: [{ name: 'probe', airport: 'KSFO', hour: 0, camera }] }
  const result = validatePlan(probe)
  if (!('errors' in result)) return []
  return result.errors.map((line: string) => line.replace('views[0].camera', path))
}

function insetErrors(inset: unknown, path: string): string[] {
  if (inset === undefined) return []
  if (!isFields(inset)) return [`${path}: must be an object`]
  const errors = [...unknownKeys(inset, ['camera', 'layout'], path), ...cameraErrors(inset.camera, `${path}.camera`)]
  const sides = ['x', 'y', 'width', 'height']
  const layout = isFields(inset.layout) ? inset.layout : {}
  errors.push(...unknownKeys(layout, sides, `${path}.layout`))
  for (const side of sides) {
    const value = layout[side]
    if (typeof value !== 'number' || !(value >= 0 && value <= 1)) {
      errors.push(`${path}.layout.${side}: must be a number from 0 to 1`)
    }
  }
  return errors
}

function captionErrors(caption: unknown, path: string): string[] {
  if (caption === undefined) return [`${path}: required`]
  if (typeof caption !== 'string') return [`${path}: must be a string`]
  return caption.trim() === '' ? [`${path}: must not be empty`] : []
}

function sinceErrors(since: unknown, labels: readonly string[], path: string): string[] {
  if (since === undefined || labels.includes(since as string)) return []
  return [`${path}: names no build "${String(since)}" (builds: ${labels.join(', ')})`]
}

function ownViewErrors(view: Fields, labels: readonly string[], base: string): string[] {
  const refused = VIEW_KEYS.filter((key: string) => !SHARED_VIEW_KEYS.includes(key) && view[key] !== undefined)
  const errors = refused.map((key: string) => `${base}.${key}: unknown field`)
  errors.push(...captionErrors(view.caption, `${base}.caption`))
  errors.push(...sinceErrors(view.since, labels, `${base}.since`))
  errors.push(...insetErrors(view.inset, `${base}.inset`))
  if (!isFields(view.camera) || !('lat' in view.camera)) errors.push(...cameraErrors(view.camera, `${base}.camera`))
  if (view.weather === undefined) errors.push(`${base}.weather: required`)
  if (view.scenery !== undefined && typeof view.scenery !== 'boolean') errors.push(`${base}.scenery: must be a boolean`)
  if (view.note !== undefined && typeof view.note !== 'string') errors.push(`${base}.note: must be a string`)
  return errors
}

function withoutKeys(value: unknown, keys: readonly string[]): unknown {
  if (!isFields(value)) return value
  return Object.fromEntries(Object.entries(value).filter(([key]) => !keys.includes(key)))
}

function isIsoTime(value: unknown): boolean {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/.test(value) && Number.isFinite(Date.parse(value))
}

/**
 * A compare plan, or every error in it. The fields shared with the still script go through that
 * script's own validation; `since` must name one of `labels`.
 */
export function validateComparePlan(raw: unknown, labels: readonly string[]): Checked<{ plan: ComparePlan }> {
  if (!isFields(raw)) return { errors: ['plan: must be a JSON object'] }
  const views = Array.isArray(raw.views) ? raw.views : []
  const errors = isIsoTime(raw.date) ? [] : ['date: must be an ISO time such as 2026-06-21T20:00:00Z']
  if (raw.size !== undefined) errors.push('size: unknown field')
  views.forEach((view, index) => {
    if (isFields(view)) errors.push(...ownViewErrors(view, labels, `views[${index}]`))
  })
  const shared = {
    ...(withoutKeys(raw, ['date', 'size']) as Fields),
    size: SIZE,
    ...(Array.isArray(raw.views) ? { views: views.map((view) => withoutKeys(view, OWN_VIEW_KEYS)) } : {}),
  }
  const result = validatePlan(shared)
  if ('errors' in result) errors.push(...result.errors)
  return errors.length > 0 ? { errors } : { plan: raw as unknown as ComparePlan }
}

/** The views one build takes, in plan order: no view whose `since` is a later build. */
export function viewsFor(
  plan: ComparePlan,
  labels: readonly string[],
  label: string,
  only: readonly string[] | undefined,
): Checked<{ views: CompareView[] }> {
  const names = plan.views.map((view) => view.name)
  const unknown = (only ?? []).filter((name) => !names.includes(name))
  if (unknown.length > 0) {
    return { errors: unknown.map((name) => `--only: unknown view "${name}" (plan has: ${names.join(', ')})`) }
  }
  const has = (view: CompareView): boolean => view.since === undefined || labels.indexOf(view.since) <= labels.indexOf(label)
  return { views: plan.views.filter((view) => has(view) && (only === undefined || only.includes(view.name))) }
}

/** Steps of taking one build, given so that a test can stand in for the server and the browser. */
export interface BuildSteps<Session, Result> {
  serve: () => Promise<string>
  open: (origin: string) => Promise<Session>
  take: (session: Session) => Promise<Result>
  stop: () => void
}

function emptyPicture(view: string, build: string): PictureReport {
  return { view, build, file: null, settled: false, state: null, missing: [], problems: [], thrown: [] }
}

/** One build to take: its label and the views it has. */
interface Takeable {
  build: { label: string }
  views: readonly { name: string }[]
}

/**
 * Takes every build's pictures, one build after the other. A build that fails as a whole, as when
 * its server does not start, leaves one entry per view with the error, and the next build is taken.
 */
export async function takeRuns<Run extends Takeable, Session>(
  runs: readonly Run[],
  stepsFor: (run: Run) => BuildSteps<Session, PictureReport[]>,
): Promise<PictureReport[]> {
  const pictures: PictureReport[] = []
  for (const run of runs) {
    if (run.views.length === 0) continue
    console.log(`compare: ${run.build.label}: ${run.views.length} view(s)`)
    try {
      pictures.push(...(await takeBuild(stepsFor(run))))
    } catch (error) {
      const problem = scrub(errorText(error))
      for (const view of run.views) {
        const failed = { ...emptyPicture(view.name, run.build.label), problems: [problem] }
        printPicture(failed)
        pictures.push(failed)
      }
    }
  }
  return pictures
}

/** 1 when any picture has a problem or an uncaught error of the page. */
export function picturesExitCode(pictures: readonly PictureReport[]): number {
  return pictures.some((picture) => picture.problems.length > 0 || picture.thrown.length > 0) ? 1 : 0
}

/** Takes one build's pictures; its server and browser are stopped however that ends. */
export async function takeBuild<Session, Result>(steps: BuildSteps<Session, Result>): Promise<Result> {
  try {
    return await steps.take(await steps.open(await steps.serve()))
  } finally {
    steps.stop()
  }
}

/** The process as `runToExit` needs it. */
export interface ExitHost {
  once: (event: string, listener: () => void) => unknown
  exit: (code: number) => unknown
}

/** Runs `work` and leaves with its exit code, calling `stop` first on every way out, a signal included. */
export async function runToExit(work: () => Promise<number>, stop: () => void, host: ExitHost): Promise<void> {
  const leaveOn = (signal: string, code: number): void => {
    host.once(signal, () => {
      stop()
      host.exit(code)
    })
  }
  leaveOn('SIGINT', 130)
  leaveOn('SIGTERM', 143)
  let code = 1
  try {
    code = await work()
  } catch (error) {
    console.error(`compare: stopped: ${scrub(errorText(error))}`)
  } finally {
    stop()
  }
  host.exit(code)
}

function stopAll(): void {
  const pids = runtimeState.children.map((child: { pid?: number }) => child.pid)
  cleanup()
  for (const pid of pids) if (pid !== undefined) console.log(`compare: stopped pid ${pid}`)
}

/** The dev server's health reply, asked for until one comes: the server can print ready before it answers. */
async function waitForHealth(url: string): Promise<{ ionToken?: boolean }> {
  let health: { ionToken?: boolean } | null = null
  let last = ''
  await pollUntil(HEALTH_WAIT_MS, async () => {
    try {
      health = await readHealth(url)
    } catch (error) {
      last = `: ${errorText(error)}`
    }
    return health !== null
  })
  if (health === null) throw new Error(`the dev server did not answer /api/dev-health${last}`)
  return health
}

async function startTagServer(tree: string): Promise<string> {
  const vite = join(tree, 'node_modules', 'vite', 'dist', 'node', 'index.js')
  if (!existsSync(vite)) throw new Error(`Vite not found at ${vite}; run pnpm install in ${tree} first`)
  const script = join(import.meta.dirname, 'serveTag.ts')
  const child = spawn(process.execPath, [script, tree, String(FIRST_PORT)], {
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
    env: process.env,
  })
  runtimeState.children.push(child)
  let port: number | null = null
  // Vite repeats the page's console on its own output, one line in front of each message.
  const print = (line: string): void => {
    if (!line.includes('console.')) console.log(`[server] ${scrub(line)}`)
  }
  forwardLines(child.stdout, print, (line: string) => {
    port ??= parseServeTagPort(line)
  })
  forwardLines(child.stderr, print, () => {})
  await whenSpawned(child, 'the dev server')
  console.log(`compare: server pid ${child.pid}`)
  const ready = await pollUntil(180000, async () => port !== null || child.exitCode !== null)
  if (!ready || port === null) throw new Error('the dev server did not get ready')
  const origin = `http://localhost:${port}`
  const health = await waitForHealth(`${origin}/api/dev-health`)
  if (health.ionToken !== true) throw new Error('the dev server has no Cesium ion token loaded; refusing to run')
  return origin
}

/** Runs in every page document first: moves its clock so that the page loads at `iso`. */
function pageClock(iso: string): void {
  const RealDate = Date
  const offset = RealDate.parse(iso) - RealDate.now()
  globalThis.Date = class extends RealDate {
    constructor(...args: any[]) {
      if (args.length > 0) super(...(args as [any]))
      else super(RealDate.now() + offset)
    }
    static now(): number {
      return RealDate.now() + offset
    }
  } as DateConstructor
}

function pageWidgetReady(win: any): boolean {
  const provider = win?.__rel?.widget?.scene?.terrainProvider
  return Boolean(provider) && provider.constructor?.name !== 'EllipsoidTerrainProvider'
}

/** A module of the served app, the same instance the app itself runs. */
function pageModule(path: string): Promise<any> {
  return import(/* @vite-ignore */ path)
}

async function pageStore(path: string, name: string, missing: string[]): Promise<any> {
  try {
    return (await pageModule(`/stores/${path}.ts`))[name]
  } catch {
    missing.push(`store ${path}`)
    return null
  }
}

async function pageBoot(): Promise<void> {
  const settings = await pageStore('settingsStore', 'useSettingsStore', [])
  const start: any = {}
  for (const [group, value] of Object.entries(settings?.getState() ?? {})) {
    if (value !== null && typeof value === 'object') start[group] = value
  }
  const win = globalThis as any
  win.__compare = { settings: JSON.stringify(start), release: [], inset: null, frame: null }
}

function pageApplySettings(store: any, wanted: any, setters: any, missing: string[]): void {
  for (const group of Object.keys(wanted)) {
    const now = store.getState()
    const has = now[group] !== undefined && typeof now[setters[group]] === 'function'
    const patch: any = {}
    for (const key of Object.keys(wanted[group])) {
      if (has && key in now[group]) patch[key] = wanted[group][key]
      else missing.push(`setting ${group}.${key}`)
    }
    if (has) now[setters[group]](patch)
  }
}

function pageFogDensity(visibilitySM: number): number {
  if (visibilitySM >= 10) return 0
  if (visibilitySM <= 0.25) return 0.015
  return 0.015 * (1 - (Math.log10(visibilitySM) - Math.log10(0.25)) / (1 - Math.log10(0.25)))
}

/** The precipitation strength an older build takes from the visibility; 1 where the build has no such rule. */
async function pagePrecipFactor(visibilitySM: number): Promise<number> {
  const rules = await pageModule('/constants/index.ts')
  const low = rules.PRECIP_VIS_THRESHOLD_LOW
  if (low === undefined) return 1
  const share = Math.min(1, Math.max(0, (visibilitySM - low) / (rules.PRECIP_VIS_THRESHOLD_HIGH - low)))
  return rules.PRECIP_VIS_FACTOR_MAX - share * (rules.PRECIP_VIS_FACTOR_MAX - rules.PRECIP_VIS_FACTOR_MIN)
}

async function pageApplyWeather(store: any, plan: any, metar: any): Promise<void> {
  const cover: any = { FEW: 0.1875, SCT: 0.4375, BKN: 0.6875, OVC: 1, CLR: 0 }
  store.getState().stopAutoRefresh?.()
  store.setState({
    isDebugOverriding: true,
    useInterpolation: false,
    useNearestMetar: false,
    interpolatedWeather: null,
    nearbyMetars: [],
    fogDensity: pageFogDensity(plan.visibilitySM),
    wind: metar.wind,
    precipitation: {
      active: metar.precipitation.length > 0,
      types: metar.precipitation,
      visibilityFactor: await pagePrecipFactor(plan.visibilitySM),
      hasThunderstorm: false,
    },
    cloudLayers: plan.clouds.map((layer: any) => ({
      type: layer.type,
      coverage: cover[layer.type],
      altitude: layer.altitudeFt * 0.3048,
      convective: layer.convective,
    })),
    currentMetar: metar,
  })
  store.getState().triggerInstantUpdate?.()
}

async function pageHoldGround(plan: any, store: any, missing: string[]): Promise<void> {
  const ground = (globalThis as any).__tc3d?.wetGround
  if (!ground) {
    if (plan.precipitation) missing.push('wet ground')
    return
  }
  const { groundRainRate, steadyWetness } = await pageModule('/utils/groundWetness.ts')
  ground.hold(steadyWetness(groundRainRate(store.getState().precipitation)))
}

/** Sets a page's camera before every frame, whatever the app sets; returns what ends that. */
function pageHoldCamera(rel: any, camera: any, fovDeg: number): () => void {
  const { Cartesian3, Math: CesiumMath } = rel.Cesium
  const scene = rel.widget.scene
  return scene.preRender.addEventListener(() => {
    scene.camera.setView({
      destination: Cartesian3.fromDegrees(camera.lon, camera.lat, camera.heightM),
      orientation: {
        heading: CesiumMath.toRadians(camera.heading),
        pitch: CesiumMath.toRadians(camera.pitch),
        roll: 0,
      },
    })
    scene.camera.frustum.fov = CesiumMath.toRadians(fovDeg)
  })
}

function pageHideUi(doc: any): void {
  if (doc.getElementById('compare-hide-ui')) return
  const style = doc.createElement('style')
  style.id = 'compare-hide-ui'
  style.textContent = [
    'body *{visibility:hidden!important}',
    'canvas,iframe{visibility:visible!important}',
    '.main-content{top:0!important;left:0!important;right:0!important;bottom:0!important}',
    '.viewport-container.main{border:0!important;box-shadow:none!important}',
    '.viewport-container.inset{visibility:visible!important;border:3px solid #f2f2f2!important;' +
      'border-radius:0!important;box-shadow:none!important}',
    // The hidden header would leave an empty strip above the inset's picture.
    '.viewport-container.inset .viewport-content{top:0!important}',
  ].join('')
  doc.head.append(style)
}

async function pageAddInset(viewports: any, inset: any, fovDeg: number): Promise<void> {
  const win = globalThis as any
  const own = win.__compare
  const mainId = viewports.getState().viewports[0].id
  own.inset = viewports.getState().addViewport({ ...inset.layout, zIndex: 1 })
  viewports.getState().setActiveViewport(mainId)
  const end = performance.now() + 90000
  while (performance.now() < end) {
    const frame = win.document.querySelector(`iframe[src*="${own.inset}"]`)
    if (pageWidgetReady(frame?.contentWindow)) {
      own.frame = frame.contentWindow
      own.release.push(pageHoldCamera(own.frame.__rel, inset.camera, fovDeg))
      pageHideUi(own.frame.document)
      return
    }
    await new Promise((done) => setTimeout(done, 250))
  }
  throw new Error('the inset did not draw within 90 s')
}

/** Undoes the view before: its held cameras, its inset and its settings. */
function pageRelease(settings: any, viewports: any): void {
  const own = (globalThis as any).__compare
  for (const release of own.release.splice(0)) release()
  if (own.inset) viewports?.getState().removeViewport(own.inset)
  own.inset = null
  own.frame = null
  const stage = (globalThis as any).__tc3d?.weatherStage
  stage?.set({ camera: null })
  settings?.setState(JSON.parse(own.settings))
}

function pageAimMain(camera: any, fovDeg: number): void {
  const win = globalThis as any
  const stage = win.__tc3d?.weatherStage
  if (stage) stage.set({ camera })
  else win.__compare.release.push(pageHoldCamera(win.__rel, camera, fovDeg))
}

/** Leaves one viewport, active and in 3D: an airport change restores the saved ones. */
function pageOneViewport(viewports: any): void {
  if (!viewports) return
  const store = () => viewports.getState()
  for (const { id } of store().viewports.slice(1)) store().removeViewport(id)
  store().setActiveViewport(store().viewports[0].id)
  store().setViewMode('3d')
}

/** Sets a view's whole state in the page; returns the parts this build does not have. */
async function pageSetView(view: any, metar: any, setters: any, fovDeg: number): Promise<string[]> {
  const missing: string[] = []
  const settings = await pageStore('settingsStore', 'useSettingsStore', missing)
  const weather = await pageStore('weatherStore', 'useWeatherStore', missing)
  const airports = await pageStore('airportStore', 'useAirportStore', missing)
  const viewports = await pageStore('viewportStore', 'useViewportStore', missing)
  pageRelease(settings, viewports)
  if (airports && airports.getState().currentAirport?.icao !== view.airport) airports.getState().selectAirport(view.airport)
  pageOneViewport(viewports)
  if (settings) {
    const clock = { timeMode: 'fixed', fixedTimeHour: view.hour }
    pageApplySettings(settings, { ...view.settings, cesium: { ...view.settings?.cesium, ...clock } }, setters, missing)
  }
  viewports?.getState().resetToAppDefault?.()
  pageHideUi((globalThis as any).document)
  // The app moves its own camera for a while after an airport change or a reset.
  await new Promise((done) => setTimeout(done, 6000))
  pageOneViewport(viewports)
  pageAimMain(view.camera, fovDeg)
  if (weather) {
    await pageApplyWeather(weather, view.weather, metar)
    await pageHoldGround(view.weather, weather, missing)
  }
  if (view.inset && viewports) await pageAddInset(viewports, view.inset, fovDeg)
  return missing
}

function pageLoaded(item: any): boolean {
  if (!item) return true
  if (typeof item.tilesLoaded === 'boolean') return item.show === false || item.tilesLoaded
  if (typeof item.get !== 'function') return true
  for (let index = 0; index < item.length; index++) if (!pageLoaded(item.get(index))) return false
  return true
}

function pageHasTileset(scene: any): boolean {
  for (let index = 0; index < scene.primitives.length; index++) {
    if (scene.primitives.get(index)?.constructor?.name === 'Cesium3DTileset') return true
  }
  return false
}

/** Waits until every tile has been in place for 4 s, and at least `minMs`; false when 120 s pass first. */
async function pageSettle(minMs: number, buildings: boolean): Promise<boolean> {
  const win = globalThis as any
  const start = performance.now()
  let since = -1
  while (performance.now() - start < 120000) {
    const frame = win.__compare.frame
    const scenes = [win.__rel, ...(frame ? [frame.__rel] : [])].map((rel: any) => rel.widget.scene)
    const loaded = scenes.every((scene: any) => scene.globe.tilesLoaded && pageLoaded(scene.primitives))
    const complete = loaded && (!buildings || scenes.every((scene: any) => pageHasTileset(scene)))
    if (!complete || performance.now() - start < minMs) since = -1
    else if (since < 0) since = performance.now()
    else if (performance.now() - since > 4000) return true
    await new Promise((done) => setTimeout(done, 200))
  }
  return false
}

function pageCameraState(rel: any): any {
  const { camera } = rel.widget.scene
  const degrees = rel.Cesium.Math.toDegrees
  const at = camera.positionCartographic
  return {
    lat: Number(degrees(at.latitude).toFixed(6)),
    lon: Number(degrees(at.longitude).toFixed(6)),
    heightM: Number(at.height.toFixed(2)),
    heading: Number(degrees(camera.heading).toFixed(3)),
    pitch: Number(degrees(camera.pitch).toFixed(3)),
    fov: Number(degrees(camera.frustum.fov).toFixed(3)),
  }
}

async function pageViewportState(): Promise<{ viewports: number | null; viewMode: string | null }> {
  const state = (await pageStore('viewportStore', 'useViewportStore', []))?.getState()
  if (!state) return { viewports: null, viewMode: null }
  return { viewports: state.viewports.length, viewMode: state.viewports[0]?.cameraState.viewMode ?? null }
}

/** What the served app's mod list holds. */
async function pageDiscoverMods(): Promise<unknown> {
  const reply = await fetch('/api/mods/discover')
  if (!reply.ok) throw new Error(`/api/mods/discover answered HTTP ${reply.status}`)
  return reply.json()
}

/** What the page holds now, read back from its stores and its scene. */
async function pageReadBack(wanted: any): Promise<any> {
  const { __rel: rel, __compare: own } = globalThis as any
  const settings = (await pageStore('settingsStore', 'useSettingsStore', []))?.getState() ?? {}
  const weather = (await pageStore('weatherStore', 'useWeatherStore', []))?.getState()
  const airport = (await pageStore('airportStore', 'useAirportStore', []))?.getState().currentAirport
  const held: any = {}
  for (const group of Object.keys(wanted ?? {})) {
    held[group] = {}
    for (const key of Object.keys(wanted[group])) held[group][key] = settings[group]?.[key]
  }
  const gl = rel.widget.scene.context._gl
  const names = gl.getExtension('WEBGL_debug_renderer_info')
  return {
    airport: airport?.icao ?? null,
    utc: rel.Cesium.JulianDate.toIso8601(rel.widget.clock.currentTime, 0),
    hour: settings.cesium?.fixedTimeHour,
    camera: pageCameraState(rel),
    insetCamera: own.frame ? pageCameraState(own.frame.__rel) : null,
    clouds: weather?.cloudLayers.length,
    precipitation: weather?.precipitation.active,
    visibilitySM: weather?.currentMetar?.visib ?? null,
    wind: weather?.wind,
    ...(await pageViewportState()),
    settings: held,
    cesium: rel.Cesium.VERSION,
    gpu: gl.getParameter(names ? names.UNMASKED_RENDERER_WEBGL : gl.RENDERER),
  }
}

function pageTakeThrown(): string[] {
  return (globalThis as any).__stillsLog?.thrown.splice(0) ?? []
}

const PAGE_FUNCTIONS = [
  pageModule,
  pageWidgetReady,
  pageStore,
  pageBoot,
  pageApplySettings,
  pageFogDensity,
  pagePrecipFactor,
  pageApplyWeather,
  pageHoldGround,
  pageHoldCamera,
  pageHideUi,
  pageAddInset,
  pageRelease,
  pageAimMain,
  pageOneViewport,
  pageSetView,
  pageLoaded,
  pageHasTileset,
  pageSettle,
  pageCameraState,
  pageViewportState,
  pageDiscoverMods,
  pageReadBack,
  pageTakeThrown,
]

interface PageSession {
  browser: string
  /** Runs one of PAGE_FUNCTIONS in the page. */
  call: (fn: { name: string }, args: unknown[], timeoutMs: number) => Promise<unknown>
  screenshot: () => Promise<Buffer>
}

async function loadPage(send: Cdp['send'], url: string): Promise<void> {
  const evaluate = makeEvaluate(send)
  const probe = `(${pageWidgetReady.toString()})(globalThis)`
  await send('Page.navigate', { url })
  const drawn = (): Promise<boolean> => pollUntil(90000, async () => Boolean(await evaluate(probe)))
  if (await drawn()) return
  await send('Page.reload', {})
  if (!(await drawn())) throw new Error('the globe did not draw within 90 s, also after one reload')
}

async function openPage(plan: ComparePlan, origin: string): Promise<PageSession> {
  const launch = (path: string) => launchBrowser(path, SIZE)
  const { browser, launched } = await startInOrder(chooseBrowser(process.env), launch)
  console.log(`compare: browser pid ${launched.child.pid}, ${browser}`)
  const { page } = await attachPage(launched, SIZE)
  await page.send('Network.enable')
  // No live traffic and no live weather, so that both stay as the plan has them.
  await page.send('Network.setBlockedURLs', { urls: ['*data.vatsim.net*', '*aviationweather.gov*'] })
  const clock = `(${pageClock.toString()})(${JSON.stringify(plan.date)})`
  await page.send('Page.addScriptToEvaluateOnNewDocument', { source: clock })
  await loadPage(page.send, `${origin}/?airport=${plan.views[0].airport}`)
  const evaluate = makeEvaluate(page.send)
  const list = PAGE_FUNCTIONS.map((fn) => fn.toString()).join('\n')
  const names = PAGE_FUNCTIONS.map((fn) => fn.name).join(', ')
  await evaluate(`(() => {\n${list}\nglobalThis.__comparePage = { ${names} }\nreturn pageBoot()\n})()`)
  return {
    browser,
    call: (fn, args, timeoutMs) =>
      evaluate(`__comparePage.${fn.name}(...${JSON.stringify(args)})`, timeoutMs),
    screenshot: async () => {
      const shot = await page.send<{ data: string }>('Page.captureScreenshot', { format: 'png', fromSurface: true })
      return Buffer.from(shot.data, 'base64')
    },
  }
}

function sameCamera(state: PageCamera | null, plan: CameraOverride): boolean {
  if (!state) return false
  const turn = Math.abs(state.heading - plan.heading) % 360
  const gaps = [
    Math.abs(state.lat - plan.lat) * 1e5,
    Math.abs(state.lon - plan.lon) * 1e5,
    Math.abs(state.heightM - plan.heightM),
    Math.min(turn, 360 - turn) * 10,
    Math.abs(state.pitch - plan.pitch) * 10,
    Math.abs(state.fov - FOV_DEG) * 10,
  ]
  return gaps.every((gap) => gap <= 1)
}

/** One line per planned setting the page does not hold; a setting the build does not have is left out. */
export function settingProblems(
  wanted: CompareView['settings'],
  held: PageState['settings'],
  missing: readonly string[],
): string[] {
  if (missing.includes('store settingsStore')) return []
  const planned = Object.entries(wanted ?? {}).flatMap(([group, values]) =>
    Object.entries(values as Fields).map(([key, value]) => ({ name: `${group}.${key}`, value, now: held[group]?.[key] })),
  )
  return planned
    .filter(({ name, value, now }) => !missing.includes(`setting ${name}`) && JSON.stringify(now) !== JSON.stringify(value))
    .map(({ name, value, now }) => `setting ${name} is ${JSON.stringify(now)}, not ${JSON.stringify(value)}`)
}

/** One line per part of the planned wind the page's weather does not hold. */
export function windProblems(wanted: WeatherPlan['wind'], held: WindState | undefined, missing: readonly string[]): string[] {
  if (missing.includes('store weatherStore')) return []
  const parts = ['direction', 'speed', 'gustSpeed'] as const
  return parts
    .filter((part) => held?.[part] !== wanted[part])
    .map((part) => `the wind ${part} is ${held?.[part]}, not ${wanted[part]}`)
}

/**
 * Official scenery, as a view's missing part, unless the served mod list has an official scenery
 * entry whose path ends in the airport's code.
 */
export function missingScenery(airport: string, discovered: unknown): string[] {
  const entries: unknown[] = Array.isArray(discovered) ? discovered : []
  const code = airport.toLowerCase()
  const listed = entries.some(
    (entry) =>
      isFields(entry) &&
      entry.modType === 'scenery' &&
      entry.official === true &&
      typeof entry.path === 'string' &&
      entry.path.toLowerCase().endsWith(code),
  )
  return listed ? [] : [`official scenery (the served app lists none for ${airport})`]
}

function viewportsHeld(view: CompareView, state: PageState, missing: readonly string[]): boolean {
  if (missing.includes('store viewportStore')) return true
  return state.viewports === (view.inset ? 2 : 1) && state.viewMode === '3d'
}

/** What the page held that is not what the plan asks for. */
function stateProblems(view: CompareView, date: string, state: PageState, missing: readonly string[]): string[] {
  const { weather } = view
  const sky =
    state.clouds === weather.clouds.length &&
    state.precipitation === (weather.precipitation !== null) &&
    state.visibilitySM === weather.visibilitySM
  const checks: [part: string, held: boolean][] = [
    ['airport', state.airport === view.airport],
    ['hour', state.hour === view.hour],
    ['date', Math.abs(Date.parse(state.utc) - Date.parse(date)) < 86400000],
    ['camera', sameCamera(state.camera, view.camera)],
    ['inset camera', view.inset === undefined || sameCamera(state.insetCamera, view.inset.camera)],
    ['weather', sky],
  ]
  const problems = checks.filter(([, held]) => !held).map(([part]) => `the ${part} is not what the plan asks for`)
  if (!viewportsHeld(view, state, missing)) problems.push('the viewports are not what the plan asks for')
  problems.push(...settingProblems(view.settings, state.settings, missing))
  problems.push(...windProblems(weather.wind, state.wind, missing))
  return problems
}

interface BuildRun {
  build: Build
  plan: ComparePlan
  views: CompareView[]
  outDir: string
}

async function takeView(view: CompareView, run: BuildRun, session: PageSession): Promise<PictureReport> {
  const { label } = run.build
  const report = emptyPicture(view.name, label)
  try {
    const metar: StillsWeatherMetar = buildStillsMetar(view.weather)
    const missing = await session.call(pageSetView, [view, metar, SETTINGS_SETTERS, FOV_DEG], 180000)
    report.missing.push(...(missing as string[]))
    if (view.scenery) report.missing.push(...missingScenery(view.airport, await session.call(pageDiscoverMods, [], 30000)))
    const buildings = view.settings?.cesium?.show3DBuildings === true
    report.settled = (await session.call(pageSettle, [view.waitMs ?? DEFAULT_WAIT_MS, buildings], 200000)) as boolean
    if (!report.settled) report.problems.push('the view did not settle within 120 s')
    const state = (await session.call(pageReadBack, [view.settings ?? {}], 60000)) as PageState
    report.state = { ...state, browser: basename(session.browser) }
    report.problems.push(...stateProblems(view, run.plan.date, report.state, report.missing))
    const file = `${view.name}--${label}.png`
    writeFileSync(join(run.outDir, file), await session.screenshot())
    report.file = file
  } catch (error) {
    report.problems.push(scrub(errorText(error)))
  }
  // Read after a failed view too, so that its errors are not counted to the view after it.
  try {
    report.thrown = ((await session.call(pageTakeThrown, [], 30000)) as string[]).map(scrub)
  } catch (error) {
    report.problems.push(scrub(errorText(error)))
  }
  return report
}

function printPicture(picture: PictureReport): void {
  const without = picture.missing.length > 0 ? `; without: ${picture.missing.join(', ')}` : ''
  console.log(`compare: ${picture.view} in ${picture.build}: ${picture.file ? 'taken' : 'failed'}${without}`)
  const errors = [...picture.problems, ...picture.thrown.map((line) => `uncaught error: ${line}`)]
  for (const line of errors) console.error(`compare: ${picture.view} in ${picture.build}: ${line}`)
}

async function takeViews(run: BuildRun, session: PageSession): Promise<PictureReport[]> {
  const pictures: PictureReport[] = []
  for (const view of run.views) {
    const picture = await takeView(view, run, session)
    printPicture(picture)
    pictures.push(picture)
  }
  return pictures
}

const PART = { width: 960, height: 540 }
const BAR_HEIGHT = 36
const TEXT = { size: 22, left: 12, lineHeight: 30, padding: 10, averageCharacterWidth: 11.5 }

interface Box {
  left: number
  top: number
  width: number
  height: number
}

export interface JoinLayout {
  width: number
  height: number
  parts: { bar: Box; picture: Box }[]
  caption: Box
}

/** Where the parts of a joined picture go: `builds` side by side, a bar above each, the caption below. */
export function joinLayout(builds: number, lines: number): JoinLayout {
  const parts = Array.from({ length: builds }, (_, index) => {
    const left = index * PART.width
    return {
      bar: { left, top: 0, width: PART.width, height: BAR_HEIGHT },
      picture: { left, top: BAR_HEIGHT, ...PART },
    }
  })
  const width = builds * PART.width
  const top = BAR_HEIGHT + PART.height
  const caption = { left: 0, top, width, height: lines * TEXT.lineHeight + 2 * TEXT.padding }
  return { width, height: top + caption.height, parts, caption }
}

/** The caption on one line, or broken between words where the picture is too narrow for it. */
export function captionLines(caption: string, width: number): string[] {
  const room = Math.floor((width - 2 * TEXT.left) / TEXT.averageCharacterWidth)
  const lines = ['']
  for (const word of caption.trim().split(/\s+/)) {
    const last = lines[lines.length - 1]
    if (last === '') lines[lines.length - 1] = word
    else if (last.length + 1 + word.length <= room) lines[lines.length - 1] = `${last} ${word}`
    else lines.push(word)
  }
  return lines
}

function textPicture(lines: readonly string[], box: Box, firstBaseline: number): Buffer {
  const escaped = lines.map((line) => line.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'))
  const texts = escaped.map((line, index) => {
    const y = firstBaseline + index * TEXT.lineHeight
    return `<text x="${TEXT.left}" y="${y}" font-family="Segoe UI" font-size="${TEXT.size}" fill="white">${line}</text>`
  })
  return Buffer.from(`<svg width="${box.width}" height="${box.height}">${texts.join('')}</svg>`)
}

async function joinView(dir: string, view: CompareReport['views'][number], pictures: PictureReport[]): Promise<void> {
  // Loaded here: a run that only takes pictures works from a tree without it.
  const { default: sharp } = await import('sharp')
  const lines = captionLines(view.caption, pictures.length * PART.width)
  const layout = joinLayout(pictures.length, lines.length)
  const layers: { input: Buffer; left: number; top: number }[] = []
  for (const [index, { bar, picture }] of layout.parts.entries()) {
    const { build, file } = pictures[index]
    const part = await sharp(join(dir, file as string)).resize(picture.width, picture.height).png().toBuffer()
    layers.push({ input: part, left: picture.left, top: picture.top })
    layers.push({ input: textPicture([build], bar, 25), left: bar.left, top: bar.top })
  }
  const { caption } = layout
  layers.push({ input: textPicture(lines, caption, TEXT.padding + TEXT.size), left: caption.left, top: caption.top })
  const canvas = { width: layout.width, height: layout.height, channels: 3 as const, background: '#222222' }
  await sharp({ create: canvas }).composite(layers).png().toFile(join(dir, `${view.name}.png`))
}

async function joinPictures(dir: string, report: CompareReport): Promise<void> {
  for (const view of report.views) {
    const pictures = report.pictures.filter((picture) => picture.view === view.name && picture.file !== null)
    if (pictures.length === 0) {
      console.log(`compare: ${view.name}: no picture to join`)
      continue
    }
    await joinView(dir, view, pictures)
    console.log(`compare: ${view.name}.png joins ${pictures.map((picture) => picture.build).join(', ')}`)
  }
}

function writeReport(dir: string, report: CompareReport): void {
  writeFileSync(join(dir, 'report.json'), `${JSON.stringify(report, null, 2)}\n`)
}

/** A run's report and its folder, as a path from the folder being joined ('' for that folder itself). */
export interface FoundReport {
  folder: string
  report: CompareReport
}

/**
 * One report over several runs of the same plan and builds, its pictures in the order of the views
 * and the builds. A picture taken again replaces the one of an earlier entry.
 */
export function mergeReports(found: readonly FoundReport[]): CompareReport {
  if (found.length === 0) throw new Error('no report.json in the folder or in a folder directly inside it')
  const { plan, date, builds } = found[0].report
  const key = JSON.stringify([plan, date, builds])
  const views = new Map<string, CompareReport['views'][number]>()
  const pictures = new Map<string, PictureReport>()
  for (const { folder, report } of found) {
    if (JSON.stringify([report.plan, report.date, report.builds]) !== key) {
      throw new Error(`${join(folder, 'report.json').replace(/\\/g, '/')} is of another plan, date or list of builds`)
    }
    for (const view of report.views) views.set(view.name, view)
    for (const picture of report.pictures) {
      const file = picture.file !== null && folder !== '' ? `${folder}/${picture.file}` : picture.file
      pictures.set(`${picture.view} ${picture.build}`, { ...picture, file })
    }
  }
  const order = [...views.keys()]
  const rank = (picture: PictureReport): number => order.indexOf(picture.view) * builds.length + builds.indexOf(picture.build)
  const sorted = [...pictures.values()].sort((a, b) => rank(a) - rank(b))
  return { plan, date, builds, views: [...views.values()], pictures: sorted }
}

function findReports(dir: string): FoundReport[] {
  const inside = readdirSync(dir, { withFileTypes: true }).filter((entry) => entry.isDirectory())
  const folders = ['', ...inside.map((entry) => entry.name).sort()]
  return folders
    .filter((folder) => existsSync(join(dir, folder, 'report.json')))
    .map((folder) => ({
      folder,
      report: JSON.parse(readFileSync(join(dir, folder, 'report.json'), 'utf8')) as CompareReport,
    }))
}

async function joinFolder(options: JoinOptions): Promise<number> {
  const dir = resolve(options.dir)
  if (!existsSync(dir)) throw new Error(`no folder ${dir}`)
  const report = mergeReports(findReports(dir))
  await joinPictures(dir, report)
  writeReport(dir, report)
  console.log(`compare: wrote ${dir}`)
  return picturesExitCode(report.pictures)
}

function readPlan(path: string, labels: readonly string[]): ComparePlan {
  let raw: unknown
  try {
    raw = JSON.parse(readFileSync(path, 'utf8'))
  } catch (error) {
    throw new Error(`cannot read plan ${path}: ${errorText(error)}`)
  }
  const checked = validateComparePlan(raw, labels)
  if ('errors' in checked) throw new Error(checked.errors.join('\n'))
  return checked.plan
}

function planRuns(options: TakeOptions, plan: ComparePlan, outDir: string): BuildRun[] {
  const labels = options.builds.map((build) => build.label)
  const taken = options.builds.filter((build) => options.take === undefined || build.label === options.take)
  return taken.map(({ label, tree }) => {
    const selected = viewsFor(plan, labels, label, options.only)
    if ('errors' in selected) throw new Error(selected.errors.join('\n'))
    return { build: { label, tree: resolve(tree) }, plan, views: selected.views, outDir }
  })
}

/** The folder a run writes into: a --take run without --out has the build's own, so that --join finds each. */
export function outFolder(options: { take?: string; out?: string }): string {
  if (options.out !== undefined) return options.out
  return options.take === undefined ? DEFAULT_OUT : join(DEFAULT_OUT, options.take)
}

/**
 * The reports a run removes before it takes: its own folder's and, for a full run, each build's
 * folder's, which a --take run left and --join would let override the new one.
 */
export function staleReports(options: { builds: readonly { label: string }[]; take?: string }, outDir: string): string[] {
  const folders = options.take === undefined ? ['', ...options.builds.map((build) => build.label)] : ['']
  return folders.map((folder) => join(outDir, folder, 'report.json'))
}

async function takeAll(options: TakeOptions): Promise<number> {
  const planPath = resolve(options.planPath)
  const labels = options.builds.map((build) => build.label)
  const plan = readPlan(planPath, labels)
  const outDir = resolve(outFolder(options))
  const runs = planRuns(options, plan, outDir)
  mkdirSync(outDir, { recursive: true })
  for (const report of staleReports(options, outDir)) rmSync(report, { force: true })
  for (const run of runs) {
    for (const view of run.views) rmSync(join(outDir, `${view.name}--${run.build.label}.png`), { force: true })
  }
  const pictures = await takeRuns<BuildRun, PageSession>(runs, (run) => ({
    serve: () => startTagServer(run.build.tree),
    open: (origin) => openPage(plan, origin),
    take: (session) => takeViews(run, session),
    stop: stopAll,
  }))
  const views = plan.views.filter((view) => options.only === undefined || options.only.includes(view.name))
  const report: CompareReport = {
    plan: basename(planPath, extname(planPath)),
    date: plan.date,
    builds: labels,
    views: views.map(({ name, caption }) => ({ name, caption })),
    pictures,
  }
  writeReport(outDir, report)
  if (options.take === undefined) await joinPictures(outDir, report)
  console.log(`compare: wrote ${outDir} (${pictures.length} pictures, report.json)`)
  return picturesExitCode(pictures)
}

async function main(): Promise<number> {
  const cli = parseCompareCli(process.argv.slice(2))
  if ('errors' in cli) {
    for (const line of cli.errors) console.error(`compare: ${line}`)
    return 1
  }
  return cli.options.mode === 'join' ? joinFolder(cli.options) : takeAll(cli.options)
}

if (isMainModule(import.meta.url)) {
  void runToExit(main, stopAll, {
    once: (event, listener) => process.once(event, listener),
    exit: (code) => process.stdout.write('', () => process.exit(code)),
  })
}
