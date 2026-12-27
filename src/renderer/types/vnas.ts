// vNAS (Virtual Network Air Traffic Control System) Types
// These types match the Rust types in src-tauri/src/vnas.rs

/**
 * vNAS environment for connecting to different VATSIM environments
 */
export type VnasEnvironment = 'live' | 'sweatbox1' | 'sweatbox2' | 'test' | 'yaatlocal' | 'yaat1'

/**
 * Session state for vNAS connection lifecycle
 */
export type VnasSessionState =
  | 'disconnected'
  | 'authenticating'
  | 'connecting'
  | 'joiningSession'
  | 'waitingForSession' // TC3D connected before CRC - waiting for CRC to create session
  | 'subscribing'
  | 'connected'
  | 'unavailable' // vNAS feature not compiled in

/**
 * Aircraft position update from vNAS (1Hz updates)
 * This provides real-time position data supplementing VATSIM's 15-second polling
 */
export interface VnasAircraft {
  callsign: string
  typeCode: string
  isHeavy: boolean
  lat: number
  lon: number
  trueHeading: number
  trueGroundTrack: number | null
  altitudeTrue: number // True altitude in feet (MSL)
  altitudeAgl: number // Altitude above ground in feet
  voiceType: number // 0=Unknown, 1=Full, 2=ReceiveOnly, 3=TextOnly
  timestamp: number // Unix timestamp in ms
}

/**
 * vNAS connection status
 */
export interface VnasStatus {
  state: VnasSessionState
  environment: VnasEnvironment
  /** Currently subscribed facilities (supports multiple simultaneous subscriptions) */
  subscribedFacilities: string[]
  error: string | null
  /** Whether vNAS feature is compiled into the backend */
  available: boolean
  /**
   * How the last joined session ended, when the server ended it; null otherwise.
   * A non-forcible end (e.g. "Room closed") is cleared when the next session is joined;
   * a forcible one (a kick from a YAAT room) stays until the next connect.
   */
  lastSessionEnd: { reason: string; forcible: boolean } | null
  /**
   * Where the joined session comes from: a controller's CRC session or a YAAT room;
   * null while no session is joined (and until the host has read a new session's kind).
   */
  sessionKind: VnasSessionKind | null
  /**
   * Which joined session this status describes: a number every session change moves on; null
   * while no session is joined. A subscribe names it, and the host refuses one that names
   * another session than the joined one.
   */
  sessionSerial: number | null
}

/**
 * What `vnas-state-changed` carries: the new state and the serial of the session it belongs to
 */
export type VnasStateChange = Pick<VnasStatus, 'state' | 'sessionSerial'>

/**
 * Where a joined vNAS session comes from
 */
export type VnasSessionKind = 'crc' | 'room'
