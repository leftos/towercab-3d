/**
 * ADS-B feed types: the records a readsb-style answer lists, and what the adapter needs beside them.
 */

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

/** What the adapter keeps about an aircraft it has sent */
export interface AdsbAircraftMemory {
  /** The callsign it was first sent with */
  name: string
  latitude: number
  longitude: number
  /** Observed time of the last position sent (ms) */
  observedAt: number
  /** The answer's time when it was last sent (s) */
  sentAtSeconds: number
  /** The last heading taken from the feed, or null when it has given none */
  heading: number | null
}

/** What the adapter knows beside the records */
export interface AdsbFeedContext {
  /** When the answer arrived (ms, the host clock) */
  receivedAtMs: number
  /** Field elevation above sea level (m) */
  fieldElevationM: number | null
  altimeterHpa: number | null
  /** Keyed by hex; the adapter updates it */
  memory: Map<string, AdsbAircraftMemory>
}
