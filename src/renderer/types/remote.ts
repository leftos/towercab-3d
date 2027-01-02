/**
 * Types for the host's observations WebSocket as remote browsers receive it (match `ObservationData`,
 * `SourceDropData` and `AircraftHistoryData` in `src-tauri/src/server/observations.rs`).
 */

/** The end of one source's data for an aircraft, as the host broadcasts it */
export interface RemoteSourceDrop {
  callsign: string
  source: string
  /** The report the aircraft carries on from; null when the host has none */
  seed: RemoteObservationData | null
  /** When the drop came (ms, the host clock) */
  at: number
}

/** The earlier reports of an aircraft being pushed back, as the host sends them to a browser that has just connected */
export interface RemoteAircraftHistory {
  callsign: string
  /** At least one, by observed time */
  observations: RemoteObservationData[]
  /** When VATSIM last listed the aircraft with no newer report (ms, the host clock); null when it has not */
  lastListedAt: number | null
}

/** One aircraft observation as the host broadcasts it */
export interface RemoteObservationData {
  callsign: string
  latitude: number
  longitude: number
  altitude: number
  heading: number
  /** Whether `heading` is the aircraft's own and not its track; absent from hosts that predate the field */
  headingIsTrue?: boolean | null
  groundspeed: number
  /** Set when `groundspeed` is a seed, not measured; absent when it is measured and from hosts that predate the field */
  groundspeedIsSeed?: true | null
  groundTrack: number | null
  verticalRate: number | null
  onGround: boolean | null
  /** Height above ground in metres; absent for sources without it and from hosts that predate the field */
  heightAboveGround?: number | null
  pitch: number | null
  roll: number | null
  source: string
  observedAt: number
  receivedAt: number
  /** How long a round of the source's poller takes (ms); absent for sources without one and from hosts that predate the field */
  roundMs?: number | null
  /** How far behind the source's clock the host draws its ADS-B aircraft (ms); absent for the others and from older hosts */
  drawnDelayMs?: number | null
  typeCode: string | null
  origin: string | null
  destination: string | null
  flightRules: string | null
}
