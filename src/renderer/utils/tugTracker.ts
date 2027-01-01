/**
 * What is remembered of each aircraft's pushback tug from frame to frame, and the tug to draw in a frame.
 *
 * The push is looked for again only on a new sample, and each way of the nose wheel is made once per sample. Nothing
 * drawn depends on the frames before but the roll of the wheels and the kind of tug through a push whose first samples
 * are gone, the nose a leaving tug had, and the samples a dropped feed took.
 */

import {
  PUSH_END_PAUSE_MS,
  PUSH_LOOKAHEAD_MS,
  PUSH_MAX_STEP_MS,
  PUSH_START,
  TUG_LEAVE_MS,
  TUG_LET_GO_MS,
} from '@/constants/pushbackTug'
import type { AircraftObservation } from '@/types/aircraft-timeline'
import type { DrawnAircraft } from '@/utils/aircraft/drawnAircraft'
import { headingDifference } from '@/utils/aircraft/geoMath'
import {
  findPush,
  type Push,
  phaseOf,
  pushShownAt,
  type TugFacts,
  type TugKind,
  type TugPhase,
  type TugSource,
  type TugState,
  tugKindFor,
} from '@/utils/aircraft/pushbackTug'
import type { NoseWheelRule } from '@/utils/gltf/types'
import { placeTug, type TugNose, type TugPlacement, type TugPose, type TugWay, tugWay } from '@/utils/tugPlacement'

const TUG_SOURCES = Object.keys(PUSH_START) as TugSource[]

/** How long after an aircraft's last backward step its tug is gone */
const TUG_GONE_MS = PUSH_END_PAUSE_MS + TUG_LET_GO_MS + TUG_LEAVE_MS

/** An aircraft in one frame */
export interface TugTrackerInput extends TugFacts {
  callsign: string
  /** The aircraft as the frame shows it */
  aircraft: DrawnAircraft
  typeCode: string | null
  /** Its stored samples by observedAt, sources mixed */
  samples: AircraftObservation[]
  /** Another value, by Object.is, whenever the stored samples are others */
  samplesKey: unknown
  /** A value that changes when the runways known for the airport change */
  runwayKey: unknown
  /** The nose of the model on screen, or null while it is not known */
  nose: TugNose | null
}

/** A tug to draw */
export interface TrackedTug {
  kind: TugKind
  phase: TugPhase
  /** How long it has been in its phase */
  secondsIn: number
  /** The feed that showed the push */
  source: TugSource
  /** That of the nose the tug is placed by */
  noseWheelRule: NoseWheelRule
  placement: TugPlacement
  /** What the placement's metres are measured from */
  pose: TugPose
}

/** One push's tug, from one search for the push to the next */
interface PushTug {
  push: Push
  /** Null until the aircraft's type is known to get a tug */
  kind: TugKind | null
  /** The way for the push as it was last found, or null until it is drawn */
  way: TugWay | null
  /** The way made before that one */
  earlier: TugWay | null
  /** Where the aircraft's samples put it as the tug lets go, or null until that is asked for */
  letGoPose: TugPose | null
}

interface Memory {
  samplesKey: unknown
  droppedAt: number | null
  runwayKey: unknown
  /** The store's samples as last seen and those that drops took from it, by observedAt, each lost run with its end marked */
  merged: AircraftObservation[]
  /** The same as the push is looked for in: a drop's mark stays only where it ends the feed of the push */
  samples: AircraftObservation[]
  /** How many of the samples the push was looked for in */
  readCount: number
  current: PushTug | null
  /** The tug of the push that the current one replaced */
  replaced: PushTug | null
}

export interface TugTracker {
  /**
   * The aircraft's tug in this frame.
   *
   * Args:
   *   input: The aircraft as drawn, its samples and what they do not say.
   *
   * Returns:
   *   The tug, or null when none is to be drawn.
   */
  update: (input: TugTrackerInput) => TrackedTug | null
  /** The samples held of an aircraft, with those a drop took from its list, or null when none are */
  heldSamples: (callsign: string) => AircraftObservation[] | null
  forget: (callsign: string) => void
  /** Forgets every aircraft but those the collection has */
  keepOnly: (callsigns: { has: (callsign: string) => boolean }) => void
  clear: () => void
}

const newMemory = (): Memory => ({
  samplesKey: undefined,
  droppedAt: null,
  runwayKey: undefined,
  merged: [],
  samples: [],
  readCount: -1,
  current: null,
  replaced: null,
})

/** How many samples, from the first on, were observed by a time */
function countUpTo(samples: AircraftObservation[], time: number): number {
  let [low, high] = [0, samples.length]
  while (low < high) {
    const middle = (low + high) >> 1
    if (samples[middle].observedAt <= time) low = middle + 1
    else high = middle
  }
  return low
}

/** Whether a source's drop ended its run at this sample */
const isDropEnd = ({ sourceEnd }: AircraftObservation) => sourceEnd?.gone === false

/** The last sample a drop took, its run ending as it was received, or just after it where the receipt says nothing */
function endedAtReceipt(last: AircraftObservation): AircraftObservation {
  const { observedAt, receivedAt, sourceEnd } = last
  // The receipt is on this PC's clock and the sample on the host's, which can be set back or stand apart from it: far from
  // the sample it says nothing. A mark after the sample is on the sample's clock, so the run ended by then.
  const isNear = receivedAt > observedAt && receivedAt - observedAt <= PUSH_MAX_STEP_MS
  const endAt = isNear ? receivedAt : observedAt + 1
  const markAt = sourceEnd && sourceEnd.at > observedAt ? sourceEnd.at : endAt
  return { ...last, sourceEnd: { at: Math.min(endAt, markAt), gone: false } }
}

/** A run that a drop took, with its end marked as a recording has it, so that no step leads from it to a later run */
function endedRun(run: AircraftObservation[]): AircraftObservation[] {
  const last = run[run.length - 1]
  return last.sourceEnd?.gone ? run : [...run.slice(0, -1), endedAtReceipt(last)]
}

/**
 * The samples of a source to go on with although the list has them no more: all that were there when a drop left none of
 * them, and otherwise those before the list's first one up to a drop's mark, whether that was set here or came with a
 * recording.
 */
function keptOf(
  source: TugSource,
  memory: Memory,
  { samples, droppedAt, aircraft }: TugTrackerInput,
): AircraftObservation[] {
  const before = memory.merged.filter((sample) => sample.source === source)
  const firstAt = samples.find((sample) => sample.source === source)?.observedAt ?? Number.POSITIVE_INFINITY
  const older = before.filter((sample) => sample.observedAt < firstAt)
  const isLost = droppedAt !== null && older.length > 0 && older.length === before.length
  const kept = isLost ? endedRun(older) : older.slice(0, older.findLastIndex(isDropEnd) + 1)
  const last = kept.at(-1)
  return last && aircraft.displayTime <= last.observedAt + TUG_GONE_MS ? kept : []
}

/**
 * The samples with a drop's mark only where the run it ends is of the source of the push found by then, since the push
 * search ends any push at a mark. The feeds that give no push have none.
 */
function withOwnEnds(samples: AircraftObservation[], facts: TugFacts): AircraftObservation[] {
  if (!samples.some(isDropEnd)) return samples
  const judged: AircraftObservation[] = []
  for (const sample of samples) {
    if (!isDropEnd(sample)) {
      judged.push(sample)
      continue
    }
    judged.push({ ...sample, sourceEnd: undefined })
    const source = findPush(judged, sample.observedAt, facts)?.source
    const isOwn = source ? source === sample.source : TUG_SOURCES.some((tugSource) => tugSource === sample.source)
    if (isOwn) judged[judged.length - 1] = sample
  }
  return judged
}

/** What the push search is told: a drop is in the samples' marks alone, since its time does not say which feed it was */
const factsOf = ({ isOnRunwayAt }: Pick<TugFacts, 'isOnRunwayAt'>): TugFacts => ({ isOnRunwayAt, droppedAt: null })

/**
 * The last push the tracker finds in the samples it holds of an aircraft, searched as it searches them.
 *
 * Args:
 *   held: The samples as `heldSamples` gives them.
 *   upTo: The newest observedAt that is read.
 *   isOnRunwayAt: Whether the sample of a time counts as on a runway.
 */
export function searchPush(
  held: AircraftObservation[],
  upTo: number,
  isOnRunwayAt: TugFacts['isOnRunwayAt'],
): Push | null {
  const facts = factsOf({ isOnRunwayAt })
  return findPush(withOwnEnds(held, facts), upTo, facts)
}

/** Whether the samples are a file's, each received when it was observed; one live sample alone can be so by chance */
const isOfFile = (samples: AircraftObservation[]) =>
  samples.every(({ receivedAt, observedAt }) => receivedAt === observedAt)

/** Takes the store's samples into the memory, with those a drop has taken from it */
function readSamples(memory: Memory, input: TugTrackerInput): void {
  const { samples, samplesKey, droppedAt, runwayKey } = input
  const kept = TUG_SOURCES.flatMap((source) => keptOf(source, memory, input))
  // A recording may end a run earlier or later than live did, which ends it as its last sample was received
  const listed = isOfFile(samples) ? samples : samples.map((s) => (isDropEnd(s) ? endedAtReceipt(s) : s))
  memory.merged = kept.length === 0 ? listed : [...kept, ...listed].sort((a, b) => a.observedAt - b.observedAt)
  memory.samples = withOwnEnds(memory.merged, factsOf(input))
  Object.assign(memory, { samplesKey, droppedAt, runwayKey })
}

/** Whether a push is one found before: it then begins where that did, or further on once its first samples are gone */
function isSamePush(push: Push, before: Push): boolean {
  const start = push.origin.observedAt
  const isInside = start >= before.origin.observedAt && start < before.lastBackwardAt
  return push.source === before.source && isInside
}

function tugOf(push: Push, before: (PushTug | null)[]): PushTug {
  const same = before.find((tug) => tug !== null && isSamePush(push, tug.push))
  return { push, kind: same?.kind ?? null, way: null, earlier: same?.way ?? same?.earlier ?? null, letGoPose: null }
}

/** Looks for the push again when what it is found from has changed */
function findAgain(memory: Memory, input: TugTrackerInput): void {
  const { aircraft, samplesKey, droppedAt, runwayKey } = input
  const isSameList = Object.is(samplesKey, memory.samplesKey) && droppedAt === memory.droppedAt
  const hasChanged = !isSameList || !Object.is(runwayKey, memory.runwayKey)
  if (hasChanged || memory.readCount < 0) readSamples(memory, input)
  const upTo = aircraft.displayTime + PUSH_LOOKAHEAD_MS
  const count = countUpTo(memory.samples, upTo)
  if (!hasChanged && count === memory.readCount) return
  memory.readCount = count
  const push = findPush(memory.samples, upTo, factsOf(input))
  const before = [memory.current, memory.replaced]
  memory.current = push && tugOf(push, before)
  memory.replaced = push?.replaced ? tugOf(push.replaced, before) : null
}

const hasLetGo = ({ phase }: TugState) => phase === 'lettingGo' || phase === 'leaving'

/** The nose a tug is placed by: that of the model on screen, and once the tug has let go the one it had */
function noseFor(tug: PushTug, state: TugState, { aircraft, nose }: TugTrackerInput): TugNose | null {
  const had = (tug.way ?? tug.earlier)?.nose
  if (had && hasLetGo(state)) return had
  return aircraft.isStandIn ? null : nose
}

const isSameNose = (a: TugNose, b: TugNose) =>
  a.aheadM === b.aheadM && a.rightM === b.rightM && a.tipAheadM === b.tipAheadM && a.rule === b.rule

/** The tug's way for its push as last found, made anew only after another search or for another nose */
function wayOf(tug: PushTug, samples: AircraftObservation[], nose: TugNose): TugWay {
  if (tug.way && isSameNose(tug.way.nose, nose)) return tug.way
  // A copy, since the caller may write the next frame's nose into the same object
  tug.way = tugWay(tug.push, samples, { ...nose }, tug.way ?? tug.earlier)
  return tug.way
}

/**
 * Where a source's samples put the aircraft at a time, held at the last one before it where none goes on from there or
 * the next comes too late to say how it moved.
 */
function poseAt(samples: AircraftObservation[], source: TugSource, time: number): TugPose {
  const own = samples.filter((sample) => sample.source === source)
  const next = countUpTo(own, time)
  const from = own[Math.max(0, next - 1)]
  const to = from.sourceEnd ? from : (own[next] ?? from)
  const spanMs = to.observedAt - from.observedAt
  const share = spanMs > 0 && spanMs <= PUSH_MAX_STEP_MS ? Math.max(0, (time - from.observedAt) / spanMs) : 0
  return {
    latitude: from.latitude + (to.latitude - from.latitude) * share,
    longitude: from.longitude + (to.longitude - from.longitude) * share,
    heading: (from.heading + headingDifference(from.heading, to.heading) * share + 360) % 360,
  }
}

/** The pose the tug is placed from: the aircraft's drawn one, and once it has let go the samples' at that instant */
function poseFor(tug: PushTug, state: TugState, samples: AircraftObservation[], aircraft: DrawnAircraft): TugPose {
  if (!hasLetGo(state)) {
    const { latitude, longitude, heading } = aircraft
    return { latitude, longitude, heading }
  }
  const { source, lastBackwardAt } = tug.push
  tug.letGoPose ??= poseAt(samples, source, lastBackwardAt + PUSH_END_PAUSE_MS)
  return tug.letGoPose
}

/** The tug to draw of the push in the memory */
function drawnTug(memory: Memory, input: TugTrackerInput): TrackedTug | null {
  const { current, samples } = memory
  const time = input.aircraft.displayTime
  const state = current && phaseOf(current.push, time)
  if (!state) return null
  const tug = pushShownAt(current.push, time) === current.push ? current : memory.replaced
  if (!tug) return null
  tug.kind ??= tugKindFor(input.typeCode)
  const nose = noseFor(tug, state, input)
  if (!tug.kind || !nose) return null
  const way = wayOf(tug, samples, nose)
  const pose = poseFor(tug, state, samples, input.aircraft)
  const { phase, secondsIn, source } = state
  const placement = placeTug({ kind: tug.kind, state, way, pose, time })
  return { kind: tug.kind, phase, secondsIn, source, noseWheelRule: way.nose.rule, placement, pose }
}

/**
 * Returns:
 *   A tracker that remembers no aircraft yet.
 */
export function createTugTracker(): TugTracker {
  const memories = new Map<string, Memory>()
  return {
    update: (input) => {
      const memory = memories.get(input.callsign) ?? newMemory()
      memories.set(input.callsign, memory)
      findAgain(memory, input)
      return drawnTug(memory, input)
    },
    heldSamples: (callsign) => memories.get(callsign)?.merged ?? null,
    forget: (callsign) => {
      memories.delete(callsign)
    },
    keepOnly: (callsigns) => {
      for (const callsign of memories.keys()) if (!callsigns.has(callsign)) memories.delete(callsign)
    },
    clear: () => memories.clear(),
  }
}
