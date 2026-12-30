/**
 * Plan schema, validation and CLI parsing for the film script.
 */

import { isAbsolute } from 'node:path'
import {
  checkUnknownKeys,
  fieldPath,
  hasOptional,
  isPlainObject,
  numField,
  optionalBoolean,
  requiredField,
  requiredString,
  validateSize,
  validateViewFields,
  VIEW_KEYS,
} from '../stills/plan.ts'
import type { ViewPlan } from '../stills/plan.ts'
import { filmIsSecret } from './filmPage.ts'
import type { FilmClock, FilmPath, PathPose, PlacePoint } from './filmPath.ts'

/**
 * JavaScript run in the page once its time in the take has passed. What it changes in the settings, the
 * weather, the views, the camera hold and the wet ground is put back in an attached app; a store or handle
 * other than those (a replay the cue itself opens, the lightning clock) is the cue's own to put back.
 */
export interface FilmCue {
  /** Seconds from the start of the take */
  at: number
  run: string
}

/** Saved traffic shown in a take, moved with the take's time from `fromSeconds` of the replay on. */
export interface TakeReplay {
  /** Path of a replay the app exported, from the repo's root */
  file: string
  /** Seconds from the replay's first sample to the moment the take starts at */
  fromSeconds: number
}

export interface TakePlan extends Omit<ViewPlan, 'camera'> {
  seconds: number
  path: FilmPath
  clock?: FilmClock
  cues?: FilmCue[]
  /** Runs the path once unmarked, so that what it passes is loaded */
  rehearse?: boolean
  replay?: TakeReplay
}

export interface FilmPlan {
  size: [number, number]
  takes: TakePlan[]
}

export interface FilmOptions {
  planPath: string
  only?: string[]
  out?: string
  port?: number
  pictures: boolean
  /** Frames a second to draw each take at, one by one on a stepped clock, instead of running it */
  render?: number
  /** Films from the development server; without it the script's own server serves a build */
  devServer?: true
}

type Raw = Record<string, unknown>

const TAKE_KEYS = [...VIEW_KEYS, 'seconds', 'path', 'clock', 'cues', 'rehearse', 'replay']

function placeOf(raw: Raw, base: string, errors: string[]): PlacePoint {
  return {
    lat: numField(raw, 'lat', base, errors, { min: -90, max: 90 }),
    lon: numField(raw, 'lon', base, errors, { min: -180, max: 180 }),
    heightM: numField(raw, 'heightM', base, errors),
  }
}

/** The object at a required key, or null once the reason it is none has been noted. */
function requiredObject(raw: Raw, key: string, base: string, errors: string[]): Raw | null {
  const value = requiredField(raw, key, base, errors)
  if (value === undefined) return null
  if (isPlainObject(value)) return value
  errors.push(`${fieldPath(base, key)}: must be an object`)
  return null
}

function validatePose(raw: Raw, base: string, aimed: boolean, errors: string[]): PathPose {
  checkUnknownKeys(raw, ['lat', 'lon', 'heightM', 'heading', 'pitch', 'fov'], base, errors)
  const pose: PathPose = placeOf(raw, base, errors)
  if (aimed) {
    for (const key of ['heading', 'pitch']) {
      if (hasOptional(raw, key)) errors.push(`${fieldPath(base, key)}: must be left out, the path has an aim`)
    }
  } else {
    pose.heading = numField(raw, 'heading', base, errors, { min: 0, max: 360 })
    pose.pitch = numField(raw, 'pitch', base, errors, { min: -90, max: 90 })
  }
  if (hasOptional(raw, 'fov')) pose.fov = numField(raw, 'fov', base, errors, { min: 3, max: 120 })
  return pose
}

function validateAim(raw: Raw, base: string, errors: string[]): PlacePoint | undefined {
  if (!hasOptional(raw, 'aim')) return undefined
  const aim = requiredObject(raw, 'aim', base, errors)
  if (!aim) return undefined
  const path = fieldPath(base, 'aim')
  checkUnknownKeys(aim, ['lat', 'lon', 'heightM'], path, errors)
  return placeOf(aim, path, errors)
}

function validateEase(raw: Raw, base: string, errors: string[]): FilmPath['ease'] {
  const ease = requiredString(raw, 'ease', base, errors)
  if (ease !== undefined && ease !== 'linear' && ease !== 'smooth') errors.push(`${base}.ease: must be linear or smooth`)
  return ease as FilmPath['ease']
}

function validatePath(take: Raw, takeBase: string, errors: string[]): FilmPath | undefined {
  const raw = requiredObject(take, 'path', takeBase, errors)
  if (!raw) return undefined
  const base = fieldPath(takeBase, 'path')
  checkUnknownKeys(raw, ['from', 'to', 'ease', 'aim'], base, errors)
  const ease = validateEase(raw, base, errors)
  const aim = validateAim(raw, base, errors)
  const from = requiredObject(raw, 'from', base, errors)
  const to = requiredObject(raw, 'to', base, errors)
  if (!from || !to) return undefined
  if (hasOptional(from, 'fov') !== hasOptional(to, 'fov')) errors.push(`${base}: fov must be in both poses or in neither`)
  const aimed = hasOptional(raw, 'aim')
  return {
    from: validatePose(from, `${base}.from`, aimed, errors),
    to: validatePose(to, `${base}.to`, aimed, errors),
    ease,
    ...(aim ? { aim } : {}),
  }
}

function validateClock(take: Raw, takeBase: string, errors: string[]): FilmClock | undefined {
  const raw = requiredObject(take, 'clock', takeBase, errors)
  if (!raw) return undefined
  const base = fieldPath(takeBase, 'clock')
  checkUnknownKeys(raw, ['fromHour', 'toHour'], base, errors)
  const fromHour = numField(raw, 'fromHour', base, errors, { min: 0, max: 24 })
  const from = fromHour ?? 0
  return { fromHour, toHour: numField(raw, 'toHour', base, errors, { min: from, max: from + 24 }) }
}

function validateCues(raw: unknown, takeBase: string, seconds: number | undefined, errors: string[]): FilmCue[] {
  const base = fieldPath(takeBase, 'cues')
  if (!Array.isArray(raw)) {
    errors.push(`${base}: must be an array`)
    return []
  }
  const cues = raw.map((cue: unknown, index): FilmCue => {
    const path = `${base}[${index}]`
    if (!isPlainObject(cue)) {
      errors.push(`${path}: must be an object`)
      return { at: 0, run: '' }
    }
    checkUnknownKeys(cue, ['at', 'run'], path, errors)
    const at = numField(cue, 'at', path, errors, { min: 0, ...(seconds === undefined ? {} : { max: seconds }) })
    return { at, run: requiredString(cue, 'run', path, errors) ?? '' }
  })
  if (cues.some((cue, index) => index > 0 && cue.at < cues[index - 1].at)) errors.push(`${base}: must be in the order of their times`)
  return cues
}

function validateReplay(take: Raw, takeBase: string, errors: string[]): TakeReplay | undefined {
  const raw = requiredObject(take, 'replay', takeBase, errors)
  if (!raw) return undefined
  const base = fieldPath(takeBase, 'replay')
  checkUnknownKeys(raw, ['file', 'fromSeconds'], base, errors)
  const file = requiredString(raw, 'file', base, errors) ?? ''
  if (isAbsolute(file) || /^[a-z]:/i.test(file)) errors.push(`${base}.file: must be a path from the repo's root`)
  return { file, fromSeconds: numField(raw, 'fromSeconds', base, errors, { min: 0 }) }
}

/** Refuses the settings a run keeps to itself: secrets, which it could not put back, and the airport switch. */
function refuseHeldSettings(settings: TakePlan['settings'], base: string, errors: string[]): void {
  if (settings?.camera && 'enableAutoAirportSwitch' in settings.camera) {
    const path = `${base}.settings.camera.enableAutoAirportSwitch`
    errors.push(`${path}: must be left out, a take runs with it off so that its path cannot change the airport`)
  }
  for (const [group, fields] of Object.entries(settings ?? {})) {
    for (const [name, value] of Object.entries(fields)) {
      if (typeof value === 'string' && filmIsSecret(name)) errors.push(`${base}.settings.${group}.${name}: must be left out, it is a secret`)
    }
  }
}

function validateTake(raw: unknown, index: number, seen: Set<string>, errors: string[]): TakePlan | undefined {
  const base = `takes[${index}]`
  if (!isPlainObject(raw)) {
    errors.push(`${base}: must be an object`)
    return undefined
  }
  checkUnknownKeys(raw, TAKE_KEYS, base, errors)
  const { camera, ...fields } = raw
  if (camera !== undefined) errors.push(`${base}.camera: must be left out, the path holds the camera`)
  const view = validateViewFields(fields, base, seen, errors)
  refuseHeldSettings(view.settings, base, errors)
  const seconds = numField(raw, 'seconds', base, errors, { min: 0.5, max: 120 })
  const path = validatePath(raw, base, errors)
  const take: TakePlan = { ...view, seconds, path: path as FilmPath }
  if (hasOptional(raw, 'clock')) take.clock = validateClock(raw, base, errors)
  if (hasOptional(raw, 'cues')) take.cues = validateCues(raw.cues, base, seconds, errors)
  if (hasOptional(raw, 'rehearse')) take.rehearse = optionalBoolean(raw, 'rehearse', base, errors)
  if (hasOptional(raw, 'replay')) take.replay = validateReplay(raw, base, errors)
  return take
}

/** Checks a plan as read from JSON; every mistake is listed with the path of its field. */
export function validateFilmPlan(raw: unknown): { plan: FilmPlan } | { errors: string[] } {
  if (!isPlainObject(raw)) return { errors: ['plan: must be a JSON object'] }
  const errors: string[] = []
  checkUnknownKeys(raw, ['size', 'takes'], '', errors)
  const size = validateSize(raw, errors)
  const list = requiredField(raw, 'takes', '', errors)
  if (list !== undefined && (!Array.isArray(list) || list.length === 0)) errors.push('takes: must be a non-empty array')
  const seen = new Set<string>()
  const takes = Array.isArray(list) ? list.map((take, index) => validateTake(take, index, seen, errors)) : []
  if (errors.length > 0 || !size) return { errors }
  return { plan: { size, takes: takes as TakePlan[] } }
}

/** Why a plan of this size cannot be drawn frame by frame, or null: the clip's colours are kept for squares of 2x2 pixels. */
export function renderSizeProblem([width, height]: readonly [number, number], render: number | undefined): string | null {
  if (render === undefined || (width % 2 === 0 && height % 2 === 0)) return null
  return `size: must be even in both directions with --render, and is ${width}x${height}`
}

/** The takes a run films, in the plan's order. */
export function selectTakes(plan: FilmPlan, only: string[] | undefined): { takes: TakePlan[] } | { errors: string[] } {
  if (!only) return { takes: plan.takes }
  const names = plan.takes.map((take) => take.name)
  const unknown = only.filter((name) => !names.includes(name))
  if (unknown.length > 0) {
    return { errors: unknown.map((name) => `--only: unknown take "${name}" (plan has: ${names.join(', ')})`) }
  }
  return { takes: plan.takes.filter((take) => only.includes(take.name)) }
}

const USAGE =
  'usage: pnpm exec node scripts/dev/film/film.ts <plan.json> [--only <take>,<take>] [--out <folder>] ' +
  '[--port <n>] [--pictures] [--render 30|60] [--dev-server]'

/** Reads the value of --port or --render into the options. */
function readNumber(name: string, value: string, options: Partial<FilmOptions>, errors: string[]): void {
  const number = /^\d+$/.test(value) ? Number(value) : Number.NaN
  if (name === '--render') {
    options.render = number
    if (number !== 30 && number !== 60) errors.push('--render: must be 30 or 60 frames a second')
    return
  }
  options.port = number
  if (!(number >= 1 && number <= 65535)) errors.push('--port: must be a port number, 1 to 65535')
}

/** Reads the value of --only, --out, --port or --render into the options. */
function readOption(name: string, value: string | undefined, options: Partial<FilmOptions>, errors: string[]): void {
  if (value === undefined || value.startsWith('--')) {
    errors.push(`${name}: missing value`)
    return
  }
  if (name === '--out') {
    options.out = value
    return
  }
  if (name === '--only') {
    options.only = value.split(',').map((take) => take.trim())
    if (options.only.includes('')) errors.push(`--only: empty take name in "${value}"`)
    return
  }
  readNumber(name, value, options, errors)
}

/**
 * Refuses what cannot go together: --render with a person's app, whose clock is its own, or with the pictures that run
 * no take, and the choice of a server with an app that has its own.
 */
function refusePairs(options: Partial<FilmOptions>, errors: string[]): void {
  if (options.devServer && options.port !== undefined) errors.push("--dev-server: is about the script's own server, not for --port")
  if (options.render === undefined) return
  if (options.port !== undefined) errors.push("--render: works only with the script's own browser, not with --port")
  if (options.pictures) errors.push('--render: draws whole takes, not with --pictures')
}

/** The options that are said or left out, and take no value. */
const FLAGS: Record<string, Partial<FilmOptions>> = { '--pictures': { pictures: true }, '--dev-server': { devServer: true } }

export function parseFilmCli(argv: readonly string[]): { options: FilmOptions } | { errors: string[] } {
  const errors: string[] = []
  const options: Partial<FilmOptions> = {}
  for (let index = 0; index < argv.length; index++) {
    const arg = argv[index]
    if (arg in FLAGS) Object.assign(options, FLAGS[arg])
    else if (['--only', '--out', '--port', '--render'].includes(arg)) readOption(arg, argv[++index], options, errors)
    else if (arg.startsWith('--')) errors.push(`unknown option: ${arg}`)
    else if (options.planPath === undefined) options.planPath = arg
    else errors.push(`unexpected argument: ${arg}`)
  }
  refusePairs(options, errors)
  const { planPath, pictures = false } = options
  if (planPath === undefined) return { errors: [...errors, USAGE] }
  return errors.length > 0 ? { errors } : { options: { ...options, planPath, pictures } }
}
