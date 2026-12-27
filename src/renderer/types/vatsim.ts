// VATSIM API Response Types
// Based on https://data.vatsim.net/v3/vatsim-data.json

export interface VatsimData {
  general: VatsimGeneral
  pilots: PilotData[]
  controllers: ControllerData[]
  atis: AtisData[]
  servers: ServerData[]
  prefiles: PrefileData[]
  facilities: FacilityData[]
  ratings: RatingData[]
  pilot_ratings: PilotRatingData[]
}

export interface VatsimGeneral {
  version: number
  reload: number
  update: string
  update_timestamp: string
  connected_clients: number
  unique_users: number
}

export interface PilotData {
  cid: number
  name: string
  callsign: string
  server: string
  pilot_rating: number
  latitude: number
  longitude: number
  altitude: number // Altitude in FEET (from VATSIM API - will be converted to meters on ingestion)
  groundspeed: number
  transponder: string
  heading: number
  qnh_i_hg: number
  qnh_mb: number
  flight_plan: FlightPlan | null
  logon_time: string
  last_updated: string
}

export interface FlightPlan {
  flight_rules: 'I' | 'V' | 'Y' | 'Z'
  aircraft: string
  aircraft_faa: string
  aircraft_short: string
  departure: string
  arrival: string
  alternate: string
  cruise_tas: string
  altitude: string
  deptime: string
  enroute_time: string
  fuel_time: string
  remarks: string
  route: string
  revision_id: number
  assigned_transponder: string
}

export interface ControllerData {
  cid: number
  name: string
  callsign: string
  frequency: string
  facility: number
  rating: number
  server: string
  visual_range: number
  text_atis: string[] | null
  last_updated: string
  logon_time: string
}

export interface AtisData {
  cid: number
  name: string
  callsign: string
  frequency: string
  facility: number
  rating: number
  server: string
  visual_range: number
  atis_code: string
  text_atis: string[]
  last_updated: string
  logon_time: string
}

export interface ServerData {
  ident: string
  hostname_or_ip: string
  location: string
  name: string
  clients_connection_allowed: number
  client_connections_allowed: boolean
  is_sweatbox: boolean
}

export interface PrefileData {
  cid: number
  name: string
  callsign: string
  flight_plan: FlightPlan
  last_updated: string
}

export interface FacilityData {
  id: number
  short: string
  long: string
}

export interface RatingData {
  id: number
  short: string
  long: string
}

export interface PilotRatingData {
  id: number
  short_name: string
  long_name: string
}

// Internal types for aircraft state management
export interface AircraftState {
  callsign: string
  cid: number
  latitude: number
  longitude: number
  altitude: number // Altitude in METERS ellipsoidal (WGS84) - converted from MSL via GeoidService
  groundspeed: number
  heading: number
  /**
   * Ground track (direction of actual movement) in degrees (0-360).
   *
   * When available from vNAS (trueGroundTrack), use this for extrapolation
   * instead of heading. Ground track represents the actual direction of
   * travel, while heading may differ due to crosswind (crab angle).
   *
   * If null/undefined, interpolation will calculate track from position changes.
   */
  groundTrack?: number | null
  /**
   * True heading (nose direction) in degrees (0-360).
   * From RealTraffic ADS-B data. Use this for visual display instead of
   * groundTrack, especially for ground aircraft where heading differs
   * from direction of movement (pushback, crosswind taxi).
   */
  trueHeading?: number | null
  /**
   * Rate of turn in degrees per second. Negative = turning left.
   * From RealTraffic ADS-B data. Critical for predicting aircraft turns
   * during interpolation.
   */
  trackRate?: number | null
  /**
   * Roll/bank angle in degrees. Negative = left bank.
   * From RealTraffic ADS-B data. Used for visual display.
   */
  roll?: number | null
  /**
   * Barometric vertical rate in feet per minute.
   * Positive = climbing, negative = descending.
   * From RealTraffic ADS-B data.
   */
  baroRate?: number | null
  /**
   * Age of position data in seconds since last ADS-B update.
   * From RealTraffic. Higher values indicate stale data - reduce
   * extrapolation confidence accordingly.
   */
  positionAge?: number | null
  /**
   * On-ground flag from ADS-B transponder.
   * 1 = on ground, 0 = airborne.
   */
  onGround?: number | null
  /**
   * Original API/ADS-B timestamp (Unix seconds) when this position was observed.
   * From RealTraffic record[10]. Used for stale data detection - if this value
   * hasn't changed between polls, the position data is stale and should not
   * create a new interpolation target.
   */
  apiTimestamp?: number | null
  transponder: string
  aircraftType: string | null
  departure: string | null
  arrival: string | null
  timestamp: number
  /**
   * Flag indicating this is a parked aircraft from RealTraffic parkedtraffic query.
   * Parked aircraft are culled first when total exceeds maxAircraftDisplay.
   */
  isParked?: boolean
}

export interface InterpolatedAircraftState extends AircraftState {
  // Interpolated values for smooth rendering
  interpolatedLatitude: number
  interpolatedLongitude: number
  interpolatedAltitude: number // Interpolated altitude in METERS ellipsoidal (WGS84)
  /**
   * Altitude in METERS ellipsoidal before the resting-height correction; what datablocks and the aircraft list show.
   * `interpolatedAltitude` is the drawn height.
   */
  reportedAltitude: number
  interpolatedHeading: number
  interpolatedGroundspeed: number
  // Emulated orientation (derived from physics)
  interpolatedPitch: number // Degrees, positive = nose up
  interpolatedRoll: number // Degrees, positive = right wing down
  verticalRate: number // Vertical rate in METERS/MINUTE
  turnRate: number // degrees/sec
  /**
   * On-ground flag from the source (vNAS: below 50 ft, left above 80 ft, kept for labels; ADS-B ground bit).
   * - true = source reports the aircraft on the ground
   * - false = source reports it airborne
   * - null = no flag (VATSIM)
   * Ground contact for drawing and the gear is `inContact`, not this flag; the spoilers, reversers and wheels read
   * `reportedAirborne` instead.
   */
  isOnGround: boolean | null
  /**
   * Whether the source without a height above ground reports the aircraft airborne in two consecutive samples: the
   * ground flag is read from a sample reporting airborne and the sample before it in the drawn list does not report
   * on ground. False with a height above ground and for a vNAS flag source (its flag is for labels only).
   */
  reportedAirborne: boolean
  /**
   * Height above ground in metres reported by the source at the displayed instant (vNAS, raw: a reference point's
   * height), or null for sources without it (VATSIM, RealTraffic); replay carries what was recorded.
   */
  heightAboveGround: number | null
  /**
   * The ground's height in the source's own world at the displayed instant (m, ellipsoidal): reported altitude less
   * height above ground. Null for a type that does not hover and without a height above ground.
   */
  sourceGroundHeight: number | null
  /** Whether `sourceGroundHeight` is the ground where the aircraft is drawn, not one held from another place's sample */
  sourceGroundIsCurrent: boolean
  /**
   * Ground contact decided per frame. From `heightAboveGround` when the source reports it: entered within 3 ft of
   * the aircraft's resting height (its own, else its type's) and left above 5 ft over it once that is learned; until
   * then, entered at or below 16 ft after a descent once a run of samples (3 or more over 2.5 s) moves no more than
   * 3 ft, then decided the same way over a provisional resting height taken from the run, dropped above 25 ft.
   * A named fixed-wing aircraft steady far over that height under 25 kt, at or below 100 ft, takes the height it is at
   * as its raised rest, which decides in place of both until it ends: contact is then not left while it is that slow.
   * Otherwise from the drawn result of the landing and departure height blends (drawn more than halfway onto the
   * terrain).
   * Null only before the aircraft's first drawn frame.
   */
  inContact: boolean | null
  /**
   * How far the drawn height is blended onto the terrain this frame, 0..1 (0 = at the reported height, 1 = on the
   * terrain). The spoilers, reversers and wheels read it for sources without a height above ground (`surfaceFrameFor`).
   */
  groundBlendWeight: number
  /**
   * True when this frame's `groundBlendWeight` came from the landing blend (the descending branch: descending below
   * 50 m without a height above ground); false for the departure blend, the ground cases, and sources with a height
   * above ground. The surfaces read it to tell a landing drawn down onto the terrain from a rollout or taxi reported a
   * few metres above it.
   */
  groundBlendDescending: boolean
  /**
   * Whether this frame's data comes from a replay (buffer or imported) rather than live, from the same data-source
   * read that set `timestamp`, so the two always agree.
   */
  isReplay: boolean
  /**
   * Ground acceleration in knots per second.
   * Positive = accelerating, negative = decelerating.
   * Useful for distinguishing takeoff roll (accelerating) from landing roll (decelerating).
   */
  acceleration: number
  /**
   * Ground track (direction of movement) in degrees (0-360).
   * Calculated from position change. Differs from heading during:
   * - Pushback (track ≈ heading + 180°)
   * - Crosswind (crab angle)
   * - Stationary (defaults to heading when not moving)
   */
  track: number
  // True if we have previous state data for interpolation, false if showing raw data
  isInterpolated: boolean

  // Model info from broadcast (populated in insets, undefined in main app)
  // When present, useAircraftModels uses these instead of calling aircraftModelService
  /**
   * Model URL (file path to GLB). Populated from broadcast for insets.
   * In main app, this is undefined and aircraftModelService is used instead.
   */
  broadcastModelUrl?: string | null
  /**
   * Model scale [x, y, z]. Populated from broadcast for insets.
   */
  broadcastModelScale?: [number, number, number] | null
  /**
   * Model rotation offset in degrees. Populated from broadcast for insets.
   */
  broadcastRotationOffset?: number | null
  /**
   * Whether this is an FSLTL/VMR model (for color blend logic).
   */
  broadcastIsFsltl?: boolean | null

  /**
   * Detected flight phase for this aircraft.
   * Computed during interpolation when airport context is available.
   * Used for smart filtering (e.g., showing datablocks only for crucial phases).
   *
   * Note: This is optional because phase detection requires runway data
   * and may not be available for all aircraft.
   */
  flightPhase?: import('../utils/aircraft/types').FlightPhase

  /**
   * Display delay in milliseconds.
   * The time offset behind real-time at which this aircraft is displayed.
   * With dynamic delays enabled, this varies per aircraft based on observation timing.
   *
   * A value of 0 indicates legacy interpolation that doesn't use timeline delays
   * (e.g., RealTraffic-only aircraft before timeline integration).
   */
  displayDelay: number
  /**
   * The instant the drawn state shows, in milliseconds in the observations' `observedAt` domain (the timeline's
   * display time). The flight-phase windows, dwell times and sticky exits run on it, so a label follows the
   * displayed aircraft, in replay as live, rather than the wall clock.
   */
  displayTime: number
}
