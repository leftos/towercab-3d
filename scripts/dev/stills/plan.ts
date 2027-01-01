/**
 * Plan schema, validation and CLI parsing for the stills script.
 */

export const SETTINGS_SETTERS: Record<string, string> = {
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

export const VIEW_KEYS = [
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
  'wetness',
  'ground',
]

export interface CameraOverride {
  lat: number
  lon: number
  heightM: number
  heading: number
  pitch: number
}

export interface CameraTower {
  heading: number
  pitch: number
  fov: number
}

type CameraPlan = CameraOverride | CameraTower

export interface CloudPlan {
  type: string
  altitudeFt: number
  convective: 'CB' | 'TCU' | null
}

export interface PrecipPlan {
  type: 'rain' | 'snow'
  intensity: 'light' | 'moderate' | 'heavy'
}

export interface WindPlan {
  direction: number
  speed: number
  gustSpeed: number | null
}

const BLOWING_SNOW_KINDS = ['drifting', 'blowing'] as const
type BlowingSnowPlan = (typeof BLOWING_SNOW_KINDS)[number]

export interface WeatherPlan {
  precipitation: PrecipPlan | null
  clouds: CloudPlan[]
  wind: WindPlan
  visibilitySM: number
  /** Reports a thunderstorm, absent for none; the plan names the CB layer the storm stands in */
  thunderstorm?: boolean
  /** Snow the wind carries over the ground (DRSN or BLSN), absent for none */
  blowingSnow?: BlowingSnowPlan
}

export interface AircraftPlan {
  lat: number
  lon: number
  heightM: number
  heading: number
}

/** Snow and water on the ground, as the app's own ground state has them */
export interface GroundPlan {
  /** Water held in the lying snow, millimetres */
  waterMm: number
  /** Snow depth, millimetres */
  depthMm: number
  isLoose: boolean
  /** 0 (dry) to 1 (soaked) */
  wetness: number
  /** Standing water, millimetres */
  standingMm: number
}

type SettingsPlan = Record<string, Record<string, unknown>>

export interface ViewPlan {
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
  wetness?: number
  /** Absent for bare, dry ground */
  ground?: GroundPlan
}

export interface StillsPlan {
  size: [number, number]
  views: ViewPlan[]
}

export interface CliOptions {
  planPath: string
  only?: string[]
  out?: string
  cost: boolean
}

export interface Range {
  min?: number
  max?: number
  integer?: boolean
  exclusiveMin?: boolean
}

export function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function fieldPath(base: string, key: string): string {
  return base ? `${base}.${key}` : key
}

export function hasOptional(obj: Record<string, unknown>, key: string): boolean {
  return key in obj && obj[key] !== undefined
}

export function checkUnknownKeys(value: Record<string, unknown>, allowed: readonly string[], base: string, errors: string[]): void {
  const known = new Set(allowed)
  for (const key of Object.keys(value)) {
    if (!known.has(key)) errors.push(`${fieldPath(base, key)}: unknown field`)
  }
}

export function requiredField(obj: Record<string, unknown>, key: string, base: string, errors: string[]): unknown {
  const path = fieldPath(base, key)
  if (!(key in obj) || obj[key] === undefined) {
    errors.push(`${path}: required`)
    return undefined
  }
  return obj[key]
}

export function requiredString(obj: Record<string, unknown>, key: string, base: string, errors: string[]): string | undefined {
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

export function numField(obj: Record<string, unknown>, key: string, base: string, errors: string[], range: Range = {}): number {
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

export function optionalBoolean(obj: Record<string, unknown>, key: string, base: string, errors: string[]): boolean | undefined {
  const value = obj[key]
  if (typeof value !== 'boolean') {
    errors.push(`${fieldPath(base, key)}: must be a boolean`)
    return undefined
  }
  return value
}

export function validateSize(raw: Record<string, unknown>, errors: string[]): [number, number] | undefined {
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

function validateBlowingSnow(raw: unknown, path: string, errors: string[]): BlowingSnowPlan | undefined {
  const kind = BLOWING_SNOW_KINDS.find((known) => known === raw)
  if (!kind) errors.push(`${path}: must be ${BLOWING_SNOW_KINDS.map((known) => `"${known}"`).join(' or ')}`)
  return kind
}

/** The fields of a weather block that may be left out, those that are there */
function validateWeatherExtras(
  raw: Record<string, unknown>,
  base: string,
  errors: string[],
): Pick<WeatherPlan, 'thunderstorm' | 'blowingSnow'> {
  const extras: Pick<WeatherPlan, 'thunderstorm' | 'blowingSnow'> = {}
  if (hasOptional(raw, 'thunderstorm')) extras.thunderstorm = optionalBoolean(raw, 'thunderstorm', base, errors)
  if (hasOptional(raw, 'blowingSnow')) {
    extras.blowingSnow = validateBlowingSnow(raw.blowingSnow, fieldPath(base, 'blowingSnow'), errors)
  }
  return extras
}

function validateWeather(raw: unknown, base: string, errors: string[]): WeatherPlan | undefined {
  if (!isPlainObject(raw)) {
    errors.push(`${base}: must be an object`)
    return undefined
  }
  const before = errors.length
  checkUnknownKeys(raw, ['precipitation', 'clouds', 'wind', 'visibilitySM', 'thunderstorm', 'blowingSnow'], base, errors)
  const precipRaw = requiredField(raw, 'precipitation', base, errors)
  const precipitation =
    precipRaw === undefined ? undefined : validatePrecip(precipRaw, fieldPath(base, 'precipitation'), errors)
  const cloudsRaw = requiredField(raw, 'clouds', base, errors)
  const clouds = cloudsRaw === undefined ? undefined : validateClouds(cloudsRaw, fieldPath(base, 'clouds'), errors)
  const windRaw = requiredField(raw, 'wind', base, errors)
  const wind = windRaw === undefined ? undefined : validateWind(windRaw, fieldPath(base, 'wind'), errors)
  const visibilitySM = numField(raw, 'visibilitySM', base, errors, { min: 0, exclusiveMin: true })
  const extras = validateWeatherExtras(raw, base, errors)
  if (errors.length > before) return undefined
  return {
    precipitation: precipitation as PrecipPlan | null,
    clouds: clouds as CloudPlan[],
    wind: wind as WindPlan,
    visibilitySM,
    ...extras,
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

function validateGround(raw: unknown, base: string, errors: string[]): GroundPlan | undefined {
  if (!isPlainObject(raw)) {
    errors.push(`${base}: must be an object`)
    return undefined
  }
  const before = errors.length
  checkUnknownKeys(raw, ['waterMm', 'depthMm', 'isLoose', 'wetness', 'standingMm'], base, errors)
  const ground: GroundPlan = {
    waterMm: numField(raw, 'waterMm', base, errors, { min: 0 }),
    depthMm: numField(raw, 'depthMm', base, errors, { min: 0 }),
    isLoose: optionalBoolean(raw, 'isLoose', base, errors) as boolean,
    wetness: numField(raw, 'wetness', base, errors, { min: 0, max: 1 }),
    standingMm: numField(raw, 'standingMm', base, errors, { min: 0 }),
  }
  return errors.length > before ? undefined : ground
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
  if (hasOptional(raw, 'wetness')) {
    fields.wetness = numField(raw, 'wetness', base, errors, { min: 0, max: 1 })
  }
  if (hasOptional(raw, 'ground')) {
    fields.ground = validateGround(raw.ground, fieldPath(base, 'ground'), errors) as GroundPlan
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
  const view = validateViewFields(raw, base, seen, errors)
  return errors.length > before ? undefined : view
}

/** The fields of a view, checked one by one; keys that are no field of a view are the caller's to refuse. */
export function validateViewFields(
  raw: Record<string, unknown>,
  base: string,
  seen: Set<string>,
  errors: string[],
): ViewPlan {
  const required = validateRequiredViewFields(raw, base, seen, errors)
  const render = validateRenderFields(raw, base, errors)
  const misc = validateMiscViewFields(raw, base, errors)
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
    errors.push('usage: pnpm exec node scripts/dev/stills/shoot.ts <plan.json> [--only <view>,<view>] [--out <folder>] [--cost]')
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

/** Neutral METAR the stills script hands the weather store for a view with a weather block. */
export interface StillsWeatherMetar {
  icaoId: string
  visib: number
  skyObscured: boolean
  obscuration: null
  clouds: { cover: string; base: number; convective: 'CB' | 'TCU' | null }[]
  fltCat: string
  obsTime: number
  rawOb: string
  precipitation: { type: PrecipPlan['type']; intensity: PrecipPlan['intensity']; code: string }[]
  hasThunderstorm: boolean
  blowingSnow: BlowingSnowPlan | null
  wind: { direction: number; speed: number; gustSpeed: number | null; isVariable: boolean }
}

/** METAR code for a plan precipitation type, matching the app's parser. */
export function precipCode(precipitation: PrecipPlan): string {
  const prefix = precipitation.intensity === 'light' ? '-' : precipitation.intensity === 'heavy' ? '+' : ''
  return prefix + (precipitation.type === 'rain' ? 'RA' : 'SN')
}

/**
 * METAR built from the plan's weather block alone: every field the block does not
 * name is neutral, so nothing a real METAR loaded earlier can leak into the view.
 */
export function buildStillsMetar(weather: WeatherPlan): StillsWeatherMetar {
  return {
    icaoId: 'STILLS',
    visib: weather.visibilitySM,
    skyObscured: false,
    obscuration: null,
    clouds: weather.clouds.map((layer) => ({ cover: layer.type, base: layer.altitudeFt, convective: layer.convective })),
    fltCat: 'VFR',
    obsTime: 0,
    rawOb: '',
    precipitation: weather.precipitation
      ? [{ type: weather.precipitation.type, intensity: weather.precipitation.intensity, code: precipCode(weather.precipitation) }]
      : [],
    hasThunderstorm: weather.thunderstorm === true,
    blowingSnow: weather.blowingSnow ?? null,
    wind: {
      direction: weather.wind.direction,
      speed: weather.wind.speed,
      gustSpeed: weather.wind.gustSpeed,
      isVariable: false,
    },
  }
}

/**
 * Wetness a view holds: its `wetness` override when given, else the steady wetness of
 * the precipitation in force, computed by the app's own functions.
 */
export function wetnessToHold<P>(
  view: Pick<ViewPlan, 'wetness'>,
  precipitation: P,
  groundRainRate: (precipitation: P) => number,
  steadyWetness: (rainRateMmH: number) => number,
): number {
  if (view.wetness !== undefined) return view.wetness
  return steadyWetness(groundRainRate(precipitation))
}
