/**
 * Whether an aircraft is or was being pushed back at an instant, and which phase its tug is in then, worked out from
 * the aircraft's stored samples with no memory between calls.
 *
 * `findPush` walks the samples and is to be called once per new sample; `phaseOf` reads the push it found each frame.
 * `tugStateAt` is the two together.
 */

import { REPEAT_DELIVERY_MAX_MS } from '@/constants/aircraft-timeline'
import { FEET_TO_METERS, PUSHBACK_MAX_SPEED_KTS, PUSHBACK_MIN_SPEED_KTS } from '@/constants/flightPhase'
import {
  PUSH_END_FORWARD_M,
  PUSH_END_PAUSE_MS,
  PUSH_LOOKAHEAD_MS,
  PUSH_MAX_STEP_MS,
  PUSH_START,
  PUSH_STRAIGHT_M,
  TUG_APPEAR_MS,
  TUG_CUT_FADE_MS,
  TUG_DROP_FADE_MS,
  TUG_LEAVE_FADE_MS,
  TUG_LEAVE_MS,
  TUG_LET_GO_MS,
  TUG_MIN_AIRCRAFT_LENGTH_M,
  TUG_TAILWHEEL_TYPES,
  TUG_TOWBARLESS_MIN_LENGTH_M,
} from '@/constants/pushbackTug'
import { isRotorcraftType } from '@/constants/rotorcraftTypes'
import { aircraftDimensionsService } from '@/services/AircraftDimensionsService'
import type { AircraftObservation } from '@/types/aircraft-timeline'
import { calculateBearing, haversineDistanceFt, headingDifference } from '@/utils/aircraft/geoMath'
import { isPushingBack } from '@/utils/aircraft/pushback'
import { mpsToKnots } from '@/utils/coordinates'

export type TugPhase = 'appearing' | 'hitched' | 'lettingGo' | 'leaving'
export type TugKind = 'towBar' | 'towbarless'
export type TugSide = 'left' | 'right'
export type TugSource = keyof typeof PUSH_START

/** What the samples do not say */
export interface TugFacts {
  isOnRunwayAt: (time: number) => boolean
  /** When the feed that gave the push was dropped, or null when it was not */
  droppedAt: number | null
}

export interface TugState {
  phase: TugPhase
  secondsIn: number
  opacity: number
  /** The side the push came from, as seen from the pilot's seat; right after a straight push */
  side: TugSide
  source: TugSource
  /** When the tug appears */
  pushStartedAt: number
  /** When the aircraft last moved backward, once the push has ended */
  stoppedAt: number | null
}

/** What ends a tug early: from `at` it fades over `fadeMs` */
interface Cut {
  at: number
  fadeMs: number
}

export interface Push {
  source: TugSource
  startedAt: number
  lastBackwardAt: number
  /** Where the push began */
  origin: AircraftObservation
  side: TugSide
  /** When the aircraft was found to have moved off forward */
  movedOffAt: number | null
  cut: Cut | null
  /** The earlier push whose tug is still fading when this one is found */
  replaced: Push | null
}

/** The movement between two neighbouring samples of one source */
export interface Step {
  from: AircraftObservation
  to: AircraftObservation
  /** Displacement against the mean of the two headings, negative when forward */
  backM: number
  /** 'tooFast' is over pushback speed, and counts for nothing */
  kind: 'backward' | 'still' | 'forward' | 'tooFast'
}

interface SourceTrack {
  last: AircraftObservation | null
  /** The newest steps, over the source's start window */
  recent: Step[]
  /** The positions taken so far, which a late copy of a vNAS sample repeats */
  seen: Set<string>
  /** How far forward the source has moved since the push's last backward step */
  forwardM: number
}

interface Search {
  facts: TugFacts
  tracks: Record<TugSource, SourceTrack>
  push: Push | null
}

function stepBetween(from: AircraftObservation, to: AircraftObservation): Step {
  const distanceM = haversineDistanceFt(from.latitude, from.longitude, to.latitude, to.longitude) * FEET_TO_METERS
  const track = calculateBearing(from.latitude, from.longitude, to.latitude, to.longitude)
  const heading = from.heading + headingDifference(from.heading, to.heading) / 2
  const speedKts = mpsToKnots(distanceM / ((to.observedAt - from.observedAt) / 1000))
  const backM = -distanceM * Math.cos((headingDifference(heading, track) * Math.PI) / 180)
  let kind: Step['kind'] = speedKts <= PUSHBACK_MIN_SPEED_KTS ? 'still' : 'forward'
  if (speedKts >= PUSHBACK_MAX_SPEED_KTS) kind = 'tooFast'
  else if (isPushingBack(speedKts, heading, track)) kind = 'backward'
  return { from, to, backM, kind }
}

/** Whether a vNAS sample is a late copy: soon after the newest one, at a position already taken */
function isRepeat(track: SourceTrack, source: TugSource, sample: AircraftObservation): boolean {
  if (source !== 'vnas' || !track.last) return false
  const isSoon = sample.observedAt - track.last.observedAt < REPEAT_DELIVERY_MAX_MS
  return isSoon && track.seen.has(`${sample.latitude},${sample.longitude}`)
}

/** Takes the source's next sample, and returns the step to it when that step says anything */
function advance(track: SourceTrack, source: TugSource, sample: AircraftObservation): Step | null {
  const from = track.last
  if (from && sample.observedAt <= from.observedAt) return null
  if (isRepeat(track, source, sample)) return null
  track.seen.add(`${sample.latitude},${sample.longitude}`)
  track.last = sample
  if (!from) return null
  if (sample.observedAt - from.observedAt > PUSH_MAX_STEP_MS) {
    track.recent = []
    return null
  }
  const step = stepBetween(from, sample)
  if (step.kind === 'tooFast') {
    track.recent = []
    return null
  }
  const windowStart = sample.observedAt - PUSH_START[source].windowMs
  track.recent = [...track.recent.filter((s) => s.from.observedAt >= windowStart), step]
  return step
}

/** Whether the source's recent steps add up to the start of a push */
function beginsPush(recent: Step[], source: TugSource, facts: TugFacts): boolean {
  const rule = PUSH_START[source]
  const { from, to } = recent[recent.length - 1]
  if (from.onGround === false || to.onGround === false || facts.isOnRunwayAt(to.observedAt)) return false
  const inARow = recent.slice(-rule.stepsInARow)
  const isRun = inARow.length === rule.stepsInARow && inARow.every((s) => s.kind === 'backward')
  const headingsTrue = inARow.every((s) => s.from.headingIsTrue && s.to.headingIsTrue)
  if (!isRun || (rule.needsTrueHeading && !headingsTrue)) return false
  return recent.reduce((sum, s) => sum + s.backM, 0) >= rule.distanceM
}

/** The side of the aircraft, as it stands at `now`, that the place it came from lies on */
function sideOf(origin: AircraftObservation, now: AircraftObservation): TugSide {
  const distanceM = haversineDistanceFt(now.latitude, now.longitude, origin.latitude, origin.longitude) * FEET_TO_METERS
  const bearing = calculateBearing(now.latitude, now.longitude, origin.latitude, origin.longitude)
  const rightM = distanceM * Math.sin((headingDifference(now.heading, bearing) * Math.PI) / 180)
  return rightM <= -PUSH_STRAIGHT_M ? 'left' : 'right'
}

/** Ends the push's tug early, unless it is already ending sooner */
function cutPush(push: Push, at: number, fadeMs: number): void {
  if (!push.cut || at + fadeMs < push.cut.at + push.cut.fadeMs) push.cut = { at, fadeMs }
}

/** A push still at the aircraft when its feed ends at `at` fades; one already letting go goes on */
function dropFeed(push: Push, at: number): void {
  if (at < push.lastBackwardAt + PUSH_END_PAUSE_MS) cutPush(push, at, TUG_DROP_FADE_MS)
}

/** Applies a live drop of the feed, which says nothing of a push that moved backward after it */
function applyDrop(push: Push, droppedAt: number | null): void {
  if (droppedAt !== null && droppedAt >= push.lastBackwardAt) dropFeed(push, droppedAt)
}

function begin(search: Search, source: TugSource): void {
  const { recent } = search.tracks[source]
  const step = recent[recent.length - 1]
  const origin = recent.find((s) => s.kind === 'backward')?.from ?? step.from
  const knownAt = step.to.observedAt - PUSH_LOOKAHEAD_MS
  const earlier = search.push
  const push: Push = {
    source,
    startedAt: knownAt,
    lastBackwardAt: step.to.observedAt,
    origin,
    side: sideOf(origin, step.to),
    movedOffAt: null,
    cut: null,
    replaced: null,
  }
  if (earlier) applyDrop(earlier, search.facts.droppedAt)
  if (earlier && phaseOf(earlier, knownAt)) {
    cutPush(earlier, knownAt, TUG_CUT_FADE_MS)
    push.replaced = { ...earlier, replaced: null }
    push.startedAt = knownAt + TUG_CUT_FADE_MS
  }
  search.push = push
  search.tracks.vnas.forwardM = 0
  search.tracks.realtraffic.forwardM = 0
}

/** Carries the push on to a further backward step */
function extend(search: Search, push: Push, step: Step): void {
  push.lastBackwardAt = step.to.observedAt
  push.side = sideOf(push.origin, step.to)
  search.tracks.vnas.forwardM = 0
  search.tracks.realtraffic.forwardM = 0
}

/** Counts a source's movement along the heading, forward of which ends the push and its tug */
function moveForward(search: Search, push: Push, source: TugSource, step: Step): void {
  const track = search.tracks[source]
  track.forwardM -= step.backM
  if (push.movedOffAt !== null || track.forwardM < PUSH_END_FORWARD_M) return
  push.movedOffAt = step.to.observedAt
  cutPush(push, step.to.observedAt, TUG_CUT_FADE_MS)
  search.tracks.vnas.recent = []
  search.tracks.realtraffic.recent = []
}

/**
 * Whether the push still goes on at a backward step: nothing has cut it, and its tug is still hitched by the clock when
 * the step becomes known
 */
function goesOn(push: Push, step: Step): boolean {
  return !push.cut && step.to.observedAt - PUSH_LOOKAHEAD_MS < push.lastBackwardAt + PUSH_END_PAUSE_MS
}

/** While a push goes on only its own source moves it; once it is over, either source can move off or push anew */
function takeStep(search: Search, source: TugSource, step: Step): void {
  const { push } = search
  const alive = push !== null && goesOn(push, step)
  const own = push?.source === source
  if (alive && own && step.kind === 'backward') {
    extend(search, push, step)
    return
  }
  if (push && (own || !alive)) moveForward(search, push, source, step)
  if (!alive && step.kind === 'backward' && beginsPush(search.tracks[source].recent, source, search.facts)) {
    begin(search, source)
  }
}

const emptyTrack = (): SourceTrack => ({ last: null, recent: [], seen: new Set(), forwardM: 0 })

const emptyTracks = (): Search['tracks'] => ({ vnas: emptyTrack(), realtraffic: emptyTrack() })

/**
 * The movements a source's samples show, as the push search takes them: none for a late copy, over a gap too long to
 * say anything, too fast to be a push, or across the end of a recording's run.
 *
 * Args:
 *   samples: The aircraft's samples by observedAt, sources mixed.
 *   source: The source whose steps are given.
 */
export function sampleSteps(samples: AircraftObservation[], source: TugSource): Step[] {
  let track = emptyTrack()
  const steps: Step[] = []
  for (const sample of samples) {
    const step = sample.source === source ? advance(track, source, sample) : null
    if (step) steps.push(step)
    if (sample.sourceEnd) track = emptyTrack()
  }
  return steps
}

/** Whether each list of samples shows a backward step: a list is not changed once made, so it is walked once */
const backwardStepLists = new WeakMap<AircraftObservation[], boolean>()

/**
 * Whether any feed that shows pushes has the aircraft moving backward in these samples. Without such a step `findPush`
 * finds no push in them.
 *
 * Args:
 *   samples: The aircraft's samples by observedAt, sources mixed.
 */
export function hasBackwardStep(samples: AircraftObservation[]): boolean {
  let has = backwardStepLists.get(samples)
  if (has === undefined) {
    const sources = Object.keys(PUSH_START) as TugSource[]
    has = sources.some((source) => sampleSteps(samples, source).some(({ kind }) => kind === 'backward'))
    backwardStepLists.set(samples, has)
  }
  return has
}

/**
 * Ends a recording's run: no step crosses its end. A run that ends at its last sample's own time says nothing of when a
 * drop came, so it cuts nothing.
 */
function endRun(search: Search, sample: AircraftObservation, end: { at: number; gone: boolean }): void {
  const { push } = search
  if (push && end.gone) cutPush(push, end.at, 0)
  else if (push && end.at > sample.observedAt) dropFeed(push, end.at)
  search.tracks = emptyTracks()
}

/**
 * The last push the samples show. A caller asks again on a new sample and when the runway answer or `droppedAt` changes,
 * and passes no sample more than 1.5 s past the drawn instant.
 *
 * Args:
 *   samples: The aircraft's samples by observedAt, sources mixed.
 *   upTo: The newest observedAt that is read.
 *   facts: What the samples do not say.
 *
 * Returns:
 *   The push, or null when there is none.
 */
export function findPush(samples: AircraftObservation[], upTo: number, facts: TugFacts): Push | null {
  const search: Search = { facts, tracks: emptyTracks(), push: null }
  for (const sample of samples) {
    if (sample.observedAt > upTo) break
    const { source, sourceEnd } = sample
    if (source === 'vnas' || source === 'realtraffic') {
      const step = advance(search.tracks[source], source, sample)
      if (step) takeStep(search, source, step)
    }
    if (sourceEnd) endRun(search, sample, sourceEnd)
  }
  if (search.push) applyDrop(search.push, facts.droppedAt)
  return search.push
}

/** The phase the clock puts a push's tug in, with how long it has been in it and its opacity uncut */
function phaseByClock(push: Push, time: number): { phase: TugPhase; inMs: number; opacity: number } | null {
  const letGoAt = push.lastBackwardAt + PUSH_END_PAUSE_MS
  const leaveAt = letGoAt + TUG_LET_GO_MS
  const goneAt = leaveAt + TUG_LEAVE_MS
  if (time >= goneAt) return null
  if (time >= leaveAt)
    return { phase: 'leaving', inMs: time - leaveAt, opacity: Math.min(1, (goneAt - time) / TUG_LEAVE_FADE_MS) }
  if (time >= letGoAt) return { phase: 'lettingGo', inMs: time - letGoAt, opacity: 1 }
  const inMs = time - push.startedAt
  if (inMs < TUG_APPEAR_MS) return { phase: 'appearing', inMs, opacity: inMs / TUG_APPEAR_MS }
  return { phase: 'hitched', inMs: inMs - TUG_APPEAR_MS, opacity: 1 }
}

/** The share of its opacity a cut leaves a tug at `time`, 0 once it is gone */
function leftByCut(cut: Cut | null, time: number): number {
  if (!cut || time < cut.at) return 1
  return time >= cut.at + cut.fadeMs ? 0 : 1 - (time - cut.at) / cut.fadeMs
}

/** The push whose tug is shown at an instant: the one replaced, while its tug still fades before the new one appears */
export function pushShownAt(push: Push, time: number): Push {
  return push.replaced && time < push.startedAt ? push.replaced : push
}

/** The tug of a found push at the displayed instant, or null when there is none then */
export function phaseOf(found: Push | null, displayTime: number): TugState | null {
  if (!found) return null
  const push = pushShownAt(found, displayTime)
  if (displayTime < push.startedAt) return null
  const clock = phaseByClock(push, displayTime)
  const left = leftByCut(push.cut, displayTime)
  if (!clock || left === 0) return null
  const movedOff = push.movedOffAt !== null && displayTime >= push.movedOffAt
  const ended = movedOff || displayTime >= push.lastBackwardAt + PUSH_END_PAUSE_MS
  return {
    phase: clock.phase,
    secondsIn: clock.inMs / 1000,
    opacity: clock.opacity * left,
    side: push.side,
    source: push.source,
    pushStartedAt: push.startedAt,
    stoppedAt: ended ? push.lastBackwardAt : null,
  }
}

/** Whether a found push's tug is gone for good at an instant; one that has yet to appear is not */
export function isTugGone(push: Push, time: number): boolean {
  return phaseByClock(push, time) === null || leftByCut(push.cut, time) === 0
}

/**
 * The aircraft's tug at the displayed instant, reading no sample past PUSH_LOOKAHEAD_MS after it.
 *
 * Args:
 *   samples: The aircraft's samples by observedAt, sources mixed.
 *   displayTime: The instant.
 *   facts: What the samples do not say.
 *
 * Returns:
 *   The tug, or null when the aircraft has none then.
 */
export function tugStateAt(samples: AircraftObservation[], displayTime: number, facts: TugFacts): TugState | null {
  return phaseOf(findPush(samples, displayTime + PUSH_LOOKAHEAD_MS, facts), displayTime)
}

/** Why an aircraft type gets no tug */
export type NoTugTypeReason = 'unknownType' | 'noTugForType' | 'tooShort'

/**
 * The tug an aircraft type gets, or why it gets none; needs the aircraft dimensions loaded.
 *
 * Args:
 *   typeCode: The ICAO type, as the source gives it.
 *
 * Returns:
 *   The kind of tug; 'unknownType' without a type, 'noTugForType' for a rotorcraft or a tailwheel type, 'unknownType'
 *   without a length for any other, 'tooShort' under the shortest aircraft that gets one.
 */
export function tugKindOrReason(typeCode: string | null | undefined): TugKind | NoTugTypeReason {
  const code = typeCode?.trim().toUpperCase()
  if (!code) return 'unknownType'
  if (isRotorcraftType(code) || TUG_TAILWHEEL_TYPES.has(code)) return 'noTugForType'
  const length = aircraftDimensionsService.getDimensions(code)?.length
  if (length === undefined) return 'unknownType'
  if (length < TUG_MIN_AIRCRAFT_LENGTH_M) return 'tooShort'
  return length < TUG_TOWBARLESS_MIN_LENGTH_M ? 'towBar' : 'towbarless'
}

/** The tug an aircraft type gets, or null for none; needs the aircraft dimensions loaded */
export function tugKindFor(typeCode: string | null | undefined): TugKind | null {
  const kind = tugKindOrReason(typeCode)
  return kind === 'towBar' || kind === 'towbarless' ? kind : null
}
