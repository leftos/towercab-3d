/**
 * The loop that loads RealTraffic aircraft around the wanted airports.
 *
 * It makes one request after another. A turn is one request, for traffic or for parked aircraft, and ends in one
 * place whatever became of it, which arms the next. So while the poller is on, no session holds it and an airport is
 * wanted, there is always either a request in flight (`isLoading`) or a timer armed (`pollingTimeout`), never both.
 */

import { realTrafficService, type TrafficResult } from '@/services/RealTrafficService'
import {
  heldBySession,
  isAroundWanted,
  isRealTrafficSource,
  resetConditions,
  type WantedAirport,
  wantedAirports,
  watchConditions,
} from '@/services/realTrafficConditions'
import { addToTimeline, isTrafficCallsign, type TrafficAircraft } from '@/services/realTrafficObservations'
import { msUntilNextRequest, noteRequestEnded, resetPace } from '@/services/realTrafficPace'
import {
  forgetParkedBut,
  isParkedDue,
  keepParkedOf,
  noteActive,
  noteParkedAsked,
  parkedAround,
  recordParked,
  resetParked,
} from '@/services/realTrafficParked'
import {
  currentSignIn,
  endSignIn,
  replaceLostSession,
  resetSignIn,
  tryAfterSession,
} from '@/services/realTrafficSignIn'
import { useGlobalSettingsStore } from '@/stores/globalSettingsStore'
import { useRealTrafficStore } from '@/stores/realTrafficStore'

/** One request and what it was made under */
interface Turn {
  airport: WantedAirport
  isParked: boolean
  signIn: number
}

/** The number of the last traffic turn of each wanted airport, by its code */
const lastTurns = new Map<string, number>()
let turnCount = 0
/**
 * When the last traffic request of each wanted airport started, by `performance.now()`, and how long after the one before
 * (ms; null without one), by the airport's code. Empty after every pause, so that none is taken for a round
 */
const turnStarts = new Map<string, { at: number; sinceLastMs: number | null }>()
/** When the armed timer is due, by `performance.now()`; null without one */
let armedFor: number | null = null
/** A turn this much later than it was armed for (ms) shows that the computer slept: a timer alone is never so late */
const SLEPT_MS = 5000
/** The airport whose parked aircraft the next turn asks for */
let parkedNext: string | null = null
/** The airport whose request for parked aircraft is in flight */
let parkedInFlight: string | null = null

const maxParked = () => useGlobalSettingsStore.getState().realtraffic.maxParkedAircraft ?? 0

/** The parked turn that is due, else the traffic of the airport asked longest ago; one never asked comes first */
function nextTurn(wanted: readonly WantedAirport[]): Turn {
  const signIn = currentSignIn()
  const parkedAirport = maxParked() > 0 ? wanted.find(({ icao }) => icao === parkedNext) : undefined
  parkedNext = null
  if (parkedAirport) return { airport: parkedAirport, isParked: true, signIn }
  const lastTurnOf = ({ icao }: WantedAirport) => lastTurns.get(icao) ?? 0
  const airport = wanted.reduce((oldest, other) => (lastTurnOf(other) < lastTurnOf(oldest) ? other : oldest))
  return { airport, isParked: false, signIn }
}

/** Whether requests can be made at all, leaving out the wait */
function canAsk(): boolean {
  const { isPolling, status, isLoading } = useRealTrafficStore.getState()
  return isPolling && status === 'connected' && !isLoading && isRealTrafficSource() && !heldBySession()
}

/** Takes the next turn now if it may start, else arms the timer for it; with nothing to ask for, there is no timer */
export function armNextTurn(): void {
  if (armedFor !== null && performance.now() - armedFor > SLEPT_MS) turnStarts.clear()
  disarm()
  const wanted = canAsk() ? wantedAirports() : []
  if (wanted.length === 0) return
  const wait = msUntilNextRequest()
  if (wait === 0) void takeTurn(nextTurn(wanted))
  else {
    armedFor = performance.now() + wait
    useRealTrafficStore.setState({ pollingTimeout: setTimeout(armNextTurn, wait) })
  }
}

/** Stops the timer of the next turn */
export function disarm(): void {
  armedFor = null
  const { pollingTimeout } = useRealTrafficStore.getState()
  if (pollingTimeout === null) return
  clearTimeout(pollingTimeout)
  useRealTrafficStore.setState({ pollingTimeout: null })
}

async function takeTurn(turn: Turn): Promise<void> {
  let isSessionLost = false
  try {
    useRealTrafficStore.setState({ isLoading: true })
    isSessionLost = takeAnswer(turn, await ask(turn))
  } catch (error) {
    console.error('[RealTraffic] Could not take an answer:', error)
  } finally {
    useRealTrafficStore.setState({ isLoading: false })
    if (isSessionLost) {
      turnStarts.clear()
      await replaceLostSession()
    } else armNextTurn()
  }
}

/** Notes that a traffic request for the airport starts now */
function noteTrafficTurn(icao: string): void {
  turnCount += 1
  lastTurns.set(icao, turnCount)
  const at = performance.now()
  const last = turnStarts.get(icao)
  turnStarts.set(icao, { at, sinceLastMs: last ? at - last.at : null })
}

/**
 * How long a round takes now (whole ms): the time from one traffic request for an airport to the next for the same one, of
 * several airports the longest; undefined before one has had two
 */
function roundMs(): number | undefined {
  const times = [...turnStarts.values()].flatMap(({ sinceLastMs }) => sinceLastMs ?? [])
  return times.length > 0 ? Math.round(Math.max(...times)) : undefined
}

/** Makes the turn's request; however it ends, the wait for the next one starts then */
async function ask({ airport, isParked }: Turn): Promise<TrafficResult> {
  const { radiusNm } = useGlobalSettingsStore.getState().realtraffic
  let result: TrafficResult
  try {
    parkedInFlight = isParked ? airport.icao : null
    if (isParked) {
      noteParkedAsked(airport.icao)
      result = await realTrafficService.fetchParkedTraffic(airport.lat, airport.lon, radiusNm)
    } else {
      noteTrafficTurn(airport.icao)
      result = await realTrafficService.fetchTraffic(airport.lat, airport.lon, radiusNm)
    }
  } catch (error) {
    result = { success: false, error: `Traffic fetch failed: ${String(error)}` }
  }
  parkedInFlight = null
  noteRequestEnded(result.trafficRateLimit)
  return result
}

/**
 * Whether an answer still counts: RealTraffic is the source, the sign-in is the one it was asked under, and no session
 * holds real-world traffic back
 */
function isCurrent({ signIn }: Turn): boolean {
  return signIn === currentSignIn() && isRealTrafficSource() && !heldBySession()
}

/** Whether a failed request says that there is no session any more */
function saysSessionLost(error: string | undefined): boolean {
  return !!error && (error.includes('Session expired') || error.includes('Not authenticated'))
}

/**
 * Takes an answer that still counts.
 *
 * @returns Whether the server no longer knows the session
 */
function takeAnswer(turn: Turn, result: TrafficResult): boolean {
  if (!isCurrent(turn)) return false
  if (!result.success) return takeFailure(turn, result.error)
  const aircraft = (result.aircraft ?? []).filter(isTrafficCallsign)
  if (turn.isParked) takeParked(turn.airport, aircraft)
  else takeTraffic(turn.airport, aircraft)
  return false
}

/** Shows why there is no traffic, or tells that the session is lost */
function takeFailure({ isParked }: Turn, error: string | undefined): boolean {
  if (saysSessionLost(error)) return true
  // The service has logged why the parked aircraft are missing; the traffic itself is not in trouble
  if (!isParked) useRealTrafficStore.setState({ error: error ?? 'Failed to fetch traffic data' })
  return false
}

const isWanted = (airport: WantedAirport) => wantedAirports().some(({ icao }) => icao === airport.icao)

function takeTraffic(airport: WantedAirport, active: TrafficAircraft[]): void {
  const now = Date.now()
  const max = maxParked()
  if (max > 0) noteActive(active)
  else resetParked()
  const aircraft = [...active, ...parkedAround(wantedAirports(), max)].filter(isAroundWanted)
  addToTimeline(aircraft, now, roundMs())
  useRealTrafficStore.setState({ lastUpdate: now, totalAircraftFromApi: aircraft.length, error: null })
  if (max > 0 && isWanted(airport) && isParkedDue(airport.icao)) parkedNext = airport.icao
}

function takeParked(airport: WantedAirport, parked: TrafficAircraft[]): void {
  if (!isWanted(airport)) return
  recordParked(airport, parked)
  addToTimeline(parkedAround([airport], maxParked()).filter(isAroundWanted), Date.now(), roundMs())
}

function wantedChanged(): void {
  const wanted = wantedAirports()
  keepParkedOf(wanted)
  const isGone = (code: string) => !wanted.some(({ icao }) => icao === code)
  for (const icao of lastTurns.keys()) {
    if (isGone(icao)) lastTurns.delete(icao)
  }
  for (const icao of turnStarts.keys()) {
    if (isGone(icao)) turnStarts.delete(icao)
  }
  if (parkedNext !== null && isGone(parkedNext)) parkedNext = null
  if (wanted.length === 0) useRealTrafficStore.setState({ totalAircraftFromApi: 0 })
  armNextTurn()
}

/** Ends the app's own tries to sign in, and gives back a session that one of them still wins */
function sourceLeft(): void {
  keepParkedOf([])
  if (!useRealTrafficStore.getState().isRetrying) return
  endSignIn()
  useRealTrafficStore.setState({ status: 'disconnected', error: null })
  realTrafficService.deauthenticate().catch((error: unknown) => {
    console.warn('[RealTraffic] Deauth after a change of source failed:', error)
  })
}

/**
 * Drops what was meant for the poller before it was off: the parked turn that was due, the parked aircraft known
 * from then, which can be gone, and the times of the turns. A request still in flight keeps the time it was asked for.
 */
export function forgetBeforeRestart(): void {
  parkedNext = null
  turnStarts.clear()
  forgetParkedBut(parkedInFlight)
}

/** Follows the stores the poller depends on; to be called before the poller or a sign-in is first used */
export function watchForPoller(): void {
  watchConditions({ wantedChanged, sourceLeft, sessionLeft: tryAfterSession })
}

/** Forgets everything the poller remembers, as at the start of the app */
export function resetRealTrafficPoller(): void {
  disarm()
  resetSignIn()
  resetConditions()
  resetPace()
  resetParked()
  lastTurns.clear()
  turnStarts.clear()
  parkedNext = null
  parkedInFlight = null
}
