/**
 * The parked aircraft around each wanted airport. RealTraffic lists them in a request of their own, which is made far
 * less often than the one for traffic, so each list is kept here and given to the timeline with every traffic answer.
 */

import {
  REALTRAFFIC_PARKED_INTERVAL,
  REALTRAFFIC_PARKED_MAX_AGE,
  REALTRAFFIC_PARKED_MAX_GAP,
} from '@/constants/realtraffic'
import type { WantedAirport } from '@/services/realTrafficConditions'
import type { TrafficAircraft } from '@/services/realTrafficObservations'
import { calculateDistanceNM } from '@/utils/geoMath'

/** The parked aircraft around one airport */
interface ParkedList {
  /** The nearest to the airport first */
  aircraft: TrafficAircraft[]
  /**
   * When they last came or were given out, by the computer's clock: `performance.now()` can stand still while the
   * computer sleeps
   */
  usedAt: number
}

/** The list of each airport by its code */
const lists = new Map<string, ParkedList>()
/** When each airport's parked aircraft were last asked for, by its code, in the time of `performance.now()` */
const askedAt = new Map<string, number>()
/** When each aircraft was last seen moving, in epoch milliseconds, by `sightingKeys` */
const movedAt = new Map<string, number>()
/** The aircraft in the last traffic answer, moving or standing */
let present = { hexIds: new Set<number>(), callsigns: new Set<string>() }

/** What a sighting is kept under: the hex id where there is one, and the callsign for reports without a hex id */
function sightingKeys({ cid, callsign }: TrafficAircraft): string[] {
  return cid ? [`hex ${cid}`, `with hex ${callsign}`] : [`without hex ${callsign}`]
}

/** The keys of the sightings that count for a parked aircraft: the callsign only where one of the two has no hex id */
function parkedKeys({ cid, callsign }: TrafficAircraft): string[] {
  return [cid ? `hex ${cid}` : `with hex ${callsign}`, `without hex ${callsign}`]
}

/** Whether a minute has passed since the airport's parked aircraft were asked for, or they never were */
export function isParkedDue(icao: string): boolean {
  const asked = askedAt.get(icao)
  return asked === undefined || performance.now() - asked >= REALTRAFFIC_PARKED_INTERVAL
}

export function noteParkedAsked(icao: string): void {
  askedAt.set(icao, performance.now())
}

function forgetOldSightings(): void {
  const oldest = Date.now() - REALTRAFFIC_PARKED_MAX_AGE
  for (const [key, seenAt] of movedAt) {
    if (seenAt < oldest) movedAt.delete(key)
  }
}

/** Takes note of the aircraft in a traffic answer, which hide their parked reports */
export function noteActive(aircraft: readonly TrafficAircraft[]): void {
  forgetOldSightings()
  present = {
    hexIds: new Set(aircraft.flatMap(({ cid }) => (cid ? [cid] : []))),
    callsigns: new Set(aircraft.map(({ callsign }) => callsign)),
  }
  for (const state of aircraft) {
    if (!(state.groundspeed > 0)) continue
    const observedAt = state.apiTimestamp ? state.apiTimestamp * 1000 : Date.now()
    for (const key of sightingKeys(state)) movedAt.set(key, Math.max(observedAt, movedAt.get(key) ?? 0))
  }
}

/** Whether an aircraft stands where it was reported parked: it is not in the traffic, nor has it moved since */
function isStillParked(parked: TrafficAircraft): boolean {
  if (present.hexIds.has(parked.cid)) return false
  const reportedAt = (parked.apiTimestamp ?? 0) * 1000
  return parkedKeys(parked).every((key) => reportedAt >= (movedAt.get(key) ?? 0))
}

/** Makes these aircraft the airport's list */
export function recordParked(airport: WantedAirport, aircraft: readonly TrafficAircraft[]): void {
  const nearestFirst = aircraft
    .map((parked) => ({
      parked,
      distance: calculateDistanceNM(airport.lat, airport.lon, parked.latitude, parked.longitude),
    }))
    .sort((a, b) => a.distance - b.distance)
  lists.set(airport.icao, { aircraft: nearestFirst.map(({ parked }) => parked), usedAt: Date.now() })
}

function forgetAirport(icao: string): void {
  lists.delete(icao)
  askedAt.delete(icao)
}

/** The airport's list; one that was not used for too long is from before a pause, and is asked for anew */
function listOf(icao: string): readonly TrafficAircraft[] {
  const list = lists.get(icao)
  if (!list) return []
  const now = Date.now()
  if (Math.abs(now - list.usedAt) > REALTRAFFIC_PARKED_MAX_GAP) {
    forgetAirport(icao)
    return []
  }
  list.usedAt = now
  return list.aircraft
}

/**
 * The aircraft that are parked around these airports now, the nearest `max` of each. No two have one callsign, nor one
 * with an aircraft of the traffic, since the timeline knows an aircraft by its callsign.
 */
export function parkedAround(airports: readonly WantedAirport[], max: number): TrafficAircraft[] {
  const callsigns = new Set(present.callsigns)
  return airports.flatMap(({ icao }) => {
    const shown: TrafficAircraft[] = []
    for (const parked of listOf(icao)) {
      if (shown.length >= max) break
      if (callsigns.has(parked.callsign) || !isStillParked(parked)) continue
      callsigns.add(parked.callsign)
      shown.push(parked)
    }
    return shown
  })
}

/** Forgets the list of every airport but these, and when it was asked for, so that it is asked for anew */
export function keepParkedOf(airports: readonly WantedAirport[]): void {
  const kept = new Set(airports.map(({ icao }) => icao))
  for (const icao of [...lists.keys(), ...askedAt.keys()]) {
    if (!kept.has(icao)) forgetAirport(icao)
  }
}

/** Forgets every list and when each airport was asked for, but for the airport whose request is still in flight */
export function forgetParkedBut(asking: string | null): void {
  lists.clear()
  for (const icao of askedAt.keys()) {
    if (icao !== asking) askedAt.delete(icao)
  }
}

/** Forgets everything, as at the start of the app */
export function resetParked(): void {
  lists.clear()
  askedAt.clear()
  movedAt.clear()
  present = { hexIds: new Set(), callsigns: new Set() }
}
