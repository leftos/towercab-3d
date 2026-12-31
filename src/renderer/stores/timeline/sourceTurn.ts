/**
 * Whose turn it is under a callsign that ADS-B and another source both have, seldom for one aircraft: the one rule for it
 * (`isOthersTurn`), what it reads in live playback, and what it reads in a recording, where the marks at the end of each
 * run (`sourceEnd`) stand for what live knew.
 *
 * The module imports no store.
 */
import { VNAS_PREFERENCE_THRESHOLD_MS } from '@/constants/aircraft-timeline'
import { STOPPED_SPEED_KTS } from '@/constants/flightPhase'
import { adsbSilenceMs, adsbTimeLeftMs, isStoppedAdsb } from '@/stores/timeline/adsbStillness'
import { answerOffsetMs, offsetAt } from '@/stores/timeline/sourceClock'
import { othersKeptMs } from '@/stores/timeline/timelineSurvival'
import type { AircraftObservation, AircraftTimeline } from '@/types/aircraft-timeline'

export const isAdsb = ({ source }: AircraftObservation) => source === 'adsb'
export const isOther = ({ source }: AircraftObservation) => source !== 'adsb'

/** Whether samples are of ADS-B and of another source. */
export function isAdsbMix(observations: AircraftObservation[]): boolean {
  return observations.some(isAdsb) && observations.some(isOther)
}

/**
 * Whether the other source is drawn: for VNAS_PREFERENCE_THRESHOLD_MS after it was heard last, at `heardAt`, and again
 * once ADS-B's turn is over.
 */
function isOthersTurn(heardAt: number, now: number, isAdsbOver: () => boolean): boolean {
  return now - heardAt < VNAS_PREFERENCE_THRESHOLD_MS || isAdsbOver()
}

const latest = (times: number[]) => times.reduce((last, time) => Math.max(last, time), Number.NEGATIVE_INFINITY)

/** When the turn of an ADS-B sample's run was over, on the source's clock, by the last sample of the run */
const notedTurnEnds = new WeakMap<AircraftObservation, number>()

/**
 * Whether a live timeline with both is drawn from the other source's samples (`isOthersTurn`). ADS-B's turn is over once it
 * has been silent too long for its aircraft to be kept, when the other source keeps the timeline by itself for longer:
 * `keptMs` is how much longer it does, negative once it no longer does. A turn that is over stays so until ADS-B is heard
 * again, also when a drop leaves the other source older samples.
 */
export function isOthersTurnLive(observations: AircraftObservation[], now: number, keptMs: () => number): boolean {
  const newestAdsb = observations.findLast(isAdsb)
  if (!newestAdsb) return true
  const others = observations.filter(isOther)
  if (others.length === 0) return false
  return isOthersTurn(latest(others.map(({ receivedAt }) => receivedAt)), now, () => {
    if (notedTurnEnds.has(newestAdsb)) return true
    const leftMs = adsbTimeLeftMs(newestAdsb, adsbSilenceMs(newestAdsb, now))
    return leftMs < 0 && keptMs() > leftMs
  })
}

/**
 * When ADS-B's turn in a live timeline was over (ms, on the source's clock), or null while it is not: at the end of its
 * silence, or when the other source was heard or listed first after that.
 */
function turnEndAt(timeline: AircraftTimeline, newestAdsb: AircraftObservation, now: number): number | null {
  const others = timeline.observations.filter(isOther)
  const leftMs = adsbTimeLeftMs(newestAdsb, adsbSilenceMs(newestAdsb, now))
  if (others.length === 0 || leftMs >= 0 || othersKeptMs(timeline, now) <= leftMs) return null
  const keptSince = Math.max(timeline.lastListedAt ?? 0, latest(others.map(({ receivedAt }) => receivedAt)))
  // Kept in the last ms of its silence, as by the prune
  return Math.max(newestAdsb.observedAt + adsbTimeLeftMs(newestAdsb, 0) + 1, keptSince + (offsetAt(now) ?? 0))
}

/**
 * Notes that ADS-B's turn in a live timeline is over at `now`, for the recordings. Called before each change of the
 * timeline, so that what ends a turn is known when it does.
 */
export function noteTurnEnd(timeline: AircraftTimeline | undefined, now: number): void {
  const newestAdsb = timeline?.observations.findLast(isAdsb)
  if (!timeline || !newestAdsb || notedTurnEnds.has(newestAdsb)) return
  const endedAt = turnEndAt(timeline, newestAdsb, now)
  if (endedAt !== null) notedTurnEnds.set(newestAdsb, endedAt)
}

function withTurnEnd(sample: AircraftObservation, endedAt: number | null | undefined): AircraftObservation {
  if (endedAt === null || endedAt === undefined) return sample
  const at = isStoppedAdsb(sample) ? endedAt : sample.observedAt
  return { ...sample, sourceEnd: { at, gone: false, over: endedAt } }
}

/** Samples as a recording has them, the last one of an ADS-B run whose turn was over marked with that. */
export function withNotedTurnEnds(samples: AircraftObservation[]): AircraftObservation[] {
  return samples.map((sample) => withTurnEnd(sample, notedTurnEnds.get(sample)))
}

/**
 * The samples of a live timeline as a recording made at `now` has them, with ADS-B's turn marked too when it is over since
 * the last change of the timeline. Nothing is noted, since a timeline stands still while a replay is open.
 *
 * Args:
 *   recorded: The timeline's samples, one for one, with the turns noted (`withNotedTurnEnds`).
 */
export function withOpenTurnEnd(
  recorded: AircraftObservation[],
  timeline: AircraftTimeline,
  now: number,
): AircraftObservation[] {
  const index = timeline.observations.findLastIndex(isAdsb)
  if (index < 0 || recorded[index].sourceEnd) return recorded
  const newestAdsb = timeline.observations[index]
  const endedAt = turnEndAt(timeline, newestAdsb, now)
  if (endedAt === null) return recorded
  const movedMs = recorded[index].observedAt - newestAdsb.observedAt
  return recorded.with(index, withTurnEnd(recorded[index], endedAt + movedMs))
}

/** A recorded sample as whose turn it is reads it, its times on the clock the frames are played on. */
interface HeardSample {
  /** When live had it */
  receivedAt: number
  /** When it counts as heard: earlier for the VATSIM report a drop added, which live had from then on */
  heardAt: number
  /** When its run no longer counts, from the mark at the end of that */
  overAt: number
  isMoving: boolean
}

/** What whose turn it is reads of a recorded stretch with both. */
export interface PlayedTurns {
  adsb: HeardSample[]
  others: HeardSample[]
  /** When the aircraft was removed, or infinity */
  removedAt: number
}

/**
 * How far the clock of a sample's end marks lies from the one the frames are played on (ms). A file (`heardAt`) is played on
 * the clock of the observed times, which is that of ADS-B's marks.
 */
function markOffsetMs(sample: AircraftObservation): number {
  if (!isAdsb(sample)) return sample.observedAt - (sample.heardAt ?? sample.receivedAt)
  return sample.heardAt === undefined ? answerOffsetMs(sample) : 0
}

/**
 * When the run a marked sample ends no longer counted (ms), or null without a mark or when it counted until the removal. A
 * mark that says neither is of a source drop from before ADS-B came, and the run over by its end.
 */
function overAtOf(sample: AircraftObservation): number | null {
  const { sourceEnd } = sample
  if (!sourceEnd) return null
  const over = sourceEnd.over ?? (sourceEnd.gone || sourceEnd.removedAt !== undefined ? undefined : sourceEnd.at)
  return over === undefined ? null : over - markOffsetMs(sample)
}

/** The VATSIM report that the drop of a run added, as heard from the drop on, or none. */
function seedOf(sample: AircraftObservation): HeardSample[] {
  const { seed } = sample.sourceEnd ?? {}
  const droppedAt = overAtOf(sample)
  if (!seed || droppedAt === null) return []
  const isMoving = sample.groundspeed >= STOPPED_SPEED_KTS
  return [{ receivedAt: droppedAt, heardAt: seed.receivedAt, overAt: Number.POSITIVE_INFINITY, isMoving }]
}

/** When the run of each sample no longer counts: from the next mark of its source, or infinity. */
function overAtEach(stretch: AircraftObservation[]): number[] {
  const overBySource = new Map<string, number>()
  const each = stretch.toReversed().map((sample) => {
    const over = overAtOf(sample)
    if (over !== null) overBySource.set(sample.source, over)
    return overBySource.get(sample.source) ?? Number.POSITIVE_INFINITY
  })
  return each.reverse()
}

/** When the aircraft of a recorded stretch was removed, by the last mark that says so, or infinity. */
function removedAtOf(stretch: AircraftObservation[]): number {
  const removal = stretch.findLast(({ sourceEnd }) => sourceEnd?.gone && sourceEnd.removedAt !== undefined)
  if (removal?.sourceEnd?.removedAt === undefined) return Number.POSITIVE_INFINITY
  return removal.sourceEnd.removedAt - markOffsetMs(removal)
}

/**
 * Reads the turns of a recorded stretch, once for it. In a file they go by when live received a sample too (`heardAt`),
 * since positions of different ages would change them. A report added by a drop is read from the mark of that, since a
 * recording leaves it out when it is older than the samples dropped.
 */
export function playedTurnsOf(stretch: AircraftObservation[]): PlayedTurns {
  const seeds = stretch.flatMap(seedOf)
  const newSeeds = stretch.flatMap(({ sourceEnd }) => (sourceEnd?.seed?.isNew ? [sourceEnd.seed.receivedAt] : []))
  const overAt = overAtEach(stretch)
  const turns: PlayedTurns = { adsb: [], others: [], removedAt: removedAtOf(stretch) }
  const vatsimOver: number[] = []
  for (const [i, sample] of stretch.entries()) {
    const { source, heardAt = sample.receivedAt } = sample
    if (source === 'vatsim') vatsimOver.push(overAt[i])
    if (source === 'vatsim' && newSeeds.includes(heardAt)) continue
    const isMoving = sample.groundspeed >= STOPPED_SPEED_KTS
    turns[isAdsb(sample) ? 'adsb' : 'others'].push({ receivedAt: heardAt, heardAt, overAt: overAt[i], isMoving })
  }
  for (const seed of seeds) {
    const droppedAgainAt = vatsimOver.filter((over) => over > seed.receivedAt)
    turns.others.push({ ...seed, overAt: Math.min(...droppedAgainAt, Number.POSITIVE_INFINITY) })
  }
  return turns
}

const firstReceivedAt = (samples: HeardSample[]) =>
  samples.reduce((first, { receivedAt }) => Math.min(first, receivedAt), Number.POSITIVE_INFINITY)

/** Whether a frame of a recorded stretch with both is drawn from the other source's samples, by what live had by then. */
export function isOthersTurnPlayed({ adsb, others }: PlayedTurns, now: number): boolean {
  const received = adsb.filter(({ receivedAt }) => receivedAt <= now)
  if (received.length === 0) return firstReceivedAt(others) < Math.max(now + 1, firstReceivedAt(adsb))
  const counting = others.filter(({ receivedAt, overAt }) => receivedAt <= now && now < overAt)
  if (counting.length === 0) return false
  const newestAdsb = received.reduce((newest, one) => (one.receivedAt >= newest.receivedAt ? one : newest))
  return isOthersTurn(latest(counting.map(({ heardAt }) => heardAt)), now, () => now >= newestAdsb.overAt)
}

/** The times after `from` at which the turn can change in a recorded stretch (ms), in order. */
function turnChanges({ adsb, others }: PlayedTurns, from: number): number[] {
  const times = [
    ...adsb.flatMap(({ receivedAt, overAt }) => [receivedAt, overAt]),
    ...others.flatMap(({ receivedAt, heardAt, overAt }) => [
      receivedAt,
      heardAt + VNAS_PREFERENCE_THRESHOLD_MS,
      overAt,
    ]),
  ]
  return [...new Set(times.filter((time) => time > from && Number.isFinite(time)))].sort((a, b) => a - b)
}

/** Whether the turn a frame at `now` has in a recorded stretch lasts until the aircraft's removal. */
export function isLastTurn(turns: PlayedTurns, now: number): boolean {
  const isOthers = isOthersTurnPlayed(turns, now)
  const changes = turnChanges(turns, now).filter((time) => time < turns.removedAt)
  return changes.every((time) => isOthersTurnPlayed(turns, time) === isOthers)
}

/**
 * When live could draw an aircraft of a stretch with both first (ms): once the one whose turn it is stands, or has a second
 * report, since held at its first a moving one would hang in the air.
 */
export function firstDrawnAt(stretch: AircraftObservation[]): number {
  const turns = playedTurnsOf(stretch)
  const { observedAt, heardAt } = stretch[0]
  // Two copies of one aircraft at the start of a file that was cut: it had more than one report by then
  const atStart = stretch.filter((sample) => sample.observedAt === observedAt)
  if (heardAt !== undefined && Math.max(atStart.filter(isAdsb).length, atStart.filter(isOther).length) > 1)
    return observedAt
  const isDrawn = (now: number) => {
    const received = (isOthersTurnPlayed(turns, now) ? turns.others : turns.adsb).filter((one) => one.receivedAt <= now)
    return received.length > 1 || received.some(({ isMoving }) => !isMoving)
  }
  return turnChanges(turns, Number.NEGATIVE_INFINITY).find(isDrawn) ?? Number.POSITIVE_INFINITY
}
