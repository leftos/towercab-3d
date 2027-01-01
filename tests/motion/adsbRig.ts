/**
 * Stories of one callsign that an ADS-B aircraft and one of another source far from it both have: played live, and then from
 * a buffer replay, a saved file and a file cut at any time, each compared with live frame by frame.
 *
 * Time is in seconds, by the feeds' clocks, which are exact. This PC's clock, by which it receives, prunes and draws, and
 * which vNAS positions are timed by, can be wrong and be stepped (`PcClock`).
 */
import { afterEach, beforeEach, vi } from 'vitest'
import { PRUNE_INTERVAL, SOURCE_DISPLAY_DELAYS } from '@/constants/aircraft-timeline'
import type { AircraftDataSource, AircraftMetadata, AircraftObservation } from '@/types/aircraft-timeline'
import type { PilotData } from '@/types/vatsim'

// vnasStore loads first so the store import cycle resolves in the order the app resolves it.
await import('@/stores/vnasStore')
const { useAircraftTimelineStore } = await import('@/stores/aircraftTimelineStore')
const { useReplayStore } = await import('@/stores/replayStore')
const { useVatsimStore } = await import('@/stores/vatsimStore')
const { drawnTrackOf } = await import('@/stores/drawnTrackLog')
const { noteDrawnCallsigns } = await import('@/stores/timeline/loneReport')
const { leavesOut } = await import('@/stores/timeline/recordedTimelines')
const { recordingFrom } = await import('@/stores/timeline/savedTracks')

export const T0 = Date.UTC(2026, 0, 1, 12, 0, 0)
export const NAME = 'BOTH1'
const LAT = 37.72
const ADSB_LON = -122.22
/** The other aircraft is some 90 km away */
const OTHER_LON = -121.22
const M_PER_DEG_LON = 111320 * Math.cos((LAT * Math.PI) / 180)
const MPS_PER_KT = 0.514444
const PRUNE_EVERY_S = PRUNE_INTERVAL / 1000
/** The oldest a position is when its feed answers (s) */
const MAX_AGE_S = 8

/** The longest an ADS-B answer takes (s) */
const MAX_DELAY_S = 2

/** Time between two of VATSIM's lists (s) */
const LIST_EVERY_S = 15

/** Which aircraft a frame draws, if any */
export type Drawn = 'adsb' | 'other' | null

interface ReportEvent {
  /** When it is received */
  t: number
  kind: 'report'
  source: AircraftDataSource
  /** How old the position was when the feed answered */
  ageS: number
  /** How long the answer took */
  delayS?: number
  kts: number
  eastM: number
}

export type StoryEvent =
  | ReportEvent
  | { t: number; kind: 'list'; isListed: boolean; ageS: number }
  | { t: number; kind: 'drop'; source: AircraftDataSource }
  | { t: number; kind: 'remove' }

/** How far this PC's clock is ahead of the feeds' (s), and by how much more from a moment on */
export interface PcClock {
  errorS: number
  stepS: number
  stepAtS: number
}

export const EXACT: PcClock = { errorS: 0, stepS: 0, stepAtS: 0 }

export interface Story {
  events: StoryEvent[]
  endS: number
  clock: PcClock
  /** Seconds the window is hidden in, in which live draws no frame */
  hidden?: [fromS: number, toS: number]
}

export interface Place {
  latitude: number
  longitude: number
  altitude: number
}

/** What a frame draws of the callsign */
export interface Shown {
  drawn: Drawn
  place: Place | null
  /** The moment it shows the aircraft at, by the clock of its samples (ms) */
  displayTime: number | null
}

/** What live drew in the frame of each second */
export interface LiveFrame extends Shown {
  /** When it was drawn, by this PC's clock (s) */
  pcS: number
  /** Whether the window was hidden then, so that nothing was drawn */
  isHidden: boolean
  /**
   * For how long live has drawn the aircraft from reports that go on (s). Through a silence live is led on past the last one,
   * and a recording, which has the next one too, on the way to that
   */
  heardS: number
  /** How long ago the window was last hidden (s) */
  sinceHiddenS: number
}

export const METADATA: AircraftMetadata = {
  cid: 1,
  aircraftType: 'B738',
  transponder: '1200',
  departure: null,
  arrival: null,
}

const atMs = (seconds: number) => T0 + Math.round(seconds * 1000)

let clock = EXACT

/** This PC's clock at a second (s) */
const pcSecond = (t: number) => t + clock.errorS + (t >= clock.stepAtS ? clock.stepS : 0)

export function observationOf(event: ReportEvent): AircraftObservation {
  const { t, source, ageS, delayS = 0, kts, eastM } = event
  const answeredAt = atMs(t - delayS)
  const receivedAt = atMs(pcSecond(t))
  return {
    latitude: LAT,
    longitude: (source === 'adsb' ? ADSB_LON : OTHER_LON) + eastM / M_PER_DEG_LON,
    altitude: 0,
    heading: 90,
    groundspeed: kts,
    groundTrack: source === 'vatsim' ? null : 90,
    headingIsTrue: true,
    onGround: source === 'adsb' ? true : null,
    ...(source === 'vnas' ? { heightAboveGround: 0 } : {}),
    pitch: null,
    roll: null,
    verticalRate: null,
    observedAt: (source === 'vnas' ? receivedAt : answeredAt) - Math.round(ageS * 1000),
    receivedAt,
    ...(source === 'adsb' ? { answeredAt } : {}),
    source,
    displayDelay: SOURCE_DISPLAY_DELAYS[source],
  }
}

/** The callsign's entry in the VATSIM pilot list */
const PILOT = {
  cid: 1,
  name: 'Test Pilot',
  callsign: NAME,
  server: 'USA-WEST',
  pilot_rating: 0,
  latitude: LAT,
  longitude: OTHER_LON,
  altitude: 0,
  groundspeed: 15,
  transponder: '1200',
  heading: 90,
  qnh_i_hg: 29.92,
  qnh_mb: 1013,
  flight_plan: null,
  logon_time: '2026-01-01T00:00:00Z',
  last_updated: '2026-01-01T00:00:00Z',
} as PilotData

/** Whether the other aircraft has a sample from a moment on: an older report only says that it is still listed */
function hasNewerOther(observedAt: number): boolean {
  const observations = useAircraftTimelineStore.getState().timelines.get(NAME)?.observations ?? []
  return observations.some((sample) => sample.source !== 'adsb' && sample.observedAt >= observedAt)
}

export function apply(event: StoryEvent): void {
  const store = useAircraftTimelineStore.getState()
  const now = atMs(pcSecond(event.t))
  vi.setSystemTime(now)
  if (event.kind === 'report') {
    store.addObservationBatch([{ callsign: NAME, observation: observationOf(event), metadata: METADATA }])
  } else if (event.kind === 'list') {
    const lastVatsimTimestamp = atMs(event.t - event.ageS)
    const allPilots = event.isListed ? [PILOT] : []
    useVatsimStore.setState({ allPilots, lastVatsimTimestamp, isPolling: true, lastUpdate: new Date(now) })
    if (event.isListed && (event.ageS <= MAX_AGE_S || hasNewerOther(lastVatsimTimestamp)))
      apply({ t: event.t, kind: 'report', source: 'vatsim', ageS: event.ageS, kts: 15, eastM: 0 })
  } else if (event.kind === 'drop') {
    store.dropSourceObservations(event.source, [NAME])
  } else {
    store.removeAircraft(NAME)
  }
}

const NOTHING: Shown = { drawn: null, place: null, displayTime: null }

/** The frame the window draws at a second of this PC's clock, and takes note of */
function frameAt(pcS: number): Shown {
  const { getInterpolatedStates, timelines } = useAircraftTimelineStore.getState()
  const result = getInterpolatedStates(atMs(pcS), null).get(NAME)
  const isDrawn = result !== undefined && !leavesOut(timelines, result, atMs(pcS))
  noteDrawnCallsigns(new Set(isDrawn ? [NAME] : []))
  if (!isDrawn) return NOTHING
  const isAdsb = Math.abs(result.longitude - ADSB_LON) < Math.abs(result.longitude - OTHER_LON)
  const { latitude, longitude, altitude, displayTime } = result
  return { drawn: isAdsb ? 'adsb' : 'other', place: { latitude, longitude, altitude }, displayTime }
}

/**
 * Which aircraft live drew in each frame, by this PC's clock (ms), or that it left the callsign out: the later pass over a time
 * a clock set back had twice
 */
let livePicks: { at: number; source: Drawn | 'undrawn' }[] = []

/** The longest way past the last report that one is not late by: an answer's positions are old, and come some seconds apart */
const MAX_LEAD_MS = 10_000

/** Whether the reports of the aircraft live draws go on, at a second of this PC's clock. */
function isHeard(pcS: number, drawn: Drawn): boolean {
  const { getInterpolatedState, timelines } = useAircraftTimelineStore.getState()
  const displayTime = getInterpolatedState(NAME, atMs(pcS))?.displayTime
  const newest = timelines.get(NAME)?.observations.findLast(({ source }) => (source === 'adsb') === (drawn === 'adsb'))
  return displayTime !== undefined && newest !== undefined && displayTime < newest.observedAt + MAX_LEAD_MS
}

/** A live frame at a second of this PC's clock, noted in `livePicks` */
function liveFrameAt(pcS: number): Shown {
  const at = atMs(pcS)
  vi.setSystemTime(at)
  const shown = frameAt(pcS)
  const isThere = useAircraftTimelineStore.getState().timelines.has(NAME)
  while ((livePicks.at(-1)?.at ?? Number.NEGATIVE_INFINITY) >= at) livePicks.pop()
  livePicks.push({ at, source: shown.drawn ?? (isThere ? 'undrawn' : null) })
  return shown
}

/** Where what live wrote down of the aircraft it drew is out of order, or not what its frames drew. */
export function trackFaults(): string[] {
  const track = drawnTrackOf(NAME)
  const faults: string[] = []
  for (const [i, { at, source }] of track.entries()) {
    const before = track[i - 1]
    if (before && (at <= before.at || (source !== null && source === before.source)))
      faults.push(`track: point ${i} at ${at - T0}`)
  }
  for (const { at, source } of livePicks) {
    const point = track.findLast((one) => one.at <= at)
    // Before the first point live has had no ADS-B sample
    if (point ? point.source !== source : source === 'adsb')
      faults.push(`track: ${point?.source} for ${source} at ${(at - T0) / 1000} s`)
  }
  return faults
}

/**
 * Plays a story live, with a frame at each event and one to compare each second, pruned as the app does. While the window is
 * hidden it only receives and prunes.
 */
export function playLive({ events, endS, clock: storyClock, hidden }: Story): LiveFrame[] {
  clock = storyClock
  const waiting = [...events].sort((a, b) => a.t - b.t)
  const frames: LiveFrame[] = []
  let hiddenS = Number.NEGATIVE_INFINITY
  const isHiddenAt = (t: number) => hidden !== undefined && t >= hidden[0] && t <= hidden[1]
  livePicks = []
  let heard: { drawn: Drawn; sinceS: number } = { drawn: null, sinceS: 0 }
  for (let t = 0; t <= endS; t++) {
    for (let next = waiting[0]; next && next.t <= t; next = waiting[0]) {
      waiting.shift()
      apply(next)
      if (!isHiddenAt(next.t)) liveFrameAt(pcSecond(next.t))
    }
    const pcS = pcSecond(t)
    vi.setSystemTime(atMs(pcS))
    if (t % PRUNE_EVERY_S === 0) useAircraftTimelineStore.getState().pruneStaleAircraft()
    const isHidden = isHiddenAt(t)
    if (isHidden) hiddenS = t
    const shown = isHidden ? NOTHING : liveFrameAt(pcS)
    const goesOn = shown.drawn !== null && shown.drawn === heard.drawn && isHeard(pcS, shown.drawn)
    if (!goesOn) heard = { drawn: shown.drawn, sinceS: t }
    frames.push({ ...shown, pcS, isHidden, heardS: t - heard.sinceS, sinceHiddenS: t - hiddenS })
  }
  return frames
}

/**
 * The live frames in order of this PC's clock: of a time that a clock set back had twice, those of the later pass, which can
 * start with the frame of an event.
 */
export function inOrder(live: LiveFrame[]): LiveFrame[] {
  const frames: LiveFrame[] = []
  for (const frame of live) {
    while ((frames.at(-1)?.pcS ?? Number.NEGATIVE_INFINITY) >= frame.pcS) frames.pop()
    frames.push(frame)
  }
  const isLast = ({ pcS, isHidden }: LiveFrame) => isHidden || livePicks.some(({ at }) => at === atMs(pcS))
  return frames.filter(isLast)
}

/** What a recording draws at some seconds of the clock it was made by, on a PC whose own clock is ahead of that. */
export function playAt(seconds: number[], aheadMs = 0): Shown[] {
  return seconds.map((pcS) => {
    vi.setSystemTime(atMs(pcS) + aheadMs)
    return frameAt(pcS)
  })
}

/** As if the frames before a recording had not drawn the callsign, so that each recording starts alike */
const drawNothing = () => noteDrawnCallsigns(new Set())

export function openReplay(): void {
  drawNothing()
  useReplayStore.setState({ playbackMode: 'replay' })
  useAircraftTimelineStore.getState().clearInterpolationState()
}

/** The text of a file saved with its start at a second of this PC's clock */
export function savedText(startS: number): string {
  const { getRecordedTimelines } = useAircraftTimelineStore.getState()
  const saved = [...getRecordedTimelines().values()].map(({ drawnWhole: _, ...timeline }) => ({
    ...timeline,
    ...recordingFrom(timeline, atMs(startS)),
  }))
  return JSON.stringify(saved)
}

export function openFile(text: string): void {
  drawNothing()
  useReplayStore.setState({ playbackMode: 'imported' })
  useAircraftTimelineStore.getState().loadImportedTimelines(JSON.parse(text))
}

/** How far apart two places are (m) */
function metersBetween(a: Place, b: Place): number {
  const eastM = (a.longitude - b.longitude) * M_PER_DEG_LON
  const northM = (a.latitude - b.latitude) * 111320
  return Math.hypot(eastM, northM, a.altitude - b.altitude)
}

/** Two recordings of one story draw an aircraft at one place and moment but for the rounding of their numbers */
const SAME = { withinM: 0.001, withinMs: 0.01 }

/** What is wrong with a frame that should be another, or null when it is the same within a distance and a display time. */
function wrongOf(shown: Shown, wanted: Shown, { withinM, withinMs }: { withinM: number; withinMs: number }): string | null {
  if (shown.drawn !== wanted.drawn) return `${shown.drawn} for ${wanted.drawn}`
  const isOffMs = Math.abs((shown.displayTime ?? 0) - (wanted.displayTime ?? 0)) > withinMs
  if (isOffMs) return `${shown.drawn} at another moment`
  if (!shown.place || !wanted.place || metersBetween(shown.place, wanted.place) <= withinM) return null
  return `${shown.drawn} at another place`
}

/** The frames that are wrong, as spans of seconds. */
function spansOf(wrongs: { pcS: number; text: string | null }[]): string[] {
  const spans: { from: number; to: number; text: string; lastIndex: number }[] = []
  for (const [i, { pcS, text }] of wrongs.entries()) {
    if (text === null) continue
    const last = spans.at(-1)
    if (last && last.lastIndex === i - 1 && last.text === text) Object.assign(last, { to: pcS, lastIndex: i })
    else spans.push({ from: pcS, to: pcS, text, lastIndex: i })
  }
  return spans.map(({ from, to, text }) => `${from} to ${to} s: ${text}`)
}

/**
 * How far a recording may have an aircraft whose reports go on from where live drew it (m): live eases it to each new report
 * from frame to frame, and here it has one a second. Over `SETTLED_S`, what a takeover or a silence leaves is closed.
 */
const NEAR_LIVE_M = 400
const SETTLED_S = 15

/**
 * How far the moment a recording shows may be from live's in the same frames (ms): a frame of this rig, and 20 ms, the most the
 * lag written down is off by. Live eases nothing more there: it was 20 ms at most over 480 random stories.
 */
const NEAR_LIVE_MS = 1000 + 20

/**
 * How long after a hidden window a recording can be on its way to live's moment (s): it goes there by half a second a second,
 * as no place is jumped over, and live lags by up to 30 s
 */
const REJOINED_S = 60

/** What live drew and what each recording of it has to be compared with */
interface Compared {
  frames: LiveFrame[]
  /** When what live wrote down starts (ms): before it a recording plays by its samples */
  trackedAt: number
  /**
   * Whether the other aircraft has reports of two sources: here those are of two places, and which are drawn together is
   * no matter of ADS-B
   */
  isOtherMixed: boolean
  /**
   * Whether the vNAS host's clock is stepped: a recording then has the other aircraft's moments from before that on the new
   * clock, where live drew them on the old one
   */
  isHostStepped: boolean
}

/** Where a recording does not draw the aircraft live drew. Before what live wrote down and in a hidden window nothing tells. */
function unlikeLive(shown: Shown[], { frames, trackedAt, isOtherMixed, isHostStepped }: Compared): string[] {
  return spansOf(
    frames.map((frame, i) => {
      const isTold = !frame.isHidden && atMs(frame.pcS) >= trackedAt
      const isPlaceTold = frame.heardS >= SETTLED_S && !(isOtherMixed && frame.drawn === 'other')
      const withinM = isPlaceTold ? NEAR_LIVE_M : Number.POSITIVE_INFINITY
      const isMomentTold = isPlaceTold && frame.sinceHiddenS >= REJOINED_S && !(isHostStepped && frame.drawn === 'other')
      const withinMs = isMomentTold ? NEAR_LIVE_MS : Number.POSITIVE_INFINITY
      return { pcS: frame.pcS, text: isTold ? wrongOf(shown[i], frame, { withinM, withinMs }) : null }
    }),
  )
}

/** Every way a story's recordings draw another aircraft than live did, or each other another place. */
export function faultsOf(story: Story, cuts: number[]): string[] {
  reset()
  const live = playLive(story)
  const faults = trackFaults()
  const frames = inOrder(live)
  const isOfVnas = (event: StoryEvent): event is ReportEvent => event.kind === 'report' && event.source === 'vnas'
  const isOfVatsim = (event: StoryEvent) =>
    event.kind === 'list' || (event.kind === 'report' && event.source === 'vatsim')
  const isOtherMixed = story.events.some(isOfVnas) && story.events.some(isOfVatsim)
  const compared = {
    isOtherMixed,
    isHostStepped: new Set(story.events.filter(isOfVnas).map(({ ageS }) => ageS)).size > 1,
    frames,
    trackedAt: drawnTrackOf(NAME)[0]?.at ?? Number.POSITIVE_INFINITY,
  }
  const starts = [{ name: 'file', fromS: Number.NEGATIVE_INFINITY, text: savedText(-10_000) }]
  for (const t of cuts) starts.push({ name: `file from ${t} s`, fromS: live[t].pcS, text: savedText(live[t].pcS) })
  openReplay()
  const replay = playAt(frames.map(({ pcS }) => pcS))
  faults.push(...unlikeLive(replay, compared).map((text) => `replay: ${text}`))
  for (const { name, fromS, text } of starts) {
    openFile(text)
    const first = frames.findIndex(({ pcS }) => pcS >= fromS)
    const own = { ...compared, frames: frames.slice(first) }
    const shown = playAt(own.frames.map(({ pcS }) => pcS))
    const unlikeReplay = shown.map((one, i) => ({
      pcS: own.frames[i].pcS,
      text: wrongOf(one, replay[first + i], SAME),
    }))
    faults.push(...unlikeLive(shown, own).map((one) => `${name}: ${one}`))
    faults.push(...spansOf(unlikeReplay).map((one) => `${name}, by the replay: ${one}`))
  }
  return faults
}

/** Gives each test of a file an empty store in live playback, and a clock of its own. */
export function useStories(): void {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    reset()
  })
  afterEach(() => {
    useReplayStore.setState({ playbackMode: 'live' })
    vi.useRealTimers()
  })
}

export function reset(): void {
  clock = EXACT
  vi.setSystemTime(T0)
  useReplayStore.setState({ playbackMode: 'live' })
  useVatsimStore.setState({ allPilots: [], isPolling: false, lastUpdate: null })
  useAircraftTimelineStore.getState().clear()
  drawNothing()
}

export type Random = () => number

/** Mulberry32: the same numbers for the same seed */
export function randomOf(seed: number): Random {
  let state = seed
  return () => {
    state = (state + 0x6d2b79f5) | 0
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state)
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296
  }
}

export const between = (random: Random, from: number, to: number) => from + random() * (to - from)
const oneOf = <T>(random: Random, choices: T[]): T => choices[Math.floor(random() * choices.length)]
const toMs = (seconds: number) => Math.round(seconds * 1000) / 1000

/** Silences (s) on both sides of each limit there is */
const SILENCES: [number, number][] = [
  [6, 29],
  [31, 59],
  [60, 290],
  [295, 360],
]

/** The reports of a source: it moves and stands in turn, with a silence after some of these. */
function reportsOf(random: Random, source: 'adsb' | 'vnas', endS: number): StoryEvent[] {
  const reports: StoryEvent[] = []
  let eastM = 0
  let newestAt = Number.NEGATIVE_INFINITY
  let t = between(random, 0, 60)
  while (t < endS) {
    const kts = oneOf(random, [0, 15])
    const everyS = source === 'vnas' ? 1 : kts === 0 ? 5 : 2
    const until = t + between(random, 4, 50)
    for (; t < Math.min(until, endS); t += everyS) {
      const ageS = source === 'vnas' ? 0.08 : between(random, 0, MAX_AGE_S)
      // A source gives a position again only when it has a newer one
      if (t - ageS < newestAt + 0.3) continue
      eastM += Number.isFinite(newestAt) ? kts * MPS_PER_KT * (t - ageS - newestAt) : 0
      newestAt = t - ageS
      reports.push({ t: toMs(t), kind: 'report', source, ageS: toMs(ageS), kts, eastM: Math.round(eastM) })
    }
    if (random() < 0.7) t += between(random, ...oneOf(random, SILENCES))
  }
  return reports
}

/** The oldest a list gets (s): under the age at which live forgets a sample as soon as it has it */
const STUCK_LIST_S = 240

/**
 * VATSIM's list every 15 s, with the callsign or not in turn. In some stories its reports stay those of one moment from
 * some time on, up to STUCK_LIST_S, so that they only list an aircraft that has a newer sample.
 */
function listsOf(random: Random, endS: number): StoryEvent[] {
  const lists: StoryEvent[] = []
  const stuckAt = random() < 0.6 ? between(random, -60, endS / 2) : Number.POSITIVE_INFINITY
  let isListed = random() < 0.7
  for (let t = between(random, 0, LIST_EVERY_S); t < endS; t += LIST_EVERY_S) {
    if (random() < 0.08) isListed = !isListed
    const newAt = t - between(random, 0, MAX_AGE_S)
    const observedAt = t - stuckAt < STUCK_LIST_S ? Math.min(newAt, stuckAt) : newAt
    lists.push({ t: toMs(t), kind: 'list', isListed, ageS: toMs(t - observedAt) })
  }
  return lists
}

const isAdsbReport = (event: StoryEvent): event is ReportEvent => event.kind === 'report' && event.source === 'adsb'

const delayed = (event: ReportEvent, delayS: number): ReportEvent => ({
  ...event,
  t: toMs(event.t + delayS),
  delayS: toMs(delayS),
})

/** A clock up to 10 s wrong, in a quarter of the stories stepped by up to 20 s */
function clockOf(random: Random, endS: number): PcClock {
  const errorS = toMs(between(random, -10, 10))
  if (random() >= 0.25) return { ...EXACT, errorS }
  return { errorS, stepS: toMs(between(random, -20, 20)), stepAtS: toMs(between(random, 5, endS)) }
}

export function storyOf(seed: number): Story {
  const random = randomOf(seed)
  const endS = 480
  const others = oneOf<AircraftDataSource[]>(random, [['vnas'], ['vnas', 'vatsim'], ['vnas', 'vatsim'], ['vatsim']])
  const events = reportsOf(random, 'adsb', endS)
  if (others.includes('vnas')) events.push(...reportsOf(random, 'vnas', endS))
  if (others.includes('vatsim')) events.push(...listsOf(random, endS))
  for (let drops = Math.floor(random() * 3); drops > 0; drops--) {
    const source = oneOf<AircraftDataSource>(random, ['adsb', ...others])
    events.push({ t: toMs(between(random, 5, endS)), kind: 'drop', source })
  }
  if (random() < 0.25) events.push({ t: toMs(between(random, 5, endS)), kind: 'remove' })
  const timed = events.map((event) =>
    isAdsbReport(event) ? delayed(event, between(random, 0.05, MAX_DELAY_S)) : event,
  )
  return { events: timed.sort((a, b) => a.t - b.t), endS, clock: clockOf(random, endS) }
}

/** A story as text: each run of a source's reports as one line. */
export function printed({ events, clock: { errorS, stepS, stepAtS } }: Omit<Story, 'endS'>): string {
  const lines: { text: string; key: string; to: number; count: number }[] = []
  const step = stepS === 0 ? '' : `, stepped by ${stepS} at ${stepAtS}`
  for (const event of events) {
    const isReport = event.kind === 'report'
    const key = isReport
      ? `${event.source} ${event.kts} kt`
      : event.kind === 'list'
        ? `list ${event.isListed ? 'names it' : 'without it'}`
        : event.kind === 'drop'
          ? `drop ${event.source}`
          : 'remove'
    const last = lines.findLast((line) => line.key.split(' ')[0] === key.split(' ')[0])
    const age = isReport || event.kind === 'list' ? ` (age ${event.ageS})` : ''
    if (last && last.key === key && event.t - last.to < 20 && event.kind !== 'drop') {
      last.to = event.t
      last.count++
      last.text = `${last.text.split(' .. ')[0]} .. ${event.t}${age} x${last.count}`
    } else lines.push({ text: `${key} at ${event.t}${age}`, key, to: event.t, count: 1 })
  }
  return [`clock ahead by ${errorS}${step}`, ...lines.map(({ text }) => text)].join('\n')
}

/** Reports of a source from one second to another, moving east when it has a speed */
export function reports(
  source: 'adsb' | 'vnas',
  [fromS, toS, everyS]: [number, number, number],
  kts = 0,
  ageS = source === 'adsb' ? 1 : 0,
): StoryEvent[] {
  return Array.from({ length: Math.floor((toS - fromS) / everyS) + 1 }, (_, i) => ({
    t: fromS + i * everyS + ageS,
    kind: 'report' as const,
    source,
    ageS,
    kts,
    eastM: Math.round(i * everyS * kts * MPS_PER_KT),
  }))
}

/** VATSIM's list naming the callsign every 15 s, with reports of the moment `observedS`, or 2 s old without one */
export const lists = (fromS: number, toS: number, observedS?: number): StoryEvent[] =>
  Array.from({ length: Math.floor((toS - fromS) / LIST_EVERY_S) + 1 }, (_, i) => {
    const t = fromS + i * LIST_EVERY_S
    return { t, kind: 'list' as const, isListed: true, ageS: observedS === undefined ? 2 : t - observedS }
  })

export const drop = (t: number, source: AircraftDataSource): StoryEvent => ({ t, kind: 'drop', source })

export interface Row {
  name: string
  events: StoryEvent[]
  /** What live draws at some seconds */
  live: [t: number, drawn: Drawn][]
  endS: number
  cuts: number[]
  /** This PC's clock: exact when omitted */
  clock?: PcClock
}

/** Plays a row live and compares what it has live draw. */
export function liveOf({ events, endS, live, clock: rowClock = EXACT }: Omit<Row, 'name' | 'cuts'>): [number, Drawn][] {
  const frames = playLive({ events, endS, clock: rowClock })
  return live.map(([t]) => [t, frames[t].drawn])
}

/** One report at a second */
export const at = (source: 'adsb' | 'vnas', t: number, ageS = source === 'adsb' ? 1 : 0, kts = 0): StoryEvent[] =>
  reports(source, [t - ageS, t - ageS, 1], kts, ageS)

/** The stopped adsb aircraft whose last report is of 0 s, kept until 300 s */
export const STOPPED = reports('adsb', [-1, 0, 1])

/** Events with ADS-B's answers taking 0.15 s, the last one `lastS` */
export function answeredLate(events: StoryEvent[], lastS = 0.15): StoryEvent[] {
  const last = events.findLast(isAdsbReport)
  return events.map((event) => (isAdsbReport(event) ? delayed(event, event === last ? lastS : 0.15) : event))
}
