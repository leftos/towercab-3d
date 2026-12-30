/**
 * The height above ground a frame draws for an aircraft, and what its source says about being on the ground there.
 */

import { FEET_TO_METERS, VATSIM_MOVING_MIN_SPEED_KTS, VNAS_PREFERENCE_THRESHOLD_MS } from '@/constants'
import { indexOfObservation, lastHeightSampleBy } from '@/stores/observationSearch'
import { isLivePlayback } from '@/stores/timeline/drawnSamples'
import { lerp, stepMeters } from '@/stores/timeline/motionMath'
import { isLastBeforeGone } from '@/stores/timeline/vnasStillness'
import type { AircraftObservation } from '@/types/aircraft-timeline'
import { haversineDistanceFt } from '@/utils/aircraft/geoMath'
import { type HoldGap, heightAboveGroundClosingGap } from '@/utils/aircraft/reportEase'
import { TERRAIN_RESAMPLE_DISTANCE_METERS } from '@/utils/aircraft/terrainSampling'

/** The newest observation that carries a height above ground, or null when none does. */
export function newestHeightSample(observations: AircraftObservation[]): AircraftObservation | null {
  for (let i = observations.length - 1; i >= 0; i--) {
    if (observations[i].heightAboveGround !== undefined) return observations[i]
  }
  return null
}

/** The samples a frame is drawn from, and the fraction drawn between them */
export interface DrawnBracket {
  /** The bracket's earlier sample, or the sample held or extrapolated from; null before the first drawn sample */
  before: AircraftObservation | null
  /** The bracket's later sample, or null without a bracket; before the first drawn sample, the sample read */
  after: AircraftObservation | null
  /** The bracket fraction drawn (`bracketFraction`), read only with a bracket */
  t: number
}

/**
 * A report this far (m) from a silent hovering type's last sample shows that the aircraft left it: an estimate, beyond a
 * hover's drift and the rounding of VATSIM's positions
 */
const SILENT_HOVER_MAX_DRIFT_METERS = 50

/**
 * A report whose altitude is over this far (25 ft) from a silent hovering type's last sample's shows that it climbed or
 * descended since. Over the largest step in the reported altitude of a parked aircraft in a recorded session (18.4 ft)
 */
const SILENT_HOVER_CLIMB_MIN_METERS = 25 * FEET_TO_METERS

/**
 * The farthest (m) from its bracket's own position an aircraft is drawn over the ground the source reads there: an
 * estimate, over the frame a new bracket starts behind (2 m at 80 kt and 20 fps)
 */
const SOURCE_GROUND_MAX_OFFSET_METERS = 10

/** Whether a report shows an aircraft moving, or elsewhere than a silent hovering type's last sample. */
function hasLeftHover(sample: AircraftObservation, report: AircraftObservation): boolean {
  if (report.groundspeed >= VATSIM_MOVING_MIN_SPEED_KTS) return true
  return stepMeters(sample, report) >= SILENT_HOVER_MAX_DRIFT_METERS
}

/**
 * The height above ground (m) of a silent hovering type at a sample or report drawn: its last sample's, and what the
 * altitude moved since when that is over SILENT_HOVER_CLIMB_MIN_METERS.
 */
function silentHeightAt(sample: AircraftObservation, height: number, drawn: AircraftObservation): number {
  const climbed = drawn.altitude - sample.altitude
  return Math.abs(climbed) > SILENT_HOVER_CLIMB_MIN_METERS ? height + climbed : height
}

/**
 * The height a hovering type is drawn at through the silence after its newest sample with one: that sample's, moved by
 * what the reports drawn show it climbed or descended (`silentHeightAt`); null once a report since, up to the newest one
 * drawn, shows that it left (`hasLeftHover`).
 */
function silentHoverHeight(
  observations: AircraftObservation[],
  sample: AircraftObservation,
  { before, after, t }: DrawnBracket & { before: AircraftObservation },
): number | null {
  const height = sample.heightAboveGround
  if (height === undefined) return null
  const newestDrawn = after ?? before
  for (let i = indexOfObservation(observations, sample) + 1; i < observations.length; i++) {
    if (observations[i].observedAt > newestDrawn.observedAt) break
    if (hasLeftHover(sample, observations[i])) return null
  }
  const from = silentHeightAt(sample, height, before)
  return after === null ? from : lerp(from, silentHeightAt(sample, height, after), t)
}

/**
 * Height above ground at the displayed instant.
 *
 * Lerped between two bracketing samples that both carry it; while extrapolating or held, the nearest sample's.
 * Null when a bracketing sample lacks it, and once the newest sample carrying it was received
 * `VNAS_PREFERENCE_THRESHOLD_MS` or more ago, so an aircraft fallen back to VATSIM is treated as a source
 * without height. A bracket held at the last sample before the aircraft was gone keeps that sample's
 * (`lastingBracketHeight`). A type that hovers keeps a height in both cases once display time has reached the newest sample with
 * one, until a report shows that it left (`silentHoverHeight`).
 *
 * Args:
 *   observations: The drawn list.
 *   bracket: The samples the frame is drawn from.
 *   now: The frame's time (ms).
 *   hovers: Whether the aircraft's type is one that hovers (`isHoveringType`).
 */
function heightAboveGroundAt(
  observations: AircraftObservation[],
  bracket: DrawnBracket,
  now: number,
  hovers: boolean,
): number | null {
  const newest = newestHeightSample(observations)
  if (!newest) return null
  const height = lastingBracketHeight(bracket, newest, now)
  if (height !== null || !hovers || !hasEarlierSample(bracket)) return height
  const lastHeard = lastHeardHeightSample(observations, bracket)
  if (!lastHeard || bracket.before.observedAt < lastHeard.observedAt) return height
  return silentHoverHeight(observations, lastHeard, bracket)
}

/**
 * The newest sample with a height above ground a live frame has when it draws a bracket. A list played outside live goes
 * on after the frame's own time, so there it is the newest one up to the bracket's earlier sample.
 */
function lastHeardHeightSample(
  observations: AircraftObservation[],
  { before }: DrawnBracket,
): AircraftObservation | null {
  if (isLivePlayback() || !before) return newestHeightSample(observations)
  return lastHeightSampleBy(observations, before.observedAt)
}

/** Whether a frame is drawn from a sample at or before display time, not only on the way to its first one. */
function hasEarlierSample(bracket: DrawnBracket): bracket is DrawnBracket & { before: AircraftObservation } {
  return bracket.before !== null
}

/**
 * A bracket's height above ground (`bracketHeight`), null once the `newest` sample with one was received
 * VNAS_PREFERENCE_THRESHOLD_MS or more ago. A bracket held at the last sample before the aircraft was gone keeps that
 * sample's for as long as it is held, whatever the later sample carries.
 */
function lastingBracketHeight(bracket: DrawnBracket, newest: AircraftObservation, now: number): number | null {
  const { before, after, t } = bracket
  if (before && after && t === 0 && isLastBeforeGone(before)) return before.heightAboveGround ?? null
  return now - newest.receivedAt < VNAS_PREFERENCE_THRESHOLD_MS ? bracketHeight(bracket) : null
}

/** The height above ground a bracket is drawn at, or its one sample's; null when a sample of it carries none. */
export function bracketHeight({ before, after, t }: DrawnBracket): number | null {
  if (before && after) {
    if (before.heightAboveGround === undefined || after.heightAboveGround === undefined) return null
    return lerp(before.heightAboveGround, after.heightAboveGround, t)
  }
  return (before ?? after)?.heightAboveGround ?? null
}

/**
 * Whether `sourceGroundHeightAt` reads the ground where the aircraft is drawn: near the place the bracket gives, between
 * two samples that carry a height, or held at its first sample. Past the newest sample, on the way to the first one, or
 * while the aircraft is still drawn on its way back from a dropout, it is another place's.
 */
export function isSourceGroundCurrent(
  { before, after, t }: DrawnBracket,
  drawn: { latitude: number; longitude: number },
): boolean {
  if (after?.heightAboveGround === undefined) return false
  if (before !== null && before.heightAboveGround === undefined) return false
  const from = before ?? after
  const latitude = lerp(from.latitude, after.latitude, t)
  const longitude = lerp(from.longitude, after.longitude, t)
  const meters = haversineDistanceFt(drawn.latitude, drawn.longitude, latitude, longitude) * FEET_TO_METERS
  return meters <= (before === null ? TERRAIN_RESAMPLE_DISTANCE_METERS : SOURCE_GROUND_MAX_OFFSET_METERS)
}

/** The ground's height in the source's own world at a sample (m, ellipsoidal), or null when it carries no height. */
function sampleSourceGround(sample: AircraftObservation | null): number | null {
  return sample?.heightAboveGround === undefined ? null : sample.altitude - sample.heightAboveGround
}

/**
 * The ground's height in the source's own world at the displayed instant (m, ellipsoidal): between two samples that
 * carry a height, else at the one of them that does, else at the newest such sample held; null without one.
 */
export function sourceGroundHeightAt(observations: AircraftObservation[], bracket: DrawnBracket): number | null {
  const { before, after, t } = bracket
  const from = sampleSourceGround(before)
  const to = sampleSourceGround(after)
  if (from !== null && to !== null) return lerp(from, to, t)
  return from ?? to ?? sampleSourceGround(lastHeardHeightSample(observations, bracket))
}

/**
 * The interpolated state's ground flag, taken from the observation that supplies it.
 *
 * vNAS's flag is the 50/80 ft label hysteresis, not a ground contact, so without a height above ground at the
 * displayed instant (a replay recorded before the field, or a bracket that mixes in a sample without it) it is
 * null and the aircraft takes the blends of a source without ground state. The observation keeps its flag for labels.
 */
export function drawingGroundFlag(flagSource: AircraftObservation, heightAboveGround: number | null): boolean | null {
  if (flagSource.source === 'vnas' && heightAboveGround === null) return null
  return flagSource.onGround
}

/**
 * Whether the flag source reports the aircraft airborne after the sample before it in the drawn list did not report it
 * on ground: two consecutive airborne samples, whatever the poll interval, so one wrong sample between on-ground ones
 * never counts. False for a vNAS flag source, whose flag is for labels only.
 */
export function reportedAirborneOf(observations: AircraftObservation[], flagSource: AircraftObservation): boolean {
  if (flagSource.source === 'vnas' || flagSource.onGround !== false) return false
  const index = indexOfObservation(observations, flagSource)
  return index < 1 || observations[index - 1].onGround !== true
}

/** Whether a gap closes on what a bracket itself gives at its place, not on a sample's own values. */
function closesOnBracket({ before, after }: DrawnBracket, gap: HoldGap): boolean {
  return before !== null && after !== null && !gap.toLater
}

/**
 * The height above ground a frame draws: what its samples give (`heightAboveGroundAt`), or, with a gap that has a part for
 * it, what the gap closes on plus what is left of that. A gap `toLater` closes on the later sample's; one to a parked
 * sample, a report or a drop hold's point on that sample's; any other gap of a bracket on the bracket's own at its place.
 * Null where the samples give none.
 */
export function drawnHeightAboveGround(
  observations: AircraftObservation[],
  bracket: DrawnBracket,
  now: number,
  hovers: boolean,
  gap: HoldGap | undefined,
): number | null {
  const reportedM = heightAboveGroundAt(observations, bracket, now, hovers)
  const laterM = (bracket.after ?? bracket.before)?.heightAboveGround
  if (reportedM === null || laterM === undefined || !gap) return reportedM
  const targetM = closesOnBracket(bracket, gap) ? reportedM : laterM
  return heightAboveGroundClosingGap(targetM, gap, now) ?? reportedM
}
