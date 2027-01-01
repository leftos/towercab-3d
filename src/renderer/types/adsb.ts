/**
 * ADS-B feed types: the records a readsb-style answer lists, and what the adapter needs beside them.
 */

import type { AircraftObservation } from '@/types/aircraft-timeline'

/** One aircraft as the feed sends it. The data is untrusted: every field is checked before use. */
export interface AdsbRecord {
  hex?: string
  type?: string
  flight?: string
  r?: string
  t?: string
  squawk?: string
  category?: string
  nic?: number
  lat?: number
  lon?: number
  seen_pos?: number
  /** Pressure altitude in feet, or 'ground' */
  alt_baro?: number | 'ground'
  /** Height above the WGS84 ellipsoid in feet */
  alt_geom?: number
  gs?: number
  track?: number
  true_heading?: number
  mag_heading?: number
  baro_rate?: number
  geom_rate?: number
  roll?: number
}

/** A place an aircraft was at */
export interface AdsbPlace {
  latitude: number
  longitude: number
  /** When it was there (ms) */
  observedAt: number
}

/** A speed as it is sent */
export type AdsbSpeed = Pick<AircraftObservation, 'groundspeed' | 'groundspeedIsSeed'>

/** Which way an aircraft goes on the ground, told by its steps from a place kept until it is far enough away */
export interface AdsbDirection {
  isBackwards: boolean
  /** The heading that was told by, or null when none was known */
  nose: number | null
  reference: AdsbPlace
}

/** What the adapter keeps about an aircraft it has sent */
export interface AdsbAircraftMemory extends AdsbPlace {
  /** The callsign it was first sent with */
  name: string
  /** The answer's time when it was last sent (s) */
  sentAtSeconds: number
  /** The last heading taken from the feed, or null when it has given none */
  heading: number | null
  /** The last speed sent */
  speed: AdsbSpeed
  direction: AdsbDirection
}

/** What the adapter knows beside the records */
export interface AdsbFeedContext {
  /** When the answer arrived (ms, the host clock) */
  receivedAtMs: number
  /** Field elevation above sea level (m) */
  fieldElevationM: number | null
  altimeterHpa: number | null
  /** How long a round of the poller takes (ms), once that is known */
  roundMs?: number
  /** Keyed by hex; the adapter updates it */
  memory: Map<string, AdsbAircraftMemory>
}
