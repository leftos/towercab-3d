/**
 * Resting height per aircraft and per aircraft type, learned from vNAS.
 *
 * vNAS reports the height above ground of a reference point, not of the wheels, so an aircraft standing on the
 * ground reads a steady height near its resting height, which differs by type and by simulator. Each vNAS sample of a
 * slow fixed-wing aircraft low over the ground is a sample of that aircraft's resting height and of its type's; once
 * either has enough samples its resting height is the middle one (`middleSample`): always a sample, never a mean. A
 * type's window holds only a few from one callsign, so that one aircraft cannot fill it. An aircraft's resting height
 * is its own, else its type's until it has learned its own; contact and the drawn height take the type's only once two
 * of the aircraft's own samples confirm it (`hooks/interpolation/typeRest`). An aircraft's own value lives as long as
 * its timeline (`forgetCallsign`); the type table is kept for the session.
 *
 * An aircraft seen standing or taxiing far over that height has a raised rest beside it (`setRaisedRest`, decided by
 * the rules in `raisedRest`), which the parked tests and the flare take in its place (`restingHeightFor`).
 */

import {
  isRotorcraftType,
  RESTING_HEIGHT_MAX_GROUNDSPEED_KTS,
  RESTING_HEIGHT_MAX_SAMPLE_METERS,
  RESTING_HEIGHT_MAX_SAMPLES_PER_CALLSIGN,
  RESTING_HEIGHT_MAX_TALL_SAMPLE_METERS,
  RESTING_HEIGHT_MIN_SAMPLE_METERS,
  RESTING_HEIGHT_MIN_SAMPLES,
  RESTING_HEIGHT_SAMPLE_WINDOW,
  VERY_TALL_TYPES,
} from '@/constants'
import type { AircraftDataSource } from '@/types/aircraft-timeline'

/** Type codes that name no type and never key the table */
const PLACEHOLDER_TYPES = new Set(['', 'UNKN', 'ZZZZ'])

/** Generic designators of craft that hover or float (balloon, airship, ultralight helicopter, gyrocopter) */
const GENERIC_HOVERING_TYPES: ReadonlySet<string> = new Set(['BALL', 'SHIP', 'UHEL', 'GYRO'])

/** A sample in a type's window, with the callsign key it came from (null for a blank callsign) */
interface TypeSample {
  meters: number
  callsign: string | null
}

/**
 * The newest qualifying samples per normalized type code, oldest first, at most
 * RESTING_HEIGHT_MAX_SAMPLES_PER_CALLSIGN of them from one callsign
 */
const samplesByType = new Map<string, TypeSample[]>()

/** The learned resting height per normalized type code (metres): a middle one of its samples, once it has enough */
const restByType = new Map<string, number>()

/** The newest qualifying samples per normalized callsign, oldest first (metres) */
const samplesByCallsign = new Map<string, number[]>()

/** The learned resting height per normalized callsign (metres): a middle one of its samples, once it has enough */
const restByCallsign = new Map<string, number>()

/** The height a slow aircraft was seen standing or taxiing at, far over its resting height */
export interface RaisedRest {
  /** Raw height above ground (metres) */
  meters: number
  /** Observed time of the newest sample of the run it was taken from (ms) */
  takenAt: number
}

/** The raised rest per normalized callsign */
const raisedByCallsign = new Map<string, RaisedRest>()

/** The table key for a type code, or null for a missing or placeholder type. */
export function typeKey(type: string | null | undefined): string | null {
  if (type === null || type === undefined) return null
  const key = type.trim().toUpperCase()
  return PLACEHOLDER_TYPES.has(key) ? null : key
}

/** Whether a type code names a type: neither missing nor a placeholder. */
export function namesType(type: string | null | undefined): type is string {
  return typeKey(type) !== null
}

/**
 * Whether a type is one of craft that hover: a rotorcraft's or a generic designator of craft that hover or float. Such
 * an aircraft can stand still in the air, so it has no resting height here; `hoverContact` decides its contact.
 */
export function isHoveringType(type: string | null | undefined): boolean {
  if (isRotorcraftType(type)) return true
  const key = typeKey(type)
  return key !== null && GENERIC_HOVERING_TYPES.has(key)
}

/**
 * Whether `next` names a different type than `previous`: both name a type (neither missing nor a placeholder) and their
 * keys differ, so a case or whitespace difference, or a type named for the first time, is no change.
 */
export function isRestingTypeChange(previous: string | null | undefined, next: string | null | undefined): boolean {
  const before = typeKey(previous)
  const after = typeKey(next)
  return before !== null && after !== null && before !== after
}

/** The table key for a callsign, or null for a blank one. */
function callsignKey(callsign: string): string | null {
  const key = callsign.trim().toUpperCase()
  return key === '' ? null : key
}

/**
 * The sample in the middle of a window. An even count has two middle samples: the one nearer the value in force is
 * taken, and with none in force, or both equally near, the one on the newest sample's side.
 *
 * @param samples - The window, oldest first, never empty (metres)
 * @param inForce - The value the window has now (metres), undefined while it has none or takes no account of it
 */
function middleSample(samples: readonly number[], inForce: number | undefined): number {
  const sorted = [...samples].sort((a, b) => a - b)
  const upper = sorted[Math.floor(sorted.length / 2)]
  if (sorted.length % 2 === 1) return upper
  const lower = sorted[sorted.length / 2 - 1]
  if (inForce !== undefined) {
    const lean = Math.abs(lower - inForce) - Math.abs(upper - inForce)
    if (lean !== 0) return lean < 0 ? lower : upper
  }
  return samples[samples.length - 1] <= lower ? lower : upper
}

/**
 * The highest raw height a type's sample may teach: RESTING_HEIGHT_MAX_TALL_SAMPLE_METERS for a very tall type
 * (`VERY_TALL_TYPES`), else RESTING_HEIGHT_MAX_SAMPLE_METERS, so another type's burst above it never teaches one.
 */
function maxSampleMeters(type: string | null | undefined): number {
  const key = typeKey(type)
  return key !== null && VERY_TALL_TYPES.has(key)
    ? RESTING_HEIGHT_MAX_TALL_SAMPLE_METERS
    : RESTING_HEIGHT_MAX_SAMPLE_METERS
}

/**
 * Whether an observation is a resting-height sample: a vNAS sample of a type that does not hover (a hover would teach
 * a height above the ground) with a height above ground from RESTING_HEIGHT_MIN_SAMPLE_METERS to the type's
 * `maxSampleMeters`, under RESTING_HEIGHT_MAX_GROUNDSPEED_KTS.
 */
function qualifies(
  type: string | null | undefined,
  heightM: number | undefined,
  groundspeedKt: number,
  source: AircraftDataSource,
): heightM is number {
  return (
    source === 'vnas' &&
    !isHoveringType(type) &&
    heightM !== undefined &&
    Number.isFinite(heightM) &&
    heightM >= RESTING_HEIGHT_MIN_SAMPLE_METERS &&
    heightM <= maxSampleMeters(type) &&
    groundspeedKt < RESTING_HEIGHT_MAX_GROUNDSPEED_KTS
  )
}

/** Add a sample to an aircraft's own window and learn its resting height once the window holds enough. */
function addOwnSample(key: string, heightM: number) {
  const samples = samplesByCallsign.get(key) ?? []
  samples.push(heightM)
  if (samples.length > RESTING_HEIGHT_SAMPLE_WINDOW) samples.shift()
  samplesByCallsign.set(key, samples)
  if (samples.length >= RESTING_HEIGHT_MIN_SAMPLES) restByCallsign.set(key, middleSample(samples, undefined))
}

/**
 * Add a sample to a type's window and learn the type's resting height once the window holds enough. A callsign over its
 * share loses its own oldest sample there; a window over its size loses the oldest of all.
 */
function addTypeSample(key: string, sample: TypeSample) {
  const samples = samplesByType.get(key) ?? []
  samples.push(sample)
  const fromCallsign = (held: TypeSample) => held.callsign === sample.callsign
  if (samples.filter(fromCallsign).length > RESTING_HEIGHT_MAX_SAMPLES_PER_CALLSIGN) {
    samples.splice(samples.findIndex(fromCallsign), 1)
  }
  if (samples.length > RESTING_HEIGHT_SAMPLE_WINDOW) samples.shift()
  samplesByType.set(key, samples)
  if (samples.length < RESTING_HEIGHT_MIN_SAMPLES) return
  const heights = samples.map((held) => held.meters)
  restByType.set(key, middleSample(heights, restByType.get(key)))
}

/**
 * Record one observation as a resting-height sample of its aircraft and of its type when it qualifies: a vNAS sample
 * of a type that does not hover, with a height above ground from RESTING_HEIGHT_MIN_SAMPLE_METERS to the type's
 * `maxSampleMeters` (16 ft, 25 ft for a very tall type), under RESTING_HEIGHT_MAX_GROUNDSPEED_KTS. A placeholder type
 * feeds only the aircraft's own samples.
 *
 * @param callsign - The aircraft's callsign
 * @param type - The aircraft type code as the metadata carries it
 * @param heightM - The raw height above ground the source reports (metres), undefined when it reports none
 * @param groundspeedKt - The observation's groundspeed (kt)
 * @param source - The observation's source
 */
export function recordRestingSample(
  callsign: string,
  type: string | null | undefined,
  heightM: number | undefined,
  groundspeedKt: number,
  source: AircraftDataSource,
): void {
  if (!qualifies(type, heightM, groundspeedKt, source)) return
  const ownKey = callsignKey(callsign)
  if (ownKey !== null) addOwnSample(ownKey, heightM)
  const key = typeKey(type)
  if (key !== null) addTypeSample(key, { meters: heightM, callsign: ownKey })
}

/** Where an aircraft's resting height comes from: its own samples, or only other aircraft of its type */
export type RestingHeightSource = 'own' | 'type'

/**
 * An aircraft's resting height (metres): a middle one of its own last RESTING_HEIGHT_SAMPLE_WINDOW samples once it has
 * RESTING_HEIGHT_MIN_SAMPLES, else the one learned for its type, with which of the two it is. A type that hovers has
 * none, not even one the aircraft learned before its type was named.
 *
 * @returns The resting height and its source, or null while neither the aircraft nor its type has learned one
 */
export function restingHeightSourceFor(
  callsign: string,
  type: string | null | undefined,
): { meters: number; source: RestingHeightSource } | null {
  if (isHoveringType(type)) return null
  const ownKey = callsignKey(callsign)
  const own = ownKey === null ? undefined : restByCallsign.get(ownKey)
  if (own !== undefined) return { meters: own, source: 'own' }
  const key = typeKey(type)
  const typeRest = key === null ? undefined : restByType.get(key)
  return typeRest === undefined ? null : { meters: typeRest, source: 'type' }
}

/** An aircraft's raised rest, or null while it has none. */
export function raisedRestFor(callsign: string): RaisedRest | null {
  const key = callsignKey(callsign)
  return key === null ? null : (raisedByCallsign.get(key) ?? null)
}

/** Take a raised rest for an aircraft, in place of the one it has. */
export function setRaisedRest(callsign: string, raised: RaisedRest): void {
  const key = callsignKey(callsign)
  if (key !== null) raisedByCallsign.set(key, raised)
}

/** End an aircraft's raised rest. */
export function clearRaisedRest(callsign: string): void {
  const key = callsignKey(callsign)
  if (key !== null) raisedByCallsign.delete(key)
}

/** End every aircraft's raised rest, as when the playback mode changes. */
export function clearRaisedRests(): void {
  raisedByCallsign.clear()
}

/**
 * The height (metres) an aircraft rests at: its raised rest while it has one, else its own resting height, else its
 * type's (`restingHeightSourceFor`). The parked test and the flare take it as it is; contact and the drawn height take
 * the type's only once the aircraft's own samples confirm it.
 *
 * @returns The height, or null while the aircraft has no raised rest and neither it nor its type has learned one
 */
export function restingHeightFor(callsign: string, type: string | null | undefined): number | null {
  return raisedRestFor(callsign)?.meters ?? restingHeightSourceFor(callsign, type)?.meters ?? null
}

/**
 * Height above ground over the aircraft's resting height (`restingHeightFor`): the raw height less the resting height.
 *
 * @returns The height over rest (metres), or null while neither the aircraft nor its type has learned one
 */
export function heightOverRest(callsign: string, type: string | null | undefined, heightM: number): number | null {
  const rest = restingHeightFor(callsign, type)
  return rest === null ? null : heightM - rest
}

/** Forget an aircraft's own samples, resting height and raised rest, as when its timeline is removed or its type changes. */
export function forgetCallsign(callsign: string): void {
  const key = callsignKey(callsign)
  if (key === null) return
  samplesByCallsign.delete(key)
  restByCallsign.delete(key)
  raisedByCallsign.delete(key)
}

/** Forget every learned resting height. Tests only: the type table is kept for the session. */
export function resetRestingHeightsForTests(): void {
  samplesByType.clear()
  restByType.clear()
  samplesByCallsign.clear()
  restByCallsign.clear()
  raisedByCallsign.clear()
}
