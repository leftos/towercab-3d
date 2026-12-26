/**
 * Pure model of the lightning drawn by the Cesium weather stage: when a storm
 * counts as active, when and where its flashes fall, and how bright a flash is
 * at a time. Kept free of Cesium and of clocks and global randomness, so it can
 * be unit tested; `useLightning` steps it once per frame.
 */

import {
  AIRPORT_FLYTO_DURATION,
  LIGHTNING_CLOUD_HEIGHT_FRACTION,
  LIGHTNING_DISTANCE_MAX_M,
  LIGHTNING_DISTANCE_MIN_M,
  LIGHTNING_IN_VIEW_PROBABILITY,
  LIGHTNING_INTERVAL_MAX,
  LIGHTNING_INTERVAL_MIN,
  LIGHTNING_MULTI_FLASH_MAX,
  LIGHTNING_MULTI_FLASH_PROBABILITY,
  LIGHTNING_NO_CLOUD_HEIGHT_M,
  LIGHTNING_SKY_GLOW_PEAK,
  LIGHTNING_STRENGTH_FLOOR,
  LIGHTNING_STROKE_DECAY_MS,
  LIGHTNING_STROKE_SPACING_MS,
  LIGHTNING_STROKE_STRENGTH_MIN,
  THUNDERSTORM_CESSATION_DELAY,
  THUNDERSTORM_ONSET_DELAY,
  WEATHER_CAMERA_JUMP_DEG,
  WEATHER_REFRESH_INTERVAL,
  WEATHER_STAGE_SUN_SHADE_COVERAGE,
} from '@/constants'
import { LIGHTNING_BEARING_TIE_DEG, LIGHTNING_CLOUD_BEARING_MAX_DEG } from '@/constants/weather'
import type { CloudLayerUniform } from '@/utils/cloudForm'

/** Draws numbers from 0 up to but not including 1 */
export type RandomSource = () => number

/**
 * A repeatable random source (the mulberry32 generator).
 *
 * @param seed - Any number; its low 32 bits pick the sequence
 * @returns The source, which gives the same draws for the same seed
 */
export function seededRandom(seed: number): RandomSource {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let mixed = Math.imul(state ^ (state >>> 15), state | 1)
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61)
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296
  }
}

function between(min: number, max: number, random: RandomSource): number {
  return min + (max - min) * random()
}

/** One stroke of a flash: it jumps to its strength and dies away */
export interface FlashStroke {
  /** Time after the flash's start */
  atMs: number
  /** Strength at its start, 0..1 */
  strength: number
}

/** One flash and where it falls, seen from the camera when it starts */
export interface Flash {
  startMs: number
  /** Degrees clockwise from north, 0 up to 360 */
  bearingDeg: number
  distanceM: number
  strokes: FlashStroke[]
}

/** The camera's horizontal view, in degrees */
export interface LightningView {
  headingDeg: number
  horizontalFovDeg: number
}

/**
 * When the next flash starts: LIGHTNING_INTERVAL_MIN to LIGHTNING_INTERVAL_MAX after the previous start.
 *
 * @param previousStartMs - Start of the flash before it, or of the storm
 * @param random - Random source
 */
export function nextFlashStart(previousStartMs: number, random: RandomSource): number {
  return previousStartMs + between(LIGHTNING_INTERVAL_MIN, LIGHTNING_INTERVAL_MAX, random) * 1000
}

/**
 * The strokes of a flash: one at full strength, then up to
 * LIGHTNING_MULTI_FLASH_MAX in all, each further one with chance
 * LIGHTNING_MULTI_FLASH_PROBABILITY.
 *
 * @param random - Random source
 */
export function flashStrokes(random: RandomSource): FlashStroke[] {
  const strokes: FlashStroke[] = [{ atMs: 0, strength: 1 }]
  while (strokes.length < LIGHTNING_MULTI_FLASH_MAX && random() < LIGHTNING_MULTI_FLASH_PROBABILITY) {
    strokes.push({
      atMs: strokes.length * LIGHTNING_STROKE_SPACING_MS,
      strength: between(LIGHTNING_STROKE_STRENGTH_MIN, 1, random),
    })
  }
  return strokes
}

function wrapDegrees(degrees: number): number {
  return ((degrees % 360) + 360) % 360
}

/**
 * Bearing of a flash: an even chance of falling within the view, else anywhere around.
 *
 * @param view - The camera's heading and horizontal field of view
 * @param random - Random source
 * @returns Degrees clockwise from north, 0 up to 360
 */
export function flashBearing(view: LightningView, random: RandomSource): number {
  if (random() < LIGHTNING_IN_VIEW_PROBABILITY) {
    return wrapDegrees(view.headingDeg + (random() - 0.5) * view.horizontalFovDeg)
  }
  return random() * 360
}

/**
 * Draws a new flash.
 *
 * @param input.startMs - When it starts
 * @param input.bearingDeg - Bearing to use, or null to draw one with `flashBearing`
 * @param input.view - The camera's horizontal view at the start
 * @param input.random - Random source
 */
export function createFlash(input: {
  startMs: number
  bearingDeg: number | null
  view: LightningView
  random: RandomSource
}): Flash {
  const { startMs, bearingDeg, view, random } = input
  return {
    startMs,
    bearingDeg: bearingDeg === null ? flashBearing(view, random) : wrapDegrees(bearingDeg),
    distanceM: between(LIGHTNING_DISTANCE_MIN_M, LIGHTNING_DISTANCE_MAX_M, random),
    strokes: flashStrokes(random),
  }
}

/**
 * Strength of a flash at a time: the brightest of its strokes, each falling to
 * 1/e over LIGHTNING_STROKE_DECAY_MS.
 *
 * @param flash - The flash
 * @param nowMs - Time on the clock its start was read from
 * @returns 0..1; exactly 0 before the start and once the last stroke has died
 */
export function flashStrength(flash: Flash, nowMs: number): number {
  let strength = 0
  for (const stroke of flash.strokes) {
    const elapsedMs = nowMs - flash.startMs - stroke.atMs
    if (elapsedMs >= 0) {
      strength = Math.max(strength, stroke.strength * Math.exp(-elapsedMs / LIGHTNING_STROKE_DECAY_MS))
    }
  }
  return strength < LIGHTNING_STRENGTH_FLOOR ? 0 : strength
}

/** Whether a storm counts as active, and since when the report has said otherwise */
export interface StormState {
  active: boolean
  /** When the report began to differ from `active`, or null while they agree */
  pendingSinceMs: number | null
}

/** The weather report a storm state is stepped with */
export interface StormInput {
  hasThunderstorm: boolean
  nowMs: number
  /** Take the report without a delay: the first one after an airport change or a camera jump (`nextStormReport`) */
  instantChange: boolean
}

/**
 * Steps the storm: it starts once reported for THUNDERSTORM_ONSET_DELAY and ends
 * once absent for THUNDERSTORM_CESSATION_DELAY, so a report that flickers
 * between two stations does not switch it.
 *
 * @param previous - State after the last step
 * @param input - The report now
 */
export function nextStormState(previous: StormState, input: StormInput): StormState {
  const { hasThunderstorm, nowMs, instantChange } = input
  if (instantChange || hasThunderstorm === previous.active) {
    return { active: hasThunderstorm, pendingSinceMs: null }
  }
  const pendingSinceMs = previous.pendingSinceMs ?? nowMs
  const delayMs = (hasThunderstorm ? THUNDERSTORM_ONSET_DELAY : THUNDERSTORM_CESSATION_DELAY) * 1000
  if (nowMs - pendingSinceMs >= delayMs) {
    return { active: hasThunderstorm, pendingSinceMs: null }
  }
  return { active: previous.active, pendingSinceMs }
}

/**
 * Whether the camera moved so far between two weather updates (more than
 * WEATHER_CAMERA_JUMP_DEG) that the weather held no longer belongs to where it is.
 *
 * @param previous - Camera position at the last update, in degrees
 * @param next - Camera position now, in degrees
 */
export function cameraJumped(previous: { lat: number; lon: number }, next: { lat: number; lon: number }): boolean {
  const eastWest = (next.lon - previous.lon) * Math.cos((next.lat * Math.PI) / 180)
  return Math.hypot(next.lat - previous.lat, eastWest) > WEATHER_CAMERA_JUMP_DEG
}

/** What tells one write of the weather store from the next */
export interface WeatherWrite {
  /** The store's precipitation object: a new one with each METAR, interpolation or debug override applied */
  precipitation: object
  /** The store's `lastFetchTime`, which also moves when a fetch finds the weather unchanged */
  fetchTimeMs: number
  /** Whether the debug panel holds the weather, whatever the METAR says */
  overridden: boolean
}

/** The weather store and the viewer's place, as `nextStormReport` reads them */
export interface WeatherNow {
  airportIcao: string | null
  cameraPosition: { lat: number; lon: number } | null
  /** Station of the store's METAR, or null without one */
  stationIcao: string | null
  hasThunderstorm: boolean
  write: WeatherWrite
}

/** The thunderstorm report that belongs to where the viewer is */
export interface StormReport {
  /** Undefined before the first weather */
  airportIcao: string | null | undefined
  switchedAtMs: number
  cameraPosition: { lat: number; lon: number } | null
  /** The last write seen */
  write: WeatherWrite | null
  hasThunderstorm: boolean
  /** While waiting for weather written after a switch: when to stop waiting, or null when not waiting */
  waitUntilMs: number | null
  /** The next step takes the report without a delay and drops the flash in progress */
  instantChange: boolean
}

/** The report before any weather */
export const NO_STORM_REPORT: StormReport = {
  airportIcao: undefined,
  switchedAtMs: 0,
  cameraPosition: null,
  write: null,
  hasThunderstorm: false,
  waitUntilMs: null,
  instantChange: false,
}

/**
 * Takes the weather store's state into the report. An airport change drops the
 * storm until weather for the new airport is written: the store keeps the old
 * airport's weather until then, and a slow METAR of the old one can still arrive.
 * A camera jump drops it until the next write, or for WEATHER_REFRESH_INTERVAL,
 * the store's own refresh, since at an airport nothing need be written sooner.
 *
 * @param previous - Report after the last change
 * @param weather - The store and the viewer's place now
 * @param nowMs - Time on the clock the storm is stepped on
 */
export function nextStormReport(previous: StormReport, weather: WeatherNow, nowMs: number): StormReport {
  const placed = followPlace(previous, weather, nowMs)
  if (!isNewWrite(previous.write, weather.write)) return placed
  if (belongsHere(weather)) {
    const instantChange = placed.instantChange || placed.waitUntilMs !== null
    return { ...placed, hasThunderstorm: weather.hasThunderstorm, waitUntilMs: null, instantChange }
  }
  // Without a METAR the store was cleared, so there is no storm to report; another station's says nothing
  // about here, unless it ends a storm the debug panel set.
  return stormEnded(previous.write, weather) ? { ...placed, hasThunderstorm: false } : placed
}

/** Whether a write that does not belong here ends the storm: the store cleared, or the debug panel released it */
function stormEnded(previousWrite: WeatherWrite | null, weather: WeatherNow): boolean {
  if (weather.stationIcao === null) return true
  return previousWrite?.overridden === true && !weather.write.overridden
}

function followPlace(previous: StormReport, weather: WeatherNow, nowMs: number): StormReport {
  const { airportIcao, write } = weather
  const placed = { ...previous, airportIcao, write, cameraPosition: weather.cameraPosition ?? previous.cameraPosition }
  if (airportIcao !== previous.airportIcao) {
    const waitUntilMs = Number.POSITIVE_INFINITY
    return { ...placed, switchedAtMs: nowMs, hasThunderstorm: false, waitUntilMs, instantChange: true }
  }
  if (jumpedAway(previous, weather, nowMs)) {
    return { ...placed, waitUntilMs: previous.waitUntilMs ?? nowMs + WEATHER_REFRESH_INTERVAL, instantChange: true }
  }
  return placed
}

/** Whether the camera jumped, other than on its flight to an airport just picked, whose weather may be here already */
function jumpedAway(previous: StormReport, weather: WeatherNow, nowMs: number): boolean {
  if (!previous.cameraPosition || !weather.cameraPosition) return false
  const flightMs = 2 * AIRPORT_FLYTO_DURATION * 1000
  const flying = weather.airportIcao !== null && nowMs - previous.switchedAtMs < flightMs
  return !flying && cameraJumped(previous.cameraPosition, weather.cameraPosition)
}

function isNewWrite(previous: WeatherWrite | null, next: WeatherWrite): boolean {
  return (
    previous?.precipitation !== next.precipitation ||
    previous.fetchTimeMs !== next.fetchTimeMs ||
    previous.overridden !== next.overridden
  )
}

function belongsHere({ airportIcao, stationIcao, write }: WeatherNow): boolean {
  return airportIcao === null || write.overridden || stationIcao === airportIcao
}

/**
 * The report to step the storm with this frame: none while waiting for weather
 * after a switch, and the one held once a camera jump has waited long enough.
 *
 * @param report - The report from `nextStormReport`
 * @param nowMs - Time on the clock the storm is stepped on
 */
export function stormInput(report: StormReport, nowMs: number): StormInput {
  const { hasThunderstorm, waitUntilMs, instantChange } = report
  const waiting = waitUntilMs !== null && nowMs < waitUntilMs
  return { hasThunderstorm: hasThunderstorm && !waiting, nowMs, instantChange: instantChange || waitUntilMs !== null }
}

/**
 * The report once `stormInput` has been stepped with: its change is taken, and a wait that ran out is over.
 *
 * @param report - The report stepped with
 * @param nowMs - The time it was stepped at
 */
export function steppedReport(report: StormReport, nowMs: number): StormReport {
  const waiting = report.waitUntilMs !== null && nowMs < report.waitUntilMs
  return { ...report, instantChange: false, waitUntilMs: waiting ? report.waitUntilMs : null }
}

/** A horizontal place in meters, in axes shared by all that are compared */
export interface FlashPlace {
  eastM: number
  northM: number
}

/** Distance and bearing (degrees clockwise from north) of a place from another */
function fromPlace(from: FlashPlace, to: FlashPlace): { distanceM: number; bearingDeg: number } {
  const [eastM, northM] = [to.eastM - from.eastM, to.northM - from.northM]
  return { distanceM: Math.hypot(eastM, northM), bearingDeg: (Math.atan2(eastM, northM) * 180) / Math.PI }
}

/**
 * The cloud a flash moves into: of those between LIGHTNING_DISTANCE_MIN_M and LIGHTNING_DISTANCE_MAX_M of the camera
 * and within the drawn deck, the one nearest to the flash's bearing from the camera; of several within LIGHTNING_BEARING_TIE_DEG of that one,
 * the nearest to the camera.
 *
 * @param input.clouds - Middles of the clouds
 * @param input.camera - Where the camera is
 * @param input.flash - Where the flash was meant to be
 * @param input.center - Middle of the drawn deck
 * @param input.radiusM - Radius of the drawn deck
 * @returns The cloud's middle, or null when none is within LIGHTNING_CLOUD_BEARING_MAX_DEG of the flash's bearing
 */
export function cloudForFlash(input: {
  clouds: readonly FlashPlace[]
  camera: FlashPlace
  flash: FlashPlace
  center: FlashPlace
  radiusM: number
}): FlashPlace | null {
  const { clouds, camera, flash, center, radiusM } = input
  const { bearingDeg: flashDeg } = fromPlace(camera, flash)
  const near = clouds
    .map((cloud) => {
      const { distanceM, bearingDeg } = fromPlace(camera, cloud)
      const turnDeg = wrapDegrees(bearingDeg - flashDeg)
      return { cloud, distanceM, offDeg: Math.min(turnDeg, 360 - turnDeg) }
    })
    .filter(({ distanceM }) => distanceM >= LIGHTNING_DISTANCE_MIN_M && distanceM <= LIGHTNING_DISTANCE_MAX_M)
    .filter(({ offDeg }) => offDeg <= LIGHTNING_CLOUD_BEARING_MAX_DEG)
    .filter(({ cloud }) => fromPlace(center, cloud).distanceM <= radiusM)
  const leastDeg = Math.min(...near.map(({ offDeg }) => offDeg))
  const tied = near.filter(({ offDeg }) => offDeg <= leastDeg + LIGHTNING_BEARING_TIE_DEG)
  return tied.sort((a, b) => a.distanceM - b.distanceM)[0]?.cloud ?? null
}

/** Where a flash sits against the cloud layers drawn */
export interface FlashSetting {
  /** Height of the flash above the ground, in meters */
  flashHeightM: number
  /** Mix toward white of the glow on open sky at full strength, 0 for none */
  skyGlowPeak: number
}

/**
 * Where a flash sits for the layers the stage draws: inside the highest cumulonimbus, else the top one, or at
 * LIGHTNING_NO_CLOUD_HEIGHT_M without any. With no layer of BKN or more there is
 * too little cloud to light, so the open sky glows as well.
 *
 * @param layers - The stage's layers, lowest first (`buildCloudLayerUniforms`)
 */
export function flashSetting(layers: readonly CloudLayerUniform[]): FlashSetting {
  const cloud = layers.findLast((layer) => layer.form === 'cumulonimbus') ?? layers.at(-1)
  const broken = layers.some((layer) => layer.coverage >= WEATHER_STAGE_SUN_SHADE_COVERAGE)
  return {
    flashHeightM: cloud ? cloud.base + LIGHTNING_CLOUD_HEIGHT_FRACTION * cloud.thickness : LIGHTNING_NO_CLOUD_HEIGHT_M,
    skyGlowPeak: broken ? 0 : LIGHTNING_SKY_GLOW_PEAK,
  }
}

/** The storm, the flash in progress and the plan for the next one */
export interface LightningTimeline {
  storm: StormState
  flash: Flash | null
  /** When the next flash starts, or null while none is planned */
  nextStartMs: number | null
}

/** The timeline before the first step */
export const NO_LIGHTNING: LightningTimeline = {
  storm: { active: false, pendingSinceMs: null },
  flash: null,
  nextStartMs: null,
}

/** What the timeline is stepped with each frame */
export interface LightningStepInput extends StormInput {
  /** Whether flashes are made at all (settings); a view that draws none still makes them for its insets */
  enabled: boolean
  /** Start a flash now, at this bearing or at a drawn one for null; null for no request */
  request: { bearingDeg: number | null } | null
  /** Reads the camera's view; called only when a flash starts */
  view: () => LightningView
  random: RandomSource
}

/**
 * Steps the storm and its flashes by one frame. The storm's end, an instant
 * change and lightning going off all drop the flash in progress and the plan.
 *
 * @param previous - Timeline after the last frame
 * @param input - This frame's time, weather and settings
 */
export function stepLightning(previous: LightningTimeline, input: LightningStepInput): LightningTimeline {
  const { nowMs, enabled, instantChange, request, random } = input
  const storm = nextStormState(previous.storm, input)
  if (!storm.active || !enabled) {
    return { storm, flash: null, nextStartMs: null }
  }
  if (instantChange || previous.nextStartMs === null) {
    return { storm, flash: null, nextStartMs: nextFlashStart(nowMs, random) }
  }
  if (request || nowMs >= previous.nextStartMs) {
    return { storm, flash: startFlash(input), nextStartMs: nextFlashStart(nowMs, random) }
  }
  return { storm, flash: liveFlash(previous.flash, nowMs), nextStartMs: previous.nextStartMs }
}

function startFlash({ nowMs, request, view, random }: LightningStepInput): Flash {
  return createFlash({ startMs: nowMs, bearingDeg: request?.bearingDeg ?? null, view: view(), random })
}

function liveFlash(flash: Flash | null, nowMs: number): Flash | null {
  const died = flash !== null && nowMs > flash.startMs && flashStrength(flash, nowMs) === 0
  return died ? null : flash
}
