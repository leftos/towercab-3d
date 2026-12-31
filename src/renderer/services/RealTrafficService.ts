/**
 * RealTraffic API Service
 *
 * Handles authentication and data fetching from the RealTraffic API (RTAPI).
 * Provides real-world ADS-B aircraft data as an alternative to VATSIM.
 *
 * @see realTrafficStore - Store that manages RealTraffic state
 * @see types/realtraffic.ts - Type definitions for API responses
 */

import { invoke } from '@tauri-apps/api/core'
import { isTauri } from '@/utils/tauriApi'
import { trafficBox } from '@/utils/trafficBox'
import { FEET_TO_METERS, REALTRAFFIC_DEFAULT_POLL_INTERVAL } from '../constants/realtraffic'
import { useAirportStore } from '../stores/airportStore'
import type { RTParkedRecord, RTRawRecord, RTTrafficResponse } from '../types/realtraffic'
import type { AircraftState } from '../types/vatsim'
import { geoidService } from './GeoidService'

const DESKTOP_ONLY_ERROR = 'RealTraffic works only in the desktop app.'

// Cache IATA→ICAO lookup map (built lazily from airport database)
let iataToIcaoMap: Map<string, string> | null = null

/**
 * Convert IATA airport code to ICAO code
 * Uses the airport database for lookup, returns null if not found
 */
function iataToIcao(iata: string): string | null {
  if (!iata) return null

  // Build lookup map on first use
  if (!iataToIcaoMap) {
    iataToIcaoMap = new Map()
    const airports = useAirportStore.getState().airports
    for (const [icao, airport] of airports) {
      if (airport.iata && airport.iata.length > 0) {
        iataToIcaoMap.set(airport.iata.toUpperCase(), icao)
      }
    }
  }

  return iataToIcaoMap.get(iata.toUpperCase()) ?? null
}

/**
 * RealTraffic auth result from Tauri command
 */
interface TauriAuthResult {
  success: boolean
  /** The status of a sign-in that failed; 500 and above is a fault of the server */
  status?: number
  guid?: string
  isPro?: boolean
  trafficRateLimit?: number
  weatherRateLimit?: number
  error?: string
}

/**
 * Authentication result from RealTraffic API
 */
export interface AuthResult {
  success: boolean
  guid?: string
  isPro?: boolean
  trafficRateLimit?: number
  weatherRateLimit?: number
  error?: string
  /**
   * Why it failed: the server, or the app itself, refused the sign-in, or the server could not be reached or had a
   * fault of its own, which can pass by itself
   */
  failure?: 'refused' | 'unreachable'
}

/**
 * Traffic fetch result from RealTraffic API
 */
export interface TrafficResult {
  success: boolean
  aircraft?: AircraftState[]
  /** The wait the server asks for before the next request, in milliseconds, when it named one */
  trafficRateLimit?: number
  error?: string
}

/** One request for the aircraft around a place */
interface AircraftRequest<T> {
  command: 'realtraffic_traffic' | 'realtraffic_parked_traffic'
  /** What was asked for, as an error text begins */
  what: string
  latitude: number
  longitude: number
  radiusNm: number
  toAircraft: (hexid: string, record: T) => AircraftState
}

/** What the app reads of an answer about aircraft */
type AircraftAnswer<T> = Pick<RTTrafficResponse, 'status' | 'message'> &
  Partial<Pick<RTTrafficResponse, 'rrl' | 'wrrl'>> & { data?: Record<string, T> }

const CALLED_OFF: AuthResult = { success: false, failure: 'refused', error: 'The sign-in was called off' }

const messageOf = (error: unknown): string => (error instanceof Error ? error.message : String(error))
const isWait = (value: unknown): value is number => typeof value === 'number' && !Number.isNaN(value)

/**
 * RealTraffic API Service
 *
 * Singleton service for communicating with the RealTraffic API.
 */
class RealTrafficService {
  private sessionGuid: string | null = null
  private isPro: boolean = false
  /** Counts the sign-ins and sign-outs, so that a sign-in that ends after a later one knows it */
  private signInCount = 0
  /** Ends when the last sign-in or release has: the license has one session, so they go one after another */
  private queue: Promise<void> = Promise.resolve()
  private weatherRateLimit: number = REALTRAFFIC_DEFAULT_POLL_INTERVAL

  /**
   * Authenticate with RealTraffic API
   *
   * Works only in the desktop app, through Tauri commands; elsewhere it fails without sending a request. A sign-in
   * waits for the sign-ins and sign-outs before it. One that ends after a later sign-in or a sign-out was asked for
   * releases its session again and fails.
   *
   * @param licenseKey - RealTraffic license key
   * @returns Authentication result with session GUID and license info
   */
  async authenticate(licenseKey: string): Promise<AuthResult> {
    if (!licenseKey) {
      return { success: false, failure: 'refused', error: 'Enter your RealTraffic license key first' }
    }

    if (!isTauri()) {
      return { success: false, failure: 'refused', error: DESKTOP_ONLY_ERROR }
    }

    this.signInCount += 1
    const count = this.signInCount
    return this.afterOthers(() => this.signIn(licenseKey, count))
  }

  /** Runs a sign-in or a release once those before it have ended; neither may reject */
  private afterOthers<T>(step: () => Promise<T>): Promise<T> {
    const running = this.queue.then(step)
    this.queue = running.then(() => {})
    return running
  }

  /** Asks the server for a session, for the sign-in that `count` names; never rejects */
  private async signIn(licenseKey: string, count: number): Promise<AuthResult> {
    if (count !== this.signInCount) return CALLED_OFF
    try {
      const result = await invoke<TauriAuthResult>('realtraffic_auth', { licenseKey })

      if (!result.success) {
        const error = result.error || 'Could not sign in to RealTraffic. Check the license key.'
        const isServerFault = result.status !== undefined && result.status >= 500
        return { success: false, failure: isServerFault ? 'unreachable' : 'refused', error }
      }

      if (count === this.signInCount) return this.keepSession(result)
      if (result.guid) await this.release(result.guid)
      return CALLED_OFF
    } catch (error) {
      return {
        success: false,
        failure: 'unreachable',
        error: `Could not sign in to RealTraffic: ${messageOf(error)}. Check the license key and your connection.`,
      }
    }
  }

  /** Makes the session the server gave the current one */
  private keepSession({ guid, isPro, trafficRateLimit, weatherRateLimit }: TauriAuthResult): AuthResult {
    this.sessionGuid = guid || null
    this.isPro = isPro || false
    this.weatherRateLimit = weatherRateLimit || REALTRAFFIC_DEFAULT_POLL_INTERVAL
    return { success: true, guid, isPro, trafficRateLimit, weatherRateLimit: this.weatherRateLimit }
  }

  /**
   * Fetch traffic data from RealTraffic API
   *
   * Works only in the desktop app, through Tauri commands; elsewhere it fails without sending a request.
   *
   * @param centerLat - Center latitude for bounding box
   * @param centerLon - Center longitude for bounding box
   * @param radiusNm - Radius in nautical miles
   * @returns Traffic data result with aircraft states
   */
  async fetchTraffic(centerLat: number, centerLon: number, radiusNm: number): Promise<TrafficResult> {
    return this.askForAircraft<RTRawRecord>({
      command: 'realtraffic_traffic',
      what: 'Traffic',
      latitude: centerLat,
      longitude: centerLon,
      radiusNm,
      toAircraft: (_hexid, record) => this.transformRecord(record),
    })
  }

  /** Sends one request for aircraft; a session the server no longer knows is forgotten, so that the store signs in again */
  private async askForAircraft<T>(request: AircraftRequest<T>): Promise<TrafficResult> {
    const guid = this.sessionGuid
    if (!guid) {
      return { success: false, error: 'Not authenticated' }
    }

    try {
      const params = { guid, ...trafficBox(request.latitude, request.longitude, request.radiusNm) }
      const responseText = await invoke<string>(request.command, { params })
      const answer: AircraftAnswer<T> = JSON.parse(responseText)
      if (answer.status === 401) return this.sessionExpired(guid)
      return this.readAnswer(request, answer)
    } catch (error) {
      const message = messageOf(error)
      if (message.includes('401')) return this.sessionExpired(guid)
      return { success: false, error: `${request.what} fetch failed: ${message}` }
    }
  }

  /** The aircraft in an answer, or why it has none, with the wait the server asks for */
  private readAnswer<T>(request: AircraftRequest<T>, answer: AircraftAnswer<T>): TrafficResult {
    const { status, message, rrl, wrrl, data } = answer
    const trafficRateLimit = isWait(rrl) ? rrl : undefined

    // The API answers { status: 406, message: "...", server: "..." } when a request came too early
    if (status && status !== 200) {
      const error = message || `API error: ${status}`
      console.warn(`[RealTraffic] ${request.what} API error:`, status, error)
      return { success: false, error, trafficRateLimit }
    }

    if (isWait(wrrl)) this.weatherRateLimit = wrrl
    const aircraft = Object.entries(data ?? {}).map(([hexid, record]) => request.toAircraft(hexid, record))
    return { success: true, aircraft, trafficRateLimit }
  }

  /** Forgets the session the server no longer knows, unless a newer one has taken its place */
  private sessionExpired(guid: string): TrafficResult {
    console.warn('[RealTraffic] The server no longer knows the session')
    this.clearOwnedSession(guid)
    return { success: false, error: 'Session expired, please re-authenticate' }
  }

  /**
   * Transform a RealTraffic raw record (array) to AircraftState
   *
   * Maps RealTraffic API array indices to the internal AircraftState interface
   * used by the interpolation system.
   *
   * Full array indices from RealTraffic API v5:
   * [0] hexid, [1] lat, [2] lon, [3] track, [4] baro_alt, [5] gs,
   * [6] squawk, [7] source, [8] type, [9] tail, [10] timestamp,
   * [11] from_iata, [12] to_iata, [13] cs_icao, [14] on_ground,
   * [15] baro_rate, [16] cs_iata, [17] msg_type, [18] alt_geom,
   * [19] IAS, [20] TAS, [21] Mach, [22] track_rate, [23] roll,
   * [24] mag_heading, [25] true_heading, [26] geom_rate, [27] emergency,
   * [28] category, [29] nav_qnh, [30] mcp_alt, [31] fms_alt,
   * [32] selected_heading, [33] nav_modes, [34-38] nav accuracy fields,
   * [39] seen (position age), [40] rssi, [41-42] status bits,
   * [43] wind_dir, [44] wind_spd, [45] OAT, [46] TAT, [47] isICAOhex
   */
  private transformRecord(record: RTRawRecord): AircraftState {
    // Extract core values from array by index
    const hexid = String(record[0] ?? '')
    const lat = Number(record[1]) || 0
    const lon = Number(record[2]) || 0
    const track = Number(record[3]) || 0
    const baro_alt = Number(record[4]) || 0
    const gs = Number(record[5]) || 0
    const squawk = String(record[6] ?? '')
    // [7] source - provider code
    const type = String(record[8] ?? '')
    const tail = String(record[9] ?? '')
    // [10] timestamp - Unix timestamp when position was observed (used for stale detection)
    const api_timestamp = record[10] != null ? Number(record[10]) : null
    const from_iata = String(record[11] ?? '')
    const to_iata = String(record[12] ?? '')
    const cs_icao = String(record[13] ?? '')
    const on_ground = record[14] != null ? Number(record[14]) : null
    const baro_rate = record[15] != null ? Number(record[15]) : null // vertical rate in fpm
    // [16] cs_iata - IATA callsign
    // [17] msg_type - message source type

    // Extended ADS-B data (indices 18-47)
    // [18] alt_geom - GPS altitude (more accurate than baro)
    // [19-21] IAS, TAS, Mach
    const track_rate = record[22] != null ? Number(record[22]) : null // deg/sec, negative = left
    const roll = record[23] != null ? Number(record[23]) : null // degrees, negative = left
    // [24] mag_heading - magnetic heading
    const true_heading = record[25] != null ? Number(record[25]) : null // true heading (nose direction)
    // [26] geom_rate - geometric vertical rate
    // [27-38] emergency, category, nav data, accuracy fields
    const position_age = record[39] != null ? Number(record[39]) : null // seconds since last ADS-B update
    // [40-47] rssi, status bits, wind, temperature, hex validity

    // Use ICAO callsign if available, otherwise fall back to tail number
    // Some callsigns come with leading dots (e.g., ".N345AB") - strip them
    let callsign = cs_icao || tail || hexid
    if (callsign.startsWith('.')) {
      callsign = callsign.slice(1)
    }

    // Convert hex ID to numeric CID (for consistency with VATSIM)
    // Use parseInt with radix 16, but handle potential overflow for large hex values
    const cidFromHex = parseInt(hexid, 16)
    const cid = Number.isFinite(cidFromHex) ? cidFromHex : 0

    // For heading display: use true_heading if available (nose direction),
    // otherwise fall back to track (direction of movement)
    // This is especially important for ground aircraft where heading != track
    const displayHeading = true_heading != null && !Number.isNaN(true_heading) ? true_heading : track

    return {
      callsign,
      cid,
      latitude: lat,
      longitude: lon,
      altitude: geoidService.mslToEllipsoidal(lat, lon, baro_alt * FEET_TO_METERS), // Convert feet MSL → meters ellipsoidal
      groundspeed: gs,
      heading: displayHeading, // Use true heading for display when available
      groundTrack: track, // Use ADS-B track for interpolation/extrapolation direction
      trueHeading: true_heading, // Store separately for explicit access
      trackRate: track_rate != null && !Number.isNaN(track_rate) ? track_rate : null,
      roll: roll != null && !Number.isNaN(roll) ? roll : null,
      baroRate: baro_rate != null && !Number.isNaN(baro_rate) ? baro_rate : null,
      positionAge: position_age != null && !Number.isNaN(position_age) ? position_age : null,
      onGround: on_ground,
      apiTimestamp: api_timestamp != null && !Number.isNaN(api_timestamp) ? api_timestamp : null,
      transponder: squawk,
      aircraftType: type || null,
      departure: iataToIcao(from_iata),
      arrival: iataToIcao(to_iata),
      timestamp: Date.now(),
    }
  }

  /**
   * Fetch parked aircraft data from RealTraffic API
   *
   * Parked aircraft are those with zero groundspeed and position timestamp
   * between 10 minutes and 24 hours old.
   *
   * @param centerLat - Center latitude for bounding box
   * @param centerLon - Center longitude for bounding box
   * @param radiusNm - Radius in nautical miles
   * @returns Traffic data result with parked aircraft states
   */
  async fetchParkedTraffic(centerLat: number, centerLon: number, radiusNm: number): Promise<TrafficResult> {
    return this.askForAircraft<RTParkedRecord>({
      command: 'realtraffic_parked_traffic',
      what: 'Parked traffic',
      latitude: centerLat,
      longitude: centerLon,
      radiusNm,
      toAircraft: (hexid, record) => this.transformParkedRecord(hexid, record),
    })
  }

  /**
   * Transform a RealTraffic parked record to AircraftState
   *
   * Parked traffic uses a simpler format:
   * [0] latitude, [1] longitude, [2] gate_id, [3] type,
   * [4] tail, [5] timestamp, [6] callsign, [7] heading/track
   */
  private transformParkedRecord(hexid: string, record: RTParkedRecord): AircraftState {
    const lat = Number(record[0]) || 0
    const lon = Number(record[1]) || 0
    const gateId = String(record[2] ?? '') // e.g., "YSSY_101"
    const type = String(record[3] ?? '')
    const tail = String(record[4] ?? '')
    const api_timestamp = record[5] != null ? Number(record[5]) : null
    const callsign = String(record[6] ?? '') || tail || hexid
    const heading = Number(record[7]) || 0

    // Convert hex ID to numeric CID
    const cidFromHex = parseInt(hexid, 16)
    const cid = Number.isFinite(cidFromHex) ? cidFromHex : 0

    // Extract departure airport from gate_id (e.g., "YSSY_101" -> "YSSY")
    const departure = gateId.includes('_') ? gateId.split('_')[0] : null

    return {
      callsign: callsign.startsWith('.') ? callsign.slice(1) : callsign,
      cid,
      latitude: lat,
      longitude: lon,
      altitude: 0, // Parked aircraft are on ground
      groundspeed: 0, // Parked = stationary
      heading,
      groundTrack: heading,
      trueHeading: heading,
      trackRate: null,
      roll: null,
      baroRate: null,
      positionAge: null,
      onGround: 1, // Always on ground (parked)
      apiTimestamp: api_timestamp != null && !Number.isNaN(api_timestamp) ? api_timestamp : null,
      transponder: '',
      aircraftType: type || null,
      departure: departure, // ICAO format from gate_id
      arrival: null,
      timestamp: Date.now(),
      isParked: true, // Flag to identify parked aircraft for culling
    }
  }

  // ============================================================================
  // GETTERS
  // ============================================================================

  /**
   * Check if currently authenticated
   */
  isAuthenticated(): boolean {
    return this.sessionGuid !== null
  }

  /**
   * Check if this is a Pro license
   */
  isProfessional(): boolean {
    return this.isPro
  }

  /**
   * Get current weather rate limit in milliseconds
   */
  getWeatherRateLimit(): number {
    return this.weatherRateLimit
  }

  /**
   * Get session GUID (for debugging)
   */
  getSessionGuid(): string | null {
    return this.sessionGuid
  }

  /**
   * Deauthenticate from RealTraffic API
   *
   * Releases the session on the server, allowing immediate reconnection. It calls off a sign-in that is still under
   * way and waits for it, since that one releases a session it wins. Does nothing outside the desktop app.
   * Should be called when the app closes or stops polling.
   *
   * @returns False when there was a session and its release failed
   */
  async deauthenticate(): Promise<boolean> {
    this.signInCount += 1
    return this.afterOthers(() => this.releaseCurrent())
  }

  /** Gives the current session back to the server; false when that failed */
  private async releaseCurrent(): Promise<boolean> {
    const guid = this.sessionGuid
    if (!guid) return true
    const released = await this.release(guid)
    this.clearOwnedSession(guid)
    return released
  }

  /** Gives a session back to the server; false when that failed */
  private async release(guid: string): Promise<boolean> {
    try {
      await invoke<void>('realtraffic_deauth', { guid })
      console.log('[RealTraffic] Deauthenticated successfully')
      return true
    } catch (error) {
      console.warn('[RealTraffic] Deauth failed:', error)
      return false
    }
  }

  /**
   * Clear the session only while it is still the one `guid` names, so a late sign-out
   * cannot erase a newer session
   */
  private clearOwnedSession(guid: string): void {
    if (this.sessionGuid === guid) {
      this.forgetSession()
    }
  }

  private forgetSession(): void {
    this.sessionGuid = null
    this.isPro = false
    this.weatherRateLimit = REALTRAFFIC_DEFAULT_POLL_INTERVAL
  }

  /**
   * Clear session (logout) - clears local state only, and no longer waits for earlier sign-ins and sign-outs
   */
  clearSession(): void {
    this.forgetSession()
    this.signInCount += 1
    this.queue = Promise.resolve()
  }
}

// Export singleton instance
export const realTrafficService = new RealTrafficService()
export default realTrafficService
