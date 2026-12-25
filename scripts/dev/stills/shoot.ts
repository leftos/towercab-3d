import { spawn, spawnSync } from 'node:child_process'
import type { ChildProcess } from 'node:child_process'
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { basename, dirname, extname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')

const SETTINGS_SETTERS: Record<string, string> = {
  cesium: 'updateCesiumSettings',
  graphics: 'updateGraphicsSettings',
  camera: 'updateCameraSettings',
  weather: 'updateWeatherSettings',
  memory: 'updateMemorySettings',
  aircraft: 'updateAircraftSettings',
  ui: 'updateUISettings',
  fsltl: 'updateFSLTLSettings',
  realtraffic: 'updateRealTrafficSettings',
  advanced: 'updateAdvancedSettings',
  vnas: 'updateVnasSettings',
}

const APP_FLAGS = [
  '--enable-gpu-rasterization',
  '--enable-zero-copy',
  '--ignore-gpu-blocklist',
  '--enable-webgl2-compute-context',
  '--force_high_performance_gpu',
  '--disable-renderer-backgrounding',
  '--disable-backgrounding-occluded-windows',
  '--use-angle=d3d11',
]

const EDGE_PATHS = [
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
]

const VIEW_KEYS = [
  'name',
  'airport',
  'camera',
  'hour',
  'weather',
  'testAircraft',
  'settings',
  'prepare',
  'waitMs',
  'hideUi',
]

interface CameraOverride {
  lat: number
  lon: number
  heightM: number
  heading: number
  pitch: number
}

interface CameraTower {
  heading: number
  pitch: number
  fov: number
}

type CameraPlan = CameraOverride | CameraTower

interface CloudPlan {
  type: string
  altitudeFt: number
  convective: 'CB' | 'TCU' | null
}

interface PrecipPlan {
  type: 'rain' | 'snow'
  intensity: 'light' | 'moderate' | 'heavy'
}

interface WindPlan {
  direction: number
  speed: number
  gustSpeed: number | null
}

interface WeatherPlan {
  precipitation: PrecipPlan | null
  clouds: CloudPlan[]
  wind: WindPlan
  visibilitySM: number
}

interface AircraftPlan {
  lat: number
  lon: number
  heightM: number
  heading: number
}

type SettingsPlan = Record<string, Record<string, unknown>>

interface ViewPlan {
  name: string
  airport: string
  hour: number
  camera?: CameraPlan
  weather?: WeatherPlan
  testAircraft?: AircraftPlan | null
  settings?: SettingsPlan
  prepare?: string
  waitMs?: number
  hideUi?: boolean
}

interface StillsPlan {
  size: [number, number]
  views: ViewPlan[]
}

interface CliOptions {
  planPath: string
  only?: string[]
  out?: string
  cost: boolean
}

interface Range {
  min?: number
  max?: number
  integer?: boolean
  exclusiveMin?: boolean
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function fieldPath(base: string, key: string): string {
  return base ? `${base}.${key}` : key
}

function hasOptional(obj: Record<string, unknown>, key: string): boolean {
  return key in obj && obj[key] !== undefined
}

function checkUnknownKeys(value: Record<string, unknown>, allowed: readonly string[], base: string, errors: string[]): void {
  const known = new Set(allowed)
  for (const key of Object.keys(value)) {
    if (!known.has(key)) errors.push(`${fieldPath(base, key)}: unknown field`)
  }
}

function requiredField(obj: Record<string, unknown>, key: string, base: string, errors: string[]): unknown {
  const path = fieldPath(base, key)
  if (!(key in obj) || obj[key] === undefined) {
    errors.push(`${path}: required`)
    return undefined
  }
  return obj[key]
}

function requiredString(obj: Record<string, unknown>, key: string, base: string, errors: string[]): string | undefined {
  const path = fieldPath(base, key)
  const value = requiredField(obj, key, base, errors)
  if (value === undefined) return undefined
  if (typeof value !== 'string') {
    errors.push(`${path}: must be a string`)
    return undefined
  }
  return value
}

function checkNumber(value: unknown, path: string, errors: string[], range: Range = {}): number | undefined {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    errors.push(`${path}: must be a number`)
    return undefined
  }
  if (range.integer && !Number.isInteger(value)) {
    errors.push(`${path}: must be a whole number`)
    return undefined
  }
  const min = range.min
  if (min !== undefined && (range.exclusiveMin ? value <= min : value < min)) {
    errors.push(`${path}: must be ${range.exclusiveMin ? 'greater than' : 'at least'} ${min}`)
    return undefined
  }
  if (range.max !== undefined && value > range.max) {
    errors.push(`${path}: must be at most ${range.max}`)
    return undefined
  }
  return value
}

function readNumber(
  obj: Record<string, unknown>,
  key: string,
  base: string,
  errors: string[],
  range: Range = {},
): number | undefined {
  const path = fieldPath(base, key)
  if (!(key in obj) || obj[key] === undefined) {
    errors.push(`${path}: required`)
    return undefined
  }
  return checkNumber(obj[key], path, errors, range)
}

function numField(obj: Record<string, unknown>, key: string, base: string, errors: string[], range: Range = {}): number {
  return readNumber(obj, key, base, errors, range) as number
}

function optionalString(obj: Record<string, unknown>, key: string, base: string, errors: string[]): string | undefined {
  const value = obj[key]
  if (typeof value !== 'string') {
    errors.push(`${fieldPath(base, key)}: must be a string`)
    return undefined
  }
  return value
}

function optionalBoolean(obj: Record<string, unknown>, key: string, base: string, errors: string[]): boolean | undefined {
  const value = obj[key]
  if (typeof value !== 'boolean') {
    errors.push(`${fieldPath(base, key)}: must be a boolean`)
    return undefined
  }
  return value
}

function validateSize(raw: Record<string, unknown>, errors: string[]): [number, number] | undefined {
  if (!('size' in raw) || raw.size === undefined) {
    errors.push('size: required')
    return undefined
  }
  const value = raw.size
  if (!Array.isArray(value) || value.length !== 2) {
    errors.push('size: must be [width, height]')
    return undefined
  }
  const width = value[0]
  const height = value[1]
  if (!Number.isInteger(width) || !Number.isInteger(height) || (width as number) <= 0 || (height as number) <= 0) {
    errors.push('size: must be [width, height] of positive integers')
    return undefined
  }
  return [width as number, height as number]
}

function validateCamera(raw: unknown, base: string, errors: string[]): CameraPlan | undefined {
  if (!isPlainObject(raw)) {
    errors.push(`${base}: must be an object`)
    return undefined
  }
  const before = errors.length
  const override = ['lat', 'lon', 'heightM'].some((key) => key in raw)
  const allowed = override ? ['lat', 'lon', 'heightM', 'heading', 'pitch'] : ['heading', 'pitch', 'fov']
  checkUnknownKeys(raw, allowed, base, errors)
  if (override) {
    const camera: CameraOverride = {
      lat: numField(raw, 'lat', base, errors, { min: -90, max: 90 }),
      lon: numField(raw, 'lon', base, errors, { min: -180, max: 180 }),
      heightM: numField(raw, 'heightM', base, errors),
      heading: numField(raw, 'heading', base, errors, { min: 0, max: 360 }),
      pitch: numField(raw, 'pitch', base, errors, { min: -90, max: 90 }),
    }
    return errors.length > before ? undefined : camera
  }
  const camera: CameraTower = {
    heading: numField(raw, 'heading', base, errors, { min: 0, max: 360 }),
    pitch: numField(raw, 'pitch', base, errors, { min: -90, max: 90 }),
    fov: numField(raw, 'fov', base, errors, { min: 3, max: 120 }),
  }
  return errors.length > before ? undefined : camera
}

function validatePrecip(raw: unknown, base: string, errors: string[]): PrecipPlan | null | undefined {
  if (raw === null) return null
  if (!isPlainObject(raw)) {
    errors.push(`${base}: must be null or an object`)
    return undefined
  }
  const before = errors.length
  checkUnknownKeys(raw, ['type', 'intensity'], base, errors)
  const type = requiredString(raw, 'type', base, errors)
  if (type !== undefined && !['rain', 'snow'].includes(type)) {
    errors.push(`${fieldPath(base, 'type')}: must be rain or snow`)
  }
  const intensity = requiredString(raw, 'intensity', base, errors)
  if (intensity !== undefined && !['light', 'moderate', 'heavy'].includes(intensity)) {
    errors.push(`${fieldPath(base, 'intensity')}: must be light, moderate or heavy`)
  }
  if (errors.length > before) return undefined
  return { type: type as PrecipPlan['type'], intensity: intensity as PrecipPlan['intensity'] }
}

function validateCloudLayer(raw: unknown, base: string, errors: string[]): CloudPlan | undefined {
  if (!isPlainObject(raw)) {
    errors.push(`${base}: must be an object`)
    return undefined
  }
  const before = errors.length
  checkUnknownKeys(raw, ['type', 'altitudeFt', 'convective'], base, errors)
  const type = requiredString(raw, 'type', base, errors)
  if (type !== undefined && !['FEW', 'SCT', 'BKN', 'OVC', 'CLR'].includes(type)) {
    errors.push(`${fieldPath(base, 'type')}: must be FEW, SCT, BKN, OVC or CLR`)
  }
  const altitudeFt = numField(raw, 'altitudeFt', base, errors, { min: 0, exclusiveMin: true })
  const convectiveRaw = requiredField(raw, 'convective', base, errors)
  if (convectiveRaw !== undefined && convectiveRaw !== null && convectiveRaw !== 'CB' && convectiveRaw !== 'TCU') {
    errors.push(`${fieldPath(base, 'convective')}: must be null, CB or TCU`)
  }
  if (errors.length > before) return undefined
  return { type: type as string, altitudeFt, convective: convectiveRaw as CloudPlan['convective'] }
}

function validateClouds(raw: unknown, base: string, errors: string[]): CloudPlan[] | undefined {
  if (!Array.isArray(raw)) {
    errors.push(`${base}: must be an array`)
    return undefined
  }
  return raw.map((item, index) => validateCloudLayer(item, `${base}[${index}]`, errors)) as CloudPlan[]
}

function validateWind(raw: unknown, base: string, errors: string[]): WindPlan | undefined {
  if (!isPlainObject(raw)) {
    errors.push(`${base}: must be an object`)
    return undefined
  }
  const before = errors.length
  checkUnknownKeys(raw, ['direction', 'speed', 'gustSpeed'], base, errors)
  const direction = numField(raw, 'direction', base, errors, { min: 0, max: 360 })
  const speed = numField(raw, 'speed', base, errors, { min: 0 })
  const gustRaw = requiredField(raw, 'gustSpeed', base, errors)
  let gustSpeed: number | null = null
  if (gustRaw !== undefined && gustRaw !== null) {
    gustSpeed = checkNumber(gustRaw, fieldPath(base, 'gustSpeed'), errors, { min: 0 }) as number
  }
  if (errors.length > before) return undefined
  return { direction, speed, gustSpeed }
}

function validateWeather(raw: unknown, base: string, errors: string[]): WeatherPlan | undefined {
  if (!isPlainObject(raw)) {
    errors.push(`${base}: must be an object`)
    return undefined
  }
  const before = errors.length
  checkUnknownKeys(raw, ['precipitation', 'clouds', 'wind', 'visibilitySM'], base, errors)
  const precipRaw = requiredField(raw, 'precipitation', base, errors)
  const precipitation =
    precipRaw === undefined ? undefined : validatePrecip(precipRaw, fieldPath(base, 'precipitation'), errors)
  const cloudsRaw = requiredField(raw, 'clouds', base, errors)
  const clouds = cloudsRaw === undefined ? undefined : validateClouds(cloudsRaw, fieldPath(base, 'clouds'), errors)
  const windRaw = requiredField(raw, 'wind', base, errors)
  const wind = windRaw === undefined ? undefined : validateWind(windRaw, fieldPath(base, 'wind'), errors)
  const visibilitySM = numField(raw, 'visibilitySM', base, errors, { min: 0, exclusiveMin: true })
  if (errors.length > before) return undefined
  return {
    precipitation: precipitation as PrecipPlan | null,
    clouds: clouds as CloudPlan[],
    wind: wind as WindPlan,
    visibilitySM,
  }
}

function validateTestAircraft(raw: unknown, base: string, errors: string[]): AircraftPlan | null | undefined {
  if (raw === null) return null
  if (!isPlainObject(raw)) {
    errors.push(`${base}: must be null or an object`)
    return undefined
  }
  const before = errors.length
  checkUnknownKeys(raw, ['lat', 'lon', 'heightM', 'heading'], base, errors)
  const aircraft: AircraftPlan = {
    lat: numField(raw, 'lat', base, errors, { min: -90, max: 90 }),
    lon: numField(raw, 'lon', base, errors, { min: -180, max: 180 }),
    heightM: numField(raw, 'heightM', base, errors),
    heading: numField(raw, 'heading', base, errors, { min: 0, max: 360 }),
  }
  return errors.length > before ? undefined : aircraft
}

function validateSettings(raw: unknown, base: string, errors: string[]): SettingsPlan | undefined {
  if (!isPlainObject(raw)) {
    errors.push(`${base}: must be an object`)
    return undefined
  }
  const before = errors.length
  const plan: SettingsPlan = {}
  for (const [group, value] of Object.entries(raw)) {
    const path = fieldPath(base, group)
    if (!Object.hasOwn(SETTINGS_SETTERS, group)) {
      errors.push(`${path}: unknown settings group`)
      continue
    }
    if (!isPlainObject(value)) {
      errors.push(`${path}: must be an object`)
      continue
    }
    plan[group] = value
  }
  return errors.length > before ? undefined : plan
}

function validateRequiredViewFields(
  raw: Record<string, unknown>,
  base: string,
  seen: Set<string>,
  errors: string[],
): { name: string; airport: string; hour: number } {
  let name = requiredString(raw, 'name', base, errors)
  if (name !== undefined) {
    if (!/^[a-z0-9-]+$/.test(name)) {
      errors.push(`${fieldPath(base, 'name')}: must match [a-z0-9-]+`)
      name = undefined
    } else if (seen.has(name)) {
      errors.push(`${fieldPath(base, 'name')}: duplicate view name "${name}"`)
      name = undefined
    } else {
      seen.add(name)
    }
  }
  let airport = requiredString(raw, 'airport', base, errors)
  if (airport !== undefined && !/^[A-Z]{4}$/.test(airport)) {
    errors.push(`${fieldPath(base, 'airport')}: must be a 4-letter uppercase ICAO code`)
    airport = undefined
  }
  const hour = readNumber(raw, 'hour', base, errors, { min: 0, max: 24 })
  return { name: name ?? '', airport: airport ?? '', hour: hour ?? 0 }
}

function validateRenderFields(raw: Record<string, unknown>, base: string, errors: string[]): Partial<ViewPlan> {
  const fields: Partial<ViewPlan> = {}
  if (hasOptional(raw, 'camera')) {
    fields.camera = validateCamera(raw.camera, fieldPath(base, 'camera'), errors) as CameraPlan
  }
  if (hasOptional(raw, 'weather')) {
    fields.weather = validateWeather(raw.weather, fieldPath(base, 'weather'), errors) as WeatherPlan
  }
  if (hasOptional(raw, 'testAircraft')) {
    fields.testAircraft = validateTestAircraft(raw.testAircraft, fieldPath(base, 'testAircraft'), errors) as
      | AircraftPlan
      | null
  }
  if (hasOptional(raw, 'settings')) {
    fields.settings = validateSettings(raw.settings, fieldPath(base, 'settings'), errors) as SettingsPlan
  }
  return fields
}

function validateMiscViewFields(raw: Record<string, unknown>, base: string, errors: string[]): Partial<ViewPlan> {
  const fields: Partial<ViewPlan> = {}
  if (hasOptional(raw, 'prepare')) {
    fields.prepare = optionalString(raw, 'prepare', base, errors) as string
  }
  if (hasOptional(raw, 'waitMs')) {
    fields.waitMs = numField(raw, 'waitMs', base, errors, { min: 0, integer: true })
  }
  if (hasOptional(raw, 'hideUi')) {
    fields.hideUi = optionalBoolean(raw, 'hideUi', base, errors) as boolean
  }
  return fields
}

function validateView(raw: unknown, index: number, seen: Set<string>, errors: string[]): ViewPlan | undefined {
  const base = `views[${index}]`
  if (!isPlainObject(raw)) {
    errors.push(`${base}: must be an object`)
    return undefined
  }
  const before = errors.length
  checkUnknownKeys(raw, VIEW_KEYS, base, errors)
  const required = validateRequiredViewFields(raw, base, seen, errors)
  const render = validateRenderFields(raw, base, errors)
  const misc = validateMiscViewFields(raw, base, errors)
  if (errors.length > before) return undefined
  return { ...required, ...render, ...misc }
}

function validateViews(raw: Record<string, unknown>, errors: string[]): ViewPlan[] | undefined {
  if (!('views' in raw) || raw.views === undefined) {
    errors.push('views: required')
    return undefined
  }
  if (!Array.isArray(raw.views)) {
    errors.push('views: must be an array')
    return undefined
  }
  if (raw.views.length === 0) {
    errors.push('views: must be a non-empty array')
    return undefined
  }
  const seen = new Set<string>()
  const views: ViewPlan[] = []
  raw.views.forEach((entry, index) => {
    const view = validateView(entry, index, seen, errors)
    if (view) views.push(view)
  })
  return views
}

export function validatePlan(raw: unknown): { plan: StillsPlan } | { errors: string[] } {
  const errors: string[] = []
  if (!isPlainObject(raw)) return { errors: ['plan: must be a JSON object'] }
  checkUnknownKeys(raw, ['size', 'views'], '', errors)
  const size = validateSize(raw, errors)
  const views = validateViews(raw, errors)
  if (errors.length > 0 || !size || !views) return { errors: errors.length > 0 ? errors : ['plan: invalid'] }
  return { plan: { size, views } }
}

export function parseCli(argv: readonly string[]): { options: CliOptions } | { errors: string[] } {
  const errors: string[] = []
  let planPath: string | undefined
  let only: string[] | undefined
  let out: string | undefined
  let cost = false
  for (let index = 0; index < argv.length; index++) {
    const arg = argv[index]
    if (arg === '--cost') {
      cost = true
      continue
    }
    if (arg === '--only' || arg === '--out') {
      const value = argv[++index]
      if (value === undefined || value.startsWith('--')) {
        errors.push(`${arg}: missing value`)
        index -= 1
        continue
      }
      if (arg === '--out') {
        out = value
        continue
      }
      const names = value.split(',').map((name) => name.trim())
      if (names.some((name) => name === '')) errors.push(`--only: empty view name in "${value}"`)
      else only = names
      continue
    }
    if (arg.startsWith('--')) {
      errors.push(`unknown option: ${arg}`)
      continue
    }
    if (planPath === undefined) planPath = arg
    else errors.push(`unexpected argument: ${arg}`)
  }
  if (planPath === undefined) {
    errors.push('usage: node scripts/dev/stills/shoot.ts <plan.json> [--only <view>,<view>] [--out <folder>] [--cost]')
  }
  if (errors.length > 0 || planPath === undefined) return { errors }
  return { options: { planPath, ...(only ? { only } : {}), ...(out ? { out } : {}), cost } }
}

export function selectViews(plan: StillsPlan, only: string[] | undefined): { views: ViewPlan[] } | { errors: string[] } {
  if (!only) return { views: plan.views }
  const names = new Set(plan.views.map((view) => view.name))
  const unknown = only.filter((name) => !names.has(name))
  if (unknown.length > 0) {
    const known = [...names].join(', ')
    return { errors: unknown.map((name) => `--only: unknown view "${name}" (plan has: ${known})`) }
  }
  const wanted = new Set(only)
  return { views: plan.views.filter((view) => wanted.has(view.name)) }
}

export function scrub(text: string): string {
  return String(text)
    .replace(/\?[^\s'")]*/g, '?…')
    .replace(/[A-Za-z0-9._~+=-]{40,}/g, '…')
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

export function chooseBrowser(
  env: NodeJS.ProcessEnv,
  exists: (path: string) => boolean = existsSync,
  readdir: (path: string) => string[] = readdirSync,
): string {
  const custom = env.TC3D_BROWSER?.trim()
  if (custom) return custom
  const root = env.PLAYWRIGHT_BROWSERS_PATH?.trim()
  if (root) {
    let names: string[] = []
    try {
      names = readdir(root)
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
    }
    const candidates = names
      .filter((name) => /^chromium-\d+$/.test(name))
      .sort((a, b) => Number(b.slice(9)) - Number(a.slice(9)))
    for (const name of candidates) {
      const path = join(root, name, 'chrome-win64', 'chrome.exe')
      if (exists(path)) return path
    }
  }
  for (const path of EDGE_PATHS) {
    if (exists(path)) return path
  }
  throw new Error('no browser found: set TC3D_BROWSER, PLAYWRIGHT_BROWSERS_PATH or install Edge')
}

/** Runs in every page document before its scripts: keeps console errors, warnings and uncaught errors. */
function collectLog(): void {
  const top = globalThis as any
  const log = { errors: [] as string[], warnings: [] as string[], thrown: [] as string[] }
  top.__stillsLog = log
  top.__stillsThrew = false
  const add = (list: string[], text: string): void => {
    const line = String(text).slice(0, 2000)
    if (list.length < 100 && !list.includes(line)) list.push(line)
  }
  const format = (args: any[]): string =>
    args.map((arg: any) => (arg instanceof Error ? arg.message : String(arg))).join(' ')
  const originalError = top.console.error
  top.console.error = (...args: any[]): void => {
    add(log.errors, format(args))
    originalError.apply(top.console, args)
  }
  const originalWarn = top.console.warn
  top.console.warn = (...args: any[]): void => {
    add(log.warnings, format(args))
    originalWarn.apply(top.console, args)
  }
  top.addEventListener('error', (event: any): void => {
    top.__stillsThrew = true
    add(log.thrown, 'uncaught: ' + (event?.message ?? event?.error?.message ?? 'error'))
  })
  top.addEventListener('unhandledrejection', (event: any): void => {
    top.__stillsThrew = true
    add(log.thrown, 'unhandled: ' + (event?.reason?.message ?? String(event?.reason)))
  })
}

/** Runs once in the page after the app is up; exposes the view driving helpers on window.__stills. */
function pageBootstrap(win: any, setters: Record<string, string>): any {
  const app = win.__tc3d
  const scene = app.viewer.scene
  const pause = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))
  const loadModule = (path: string): Promise<any> => import(path)
  let helpersPromise: Promise<any> | null = null
  let airportModule: Promise<any> | null = null
  const rt: any = {
    win,
    doc: win.document,
    app,
    scene,
    weather: app.stores.weather,
    settings: app.stores.settings,
    viewport: app.stores.viewport,
    setters,
    pause,
    state: { visBackup: null },
    terrainReady: false,
    helpers: (): Promise<any> => (helpersPromise ??= loadModule('/utils/metarDerived.ts')),
    airportStore: async (): Promise<any> =>
      (await (airportModule ??= loadModule('/stores/airportStore.ts'))).useAirportStore,
  }
  const detectTerrain = (): void => {
    const provider = rt.app.viewer.terrainProvider
    if (provider && provider.constructor?.name !== 'EllipsoidTerrainProvider') rt.terrainReady = true
  }
  detectTerrain()
  scene.terrainProviderChanged?.addEventListener(detectTerrain)
  scene.globe?.terrainProviderChanged?.addEventListener(detectTerrain)
  return rt
}

function pageSetHideUi(rt: any, hide: boolean): void {
  const existing = rt.doc.getElementById('tc3d-stills-hide-ui')
  if (!hide) {
    if (existing) existing.remove()
    return
  }
  if (existing) return
  const style = rt.doc.createElement('style')
  style.id = 'tc3d-stills-hide-ui'
  style.textContent = 'body *{visibility:hidden!important}canvas{visibility:visible!important}'
  rt.doc.head.append(style)
}

function pageBuildWind(w: any): any {
  return { direction: w.direction, speed: w.speed, gustSpeed: w.gustSpeed, isVariable: false }
}

function pageBuildPrecip(p: any): any {
  if (!p) return { active: false, types: [], hasThunderstorm: false }
  const prefix = p.intensity === 'light' ? '-' : p.intensity === 'heavy' ? '+' : ''
  const code = prefix + (p.type === 'rain' ? 'RA' : 'SN')
  const type = { type: p.type, intensity: p.intensity, code }
  return { active: true, types: [type], hasThunderstorm: false }
}

async function pageBuildClouds(rt: any, list: any[]): Promise<any[]> {
  const { cloudCoverage } = await rt.helpers()
  return list
    .map((layer: any) => ({
      type: layer.type,
      coverage: cloudCoverage(layer.type),
      altitude: layer.altitudeFt * 0.3048,
      convective: layer.convective,
    }))
    .filter((layer: any) => layer.coverage > 0)
    .sort((a: any, b: any) => a.altitude - b.altitude)
}

async function pageApplyWeather(rt: any, w: any): Promise<void> {
  const { visibilityToFogDensity } = await rt.helpers()
  rt.weather.getState().setDebugOverriding(true)
  const before = rt.weather.getState()
  const current = before.currentMetar
  const backup = rt.state.visBackup
  let original: any = null
  if (backup && current === backup.forcedMetar) original = backup.original
  else if (current) original = { metar: current, fogDensity: before.fogDensity }
  rt.weather.getState().setPrecipitation(pageBuildPrecip(w.precipitation))
  rt.weather.getState().setWind(pageBuildWind(w.wind))
  rt.weather.getState().setCloudLayers(await pageBuildClouds(rt, w.clouds))
  const after = rt.weather.getState()
  const base = after.currentMetar ?? {
    icaoId: 'STILLS',
    clouds: [],
    fltCat: 'VFR',
    obsTime: Date.now(),
    rawOb: '',
    wind: pageBuildWind(w.wind),
    precipitation: [],
    hasThunderstorm: false,
  }
  const metar = { ...base, visib: w.visibilitySM }
  rt.weather.setState({
    useInterpolation: false,
    interpolatedWeather: null,
    currentMetar: metar,
    fogDensity: visibilityToFogDensity(w.visibilitySM),
  })
  rt.state.visBackup = { original, forcedMetar: metar }
}

function pageClearWeather(rt: any): void {
  const backup = rt.state.visBackup
  if (backup && rt.weather.getState().currentMetar === backup.forcedMetar) {
    if (backup.original) {
      rt.weather.setState({ currentMetar: backup.original.metar, fogDensity: backup.original.fogDensity })
    } else {
      rt.weather.setState({ currentMetar: null, fogDensity: 0 })
    }
  }
  rt.state.visBackup = null
  if (rt.weather.getState().isDebugOverriding) rt.weather.getState().setDebugOverriding(false)
}

async function pageWeatherMatches(rt: any, w: any): Promise<boolean> {
  const { visibilityToFogDensity } = await rt.helpers()
  const now = rt.weather.getState()
  if (!now.isDebugOverriding) return false
  if (now.currentMetar?.visib !== w.visibilitySM) return false
  if (Math.abs(now.fogDensity - visibilityToFogDensity(w.visibilitySM)) > 1e-12) return false
  if (JSON.stringify(now.precipitation) !== JSON.stringify(pageBuildPrecip(w.precipitation))) return false
  if (JSON.stringify(now.wind) !== JSON.stringify(pageBuildWind(w.wind))) return false
  return JSON.stringify(now.cloudLayers) === JSON.stringify(await pageBuildClouds(rt, w.clouds))
}

async function pageSetState(rt: any, view: any): Promise<{ ok: boolean }> {
  const store = await rt.airportStore()
  store.getState().selectAirport(view.airport)
  rt.settings.getState().updateCesiumSettings({ timeMode: 'fixed', fixedTimeHour: view.hour })
  for (const group of Object.keys(view.settings ?? {})) {
    rt.settings.getState()[rt.setters[group]](view.settings[group])
  }
  const camera = view.camera
  const override = camera && 'lat' in camera ? camera : null
  rt.viewport.getState().resetToAppDefault()
  rt.app.weatherStage.set({ camera: override, testAircraft: view.testAircraft ?? null })
  if (camera && !override) rt.app.camera.set({ heading: camera.heading, pitch: camera.pitch, fov: camera.fov })
  if (view.weather) await pageApplyWeather(rt, view.weather)
  else pageClearWeather(rt)
  pageSetHideUi(rt, view.hideUi !== false)
  return { ok: true }
}

async function pageWaitForCamera(rt: any, icao: string, target: any, timeoutMs: number): Promise<any> {
  const store = await rt.airportStore()
  const airport = store.getState().airports.get(icao)
  if (!airport) return { ok: false, error: 'airport ' + icao + ' is not in the airport list' }
  const lat = target ? target.lat : airport.lat
  const lon = target ? target.lon : airport.lon
  const end = Date.now() + timeoutMs
  while (Date.now() < end) {
    const current = store.getState().currentAirport
    const cam = rt.app.viewer.camera.positionCartographic
    const dLat = Math.abs((cam.latitude * 180) / Math.PI - lat)
    const dLon = Math.abs((cam.longitude * 180) / Math.PI - lon)
    if (current && current.icao.toUpperCase() === icao && dLat < 0.15 && dLon < 0.2) return { ok: true }
    await rt.pause(250)
  }
  return { ok: false, error: 'the camera did not reach ' + icao + ' within ' + Math.round(timeoutMs / 1000) + ' s' }
}

function pagePrimitiveLoaded(item: any): boolean {
  if (!item) return true
  if (typeof item.tilesLoaded === 'boolean' && typeof item.show === 'boolean') {
    return !item.show || item.tilesLoaded
  }
  if (typeof item.length === 'number' && typeof item.get === 'function') {
    for (let i = 0; i < item.length; i++) {
      if (!pagePrimitiveLoaded(item.get(i))) return false
    }
  }
  return true
}

function pageTilesLoaded(rt: any): boolean {
  if (!rt.terrainReady) return false
  if (!rt.scene.globe.tilesLoaded) return false
  return pagePrimitiveLoaded(rt.scene.primitives)
}

async function pageSettled(rt: any, maxMs: number, holdMs: number): Promise<boolean> {
  const end = Date.now() + maxMs
  let since = -1
  let rendered = 0
  const offRender = rt.scene.postRender.addEventListener(() => {
    rendered += 1
  })
  try {
    while (Date.now() < end) {
      if (rendered >= 2 && pageTilesLoaded(rt)) {
        if (since < 0) since = Date.now()
        if (Date.now() - since >= holdMs) return true
      } else {
        since = -1
      }
      await rt.pause(200)
    }
    return false
  } finally {
    offRender()
  }
}

async function pageEnsureWeather(rt: any, w: any): Promise<boolean> {
  if (await pageWeatherMatches(rt, w)) return false
  await pageApplyWeather(rt, w)
  return true
}

async function pageMeasureCost(rt: any): Promise<{ median: number; p95: number } | null> {
  await rt.pause(5000)
  await new Promise((resolve) => {
    let count = 0
    const off = rt.scene.postRender.addEventListener(() => {
      count += 1
      if (count >= 600) {
        off()
        resolve(null)
      }
    })
  })
  const stat = rt.app.perf().window.gpuCesiumMs
  if (!stat) return null
  return { median: Math.round(stat.median * 100) / 100, p95: Math.round(stat.p95 * 100) / 100 }
}

function pageDrainLog(rt: any): any {
  const log = rt.win.__stillsLog ?? { errors: [], warnings: [], thrown: [] }
  const out = {
    errors: [...log.errors],
    warnings: [...log.warnings],
    thrown: [...log.thrown],
    threw: Boolean(rt.win.__stillsThrew),
  }
  log.errors.length = 0
  log.warnings.length = 0
  log.thrown.length = 0
  return out
}

function pageDriver(setters: Record<string, string>): void {
  const win = globalThis as any
  const rt = pageBootstrap(win, setters)
  win.__stills = {
    setState: (view: any) => pageSetState(rt, view),
    waitForCamera: (icao: string, target: any, timeoutMs: number) => pageWaitForCamera(rt, icao, target, timeoutMs),
    settled: (maxMs: number, holdMs: number) => pageSettled(rt, maxMs, holdMs),
    ensureWeather: (w: any) => pageEnsureWeather(rt, w),
    measureCost: () => pageMeasureCost(rt),
    drainLog: () => pageDrainLog(rt),
    setHideUi: (hide: boolean) => pageSetHideUi(rt, hide),
  }
}

const PAGE_FUNCTIONS = [
  pageBootstrap,
  pageSetHideUi,
  pageBuildWind,
  pageBuildPrecip,
  pageBuildClouds,
  pageApplyWeather,
  pageClearWeather,
  pageWeatherMatches,
  pageSetState,
  pageWaitForCamera,
  pagePrimitiveLoaded,
  pageTilesLoaded,
  pageSettled,
  pageEnsureWeather,
  pageMeasureCost,
  pageDrainLog,
  pageDriver,
]

function pageScript(): string {
  const functions = PAGE_FUNCTIONS.map((fn) => fn.toString()).join('\n')
  return `(() => {\n${functions}\npageDriver(${JSON.stringify(SETTINGS_SETTERS)})\n})()`
}

interface CdpErrorDetails {
  exception?: { description?: string }
  text?: string
}

interface CdpReply {
  exceptionDetails?: CdpErrorDetails
  result?: { value?: unknown }
}

interface Cdp {
  send: <T = Record<string, unknown>>(
    method: string,
    params?: Record<string, unknown>,
    timeoutMs?: number,
  ) => Promise<T>
  close: () => void
}

interface BrowserSession {
  send: Cdp['send']
  call: (name: string, args?: unknown[], timeoutMs?: number) => Promise<unknown>
  runPrepare: (text: string) => Promise<void>
  screenshot: () => Promise<string>
  close: () => Promise<void>
}

interface Attached {
  page: Cdp
  close: () => Promise<void>
}

interface Launched {
  debugPort: number
  browserUrl: string
  child: ChildProcess
}

interface ConsoleDrain {
  errors: string[]
  warnings: string[]
  thrown: string[]
  threw: boolean
}

const runtimeState: { children: ChildProcess[]; profile: string | null } = { children: [], profile: null }

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function isRunning(child: ChildProcess): boolean {
  return child.pid !== undefined && child.exitCode === null
}

function stopProcess(child: ChildProcess): void {
  if (!isRunning(child)) return
  if (process.platform === 'win32') {
    spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true })
    return
  }
  child.kill('SIGKILL')
}

function cleanup(): void {
  for (const child of runtimeState.children.splice(0).reverse()) stopProcess(child)
  const profile = runtimeState.profile
  runtimeState.profile = null
  if (!profile) return
  try {
    rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 })
  } catch (error) {
    console.error(`stills: could not remove the browser profile folder: ${scrub(errorText(error))}`)
  }
}

function pageErrorText(details: CdpErrorDetails): string {
  return scrub(details.exception?.description ?? details.text ?? 'error').slice(0, 400)
}

function connectCdp(url: string): Promise<Cdp> {
  const socket = new WebSocket(url)
  const pending = new Map<
    number,
    { resolve: (value: unknown) => void; reject: (error: Error) => void; timer: ReturnType<typeof setTimeout>; method: string }
  >()
  let nextId = 0
  socket.onmessage = (event) => {
    const message = JSON.parse(String(event.data)) as { id?: number; error?: { message: string }; result?: unknown }
    if (message.id === undefined) return
    const call = pending.get(message.id)
    if (!call) return
    pending.delete(message.id)
    clearTimeout(call.timer)
    if (message.error) call.reject(new Error(`${call.method}: ${message.error.message}`))
    else call.resolve(message.result)
  }
  socket.onclose = () => {
    for (const call of pending.values()) {
      clearTimeout(call.timer)
      call.reject(new Error(`${call.method}: the browser went away`))
    }
    pending.clear()
  }
  return new Promise((opened, failed) => {
    socket.onopen = () => {
      const send = <T = Record<string, unknown>>(
        method: string,
        params: Record<string, unknown> = {},
        timeoutMs = 60000,
      ): Promise<T> =>
        new Promise<T>((resolve, reject) => {
          const id = ++nextId
          const timer = setTimeout(() => {
            pending.delete(id)
            reject(new Error(`${method}: no answer in ${timeoutMs / 1000} s`))
          }, timeoutMs)
          pending.set(id, { resolve: resolve as (value: unknown) => void, reject, timer, method })
          socket.send(JSON.stringify({ id, method, params }))
        })
      opened({ send, close: () => socket.close() })
    }
    socket.onerror = () => failed(new Error('no CDP connection'))
  })
}

function isPortFree(port: number, host: string): Promise<boolean> {
  return new Promise((resolve) => {
    const server = createServer()
    server.once('error', () => resolve(false))
    server.listen({ port, host, exclusive: true }, () => server.close(() => resolve(true)))
  })
}

async function findFreePort(start: number, host = 'localhost'): Promise<number> {
  for (let port = start; port < start + 200; port++) {
    if (await isPortFree(port, host)) return port
  }
  throw new Error(`no free port found from ${start} on ${host}`)
}

async function readHealth(url: string): Promise<{ ionToken?: boolean } | null> {
  let reply: Response
  try {
    reply = await fetch(url, { signal: AbortSignal.timeout(3000) })
  } catch {
    return null
  }
  if (!reply.ok) throw new Error(`/api/dev-health answered HTTP ${reply.status}`)
  return (await reply.json()) as { ionToken?: boolean }
}

async function startServer(repoRoot: string): Promise<{ origin: string; port: number }> {
  const viteBin = join(repoRoot, 'node_modules', 'vite', 'bin', 'vite.js')
  if (!existsSync(viteBin)) throw new Error(`Vite not found at ${viteBin}; run pnpm install first`)
  const port = await findFreePort(5200)
  const child = spawn(process.execPath, [viteBin, '--mode', 'headless', '--port', String(port), '--strictPort'], {
    cwd: repoRoot,
    stdio: ['ignore', 'inherit', 'inherit'],
    windowsHide: true,
    env: process.env,
  })
  runtimeState.children.push(child)
  const origin = `http://localhost:${port}`
  const deadline = Date.now() + 180000
  while (Date.now() < deadline) {
    if (child.exitCode !== null) throw new Error(`the dev server exited with code ${child.exitCode}`)
    const health = await readHealth(`${origin}/api/dev-health`)
    if (health) {
      if (health.ionToken !== true) {
        throw new Error('the dev server has no Cesium ion token loaded (dev-health ionToken is false); refusing to run')
      }
      return { origin, port }
    }
    await sleep(250)
  }
  throw new Error('the dev server did not answer /api/dev-health within 180 s')
}

async function launchBrowser(size: [number, number]): Promise<Launched> {
  const browserPath = chooseBrowser(process.env)
  if (!existsSync(browserPath)) throw new Error(`browser not found: ${browserPath}`)
  const profile = mkdtempSync(join(tmpdir(), 'tc3d-stills-'))
  runtimeState.profile = profile
  const debugPort = await findFreePort(9400, '127.0.0.1')
  const flags = [
    '--headless=new',
    '--disable-extensions',
    ...APP_FLAGS,
    `--remote-debugging-port=${debugPort}`,
    `--user-data-dir=${profile}`,
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-sync',
    '--disable-background-networking',
    '--hide-crash-restore-bubble',
    `--window-size=${size[0]},${size[1]}`,
    'about:blank',
  ]
  const child = spawn(browserPath, flags, { stdio: 'ignore', windowsHide: true })
  runtimeState.children.push(child)
  const url = `http://127.0.0.1:${debugPort}/json/version`
  const deadline = Date.now() + 60000
  while (Date.now() < deadline) {
    if (child.exitCode !== null) {
      throw new Error(`the browser exited with code ${child.exitCode} before opening its debugging port`)
    }
    try {
      const reply = await fetch(url, { signal: AbortSignal.timeout(2000) })
      if (reply.ok) {
        const version = (await reply.json()) as { webSocketDebuggerUrl: string }
        return { debugPort, browserUrl: version.webSocketDebuggerUrl, child }
      }
    } catch {
      // the debugging port is not answering yet
    }
    await sleep(200)
  }
  throw new Error('the browser did not open its debugging port within 60 s')
}

function makeEvaluate(send: Cdp['send']): (expression: string, timeoutMs?: number) => Promise<unknown> {
  return async (expression: string, timeoutMs = 60000): Promise<unknown> => {
    const reply = await send<CdpReply>('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }, timeoutMs)
    if (reply.exceptionDetails) throw new Error(`page: ${pageErrorText(reply.exceptionDetails)}`)
    return reply.result?.value
  }
}

async function runPrepareWith(send: Cdp['send'], text: string): Promise<void> {
  const expression = `(async () => {\n${text}\n})()`
  const reply = await send<CdpReply>('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: false }, 120000)
  if (reply.exceptionDetails) throw new Error(`page: ${pageErrorText(reply.exceptionDetails)}`)
}

async function pollUntil(timeoutMs: number, check: () => Promise<boolean>): Promise<boolean> {
  const end = Date.now() + timeoutMs
  while (Date.now() < end) {
    try {
      if (await check()) return true
    } catch {
      // the page is still loading
    }
    await sleep(250)
  }
  return false
}

async function attachPage(launched: Launched, size: [number, number]): Promise<Attached> {
  const browser = await connectCdp(launched.browserUrl)
  const target = await browser.send<{ targetId: string }>('Target.createTarget', { url: 'about:blank' })
  const page = await connectCdp(`ws://127.0.0.1:${launched.debugPort}/devtools/page/${target.targetId}`)
  await page.send('Page.enable')
  await page.send('Emulation.setDeviceMetricsOverride', {
    width: size[0],
    height: size[1],
    deviceScaleFactor: 1,
    mobile: false,
  })
  await page.send('Page.addScriptToEvaluateOnNewDocument', { source: `(${collectLog.toString()})()` })
  await page.send('Page.bringToFront')
  const close = async (): Promise<void> => {
    stopProcess(launched.child)
    for (let i = 0; i < 50 && isRunning(launched.child); i++) await sleep(100)
    page.close()
    browser.close()
  }
  return { page, close }
}

async function openBrowser(size: [number, number], origin: string): Promise<BrowserSession> {
  const launched = await launchBrowser(size)
  const attached = await attachPage(launched, size)
  const evaluate = makeEvaluate(attached.page.send)
  const call = (name: string, args: unknown[] = [], timeoutMs = 60000): Promise<unknown> =>
    evaluate(`window.__stills.${name}(${args.map((arg) => JSON.stringify(arg)).join(', ')})`, timeoutMs)
  await attached.page.send('Page.navigate', { url: `${origin}/` })
  const appProbe = 'Boolean(window.__tc3d && window.__tc3d.viewer)'
  const appeared = await pollUntil(60000, async () => Boolean(await evaluate(appProbe)))
  if (!appeared) {
    await attached.page.send('Page.reload', {})
    const reloaded = await pollUntil(60000, async () => Boolean(await evaluate(appProbe)))
    if (!reloaded) throw new Error('window.__tc3d did not appear within 60 s, also after one reload')
  }
  const airportsProbe = "import('/stores/airportStore.ts').then((m) => m.useAirportStore.getState().airports.size > 0)"
  const airportsReady = await pollUntil(120000, async () => Boolean(await evaluate(airportsProbe)))
  if (!airportsReady) throw new Error('the airport list did not load within 120 s')
  await evaluate(pageScript(), 30000)
  const screenshot = async (): Promise<string> => {
    const shot = await attached.page.send<{ data: string }>(
      'Page.captureScreenshot',
      { format: 'png', fromSurface: true },
      60000,
    )
    return shot.data
  }
  return {
    send: attached.page.send,
    call,
    runPrepare: (text: string) => runPrepareWith(attached.page.send, text),
    screenshot,
    close: attached.close,
  }
}

async function drainLogSafe(call: BrowserSession['call']): Promise<ConsoleDrain> {
  const empty = { errors: [], warnings: [], thrown: [], threw: false }
  try {
    const log = (await call('drainLog', [], 30000)) as Partial<ConsoleDrain> | undefined
    return {
      errors: Array.isArray(log?.errors) ? log.errors.map(String) : [],
      warnings: Array.isArray(log?.warnings) ? log.warnings.map(String) : [],
      thrown: Array.isArray(log?.thrown) ? log.thrown.map(String) : [],
      threw: Boolean(log?.threw),
    }
  } catch {
    return { ...empty, errors: ['stills: could not read the page log'] }
  }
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

async function arriveAtView(view: ViewPlan, call: RunContext['call']): Promise<void> {
  const target = view.camera && 'lat' in view.camera ? { lat: view.camera.lat, lon: view.camera.lon } : null
  const arrival = (await call('waitForCamera', [view.airport, target, 60000], 90000)) as {
    ok: boolean
    error?: string
  }
  if (!arrival.ok) throw new Error(arrival.error ?? 'the airport did not become current')
}

async function applyView(view: ViewPlan, ctx: RunContext): Promise<{ settled: boolean }> {
  const setup = (await ctx.call('setState', [view], 60000)) as { ok?: boolean } | undefined
  if (setup && setup.ok === false) throw new Error('could not set the view state')
  await arriveAtView(view, ctx.call)
  if (view.prepare) await ctx.runPrepare(view.prepare)
  const settled = (await ctx.call('settled', [60000, 1000], 90000)) as boolean
  if (view.weather) await ctx.call('ensureWeather', [view.weather], 60000)
  if (view.waitMs) await sleep(view.waitMs)
  if (view.weather) await ctx.call('ensureWeather', [view.weather], 60000)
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

async function execute(prepared: Prepared): Promise<number> {
  const { plan, views, outDir, planName, options } = prepared
  mkdirSync(outDir, { recursive: true })
  console.log(`stills: plan ${planName}, ${plan.size[0]}x${plan.size[1]}, ${views.length} view(s)`)
  const server = await startServer(REPO_ROOT)
  const session = await openBrowser(plan.size, server.origin)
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
  let anyFailed = false
  for (const view of views) {
    const result = await runView(view, ctx)
    reports.push(result.report)
    anyFailed = anyFailed || result.failed
    anyThrew = anyThrew || result.threw
    printViewLine(result.report, options.cost)
  }
  if (anyThrew) console.log('stills: the page threw during the run')
  const report: RunReport = { plan: planName, size: plan.size, pageErrors, views: reports }
  writeFileSync(join(outDir, 'report.json'), `${JSON.stringify(report, null, 2)}\n`)
  console.log(`stills: wrote ${outDir} (${reports.length} views, report.json)`)
  await session.close()
  return anyFailed || anyThrew ? 1 : 0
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

function isMainModule(): boolean {
  const entryPath = process.argv[1]
  if (!entryPath) return false
  try {
    const selfPath = fileURLToPath(import.meta.url)
    if (process.platform === 'win32') {
      return realpathSync(entryPath).toLowerCase() === realpathSync(selfPath).toLowerCase()
    }
    return realpathSync(entryPath) === realpathSync(selfPath)
  } catch {
    return false
  }
}

if (isMainModule()) {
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
