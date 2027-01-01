import { create, type StoreApi } from 'zustand'
import { REPEAT_DELIVERY_MAX_MS, SOURCE_DISPLAY_DELAYS, SPEED_GAP_MS } from '@/constants/aircraft-timeline'
import { FOREIGN_SIGN_IN_LINK, isSignInLink, NOT_A_SIGN_IN_LINK, refuseCallback } from '@/stores/vnasCallbackLink'
import { geoidService } from '../services/GeoidService'
import type { AircraftMetadata, AircraftObservation } from '../types/aircraft-timeline'
import type { AircraftState } from '../types/vatsim'
import type { VnasAircraft, VnasEnvironment, VnasStateChange, VnasStatus } from '../types/vnas'
import { urlWithoutQuery } from '../utils/redactUrl'
import { isRemoteMode } from '../utils/remoteMode'
import { addAircraftRemovalListener } from './aircraftRemovalListeners'
import { useAircraftTimelineStore } from './aircraftTimelineStore'
import { useSettingsStore } from './settingsStore'

/** Feet to meters conversion factor */
const FEET_TO_METERS = 0.3048

/**
 * The callback links of this sign-in that are in the host's hands or were handled, so that a
 * duplicate is skipped. A link the host refuses is taken out again, and only that one.
 */
const processedOAuthCallbacks = new Set<string>()

/** A vNAS position sample for groundspeed: when it was observed and where. */
interface SpeedSample {
  time: number
  lat: number
  lon: number
}

/** A groundspeed (kt) and how it came about. */
interface SpeedReading {
  groundspeed: number
  /** Whether the groundspeed is a seed, not measured from this record's samples. */
  seeded: boolean
}

/** An aircraft's recent vNAS position samples and its current groundspeed reading. */
interface SpeedRecord extends SpeedReading {
  samples: SpeedSample[]
}

/**
 * Groundspeed records keyed by callsign.
 * vNAS transmits no groundspeed, so it is computed here from the aircraft's position samples.
 */
const speedHistory = new Map<string, SpeedRecord>()

/**
 * Ground state hysteresis tracking per aircraft, for the observation's `onGround` flag.
 * The flag is for labels only: drawn height, pitch and ground contact come from the height above ground each
 * observation carries (`heightAboveGround`, raw: vNAS measures a reference point, so an aircraft at rest reads its
 * resting height, which varies by type and by simulator). The interpolation loop measures it over the aircraft's
 * learned resting height (its own, else its type's; `utils/aircraft/restingHeight.ts`), or over a provisional resting
 * height taken from a settled run of samples (lane B) while it has none, to decide contact per frame.
 * The hysteresis keeps the flag from toggling when AGL oscillates near the threshold.
 *
 * Enter ground: AGL < 50ft, Exit ground: AGL > 80ft
 */
const groundStateHistory = new Map<string, boolean>()
const GROUND_ENTER_AGL_FT = 50
const GROUND_EXIT_AGL_FT = 80

/** Determine on-ground state with hysteresis to prevent oscillation */
function getOnGroundWithHysteresis(callsign: string, altitudeAglFt: number): boolean {
  const prevState = groundStateHistory.get(callsign)
  let onGround: boolean
  if (prevState === undefined || prevState === false) {
    // Currently airborne or unknown: enter ground state at lower threshold
    onGround = altitudeAglFt < GROUND_ENTER_AGL_FT
  } else {
    // Currently on ground: stay on ground until well above threshold
    onGround = altitudeAglFt < GROUND_EXIT_AGL_FT
  }
  groundStateHistory.set(callsign, onGround)
  return onGround
}

/**
 * The ground fields of a vNAS observation: the 50/80 ft label flag and the simulator's height above ground of the
 * aircraft's reference point in metres, raw (about -0.3 to 14 ft at rest, by type and simulator; contact subtracts the
 * aircraft's learned resting height downstream). A non-finite AGL leaves the height out, so that observation counts as
 * one without height.
 */
function vnasGroundFields(
  callsign: string,
  altitudeAglFt: number,
): Pick<AircraftObservation, 'onGround' | 'heightAboveGround'> {
  const onGround = getOnGroundWithHysteresis(callsign, altitudeAglFt)
  if (!Number.isFinite(altitudeAglFt)) return { onGround }
  return { onGround, heightAboveGround: altitudeAglFt * FEET_TO_METERS }
}

/** Window a sample's speed is measured over (ms): the distance from the sample at or just before this long earlier. */
const SPEED_SPAN_MS = 3000

/** A sample at the newest sample's exact position whose speed is under this (kt) is still: a stop reads 0. */
const STILL_SPEED_MAX_KTS = 10

/** A speed over this (kt) is noise or a teleport, so the previous groundspeed stays. */
const SPEED_MAX_KTS = 600

/**
 * Hub subscribes still in flight, keyed by the facility id sent to the hub.
 * Several callers race to subscribe to the same facility (airport load, session
 * restore, the auto-subscribe effect); only the first reaches the hub and the
 * rest await its promise. An entry is deleted when its promise settles either way,
 * and the whole map when the session ends.
 */
const inFlightSubscribes = new Map<string, Promise<void>>()

// Drop per-aircraft state when the timeline removes an aircraft (explicit removal
// or stale-prune). Without this, speedHistory and groundStateHistory grow without
// bound across a session because vNAS only clears them on explicit SignalR
// removal messages or full disconnect.
addAircraftRemovalListener((callsigns) => {
  for (const callsign of callsigns) {
    speedHistory.delete(callsign)
    groundStateHistory.delete(callsign)
  }
})

/**
 * Initial-groundspeed fallback for the very first vNAS observation of an aircraft.
 * vNAS doesn't transmit groundspeed; we derive it from successive position deltas,
 * but the first sample has no prior to delta against. Look up the unified timeline
 * for the most recent observation (typically VATSIM at ~15s cadence) and use its
 * groundspeed so we don't report 0 kts for an in-flight airliner.
 */
function seedGroundspeedFromTimeline(callsign: string): number {
  const timeline = useAircraftTimelineStore.getState().getTimeline(callsign)
  if (!timeline || timeline.observations.length === 0) return 0
  const newest = timeline.observations[timeline.observations.length - 1]
  return Number.isFinite(newest.groundspeed) ? newest.groundspeed : 0
}

/** The reading of a record that starts without a measurement: the timeline's speed, or 0, flagged as a seed. */
function seededReading(callsign: string): SpeedReading {
  return { groundspeed: seedGroundspeedFromTimeline(callsign), seeded: true }
}

/**
 * Whether the delivery repeats a recorded sample: the newest sample's exact position or its exact time, or (within
 * REPEAT_DELIVERY_MAX_MS of the newest) an older sample's exact position.
 */
function repeatsRecordedSample(record: SpeedRecord, sample: SpeedSample): boolean {
  const newest = record.samples[record.samples.length - 1]
  const dt = sample.time - newest.time
  const atNewest = sample.lat === newest.lat && sample.lon === newest.lon
  if (atNewest && Math.abs(dt) < REPEAT_DELIVERY_MAX_MS) return true
  if (dt === 0) return true
  return (
    dt > 0 &&
    dt < REPEAT_DELIVERY_MAX_MS &&
    record.samples.slice(0, -1).some((s) => s.lat === sample.lat && s.lon === sample.lon)
  )
}

/**
 * Groundspeed (kt) for one vNAS delivery, from the aircraft's recorded position samples, and whether it is a seed.
 *
 * vNAS sends no groundspeed, and overlapping subscriptions deliver each sample several times, some copies late
 * (about a second after the first and past the next sample). A delivery that repeats a recorded sample
 * (`repeatsRecordedSample`) changes nothing and keeps the record, groundspeed and flag as they were. A delivery earlier
 * than the newest sample's time restarts the record, seeded from the timeline; a gap of SPEED_GAP_MS or more
 * restarts it too, reading 0 at the newest sample's exact position and seeding from the timeline otherwise. Any
 * other delivery is measured over the last SPEED_SPAN_MS: the previous groundspeed stays for a span under
 * REPEAT_DELIVERY_MAX_MS or a speed over SPEED_MAX_KTS, a still sample at the newest sample's exact position under
 * STILL_SPEED_MAX_KTS reads 0, and otherwise the measured speed is the groundspeed. The timeline seed is the newest
 * unified-timeline observation's groundspeed (typically VATSIM-reported), so the first vNAS sample of an airliner
 * does not read 0.
 *
 * `seeded` says the groundspeed is not measured from the record's samples: a record that starts from a single sample
 * carries a seed (the timeline's speed, or 0), except a gap restart at the newest sample's exact position, whose 0 is
 * measured. A delivery that keeps the previous groundspeed keeps its flag, and a measured or still speed clears it.
 */
function nextGroundspeed(aircraft: VnasAircraft): SpeedReading {
  const sample: SpeedSample = { time: aircraft.timestamp, lat: aircraft.lat, lon: aircraft.lon }
  const record = speedHistory.get(aircraft.callsign)
  if (!record) {
    return startSpeedRecord(aircraft.callsign, sample, seededReading(aircraft.callsign))
  }
  if (repeatsRecordedSample(record, sample)) {
    return { groundspeed: record.groundspeed, seeded: record.seeded }
  }

  const newest = record.samples[record.samples.length - 1]
  const dt = sample.time - newest.time
  if (dt < 0) {
    return startSpeedRecord(aircraft.callsign, sample, seededReading(aircraft.callsign))
  }
  if (dt >= SPEED_GAP_MS) {
    const atNewest = sample.lat === newest.lat && sample.lon === newest.lon
    const reading = atNewest ? { groundspeed: 0, seeded: false } : seededReading(aircraft.callsign)
    return startSpeedRecord(aircraft.callsign, sample, reading)
  }
  return extendSpeedRecord(record, sample)
}

/** Restart the callsign's record with this sample and reading, and return the reading. */
function startSpeedRecord(callsign: string, sample: SpeedSample, reading: SpeedReading): SpeedReading {
  speedHistory.set(callsign, { samples: [sample], ...reading })
  return reading
}

/**
 * Add a distinct sample to the record, dropping samples from the front while the second one is at least
 * SPEED_SPAN_MS older than the sample, and return the reading.
 */
function extendSpeedRecord(record: SpeedRecord, sample: SpeedSample): SpeedReading {
  const newest = record.samples[record.samples.length - 1]
  const samples = [...record.samples, sample]
  while (samples.length >= 2 && sample.time - samples[1].time >= SPEED_SPAN_MS) {
    samples.shift()
  }

  const front = samples[0]
  const spanMs = sample.time - front.time
  const speed = metersPerSecondToKnots(
    haversineDistance(front.lat, front.lon, sample.lat, sample.lon) / (spanMs / 1000),
  )
  const atNewest = sample.lat === newest.lat && sample.lon === newest.lon

  let reading: SpeedReading
  if (spanMs < REPEAT_DELIVERY_MAX_MS || speed > SPEED_MAX_KTS) {
    reading = { groundspeed: record.groundspeed, seeded: record.seeded }
  } else if (atNewest && speed < STILL_SPEED_MAX_KTS) {
    reading = { groundspeed: 0, seeded: false }
  } else {
    reading = { groundspeed: speed, seeded: false }
  }

  record.samples = samples
  record.groundspeed = reading.groundspeed
  record.seeded = reading.seeded
  return reading
}

/**
 * vNAS Store
 *
 * Manages vNAS (Virtual Network Air Traffic Control System) connection and aircraft data.
 * vNAS provides 1Hz real-time aircraft updates within ~30NM of subscribed facilities,
 * supplementing the 15-second VATSIM HTTP polling.
 *
 * ## Data Flow
 * 1. User initiates OAuth flow via startAuth()
 * 2. Browser opens auth.vfsp.net, user logs in with VATSIM
 * 3. After callback, handleOAuthCallback() is called
 * 4. connect() establishes SignalR WebSocket
 * 5. subscribeToFacility() registers for TowerCabAircraft updates
 * 6. Aircraft updates arrive via handleAircraftUpdate()
 */

/**
 * Calculate great circle distance between two points in meters.
 * Uses the Haversine formula.
 */
function haversineDistance(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371000 // Earth radius in meters
  const dLat = ((lat2 - lat1) * Math.PI) / 180
  const dLon = ((lon2 - lon1) * Math.PI) / 180
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLon / 2) * Math.sin(dLon / 2)
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
  return R * c
}

/**
 * Convert meters per second to knots.
 */
function metersPerSecondToKnots(mps: number): number {
  return mps * 1.94384
}

interface VnasStore {
  // Connection status
  status: VnasStatus

  // Aircraft data from vNAS (keyed by callsign)
  // Note: Only used for .has() checks to detect 1Hz vNAS coverage - timeline store handles interpolation
  aircraftStates: Map<string, AircraftState>

  // Session info (available facilities from CRC session)
  sessionFacilities: string[] // Facility IDs the user can subscribe to
  sessionArtccId: string | null // ARTCC ID for the current session

  // Timing
  lastUpdateTime: number // Local time of last aircraft update

  /** True when YAAT Local sign-in needs a CID: none was saved and no VATSIM login is stored */
  yaatLocalCidRequired: boolean

  // Actions
  tryRestoreSession: (environment: VnasEnvironment) => Promise<boolean>
  /**
   * Try to connect using stored tokens, returns true if successful, false if OAuth needed.
   * YAAT Local signs in with a dev login instead and always returns true.
   */
  tryConnectWithStoredTokens: (environment: VnasEnvironment) => Promise<boolean>
  /** Save the CID and sign in to YAAT Local with it */
  signInYaatLocalWithCid: (cid: string) => Promise<void>
  startAuth: (environment: VnasEnvironment) => Promise<string>
  handleOAuthCallback: (callbackUrl: string) => Promise<void>
  connect: () => Promise<void>
  /**
   * Subscribe to a facility (additive, supports multiple). While a joined session's follow
   * is pending, only the follow's own call (`fromFollow`) reaches the hub.
   */
  subscribeToFacility: (facilityId: string, options?: SubscribeOptions) => Promise<void>
  /** Unsubscribe from a facility */
  unsubscribeFromFacility: (facilityId: string) => Promise<void>
  /** Get currently subscribed facilities */
  getSubscribedFacilities: () => string[]
  /** Check if subscribed to a specific facility */
  isSubscribedTo: (facilityId: string) => boolean
  disconnect: () => Promise<void>
  handleAircraftUpdate: (aircraft: VnasAircraft) => void
  getStatus: () => Promise<VnasStatus>
  checkAvailability: () => Promise<boolean>
  isAvailable: () => boolean
  isConnected: () => boolean
  canSubscribe: () => boolean
  isAuthenticated: () => boolean
  getSessionArtcc: () => Promise<string | null>
  getSessionAirports: () => Promise<string[]>
  canSubscribeTo: (facilityId: string) => boolean

  // Internal actions
  setStatus: (status: VnasStatus) => void
  setStateOnly: (state: VnasStatus['state']) => void
  setError: (error: string | null) => void
  setSubscribedFacilities: (facilities: string[]) => void
  setSessionFacilities: (facilities: string[]) => void
  removeAircraft: (callsign: string) => void
  // The notice that the joined YAAT room's airport has no tower view, while the room stays there
  roomAirportNotice: string | null
  setRoomAirportNotice: (notice: string | null) => void
  /** Whether a state event or a status read has told this page the host's session */
  hostSessionKnown: boolean
  /** The serial of the last session whose own status read gave the store its environment; null before any */
  environmentReadFor: number | null
  /** True from a session's `subscribing` until its follow starts; only the follow subscribes meanwhile */
  followPending: boolean
  /** The follow has started: subscribes from any caller reach the hub again */
  clearFollowPending: () => void
  // Apply a session state the host reported and re-read what goes with it
  followSessionState: (change: VnasStateChange) => Promise<void>
  /** Drop the ended session's aircraft state, facility lists and vNAS observations */
  handleSessionEnded: () => void
}

/** What says which session the store's environment belongs to */
type EnvironmentSource = Pick<VnasStore, 'status' | 'environmentReadFor'>

const DEFAULT_STATUS: VnasStatus = {
  state: 'disconnected',
  environment: 'live',
  subscribedFacilities: [],
  error: null,
  available: true, // Assume available until we check
  lastSessionEnd: null,
  sessionKind: null,
  sessionSerial: null,
}

/** How a subscribe was asked for */
export interface SubscribeOptions {
  /** The joined session's follow is subscribing the airport in view; it alone may while the follow is pending */
  fromFollow?: boolean
}

/** The states in which the host drops the session's kind and subscriptions (a session ended or was replaced) */
const SESSION_CHANGE_STATES: readonly VnasStatus['state'][] = ['disconnected', 'waitingForSession', 'subscribing']

/** The states in which the host holds a session, joined or on its way, that a new sign-in must not replace */
const LIVE_SESSION_STATES: readonly VnasStatus['state'][] = [
  'connecting',
  'joiningSession',
  'waitingForSession',
  'subscribing',
  'connected',
]

/** The states the host announces by no event: a sign-in under way, and a build without vNAS */
const UNANNOUNCED_STATES: readonly VnasStatus['state'][] = ['authenticating', 'unavailable']

/** Whether `change` ends or replaces the session `status` describes: by its state, or by naming another session */
function changesSession(status: VnasStatus, change: VnasStateChange): boolean {
  return SESSION_CHANGE_STATES.includes(change.state) || change.sessionSerial !== status.sessionSerial
}

/**
 * The store fields a session state from the host changes, by the host's own rules
 * (`apply_session_change` in vnas.rs): a session that ends or is replaced takes its kind,
 * subscriptions and airports with it, and joining one clears the error and a non-forcible
 * end. A joined session (`subscribing`) also gets its follow pending. Nothing else writes the
 * store's session serial.
 */
function sessionStateChange(store: VnasStore, change: VnasStateChange): Partial<VnasStore> {
  const status: VnasStatus = { ...store.status, ...change }
  if (!changesSession(store.status, change)) {
    return { status, hostSessionKnown: true }
  }
  const ended = { ...status, subscribedFacilities: [], sessionKind: null }
  if (change.state !== 'subscribing') {
    return { status: ended, sessionFacilities: [], followPending: false, hostSessionKnown: true }
  }
  const forcibleEnd = store.status.lastSessionEnd?.forcible ? store.status.lastSessionEnd : null
  return {
    status: { ...ended, error: null, lastSessionEnd: forcibleEnd },
    sessionFacilities: [],
    followPending: true,
    hostSessionKnown: true,
  }
}

/** Whether the store's environment comes from a read of the session it holds */
function isEnvironmentRead({ status, environmentReadFor }: EnvironmentSource): boolean {
  return status.sessionSerial !== null && environmentReadFor === status.sessionSerial
}

/**
 * The store with the fields of a host status read that any read may write: `available`, and the
 * environment, except that a read of another session never replaces the held session's own.
 */
function withHostFields(store: VnasStore, read: VnasStatus): Pick<VnasStore, 'status' | 'environmentReadFor'> {
  const { sessionSerial } = store.status
  const ofHeldSession = sessionSerial !== null && read.sessionSerial === sessionSerial
  const keepsOwn = !ofHeldSession && isEnvironmentRead(store)
  return {
    status: {
      ...store.status,
      available: read.available,
      environment: keepsOwn ? store.status.environment : read.environment,
    },
    environmentReadFor: ofHeldSession ? sessionSerial : store.environmentReadFor,
  }
}

/**
 * Take the host's state and session from a status read, where no event told the page of them:
 * a page that loaded while the host was already in a session missed those events, so its first
 * read stands in for them, and a sign-in under way is never announced. A real connect has
 * already moved the store off `disconnected`. The subscribe that follows the read is the
 * caller's: no follow is under way.
 */
function adoptHostSession(
  set: StoreApi<VnasStore>['setState'],
  get: () => VnasStore,
  { state, sessionSerial }: VnasStatus,
): void {
  const { status, hostSessionKnown } = get()
  const unseen = !hostSessionKnown || UNANNOUNCED_STATES.includes(state)
  if (unseen && status.state === 'disconnected' && state !== 'disconnected') {
    void get().followSessionState({ state, sessionSerial })
    set({ followPending: false })
  }
  set({ hostSessionKnown: true })
}

/**
 * Write a host status read into the store, and return whether it describes the store's session.
 *
 * Its state and serial are left out: the host publishes both as an event, and a snapshot that
 * put `subscribing` in the store ahead of that event would let subscribes through before the
 * joined session's follow is pending (`adoptHostSession` is the exception). Its session fields
 * are taken only when it describes the store's session, since a read can land after the next
 * join or be ahead of the join's event. The environment is taken by `withHostFields`.
 */
function writeStatusSnapshot(set: StoreApi<VnasStore>['setState'], get: () => VnasStore, read: VnasStatus): boolean {
  adoptHostSession(set, get, read)
  const current = get().status.sessionSerial === read.sessionSerial
  set((store) => {
    const taken = withHostFields(store, read)
    return current ? { ...taken, status: { ...read, state: store.status.state } } : taken
  })
  return current
}

/** Whether the page is in a session: joined, or connected to its airports */
export function isInSession({ state }: VnasStatus): boolean {
  return state === 'subscribing' || state === 'connected'
}

/**
 * The environment of the session the page is in, or null: in no session, or in one whose own
 * status read has not come yet, while the store still holds the last sign-in's environment.
 */
export function sessionEnvironment(store: EnvironmentSource): VnasEnvironment | null {
  return isInSession(store.status) && isEnvironmentRead(store) ? store.status.environment : null
}

/**
 * The status after a failed sign-in: `disconnected` with `error`, except that a live session
 * the store holds stays, since only the host's state events end one.
 */
function failedSignIn(status: VnasStatus, error: string): VnasStatus {
  if (LIVE_SESSION_STATES.includes(status.state)) {
    return { ...status, error }
  }
  return { ...status, state: 'disconnected', error, lastSessionEnd: null }
}

/**
 * Subscribe the airport in view, if there is one, after a sign-in's connect. A failed subscribe
 * is no failed sign-in: `subscribeToFacility` has set its error, the session stays, and this
 * never throws.
 */
async function subscribeAirportInView(get: () => VnasStore): Promise<void> {
  try {
    // Imported dynamically to avoid circular dependencies
    const { useAirportStore } = await import('./airportStore')
    const currentAirport = useAirportStore.getState().currentAirport
    if (currentAirport?.icao) {
      console.log('[vNAS] Auto-subscribing to current airport:', currentAirport.icao)
      await get().subscribeToFacility(currentAirport.icao)
    }
  } catch (error) {
    console.warn('[vNAS] Failed to subscribe the airport in view after connecting:', error)
  }
}

/** The exact rejection vnas_yaat_local_sign_in sends when it has no CID to sign in with */
const YAAT_LOCAL_CID_REQUIRED = 'yaat_local_cid_required'

/**
 * Sign in to YAAT Local with a dev login, then connect and subscribe to the current airport.
 * Errors land in status.error; this never throws.
 *
 * @param cid - The VATSIM CID to sign in as, or null to use the stored VATSIM login's CID
 */
async function signInYaatLocal(cid: string | null, set: StoreApi<VnasStore>['setState'], get: () => VnasStore) {
  const { yaatLocalUrl } = useSettingsStore.getState().vnas

  try {
    const { invoke } = await import('@tauri-apps/api/core')
    await invoke('vnas_yaat_local_sign_in', { yaatLocalUrl, cid })
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    if (message === YAAT_LOCAL_CID_REQUIRED) {
      set((state) => ({
        yaatLocalCidRequired: true,
        status: failedSignIn(state.status, 'Enter your VATSIM CID to sign in to YAAT Local.'),
      }))
    } else {
      console.warn('[vNAS] YAAT Local sign-in failed:', message)
      set((state) => ({ status: failedSignIn(state.status, `Could not sign in to YAAT Local: ${message}`) }))
    }
    return
  }

  set({ yaatLocalCidRequired: false })

  try {
    console.log('[vNAS] Signed in to YAAT Local, connecting...')
    await get().connect()
  } catch (error) {
    // connect() has already set its own state; name YAAT Local in the error
    const message = error instanceof Error ? error.message : String(error)
    console.warn('[vNAS] YAAT Local connection failed:', message)
    set((state) => ({ status: { ...state.status, error: `Could not sign in to YAAT Local: ${message}` } }))
    return
  }
  await subscribeAirportInView(get)
}

export const useVnasStore = create<VnasStore>((set, get) => ({
  // Initial state
  status: DEFAULT_STATUS,
  aircraftStates: new Map(),
  sessionFacilities: [],
  sessionArtccId: null,
  lastUpdateTime: 0,
  yaatLocalCidRequired: false,
  roomAirportNotice: null,
  hostSessionKnown: false,
  environmentReadFor: null,
  followPending: false,

  /**
   * Try to restore a session from stored tokens.
   * Call this on app startup before showing OAuth UI.
   * Returns true if session was restored, false if user needs to authenticate.
   * YAAT Local has no stored tokens, so it always returns false.
   */
  tryRestoreSession: async (environment: VnasEnvironment): Promise<boolean> => {
    if (isRemoteMode()) {
      return false
    }

    if (environment === 'yaatlocal') {
      console.warn('[vNAS] YAAT Local has no stored session; sign in with tryConnectWithStoredTokens')
      return false
    }

    try {
      const { invoke } = await import('@tauri-apps/api/core')
      const restored = await invoke<boolean>('vnas_try_restore_session', { environment })

      if (restored) {
        console.log('[vNAS] Session restored from stored tokens')
      }

      return restored
    } catch (error) {
      console.warn('[vNAS] Failed to restore session:', error)
      return false
    }
  },

  /**
   * Try to connect using stored tokens without OAuth.
   * Returns true if connection succeeded, false if OAuth is needed.
   * Use this when the user clicks "Connect" to avoid unnecessary OAuth flows.
   */
  tryConnectWithStoredTokens: async (environment: VnasEnvironment): Promise<boolean> => {
    if (isRemoteMode()) {
      return false
    }

    // Clear any previous error
    set((state) => ({
      status: {
        ...state.status,
        error: null,
      },
    }))

    // YAAT Local never falls back to OAuth, so it reports true whatever the outcome
    if (environment === 'yaatlocal') {
      const savedCid = useSettingsStore.getState().vnas.yaatLocalCid.trim()
      await signInYaatLocal(savedCid === '' ? null : savedCid, set, get)
      return true
    }

    try {
      // First try to restore the session from stored tokens
      const restored = await get().tryRestoreSession(environment)
      if (!restored) {
        console.log('[vNAS] No valid stored tokens, OAuth required')
        return false
      }

      // Session restored, now connect
      console.log('[vNAS] Connecting with restored tokens...')
      await get().connect()
      await subscribeAirportInView(get)
      return true
    } catch (error) {
      console.warn('[vNAS] Failed to connect with stored tokens:', error)
      // Don't set error state here - the caller will start OAuth flow
      return false
    }
  },

  /**
   * Save the CID the user typed and sign in to YAAT Local with it.
   */
  signInYaatLocalWithCid: async (cid: string) => {
    if (isRemoteMode()) {
      return
    }

    const trimmed = cid.trim()
    useSettingsStore.getState().updateVnasSettings({ yaatLocalCid: trimmed })
    set((state) => ({ yaatLocalCidRequired: false, status: { ...state.status, error: null } }))
    await signInYaatLocal(trimmed === '' ? null : trimmed, set, get)
  },

  /**
   * Start the OAuth authentication flow.
   * Returns the URL to open in the user's browser.
   */
  startAuth: async (environment: VnasEnvironment): Promise<string> => {
    if (isRemoteMode()) {
      // Remote clients don't authenticate - host handles vNAS connection
      console.log('[vNAS] Remote mode - authentication handled by host')
      return ''
    }

    if (environment === 'yaatlocal') {
      throw new Error('YAAT Local does not use OAuth; sign in with tryConnectWithStoredTokens')
    }

    // Reset frontend deduplication for new auth flow
    processedOAuthCallbacks.clear()

    // Clear any previous error when starting a new auth flow
    get().setError(null)

    try {
      const { invoke } = await import('@tauri-apps/api/core')
      const authUrl = await invoke<string>('vnas_start_auth', { environment })
      // The host forgot how the last session ended; a kick kept here would hide this sign-in's errors
      set((state) => ({ status: { ...state.status, lastSessionEnd: null } }))
      return authUrl
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      // The host refuses to replace a live session, which the page must keep showing
      set((state) => ({ status: failedSignIn(state.status, `Could not start the vNAS sign-in: ${message}`) }))
      throw error
    }
  },

  /**
   * Handle OAuth callback from deep link (tc3d://oauth/callback?code=...&state=...).
   * This is called when the app receives the OAuth redirect from the browser. Throws for text
   * that is no sign-in link and for a link of another sign-in; one in progress stays pending.
   */
  handleOAuthCallback: async (callbackUrl: string) => {
    if (isRemoteMode()) {
      // Remote clients don't authenticate - host handles vNAS connection
      return
    }

    if (!isSignInLink(callbackUrl)) refuseCallback(NOT_A_SIGN_IN_LINK, get().setError)

    // Frontend-side deduplication (complements backend deduplication)
    // This catches duplicates from React Strict Mode double-effect or duplicate events
    if (processedOAuthCallbacks.has(callbackUrl)) {
      console.log('[vNAS] Ignoring duplicate OAuth callback (frontend dedup)')
      return
    }
    processedOAuthCallbacks.add(callbackUrl)

    console.log('[vNAS] Handling OAuth callback:', urlWithoutQuery(callbackUrl))

    // Clear any previous error when processing new callback
    set((state) => ({
      status: {
        ...state.status,
        error: null,
      },
    }))

    let refused: boolean
    try {
      const { invoke } = await import('@tauri-apps/api/core')
      refused = (await invoke<boolean>('vnas_handle_oauth_callback', { callbackUrl })) === false

      if (!refused) {
        // After successful OAuth, automatically connect
        console.log('[vNAS] OAuth callback handled, connecting...')
        await get().connect()
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      console.error('[vNAS] OAuth callback failed:', message)
      set((state) => ({ status: failedSignIn(state.status, `Could not sign in to vNAS: ${message}`) }))
      throw error
    }
    if (refused) {
      processedOAuthCallbacks.delete(callbackUrl)
      console.warn('[vNAS] OAuth callback refused: not of the sign-in in progress')
      refuseCallback(FOREIGN_SIGN_IN_LINK, get().setError)
    }
    await subscribeAirportInView(get)
  },

  /**
   * Connect to vNAS after successful authentication.
   */
  connect: async () => {
    if (isRemoteMode()) {
      // Remote clients don't connect - host handles vNAS connection
      return
    }

    try {
      const { invoke } = await import('@tauri-apps/api/core')
      await invoke('vnas_connect')
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      set((state) => ({
        status: {
          ...state.status,
          state: 'disconnected',
          error: `Could not connect to vNAS: ${message}`,
          lastSessionEnd: null,
        },
      }))
      throw error
    }

    // Explicitly fetch and update status after connection.
    // This ensures UI updates even if event listeners have issues. The connect itself
    // succeeded, so a failed read is only logged.
    await get().getStatus()
  },

  /**
   * Subscribe to TowerCabAircraft updates for a facility (additive).
   * Supports multiple simultaneous subscriptions within the same CRC session.
   * Concurrent calls for one facility share a single hub subscribe.
   * @param icaoCode - ICAO code of the airport (e.g., "KSFO" or "SFO")
   *
   * The subscribe names the session the store holds when this is called; the host skips it once
   * another session has replaced that one, whose own follow subscribes.
   *
   * Note: vNAS facility IDs don't include the K prefix for US airports.
   * This function automatically strips it (KSFO -> SFO).
   */
  subscribeToFacility: async (icaoCode: string, options: SubscribeOptions = {}) => {
    if (isRemoteMode()) {
      // In remote mode, vNAS subscriptions are handled by the host
      return
    }

    if (get().isSubscribedTo(icaoCode)) {
      return
    }

    // Only a joined session takes subscribes; the follow subscribes the airport in view once one is
    if (!get().canSubscribe()) {
      console.debug(`[vNAS] Not subscribing ${icaoCode}: no session joined (${get().status.state})`)
      return
    }

    // The joined session's follow ends by subscribing the airport in view, which may be
    // the room's rather than this one: nothing is lost by leaving it to the follow.
    if (get().followPending && !options.fromFollow) {
      console.log(`[vNAS] Leaving ${icaoCode} to the joined session's follow`)
      return
    }

    // vNAS facility IDs don't have K prefix for US airports (KSFO -> SFO)
    let facilityId = icaoCode
    if (icaoCode.startsWith('K') && icaoCode.length === 4) {
      facilityId = icaoCode.slice(1)
      console.log(`[vNAS] Stripped K prefix: ${icaoCode} -> ${facilityId}`)
    }

    const inFlight = inFlightSubscribes.get(facilityId)
    if (inFlight) {
      return inFlight
    }

    const { sessionSerial } = get().status
    const subscribeOnHub = async () => {
      try {
        const { invoke } = await import('@tauri-apps/api/core')
        await invoke('vnas_subscribe_facility', { facilityId, sessionSerial })

        // Explicitly fetch and update status after subscription.
        const status = await invoke<VnasStatus>('vnas_get_status')
        const current = writeStatusSnapshot(set, get, status)

        // Broadcast updated subscriptions to remote browsers
        if (current) {
          invoke('broadcast_subscriptions', { facilities: status.subscribedFacilities }).catch(() => {})
        }
      } catch (error) {
        // A subscribe from a session that has since ended has no error to show
        if (inFlightSubscribes.get(facilityId) === subscription) {
          const message = error instanceof Error ? error.message : String(error)
          set((state) => ({
            status: {
              ...state.status,
              error: `Could not get updates for ${icaoCode}: ${message}`,
            },
          }))
        }
        throw error
      }
    }

    const subscription: Promise<void> = subscribeOnHub().finally(() => {
      // A session that ended meanwhile cleared the map, and a newer subscribe may
      // own this facility's entry now; only remove the entry if it is still ours.
      if (inFlightSubscribes.get(facilityId) === subscription) {
        inFlightSubscribes.delete(facilityId)
      }
    })

    inFlightSubscribes.set(facilityId, subscription)
    return subscription
  },

  /**
   * Unsubscribe from a facility.
   * Called when switching away from an airport.
   * This drops the facility from the local subscribed list only — the hub-side
   * subscription stays for the life of the session (there is no hub unsubscribe).
   */
  unsubscribeFromFacility: async (icaoCode: string) => {
    if (isRemoteMode()) {
      // In remote mode, vNAS subscriptions are handled by the host
      return
    }

    // vNAS facility IDs don't have K prefix for US airports (KSFO -> SFO)
    let facilityId = icaoCode
    if (icaoCode.startsWith('K') && icaoCode.length === 4) {
      facilityId = icaoCode.slice(1)
    }

    try {
      const { invoke } = await import('@tauri-apps/api/core')
      await invoke('vnas_unsubscribe_facility', { facilityId })

      // Explicitly fetch and update status after unsubscription
      const status = await invoke<VnasStatus>('vnas_get_status')
      const current = writeStatusSnapshot(set, get, status)

      // Broadcast updated subscriptions to remote browsers
      if (current) {
        invoke('broadcast_subscriptions', { facilities: status.subscribedFacilities }).catch(() => {})
      }
    } catch (error) {
      console.warn('[vNAS] Unsubscribe failed:', error)
      // Don't throw - unsubscribe failure is not critical
    }
  },

  /**
   * Get currently subscribed facilities.
   */
  getSubscribedFacilities: () => {
    return get().status.subscribedFacilities
  },

  /**
   * Check if subscribed to a specific facility.
   */
  isSubscribedTo: (facilityId: string) => {
    const { subscribedFacilities } = get().status
    // Also check without K prefix
    const strippedId = facilityId.startsWith('K') && facilityId.length === 4 ? facilityId.slice(1) : facilityId
    return subscribedFacilities.includes(facilityId) || subscribedFacilities.includes(strippedId)
  },

  /**
   * Disconnect from vNAS.
   */
  disconnect: async () => {
    if (isRemoteMode()) {
      // Remote clients don't disconnect - host handles vNAS connection
      return
    }

    // A follow still reading the joined session must not move the view after this
    set({ followPending: false })
    try {
      const { invoke } = await import('@tauri-apps/api/core')
      await invoke('vnas_disconnect')
      speedHistory.clear()
      groundStateHistory.clear()
      set({
        status: DEFAULT_STATUS,
        aircraftStates: new Map(),
        lastUpdateTime: 0,
        yaatLocalCidRequired: false,
      })
    } catch (error) {
      console.error('vNAS disconnect failed:', error)
      // Still reset local state even if disconnect fails
      speedHistory.clear()
      groundStateHistory.clear()
      set({
        status: DEFAULT_STATUS,
        aircraftStates: new Map(),
        lastUpdateTime: 0,
        yaatLocalCidRequired: false,
      })
    }
  },

  /**
   * Handle a single aircraft update from vNAS.
   * Converts VnasAircraft to AircraftState for unified rendering.
   */
  handleAircraftUpdate: (aircraft: VnasAircraft) => {
    const now = Date.now()
    const { aircraftStates } = get()

    // Use the Rust-side receive timestamp (more accurate than JS Date.now())
    // This is when the UDP packet was received on the backend
    const observationTime = aircraft.timestamp
    const { groundspeed: calculatedGroundspeed, seeded } = nextGroundspeed(aircraft)

    // Convert vNAS altitude from feet MSL to meters ellipsoidal (WGS84)
    // This matches how VATSIM and RealTraffic altitudes are processed
    const altitudeMetersEllipsoidal = geoidService.mslToEllipsoidal(
      aircraft.lat,
      aircraft.lon,
      aircraft.altitudeTrue * FEET_TO_METERS,
    )

    // Convert vNAS aircraft to AircraftState format
    // Use trueGroundTrack for interpolation/extrapolation when available.
    // Ground track represents actual direction of travel, while heading
    // may differ due to crosswind (crab angle).
    const newState: AircraftState = {
      callsign: aircraft.callsign,
      cid: 0, // vNAS doesn't provide CID
      latitude: aircraft.lat,
      longitude: aircraft.lon,
      altitude: altitudeMetersEllipsoidal, // Meters ellipsoidal (WGS84)
      groundspeed: calculatedGroundspeed,
      heading: aircraft.trueHeading,
      groundTrack: aircraft.trueGroundTrack, // Use for extrapolation if set
      transponder: '', // Not provided by vNAS
      aircraftType: aircraft.typeCode || null,
      departure: null, // Not provided by vNAS
      arrival: null, // Not provided by vNAS
      timestamp: now + 1000, // Target time (1 second from now for 1Hz updates)
    }

    // Update state map (used for .has() checks to detect vNAS coverage)
    const newAircraftStates = new Map(aircraftStates)
    newAircraftStates.set(aircraft.callsign, newState)

    set({
      aircraftStates: newAircraftStates,
      lastUpdateTime: now,
    })

    // Feed observation into the unified timeline store
    const timelineStore = useAircraftTimelineStore.getState()
    const observation: AircraftObservation = {
      latitude: aircraft.lat,
      longitude: aircraft.lon,
      altitude: altitudeMetersEllipsoidal, // Meters ellipsoidal (WGS84)
      heading: aircraft.trueHeading,
      groundspeed: calculatedGroundspeed, // Calculated from position changes
      ...(seeded && { groundspeedIsSeed: true as const }),
      groundTrack: aircraft.trueGroundTrack ?? null,
      headingIsTrue: true, // vNAS heading is always reliable (from simulator)
      // vNAS provides AGL directly from the simulator: the height for ground contact, plus the label flag
      ...vnasGroundFields(aircraft.callsign, aircraft.altitudeAgl),
      pitch: null,
      roll: null,
      verticalRate: null,
      observedAt: observationTime, // Use Rust-side receive time for accurate timeline
      receivedAt: now,
      source: 'vnas',
      displayDelay: SOURCE_DISPLAY_DELAYS.vnas,
    }

    const metadata: AircraftMetadata = {
      cid: 0, // vNAS doesn't provide CID
      aircraftType: aircraft.typeCode || null,
      transponder: '',
      departure: null,
      arrival: null,
    }

    timelineStore.addObservation(aircraft.callsign, observation, metadata)
  },

  /**
   * Get current vNAS status from backend.
   */
  getStatus: async (): Promise<VnasStatus> => {
    if (isRemoteMode()) {
      return get().status
    }

    try {
      const { invoke } = await import('@tauri-apps/api/core')
      const status = await invoke<VnasStatus>('vnas_get_status')
      writeStatusSnapshot(set, get, status)
      return status
    } catch (error) {
      console.error('Failed to get vNAS status:', error)
      return get().status
    }
  },

  /**
   * Check if vNAS feature is available in the backend.
   */
  checkAvailability: async (): Promise<boolean> => {
    if (isRemoteMode()) {
      // In remote mode, vNAS availability is determined by the host's state
      const state = get().status.state
      return state !== 'disconnected' && state !== 'unavailable'
    }

    try {
      const { invoke } = await import('@tauri-apps/api/core')
      const available = await invoke<boolean>('vnas_is_available')
      set((state) => ({
        status: {
          ...state.status,
          available,
        },
      }))
      return available
    } catch (error) {
      console.error('Failed to check vNAS availability:', error)
      return false
    }
  },

  /**
   * Check if vNAS feature is available (synchronous, uses cached value).
   */
  isAvailable: (): boolean => {
    return get().status.available
  },

  /**
   * Check if vNAS is currently connected (receiving updates).
   */
  isConnected: (): boolean => {
    return get().status.state === 'connected'
  },

  /**
   * Check if vNAS can subscribe to an airport.
   * True when connected to hub and ready to subscribe (or already subscribed).
   */
  canSubscribe: (): boolean => {
    const state = get().status.state
    return state === 'subscribing' || state === 'connected'
  },

  /**
   * Check if vNAS is authenticated.
   */
  isAuthenticated: (): boolean => {
    const state = get().status.state
    return state === 'connecting' || state === 'joiningSession' || state === 'subscribing' || state === 'connected'
  },

  /**
   * Get the ARTCC ID for the current CRC session.
   * Note: Session facilities are broadcast to remote browsers via the init message
   * and through getSessionAirports() which resolves facilities to ICAOs.
   */
  getSessionArtcc: async (): Promise<string | null> => {
    if (isRemoteMode()) {
      return null
    }

    try {
      const { invoke } = await import('@tauri-apps/api/core')
      const artccId = await invoke<string | null>('vnas_get_session_artcc')
      set({ sessionArtccId: artccId })
      if (artccId) {
        console.log(`[vNAS] Session ARTCC: ${artccId}`)
      }
      return artccId
    } catch (error) {
      console.error('[vNAS] Failed to get session ARTCC:', error)
      return null
    }
  },

  /**
   * Get the list of airport ICAOs that support 1Hz updates in the current session.
   * This resolves facilities (e.g., NCT TRACON) to their constituent airports. The list is
   * kept as `sessionFacilities` only while the store still holds the session it was asked for
   * (`sessionSerial` unchanged); a later answer describes another one.
   */
  getSessionAirports: async (): Promise<string[]> => {
    if (isRemoteMode()) {
      return []
    }

    const { sessionSerial } = get().status
    try {
      const { invoke } = await import('@tauri-apps/api/core')
      const airports = await invoke<string[]>('vnas_get_session_airports')
      if (sessionSerial !== null && get().status.sessionSerial === sessionSerial) {
        set({ sessionFacilities: airports })
      }
      console.log(`[vNAS] Session airports (1Hz): ${airports.join(', ') || '(none)'}`)
      return airports
    } catch (error) {
      console.error('[vNAS] Failed to get session airports:', error)
      return []
    }
  },

  /**
   * Check if a facility can be subscribed to in the current session.
   * Handles both ICAO (KSFO) and vNAS facility ID (SFO) formats.
   */
  canSubscribeTo: (icaoCode: string): boolean => {
    const { sessionFacilities } = get()
    // Session facilities use vNAS format (no K prefix), so check both
    const facilityId = icaoCode.startsWith('K') && icaoCode.length === 4 ? icaoCode.slice(1) : icaoCode
    return sessionFacilities.includes(facilityId) || sessionFacilities.includes(icaoCode)
  },

  /**
   * Update connection status (called from event listeners).
   */
  setStatus: (status: VnasStatus) => {
    set({ status })
  },

  /**
   * Update just the state field of the status (avoids race conditions with snapshots).
   */
  setStateOnly: (state: VnasStatus['state']) => {
    set((store) => ({
      status: {
        ...store.status,
        state,
      },
    }))
  },

  /**
   * Set error message.
   */
  setError: (error: string | null) => {
    set((state) => ({
      status: {
        ...state.status,
        error,
      },
    }))
  },

  /**
   * Set subscribed facilities (used by remote mode to sync from host).
   */
  setSubscribedFacilities: (facilities: string[]) => {
    set((state) => ({
      status: {
        ...state.status,
        subscribedFacilities: facilities,
      },
    }))
  },

  /**
   * Set session facilities (available facilities from host's CRC session).
   * Used by remote mode to know which facilities can be subscribed to.
   */
  setSessionFacilities: (facilities: string[]) => {
    set({ sessionFacilities: facilities })
  },

  /**
   * Remove an aircraft from the store.
   * Called when the SignalR hub sends an explicit disconnect message.
   * The aircraft's vNAS observations are dropped from the unified timeline, so it
   * falls back to VATSIM data when VATSIM also reports it.
   */
  removeAircraft: (callsign: string) => {
    // Drop the vNAS half of the timeline whether or not this store still holds the
    // aircraft: a hub disconnect means the 1Hz feed for it is over.
    useAircraftTimelineStore.getState().dropSourceObservations('vnas', [callsign])

    const { aircraftStates } = get()

    // Only remove if the aircraft exists
    if (!aircraftStates.has(callsign)) {
      return
    }

    const newAircraftStates = new Map(aircraftStates)
    newAircraftStates.delete(callsign)
    speedHistory.delete(callsign)
    groundStateHistory.delete(callsign)

    console.log(`[vNAS] Removed aircraft: ${callsign}`)

    set({
      aircraftStates: newAircraftStates,
    })
  },

  /**
   * Drop everything the ended session left behind.
   *
   * Called at each state that ends the session in progress (see `followSessionState`):
   * `disconnected` (the server ended it or the user disconnected), `waitingForSession` (a
   * room or CRC session ended and the connection stays) and `subscribing` (a new session
   * replaced it). The per-aircraft maps, the facility lists, the subscribes in flight and
   * the session's vNAS observations all go. Aircraft that VATSIM also reports carry on
   * from their VATSIM timeline.
   */
  handleSessionEnded: () => {
    // A subscribe still in flight belongs to the old session; the next one must reach the hub
    inFlightSubscribes.clear()
    speedHistory.clear()
    groundStateHistory.clear()
    useAircraftTimelineStore.getState().dropSourceObservations('vnas')
    set((state) => ({
      aircraftStates: new Map(),
      sessionFacilities: [],
      roomAirportNotice: null,
      status: { ...state.status, subscribedFacilities: [] },
    }))
  },

  setRoomAirportNotice: (notice: string | null) => {
    set({ roomAirportNotice: notice })
  },

  clearFollowPending: () => {
    set({ followPending: false })
  },

  /**
   * Apply a session state from `vnas-state-changed` by the host's rules (see
   * `sessionStateChange`), then re-read the host status that goes with it: how the last
   * session ended (`disconnected`, `waitingForSession`) and the joined session's kind and
   * airports (`subscribing`). Each of those three states ends the session in progress (a
   * disconnect, a room or CRC session ending with the connection kept, or a new session
   * replacing it), so `handleSessionEnded` drops what it left behind, its subscribes in
   * flight included, before the join's own follow work. The state is applied before the
   * first await, so a caller can read the new session as soon as this returns its promise.
   *
   * On `subscribing` the host already knows the session's kind (it comes with the join), so
   * the status is read first. A room session's airports need no lookup and are awaited, since
   * the room follow picks its airport from them; a CRC session's airports come from the Data
   * API, so they are not awaited: the airport in view is subscribed at once and
   * `sessionFacilities` fills in when the Data API answers.
   */
  followSessionState: async (change: VnasStateChange) => {
    const sessionChanged = changesSession(get().status, change)
    set((store) => sessionStateChange(store, change))
    if (sessionChanged) {
      get().handleSessionEnded()
    }
    if (isRemoteMode()) {
      return
    }
    if (!sessionChanged) {
      // The join's read failed, or is still under way: a second one does no harm
      if (isInSession(get().status) && !isEnvironmentRead(get())) {
        void readStatusFor(change, set)
      }
      return
    }
    await readStatusFor(change, set)
    if (change.state !== 'subscribing' || get().status.sessionSerial !== change.sessionSerial) {
      return
    }
    if (get().status.sessionKind === 'room') {
      await get().getSessionAirports()
    } else {
      void get().getSessionAirports()
    }
  },
}))

/**
 * Read what the host knows of the session `change` started, how the last one ended and
 * the joined one's kind, into the store; the store keeps every other session field, which its
 * own events keep current. A read that describes another session than the store's gives only
 * what `withHostFields` takes.
 */
async function readStatusFor(change: VnasStateChange, set: StoreApi<VnasStore>['setState']): Promise<void> {
  try {
    const { invoke } = await import('@tauri-apps/api/core')
    const status = await invoke<VnasStatus>('vnas_get_status')
    set((store) => {
      const { lastSessionEnd, sessionKind } =
        status.sessionSerial === store.status.sessionSerial ? status : store.status
      const taken = withHostFields(store, status)
      return { ...taken, status: { ...taken.status, lastSessionEnd, sessionKind } }
    })
  } catch (error) {
    console.error(`[vNAS] Failed to read the status after ${change.state}:`, error)
  }
}
