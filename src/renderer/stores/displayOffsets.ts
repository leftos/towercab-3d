/**
 * How far display time lies behind a frame's now in an instant replay: what live wrote down as it drew
 * (`displayLagLog.ts`), and over the stretches it did not draw, a simple model of the lag each source has.
 *
 * The module imports no store.
 */
import {
  DISPLAY_TIME_MIN_RATE,
  DYNAMIC_DELAY_INTERVAL_WINDOW,
  DYNAMIC_DELAY_MIN_OBSERVATIONS,
  FIXED_DELAY_SOURCES,
  VNAS_STOP_WINDOW_MS,
} from '@/constants/aircraft-timeline'
import { answerOffsetMs } from '@/stores/timeline/sourceClock'
import type { AircraftObservation, LagPoint } from '@/types/aircraft-timeline'
import { type LoggedPoint, lagBetween, MAX_FRAME_GAP_MS } from './displayLagLog'
import { oldestOnTimeSample, onTimeGoingBack } from './observationSearch'
import { playedStretches, type Stretch } from './recordedObservations'

/** How far apart the points over a stretch live did not draw lie (ms) */
const MODEL_STEP_MS = 1000

/**
 * The most a lag changes in a ms where live did not draw: display time goes on at DISPLAY_TIME_MIN_RATE at least, and
 * no place is jumped over
 */
const MAX_CHANGE = 1 - DISPLAY_TIME_MIN_RATE

/** The most a lag live drew with falls in a ms of a replay: as fast as live lets a stopped aircraft's fall */
const DRAWN_LAG_MAX_FALL = 1

/**
 * The target of live's display delay after the last of the samples (ms), with `currentTarget` its target so far (null
 * for an aircraft without one yet), which stays where the samples carry no cadence.
 */
export type MeasureDelay = (samples: AircraftObservation[], currentTarget: number | null) => number

/** The lag an aircraft has with one source's run of samples. */
interface RunLag {
  /** When the run's first sample was received (ms) */
  from: number
  lagMs: number
}

/** The list in runs: vNAS samples, and stretches of other sources' reports between them. */
function runsOf(observations: AircraftObservation[]): AircraftObservation[][] {
  const runs: AircraftObservation[][] = []
  for (const obs of observations) {
    const run = runs.at(-1)
    if (run && (run[0].source === 'vnas') === (obs.source === 'vnas')) run.push(obs)
    else runs.push([obs])
  }
  return runs
}

/**
 * The last samples of a run up to the one at `end`, as many as its target delay reads: the on-time ones its intervals
 * are measured between, and those of the stop test, which looks back two stop windows.
 */
function samplesForDelay(run: AircraftObservation[], end: number): AircraftObservation[] {
  let onTime = 0
  let start = end
  const isOnTime = onTimeGoingBack()
  for (let i = end; i >= 0; i--) {
    start = i
    if (isOnTime(run[i])) onTime++
    const spanMs = run[end].observedAt - run[i].observedAt
    if (onTime > DYNAMIC_DELAY_INTERVAL_WINDOW && spanMs > 2 * VNAS_STOP_WINDOW_MS) break
  }
  return run.slice(start, end + 1)
}

/** The display delay live settles at in a run (ms): the median of its targets. */
function settledDelay(run: AircraftObservation[], before: number | null, measure: MeasureDelay): number {
  const targets: number[] = []
  let target = before
  for (let end = Math.min(run.length, DYNAMIC_DELAY_MIN_OBSERVATIONS) - 1; end < run.length; end++) {
    target = measure(samplesForDelay(run, end), target)
    targets.push(target)
  }
  return targets.sort((a, b) => a - b)[Math.floor(targets.length / 2)]
}

/**
 * How long before now lies the time a run's display delay counts from (ms): the time from observation to receipt of its
 * oldest on-time sample. A run that ends with a sample of a source drawn on its own clock (`sourceClock.ts`) takes the
 * least lag of that source's answers instead, as the clock does.
 */
function receiptLagMs(run: AircraftObservation[]): number {
  if (!FIXED_DELAY_SOURCES.has(run[run.length - 1].source)) {
    const anchor = oldestOnTimeSample(run)
    return anchor.receivedAt - anchor.observedAt
  }
  const samples = run.filter(({ source }) => FIXED_DELAY_SOURCES.has(source))
  return samples.reduce((least, sample) => Math.min(least, -answerOffsetMs(sample)), Number.POSITIVE_INFINITY)
}

/** The lag of each run: that of its receipt (`receiptLagMs`), and its settled delay. */
function runLagsOf(observations: AircraftObservation[], measure: MeasureDelay): RunLag[] {
  const lags: RunLag[] = []
  let delayMs: number | null = null
  for (const run of runsOf(observations)) {
    delayMs = settledDelay(run, delayMs, measure)
    const received = run.reduce((least, { receivedAt }) => Math.min(least, receivedAt), Number.POSITIVE_INFINITY)
    const from = Math.max(received, lags.at(-1)?.from ?? Number.NEGATIVE_INFINITY)
    lags.push({ from, lagMs: receiptLagMs(run) + delayMs })
  }
  return lags
}

/** The run an aircraft is drawn from at a time. */
function runAt(runs: RunLag[], at: number): RunLag {
  return runs.findLast(({ from }) => from <= at) ?? runs[0]
}

/** A lag kept as near to a later one as the time up to it asks for. */
function towards(lagMs: number, later: LagPoint, at: number): number {
  const reachMs = MAX_CHANGE * (later.at - at)
  return Math.max(later.lagMs - reachMs, Math.min(later.lagMs + reachMs, lagMs))
}

/**
 * Adds the points of a stretch live did not draw. From the lag before it, the lag moves to that of the run each sample
 * received is of, and on to the one after the stretch, by MAX_CHANGE at most.
 *
 * Args:
 *   track: The points so far, at least one. The last one is the last live drew before the stretch, or the start of the
 *     presence.
 *   after: The first point live drew after it, or null when it drew none.
 *   runs: The lags of the runs.
 *   last: When the last sample was received (ms), where the stretch ends without `after`.
 */
function addUndrawn(track: LagPoint[], after: LagPoint | null, runs: RunLag[], last: number): void {
  let { at, lagMs } = track[track.length - 1]
  let run = runAt(runs, at)
  while (after ? at + MODEL_STEP_MS < after.at : at < last || lagMs !== run.lagMs) {
    const nextFrom = runs.find(({ from }) => from > at)?.from ?? Number.POSITIVE_INFINITY
    const stepMs = Math.min(MODEL_STEP_MS, nextFrom - at)
    at += stepMs
    const wanted = Math.max(run.lagMs, lagMs - MAX_CHANGE * stepMs)
    lagMs = Math.min(after ? towards(wanted, after, at) : wanted, lagMs + MAX_CHANGE * stepMs)
    track.push({ at, lagMs })
    run = runAt(runs, at)
  }
}

/**
 * Adds the points of a stretch live drew. Where its first lag is higher than display time could come to since the point
 * before, the lag rises to live's by MAX_CHANGE; where live's falls at once, it comes down to it
 * (`addFalling`), but for an aircraft with a drawn track.
 */
function addDrawn(track: LagPoint[], drawn: LagPoint[], isTracked: boolean): void {
  const before = track.at(-1)
  let from = 0
  if (before) {
    const risenAt = (at: number) => before.lagMs + MAX_CHANGE * (at - before.at)
    while (from < drawn.length && drawn[from].lagMs > risenAt(drawn[from].at)) {
      const { at } = drawn[from]
      track.push({ at, lagMs: risenAt(at) })
      from++
    }
    if (from > 0 && from < drawn.length) track.push(meetingPoint(drawn[from - 1], drawn[from], risenAt))
  }
  const rest = drawn.slice(from)
  if (isTracked) track.push(...rest)
  else addFalling(track, rest)
}

/**
 * Adds points live drew, by DRAWN_LAG_MAX_FALL at most where the lag falls, until it is down at live's: live eased the place
 * through such a fall. A step between two points at one time is one of the clock the display times are on, and stays.
 */
function addFalling(track: LagPoint[], drawn: LagPoint[]): void {
  let live = track.at(-1) ?? drawn[0]
  let last = live
  for (const point of drawn) {
    const { at: fromAt, lagMs: fromLagMs } = last
    const fallenAt = (at: number) => fromLagMs - DRAWN_LAG_MAX_FALL * (at - fromAt)
    const aboveMs = fromLagMs - live.lagMs
    if (point.at === fromAt) last = { at: point.at, lagMs: point.lagMs + aboveMs }
    else if (point.lagMs < fallenAt(point.at)) last = { at: point.at, lagMs: fallenAt(point.at) }
    else {
      if (aboveMs > 0) track.push(meetingPoint(live, point, fallenAt))
      last = point
    }
    track.push(last)
    live = point
  }
}

/** Where the line between two points, one on either side of a limit that changes evenly, meets it. */
function meetingPoint(from: LagPoint, to: LagPoint, limitAt: (at: number) => number): LagPoint {
  const overFrom = from.lagMs - limitAt(from.at)
  const overTo = to.lagMs - limitAt(to.at)
  const at = from.at + ((to.at - from.at) * overFrom) / (overFrom - overTo)
  return { at, lagMs: limitAt(at) }
}

/** The points written down in the stretches live drew without a gap. */
function drawnStretches(logged: LoggedPoint[]): LagPoint[][] {
  const stretches: LagPoint[][] = []
  for (const { at, lagMs, isAfterGap } of logged) {
    if (isAfterGap || stretches.length === 0) stretches.push([])
    stretches[stretches.length - 1].push({ at, lagMs })
  }
  return stretches
}

/** What the lag of an aircraft is worked out by, besides its samples and what live wrote down. */
interface TrackRules {
  measure: MeasureDelay
  isTracked: boolean
}

/** The points of one stretch the aircraft was there in, of which live wrote down those given. */
function stretchTrack(
  { samples, startAt }: Stretch,
  logged: LoggedPoint[],
  { measure, isTracked }: TrackRules,
): LagPoint[] {
  const track: LagPoint[] = []
  let runs: RunLag[] | null = null
  const last = samples.reduce((latest, { receivedAt }) => Math.max(latest, receivedAt), Number.NEGATIVE_INFINITY)
  const addModel = (after: LagPoint | null) => {
    runs ??= runLagsOf(samples, measure)
    // The run observed first need not be the one received first
    if (track.length === 0) track.push({ at: startAt, lagMs: runs[0].lagMs })
    addUndrawn(track, after, runs, last)
  }
  for (const drawn of drawnStretches(logged)) {
    const from = track.at(-1)?.at ?? startAt
    if (drawn[0].at - from > MAX_FRAME_GAP_MS) addModel(drawn[0])
    addDrawn(track, drawn, isTracked)
  }
  if (last - (track.at(-1)?.at ?? Number.NEGATIVE_INFINITY) > MAX_FRAME_GAP_MS) addModel(null)
  return track
}

/**
 * Works out the lag of a recorded list, once for the list.
 *
 * Args:
 *   observations: The recorded list, stretch by stretch (`playedStretches`), each by observed time.
 *   logged: What live wrote down of the aircraft (`loggedLags`).
 *   measure: The target of the aircraft's display delay after some samples.
 *   isTracked: Whether the aircraft has a drawn track (`drawnTrackLog.ts`), as one with ADS-B samples does. It plays
 *     exactly as it was seen live, with the delay it was drawn with, so what live wrote down stays as it is, a fast fall
 *     included.
 *
 * Returns:
 *   The points by time, none for an empty list. Within a stretch display time never runs backwards where live did not
 *   draw. A stretch starts at a lag of its own, whatever the one before it had: at its start two points share a time,
 *   and the later one holds from then on.
 */
export function lagTrackOf(
  observations: AircraftObservation[],
  logged: LoggedPoint[],
  measure: MeasureDelay,
  isTracked: boolean,
): LagPoint[] {
  if (observations.length === 0) return []
  const stretches = playedStretches(observations)
  let track: LagPoint[] = []
  for (const [i, stretch] of stretches.entries()) {
    const from = i === 0 ? Number.NEGATIVE_INFINITY : stretch.startAt
    const until = stretches[i + 1]?.startAt ?? Number.POSITIVE_INFINITY
    const own = stretchTrack(
      stretch,
      logged.filter(({ at }) => at >= from && at < until),
      { measure, isTracked },
    )
    track = i === 0 ? own : joinedAt(from, track, own)
  }
  return track
}

/** Two tracks as one, the first up to `at` and the second from then on. */
function joinedAt(at: number, before: LagPoint[], after: LagPoint[]): LagPoint[] {
  const turn = [
    { at, lagMs: displayLagAt(before, at) },
    { at, lagMs: after[0].lagMs },
  ]
  return [...before.filter((point) => point.at < at), ...turn, ...after]
}

/**
 * Args:
 *   track: The lag of a recorded list, at least one point.
 *   now: The frame's now (ms).
 *
 * Returns:
 *   How far display time lies behind now (ms): on the line between the points around it, else at the nearest one.
 */
export function displayLagAt(track: LagPoint[], now: number): number {
  let low = 0
  let high = track.length
  while (low < high) {
    const middle = (low + high) >>> 1
    if (track[middle].at <= now) low = middle + 1
    else high = middle
  }
  if (low === 0) return track[0].lagMs
  if (low === track.length) return track[low - 1].lagMs
  return lagBetween(track[low - 1], track[low], now)
}
