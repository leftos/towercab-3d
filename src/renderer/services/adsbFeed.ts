/**
 * ADS-B adapter: turns the records of a readsb-style answer into timeline observations.
 *
 * Reads no store and no clock: the answer's time and everything else it needs are passed in, and what it must keep
 * between answers is in the context's memory.
 */

import {
  ADSB_FEET_PER_HPA,
  ADSB_MAX_CLOCK_GAP_S,
  ADSB_MAX_POSITION_AGE_S,
  ADSB_MEMORY_S,
  ADSB_MOVING_KTS,
  ADSB_REPEAT_AFTER_MS,
  ADSB_STANDARD_PRESSURE_HPA,
} from '@/constants/adsb'
import { SOURCE_DISPLAY_DELAYS } from '@/constants/aircraft-timeline'
import { FEET_TO_METERS } from '@/constants/realtraffic'
import { geoidService } from '@/services/GeoidService'
import type { AdsbAircraftMemory, AdsbFeedContext, AdsbRecord } from '@/types/adsb'
import type { AircraftMetadata, AircraftObservation } from '@/types/aircraft-timeline'

/** One item of the batch `addObservationBatch` takes */
export interface AdsbObservationItem {
  callsign: string
  observation: AircraftObservation
  metadata: AircraftMetadata
}

/** A usable position of one aircraft */
interface Fix {
  hex: string
  latitude: number
  longitude: number
  observedAt: number
}

const finite = (value: unknown): number | null => (typeof value === 'number' && Number.isFinite(value) ? value : null)

const text = (value: unknown): string => (typeof value === 'string' ? value.trim() : '')

/** A made-up address, a vehicle or a TIS-B target */
function isNotAnAircraft(record: AdsbRecord, hex: string): boolean {
  return (
    hex === '' || hex.startsWith('~') || text(record.category).startsWith('C') || text(record.type).startsWith('tisb_')
  )
}

/** The value when it is a finite number from `min` to `max`, else null */
function inRange(value: unknown, min: number, max: number): number | null {
  const number = finite(value)
  return number !== null && number >= min && number <= max ? number : null
}

/** The record's position, or null when the record is left out */
function usableFix(record: AdsbRecord, nowSeconds: number): Fix | null {
  if (typeof record !== 'object' || record === null) return null
  const hex = text(record.hex)
  if (isNotAnAircraft(record, hex)) return null
  const latitude = inRange(record.lat, -90, 90)
  const longitude = inRange(record.lon, -180, 180)
  const age = inRange(record.seen_pos, 0, ADSB_MAX_POSITION_AGE_S)
  if (latitude === null || longitude === null || age === null) return null
  return { hex, latitude, longitude, observedAt: Math.round((nowSeconds - age) * 1000) }
}

/** Whether this position has not been sent yet */
function isNewFix(fix: Fix, sent: AdsbAircraftMemory | undefined): boolean {
  if (!sent) return true
  if (fix.observedAt < sent.observedAt) return false
  const moved = fix.latitude !== sent.latitude || fix.longitude !== sent.longitude
  return moved || fix.observedAt - sent.observedAt >= ADSB_REPEAT_AFTER_MS
}

/** Ellipsoidal height (m) on the ground: the field's, else the geometric altitude */
function groundAltitude(record: AdsbRecord, fix: Fix, context: AdsbFeedContext): number | null {
  if (context.fieldElevationM !== null) {
    return geoidService.mslToEllipsoidal(fix.latitude, fix.longitude, context.fieldElevationM)
  }
  const geometric = finite(record.alt_geom)
  return geometric === null ? null : geometric * FEET_TO_METERS
}

/** Ellipsoidal height (m) in the air: the geometric altitude, else the corrected pressure altitude */
function airborneAltitude(record: AdsbRecord, fix: Fix, context: AdsbFeedContext): number | null {
  const geometric = finite(record.alt_geom)
  if (geometric !== null) return geometric * FEET_TO_METERS
  const pressure = finite(record.alt_baro)
  if (pressure === null) return null
  const { altimeterHpa } = context
  const correction = altimeterHpa === null ? 0 : (altimeterHpa - ADSB_STANDARD_PRESSURE_HPA) * ADSB_FEET_PER_HPA
  return geoidService.mslToEllipsoidal(fix.latitude, fix.longitude, (pressure + correction) * FEET_TO_METERS)
}

/** The heading to draw, and what to remember of it */
interface Heading {
  heading: number
  headingIsTrue: boolean
  /** The heading to remember, or null when the feed has given none */
  known: number | null
}

/**
 * On the move the track leads, and the remembered heading stands in for a missing one. At a standstill any remembered
 * heading holds and is sent as true, so that a scattering position turns nothing.
 */
function headingOf(record: AdsbRecord, sent: AdsbAircraftMemory | undefined): Heading {
  const trueHeading = finite(record.true_heading)
  if (trueHeading !== null) return { heading: trueHeading, headingIsTrue: true, known: trueHeading }
  const remembered = sent?.heading ?? null
  const standing = record.alt_baro === 'ground' && (finite(record.gs) ?? 0) < ADSB_MOVING_KTS
  if (standing && remembered !== null) return { heading: remembered, headingIsTrue: true, known: remembered }
  const known = finite(record.track) ?? remembered
  return { heading: known ?? 0, headingIsTrue: false, known }
}

/** Direction of travel, vertical rate and roll, which the ground and the air read differently */
function motionOf(record: AdsbRecord): Pick<AircraftObservation, 'groundTrack' | 'verticalRate' | 'roll'> {
  const track = finite(record.track)
  if (record.alt_baro !== 'ground') {
    const verticalRate = finite(record.baro_rate) ?? finite(record.geom_rate)
    return { groundTrack: track, verticalRate, roll: finite(record.roll) }
  }
  const moving = (finite(record.gs) ?? 0) >= ADSB_MOVING_KTS
  return { groundTrack: moving ? (finite(record.true_heading) ?? track) : null, verticalRate: null, roll: null }
}

/** The callsign of an aircraft not yet remembered: one no other remembered aircraft holds */
function newName(record: AdsbRecord, hex: string, memory: Map<string, AdsbAircraftMemory>): string {
  const held = new Set(Array.from(memory.values(), (aircraft) => aircraft.name))
  const fallback = hex.toUpperCase()
  const registration = text(record.r)
  const preferred = text(record.flight) || registration || fallback
  if (!held.has(preferred)) return preferred
  return registration && !held.has(registration) ? registration : fallback
}

function metadataOf(record: AdsbRecord, hex: string): AircraftMetadata {
  const cid = parseInt(hex, 16)
  return {
    cid: Number.isFinite(cid) ? cid : 0,
    aircraftType: text(record.t) || null,
    transponder: text(record.squawk),
    departure: null,
    arrival: null,
    isParked: false,
  }
}

/** A position with the height it is drawn at */
interface Placed extends Fix {
  altitude: number
}

/** The position the record adds, or null when it adds none */
function placedFix(record: AdsbRecord, nowSeconds: number, context: AdsbFeedContext): Placed | null {
  const fix = usableFix(record, nowSeconds)
  if (!fix || !isNewFix(fix, context.memory.get(fix.hex))) return null
  const altitudeOf = record.alt_baro === 'ground' ? groundAltitude : airborneAltitude
  const altitude = altitudeOf(record, fix, context)
  return altitude === null ? null : { ...fix, altitude }
}

/** The observation of one record, remembered as sent, or null when the record gives none */
function observe(record: AdsbRecord, nowSeconds: number, context: AdsbFeedContext): AdsbObservationItem | null {
  const fix = placedFix(record, nowSeconds, context)
  if (!fix) return null
  const sent = context.memory.get(fix.hex)
  const { heading, headingIsTrue, known } = headingOf(record, sent)
  const callsign = sent?.name ?? newName(record, fix.hex, context.memory)
  const { latitude, longitude, observedAt } = fix
  context.memory.set(fix.hex, {
    name: callsign,
    latitude,
    longitude,
    observedAt,
    sentAtSeconds: nowSeconds,
    heading: known,
  })
  const observation: AircraftObservation = {
    latitude,
    longitude,
    altitude: fix.altitude,
    heading,
    groundspeed: finite(record.gs) ?? 0,
    ...motionOf(record),
    headingIsTrue,
    onGround: record.alt_baro === 'ground',
    pitch: null,
    observedAt,
    answeredAt: Math.round(nowSeconds * 1000),
    receivedAt: context.receivedAtMs,
    source: 'adsb',
    displayDelay: SOURCE_DISPLAY_DELAYS.adsb,
  }
  return { callsign, observation, metadata: metadataOf(record, fix.hex) }
}

/** Forgets the aircraft not sent for a while */
function forgetStale(memory: Map<string, AdsbAircraftMemory>, nowSeconds: number): void {
  for (const [hex, aircraft] of memory) {
    if (nowSeconds - aircraft.sentAtSeconds >= ADSB_MEMORY_S) memory.delete(hex)
  }
}

/**
 * Turns one answer into the observations to add, each position of an aircraft once.
 *
 * @param records The answer's aircraft list
 * @param nowSeconds The answer's time (s, Unix epoch)
 * @param context What the records do not carry; its memory is updated
 * @returns The batch for `addObservationBatch`; empty, with the memory untouched, when the answer's time is wrong
 */
export function adsbObservations(
  records: readonly AdsbRecord[],
  nowSeconds: number,
  context: AdsbFeedContext,
): AdsbObservationItem[] {
  const clockGap = Math.abs(nowSeconds - context.receivedAtMs / 1000)
  if (!Number.isFinite(clockGap) || clockGap > ADSB_MAX_CLOCK_GAP_S) return []
  forgetStale(context.memory, nowSeconds)
  const batch: AdsbObservationItem[] = []
  for (const record of records) {
    const item = observe(record, nowSeconds, context)
    if (item) batch.push(item)
  }
  return batch
}
