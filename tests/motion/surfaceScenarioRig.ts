/**
 * Spoilers, reversers and wheel spin over the synthetic vNAS flights: the arrival deploys spoilers at
 * touchdown and reversers after it and stows both at 60 kt, with the wheels rolling at groundspeed; the departure
 * deploys nothing, turns its wheels backwards in the pushback and lets them coast to a stop after liftoff; the
 * go-around never touches down and deploys nothing.
 */

import { expect } from 'vitest'
import { KNOTS_TO_MS } from '@/constants/units'
import { buildFlights, type Flight, type FrameRecord, GO_AROUND_FT } from './harness'
import { truthAt } from './sim'

const WHEEL_RADIUS_M = 0.55 // the harness flies a B738

/** Wheel turns a second at a groundspeed (kt). */
export const revPerSec = (kts: number) => (kts * KNOTS_TO_MS) / (2 * Math.PI * WHEEL_RADIUS_M)

// The VATSIM cases are reported this far above the drawn terrain, so a drawn touchdown is read off the drawn
// terrain rather than the reported height.
export const TERRAIN_OFFSET_M = -8

// GA1's level pass: 15 m AGL puts the departure blend's weight over 0.5; 128 kt is over 60 kt
export const LEVEL_PASS_M = 15

// RealTraffic's 3 s poll: one wrong airborne sample holds the drawn flag false for a whole bracket
export const REALTRAFFIC_PERIOD_S = 3

/** The displayed instant (truth local seconds) of the first frame in contact after one out of contact. */
export function touchdownAt(recs: FrameRecord[]): number {
  const i = recs.findIndex((r, k) => k > 0 && r.inContact === true && recs[k - 1].inContact === false)
  expect(i).toBeGreaterThan(0)
  return recs[i].tLocal
}

/** The displayed instant of the first frame out of contact after one in contact. */
export function liftoffAt(recs: FrameRecord[]): number {
  const i = recs.findIndex((r, k) => k > 0 && r.inContact === false && recs[k - 1].inContact === true)
  expect(i).toBeGreaterThan(0)
  return recs[i].tLocal
}

/** The frames whose displayed instant is from one truth second up to another. */
export const between = (recs: FrameRecord[], from: number, to: number) => recs.filter((r) => r.tLocal >= from && r.tLocal < to)

/** Drawn height above the terrain (metres) at or below which the drawn aircraft is on it (the 0.1 m terrain offset). */
export const ON_TERRAIN_M = 0.5

/** The flights as the harness builds them, for choosing when a feed starts. */
export const FLIGHTS = buildFlights(GO_AROUND_FT).flights

/** The built flight of a callsign. */
export const flightOf = (callsign: string) => FLIGHTS.find((f) => f.callsign === callsign) as Flight

/** The first scenario second of the 15 s VATSIM report grid (3 + 15 n) at or after `s`. */
export const reportAtOrAfter = (s: number) => 3 + 15 * Math.ceil((s - 3) / 15)

/** The first VATSIM report of `f` whose truth is on the glide between 12 m and 30 m AGL: short final, in the landing blend. */
export function shortFinalReport(f: Flight): number {
  for (let tg = 3; tg <= 720; tg += 15) {
    const truth = truthAt(f.samples, tg - f.offset)
    if (truth && truth.segment === 'glide' && truth.agl > 12 && truth.agl < 30) return tg
  }
  throw new Error('no VATSIM report falls on the short final')
}

/** The scenario second of `f`'s RealTraffic sample at `periodS` in `segment` with groundspeed nearest `gs`. */
export function nearestSampleTime(f: Flight, periodS: number, segment: string, gs: number): number {
  const end = f.samples[f.samples.length - 1].t
  let best = Number.NaN
  let bestDiff = Number.POSITIVE_INFINITY
  for (let k = 1; k * periodS < end; k++) {
    const truth = truthAt(f.samples, k * periodS)
    if (!truth || truth.segment !== segment) continue
    const diff = Math.abs(truth.gs - gs)
    if (diff < bestDiff) {
      best = f.offset + k * periodS
      bestDiff = diff
    }
  }
  return best
}
