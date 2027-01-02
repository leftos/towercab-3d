/** Where an aircraft stands on a runway's surface, worked out from the two ends' coordinates. */

import {
  RUNWAY_ALIGNMENT_DEG,
  RUNWAY_END_MARGIN_FT,
  RUNWAY_MIN_LINE_FT,
  RUNWAY_WIDTH_BUFFER_FT,
} from '@/constants/flightPhase'
import type { Runway, RunwayEnd } from '@/types/airport'
import { calculateBearing, haversineDistanceFt, headingDifference } from './geoMath'
import type { RunwayProximity } from './types'

/** Width taken for a runway without one in the data (ft): a small field's */
const DEFAULT_WIDTH_FT = 75

const hasCoordinates = ({ lat, lon }: RunwayEnd) => lat !== 0 || lon !== 0

/** The distance between two ends of a runway (ft) */
const spanFt = (from: RunwayEnd, to: RunwayEnd) => haversineDistanceFt(from.lat, from.lon, to.lat, to.lon)

/**
 * The true bearing from one end of a runway to the other, taken from their coordinates, or the heading the data gives
 * the end looked from where the two are one point.
 *
 * @param from The end looked from
 * @param to The other end
 * @returns The bearing in degrees
 */
export function runwayBearing(from: RunwayEnd, to: RunwayEnd): number {
  if (spanFt(from, to) < RUNWAY_MIN_LINE_FT) return from.headingTrue
  return calculateBearing(from.lat, from.lon, to.lat, to.lon)
}

/** An aircraft's place against the line between a runway's ends */
interface RunwayPlace {
  /** Distance past the low end along the line, negative before it (ft) */
  alongFt: number
  /** Distance from the line, either side (ft) */
  acrossFt: number
  /** Distance between the ends (ft) */
  lengthFt: number
  /** True bearing from the low end to the high end */
  bearingDeg: number
}

/** Throws for a runway with a value that is not a number, which would otherwise read as a runway nothing is on */
function checkNumbers({ ident, lowEnd, highEnd, lengthFt, widthFt }: Runway): void {
  const ends = [lowEnd, highEnd].flatMap(({ lat, lon }) => [lat, lon])
  if ([...ends, lengthFt, widthFt].every(Number.isFinite)) return
  throw new Error(`runway ${ident} has a coordinate, length or width that is not a number`)
}

/** The place of a position against a runway, or null for a runway whose ends draw no line */
function placeOn(lat: number, lon: number, runway: Runway): RunwayPlace | null {
  checkNumbers(runway)
  const { lowEnd, highEnd } = runway
  if (!hasCoordinates(lowEnd) || !hasCoordinates(highEnd) || spanFt(lowEnd, highEnd) < RUNWAY_MIN_LINE_FT) return null
  const bearingDeg = runwayBearing(lowEnd, highEnd)
  const distanceFt = haversineDistanceFt(lowEnd.lat, lowEnd.lon, lat, lon)
  const offRad = (headingDifference(bearingDeg, calculateBearing(lowEnd.lat, lowEnd.lon, lat, lon)) * Math.PI) / 180
  return {
    alongFt: distanceFt * Math.cos(offRad),
    acrossFt: Math.abs(distanceFt * Math.sin(offRad)),
    lengthFt: spanFt(lowEnd, highEnd),
    bearingDeg,
  }
}

const halfWidthFt = (runway: Runway) => (runway.widthFt || DEFAULT_WIDTH_FT) / 2

/** How far from its line a runway's surface is taken to reach (ft) */
const reachFt = (runway: Runway) => halfWidthFt(runway) + RUNWAY_WIDTH_BUFFER_FT

/**
 * Whether a place is on a runway's pavement or within a margin past it, and no further from its line than a reach to the
 * side. The pavement reaches past each end of the line by what the runway's length has over the distance between the
 * ends, and by nothing where it has nothing over.
 */
function isOnPavement(runway: Runway, { alongFt, acrossFt, lengthFt }: RunwayPlace, marginFt: number, sideFt: number) {
  const pastFt = Math.max(0, runway.lengthFt - lengthFt) + marginFt
  return acrossFt <= sideFt && alongFt >= -pastFt && alongFt <= lengthFt + pastFt
}

/**
 * Whether a position is on a runway's pavement, which holds whatever way an aircraft stands there. Within the margin past
 * the pavement only an aircraft along the runway is on it (`occupiedRunway`).
 *
 * @param lat Latitude of the position
 * @param lon Longitude of the position
 * @param runway The runway; one whose ends draw no line has no surface
 * @returns True on the surface
 */
export function isOnRunway(lat: number, lon: number, runway: Runway): boolean {
  const place = placeOn(lat, lon, runway)
  return place !== null && isOnPavement(runway, place, 0, reachFt(runway))
}

/** The end a direction of travel along a runway starts from, and how far off the runway's line the direction is */
function endFor(runway: Runway, bearingDeg: number, directionDeg: number): { end: RunwayEnd; offDeg: number } {
  const offDeg = Math.abs(headingDifference(bearingDeg, directionDeg))
  return offDeg <= 90 ? { end: runway.lowEnd, offDeg } : { end: runway.highEnd, offDeg: 180 - offDeg }
}

/** How well an aircraft fits a runway (less is better), or null when it is off its surface or points across it */
function fitOn(lat: number, lon: number, directionDeg: number, runway: Runway) {
  const place = placeOn(lat, lon, runway)
  if (!place || !isOnPavement(runway, place, RUNWAY_END_MARGIN_FT, reachFt(runway))) return null
  const { end, offDeg } = endFor(runway, place.bearingDeg, directionDeg)
  if (offDeg > RUNWAY_ALIGNMENT_DEG) return null
  const misfit = place.acrossFt / reachFt(runway) + offDeg / RUNWAY_ALIGNMENT_DEG
  return { runway, end, misfit, acrossFt: place.acrossFt }
}

/**
 * The runway whose surface an aircraft is on and whose line it points along, named by the end it points away from. Of
 * several, the one it fits best, across and in direction together: of two parallels that is the nearer line, of two that
 * cross the one it points along.
 *
 * @param lat Latitude of the aircraft
 * @param lon Longitude of the aircraft
 * @param directionDeg True direction the aircraft points or moves in
 * @param runways The airport's runways
 * @returns The runway and its end, or null for an aircraft that crosses a runway or is on none
 */
export function occupiedRunway(
  lat: number,
  lon: number,
  directionDeg: number,
  runways: readonly Runway[],
): RunwayProximity | null {
  let best: ReturnType<typeof fitOn> = null
  for (const runway of runways) {
    const fit = fitOn(lat, lon, directionDeg, runway)
    if (fit && (!best || fit.misfit < best.misfit)) best = fit
  }
  if (!best) return null
  const distanceFt = haversineDistanceFt(lat, lon, best.end.lat, best.end.lon)
  return {
    runway: best.runway,
    endIdent: best.end.ident,
    distanceNm: distanceFt / 6076.12,
    distanceFt,
    isInbound: false,
    lateralOffsetFt: best.acrossFt,
  }
}

/**
 * What of the runways is under an aircraft, reaching a margin past each runway's sides and ends. Along where it points
 * along any runway it is on, so that a crossing runway does not hide the one it lines up on.
 *
 * @param lat Latitude of the aircraft
 * @param lon Longitude of the aircraft
 * @param headingDeg True direction the aircraft points in
 * @param runways The airport's runways
 * @param marginFt How far past the pavement still counts (ft)
 * @returns 'along' or 'across', or null for an aircraft on no runway
 */
export function runwayUnder(
  lat: number,
  lon: number,
  headingDeg: number,
  runways: readonly Runway[],
  marginFt: number,
): 'along' | 'across' | null {
  let under: 'across' | null = null
  for (const runway of runways) {
    const place = placeOn(lat, lon, runway)
    if (!place || !isOnPavement(runway, place, marginFt, halfWidthFt(runway) + marginFt)) continue
    if (endFor(runway, place.bearingDeg, headingDeg).offDeg <= RUNWAY_ALIGNMENT_DEG) return 'along'
    under = 'across'
  }
  return under
}
