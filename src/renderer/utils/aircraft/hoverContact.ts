/**
 * The contact rule of the types that hover (`isHoveringType`), and the height they are drawn at out of contact.
 *
 * A hover and a parked helicopter both read 0 kt, so speed cannot tell them apart. The height above ground of an aircraft
 * on its gear is almost noiseless, still or rolling, while a hover flown by hand moves by half a foot or more: a steady
 * height is the ground signal. The height read during a steady run is the aircraft's resting height, and contact is
 * decided over it, unless the aircraft was read much lower before: then the steady height is a hover's.
 *
 * vNAS sends nothing for an aircraft that stands still, so the silence after a stopped sample reads as its height going
 * on. A hand-flown hover can meet a dropout that looks the same, so a resting height read across a silence stays open
 * until the samples after it confirm it, or show a hover and give back the one before.
 *
 * The rules are pure: contact follows from the samples up to the display time and the silence since, so a seek, which
 * reads them again from the first one held, gives the answer playing to that instant gives. The memory is kept in
 * `hooks/interpolation/hoverState`. Heights are raw heights above ground in metres.
 */

import type { AircraftObservation } from '@/types/aircraft-timeline'

/**
 * Contact is entered below this height over the resting height (0.5 ft). Over the largest range of a standing
 * fixed-wing aircraft's height in a recorded session (0.42 ft); an estimate for helicopters
 */
export const HOVER_ENTER_HEIGHT_METERS = 0.5 * 0.3048

/**
 * Contact is left above this height over the resting height (1.5 ft): under the 2 ft skid height of a normal hover
 * (FAA-H-8083-21B, chapter 9)
 */
export const HOVER_LEAVE_HEIGHT_METERS = 1.5 * 0.3048

/** The fewest samples in the steady run a resting height is taken from: an estimate */
export const HOVER_STEADY_MIN_SAMPLES = 3

/** The steady run spans at least this long (ms): an estimate, longer than a hand-flown hover holds one height */
export const HOVER_STEADY_SPAN_MS = 5000

/**
 * A run this long (ms) is the resting height even far over the lowest height read, while none is known: an estimate. An
 * F16 in a recorded session read 10.0 ft at first sight and stood at 15.1 to 15.5 ft
 */
export const HOVER_LONG_STEADY_SPAN_MS = 30_000

/**
 * The most a steady run's height moves (0.25 ft): eight times the 99th percentile measured on standing fixed-wing
 * aircraft (0.03 ft), and under the 0.5 to 2 ft a hand-flown hover is estimated to move
 */
export const HOVER_STEADY_RANGE_METERS = 0.25 * 0.3048

/** Samples this far apart (ms) have a silence between them: an estimate, over vNAS's 1 s cadence and its jitter */
export const HOVER_SILENCE_MIN_MS = 2000

/** Above this height (16 ft) no aircraft is taken as standing: the limit fixed-wing resting heights are learned under */
export const HOVER_MAX_REST_METERS = 16 * 0.3048

/** Slower than this (kt), an aircraft first seen low is taken as standing: the limit resting heights are learned under */
export const HOVER_STANDING_MAX_SPEED_KTS = 5

/**
 * An aircraft taken as standing on its first sample leaves the ground once samples this close in time (ms) differ by
 * more than HOVER_UNSTEADY_RANGE_METERS: an estimate
 */
export const HOVER_UNSTEADY_SPAN_MS = 5000

/** See HOVER_UNSTEADY_SPAN_MS (0.5 ft): over every standing run measured on fixed-wing aircraft (0.42 ft) */
export const HOVER_UNSTEADY_RANGE_METERS = 0.5 * 0.3048

/** Up to this height above ground (100 ft, the top of an air taxi in AIM 4-3-17) the drawn height is the reported one: an estimate */
export const HOVER_FADE_START_METERS = 100 * 0.3048

/** From this height above ground (300 ft) the reported altitude is drawn: an estimate */
export const HOVER_FADE_END_METERS = 300 * 0.3048

// The range tests compare with this tolerance (m), so a run that moves exactly the limit passes
const RANGE_TOLERANCE_METERS = 1e-6 * 0.3048

/** One sample with a height above ground */
export interface HoverSample {
  /** Observed time (ms) */
  at: number
  height: number
  speedKts: number
  /** Whether the aircraft stands after it, so the silence after it means that nothing changed */
  stands: boolean
  /** Whether it lies away from the sample before it, so the silence between them was a dropout and told nothing */
  moved: boolean
}

/** What a sample says about the silence on either side of it */
export type SilenceAround = Pick<HoverSample, 'stands' | 'moved'>

/** The observed times (ms) of the samples at which an aircraft took another type; -Infinity while it has not */
export interface HoverBounds {
  /** Samples before this are of a type that does not hover, and never read */
  samplesFrom: number
  /** A resting height from this sample or an earlier one may be another hovering type's, and may be replaced */
  typeFrom: number
}

/** A resting height and where it comes from */
interface HoverRest {
  /** The resting height a steady run gave, or null before one */
  rest: number | null
  /** Observed time (ms) of the newest sample in the last steady run that gave it, -Infinity before one */
  restAt: number
  /** What a resting height read across a silence replaced, until samples confirm that one; null while none is open */
  replaced: Pick<HoverRest, 'rest' | 'restAt'> | null
}

/** What the rule knows after a sample */
export interface HoverContact extends HoverRest {
  /** The first sample's height while the aircraft is taken as standing on it alone, else null */
  provisionalRest: number | null
  inContact: boolean
  /** The lowest height read, over which no short steady run is a resting height while none is known */
  lowest: number
  /**
   * The newest samples since the last dropout the aircraft moved through, oldest first: the shortest run that can be a
   * long steady one, or all while they are too few
   */
  recent: readonly HoverSample[]
}

/** The rule's answer for the samples read so far, and which they are */
export interface HoverMemory {
  contact: HoverContact
  /** Observed times (ms) of the first and the newest sample read */
  firstAt: number
  lastAt: number
}

/** The shortest run of at least `minSamples` samples ending at the newest that spans `spanMs`, or null. */
function runSpanning(
  samples: readonly HoverSample[],
  spanMs: number,
  minSamples: number,
): readonly HoverSample[] | null {
  const newestAt = samples[samples.length - 1].at
  for (let start = samples.length - minSamples; start >= 0; start--) {
    if (newestAt - samples[start].at >= spanMs) return samples.slice(start)
  }
  return null
}

function heightRange(samples: readonly HoverSample[]): number {
  const heights = samples.map((s) => s.height)
  return Math.max(...heights) - Math.min(...heights)
}

function isSteady(samples: readonly HoverSample[]): boolean {
  return heightRange(samples) <= HOVER_STEADY_RANGE_METERS + RANGE_TOLERANCE_METERS
}

/** The second-lowest height of a run that is steady and nowhere over a ceiling, else null. */
function steadyHeight(run: readonly HoverSample[] | null, ceiling: number): number | null {
  if (run === null || !isSteady(run) || run.some((s) => s.height > ceiling)) return null
  return secondLowestOf(run)
}

function secondLowestOf(run: readonly HoverSample[]): number {
  return run.map((s) => s.height).sort((a, b) => a - b)[1]
}

/** Whether a height moved no more than an aircraft standing or hovering still does. */
export function isLevelStep(from: number, to: number): boolean {
  return Math.abs(to - from) <= HOVER_UNSTEADY_RANGE_METERS + RANGE_TOLERANCE_METERS
}

/**
 * The highest a short steady run is a resting height at: the leaving height over the one known, or over the lowest
 * height read while none is.
 */
function restCeiling({ rest, lowest }: Pick<HoverContact, 'rest' | 'lowest'>): number {
  return Math.min(HOVER_MAX_REST_METERS, (rest ?? lowest) + HOVER_LEAVE_HEIGHT_METERS)
}

/** The resting height a steady run gives: open while a silence is part of the run, confirmed otherwise. */
function settledOn(
  { rest, restAt, replaced }: HoverRest,
  steady: number,
  run: readonly HoverSample[],
  newestAt: number,
): HoverRest {
  const holdsSilence = run.some((s, i) => i > 0 && s.at - run[i - 1].at >= HOVER_SILENCE_MIN_MS)
  const before = replaced ?? (rest === steady ? null : { rest, restAt })
  return { rest: steady, restAt: newestAt, replaced: holdsSilence ? before : null }
}

/** The resting height a run gives when it is steady and nowhere over a ceiling (`settledOn`), else null. */
function restOnRun(
  known: HoverRest,
  run: readonly HoverSample[] | null,
  ceiling: number,
  newestAt: number,
): HoverRest | null {
  const steady = steadyHeight(run, ceiling)
  return run === null || steady === null ? null : settledOn(known, steady, run, newestAt)
}

/** The samples that count towards a run: while a resting height is open, only those since it was read. */
function countedSamples({ replaced, restAt }: HoverRest, samples: readonly HoverSample[]): readonly HoverSample[] {
  return replaced === null ? samples : samples.filter((s) => s.at > restAt)
}

/** The samples a steady run is looked for in, the silence after the newest one being one more of them */
interface RunSource {
  samples: readonly HoverSample[]
  /** The fewest samples in a run */
  minSamples: number
  /** Observed time (ms) of the newest sample itself */
  newestAt: number
}

/**
 * The resting height after these samples, and the time of the run that gave it. A steady low run confirms one, or moves
 * it, when nowhere over `restCeiling` (a slope, a pad). A steady run higher than that is a hover, unless it lasts
 * HOVER_LONG_STEADY_SPAN_MS and no resting height is known, or only one from before the aircraft's type changed. In
 * contact the resting height also follows any run down.
 */
function restAfter(contact: HoverContact, { samples, minSamples, newestAt }: RunSource, typeFrom: number): HoverRest {
  const { rest, restAt, replaced, inContact } = contact
  const run = runSpanning(samples, HOVER_STEADY_SPAN_MS, minSamples)
  if (run === null) return { rest, restAt, replaced }
  const settled = restOnRun(contact, run, restCeiling(contact), newestAt)
  if (settled !== null) return settled
  if (rest === null || restAt <= typeFrom) {
    const longRun = runSpanning(samples, HOVER_LONG_STEADY_SPAN_MS, minSamples)
    const long = restOnRun(contact, longRun, HOVER_MAX_REST_METERS, newestAt)
    if (long !== null) return long
  }
  return { rest: rest !== null && inContact ? Math.min(rest, secondLowestOf(run)) : rest, restAt, replaced }
}

/**
 * Whether an aircraft taken as standing on its first sample still is: no higher, and its height still over the newest
 * samples read, across a dropout too.
 */
function staysProvisional(provisionalRest: number, sample: HoverSample, read: readonly HoverSample[]): boolean {
  if (sample.height - provisionalRest > HOVER_LEAVE_HEIGHT_METERS) return false
  const close = read.filter((s) => sample.at - s.at <= HOVER_UNSTEADY_SPAN_MS)
  return heightRange(close) <= HOVER_UNSTEADY_RANGE_METERS + RANGE_TOLERANCE_METERS
}

/** Contact at a height above ground, between the newest sample read and the next. */
export function hoverContactAt({ rest, provisionalRest, inContact }: HoverContact, height: number): boolean {
  if (rest !== null) {
    const overRest = height - rest
    return inContact ? overRest <= HOVER_LEAVE_HEIGHT_METERS : overRest < HOVER_ENTER_HEIGHT_METERS
  }
  return provisionalRest !== null && height - provisionalRest <= HOVER_LEAVE_HEIGHT_METERS
}

/** What the rule knows after the first sample: standing on it when slow and low, else in the air. */
function firstContact(sample: HoverSample): HoverContact {
  const { height, speedKts } = sample
  const stands = height <= HOVER_MAX_REST_METERS && speedKts < HOVER_STANDING_MAX_SPEED_KTS
  return {
    rest: null,
    restAt: Number.NEGATIVE_INFINITY,
    replaced: null,
    provisionalRest: stands ? height : null,
    inContact: stands,
    lowest: height,
    recent: [sample],
  }
}

/**
 * The samples that count (`countedSamples`) with the newest one's height going on to a time (ms), or null when it does not
 * show a standing aircraft.
 */
function throughSilence(contact: HoverContact, time: number): readonly HoverSample[] | null {
  const { recent } = contact
  const newest = recent[recent.length - 1]
  if (!newest.stands || newest.height > HOVER_MAX_REST_METERS || time <= newest.at) return null
  return [...countedSamples(contact, recent), { ...newest, at: time }]
}

// Through a silence the newest sample and its height going on are a run of their own
const SILENT_RUN_MIN_SAMPLES = 2

/**
 * What the rule knows at a display time (ms), in the silence after its newest sample: when the aircraft stands low after
 * that one, the silence is part of the steady run.
 *
 * @param contact - What it knew after the newest sample
 * @param time - The display time (ms)
 * @param typeFrom - See `HoverBounds`
 * @returns `contact` itself when the silence tells nothing
 */
export function hoverContactInSilence(contact: HoverContact, time: number, typeFrom: number): HoverContact {
  const samples = throughSilence(contact, time)
  if (samples === null) return contact
  const newest = contact.recent[contact.recent.length - 1]
  const source = { samples, minSamples: SILENT_RUN_MIN_SAMPLES, newestAt: newest.at }
  const found = restAfter(contact, source, typeFrom)
  if (found.rest === contact.rest && found.restAt === contact.restAt) return contact
  const next = { ...contact, ...found, provisionalRest: null }
  return { ...next, inContact: hoverContactAt(next, newest.height) }
}

/**
 * What the silence before a sample leaves. A resting height its short steady run gave stays whatever the sample reads:
 * the aircraft stood there. One that took the long run may have been a still hover's, so it stays only when the sample
 * is level with it (`isLevelStep`). A sample the aircraft moved to shows a dropout, which told nothing.
 */
function afterSilenceBefore(sample: HoverSample, contact: HoverContact, typeFrom: number): HoverContact {
  if (sample.moved) return contact
  const silent = hoverContactInSilence(contact, sample.at, typeFrom)
  if (silent.rest === null || silent.rest <= restCeiling(contact)) return silent
  return isLevelStep(silent.rest, sample.height) ? silent : contact
}

/**
 * What the samples since a silence make of the resting height read across it. One over the leaving height is a liftoff,
 * which keeps it. In a run of HOVER_STEADY_SPAN_MS whose newest sample stands over half a foot above its lowest
 * (`isLevelStep`) the aircraft hovers, and what it replaced is the resting height again. The newest is compared, not the
 * range, so a descent that goes on after the silence stays on the ground.
 *
 * @param found - The resting height after the newest sample
 * @param since - The samples that count (`countedSamples`), the newest among them
 */
function openRestAfter(found: HoverRest, since: readonly HoverSample[]): HoverRest {
  const { rest, replaced } = found
  if (replaced === null || rest === null) return found
  const { height } = since[since.length - 1]
  if (height - rest > HOVER_LEAVE_HEIGHT_METERS) return { ...found, replaced: null }
  const run = runSpanning(since, HOVER_STEADY_SPAN_MS, HOVER_STEADY_MIN_SAMPLES)
  if (run === null || isLevelStep(Math.min(...run.map((s) => s.height)), height)) return found
  return { ...replaced, replaced: null }
}

/** Whether a sample ends a dropout: the aircraft moved through a silence before it. No steady run crosses one. */
function endsDropout(sample: HoverSample, last: HoverContact): boolean {
  return sample.moved && sample.at - last.recent[last.recent.length - 1].at >= HOVER_SILENCE_MIN_MS
}

/** What the rule knows after one more sample. */
export function hoverContactAfter(last: HoverContact | null, sample: HoverSample, typeFrom: number): HoverContact {
  if (last === null) return firstContact(sample)
  const previous = { ...afterSilenceBefore(sample, last, typeFrom), lowest: Math.min(last.lowest, sample.height) }
  const read = [...previous.recent, sample]
  const samples = endsDropout(sample, last) ? [sample] : read
  const recent = runSpanning(samples, HOVER_LONG_STEADY_SPAN_MS, HOVER_STEADY_MIN_SAMPLES) ?? samples
  const counted = countedSamples(previous, recent)
  const source = { samples: counted, minSamples: HOVER_STEADY_MIN_SAMPLES, newestAt: sample.at }
  const { rest, restAt, replaced } = openRestAfter(restAfter(previous, source, typeFrom), counted)
  const { provisionalRest: held } = previous
  const provisionalRest = rest === null && held !== null && staysProvisional(held, sample, read) ? held : null
  const next = { ...previous, rest, restAt, replaced, provisionalRest, recent }
  return { ...next, inContact: hoverContactAt(next, sample.height) }
}

/** Whether a sample is one the memory has not read, observed up to the display time. */
function isNextSample(memory: HoverMemory, at: number, displayTime: number): boolean {
  return at > memory.lastAt && at <= displayTime
}

/** The memory after one more sample. */
function withSample(memory: HoverMemory | null, sample: HoverSample, typeFrom: number): HoverMemory {
  const contact = hoverContactAfter(memory?.contact ?? null, sample, typeFrom)
  return { contact, firstAt: memory?.firstAt ?? sample.at, lastAt: sample.at }
}

/**
 * The memory at a display time: the samples observed up to it that `previous` has not read, read in turn. Before the
 * first sample's time that sample is read, since it is the one drawn.
 *
 * @param previous - The memory to go on from, or null to read from the first sample held
 * @param observations - The observations the aircraft is shown from, oldest first
 * @param displayTime - The displayed instant (ms)
 * @param bounds - Which samples are the aircraft's under its type
 * @param silenceAt - What the observation at an index says about the silence around it
 * @returns The memory (`previous` itself when nothing is new), or null while no observation carries a height
 */
export function hoverMemoryAt(
  previous: HoverMemory | null,
  observations: readonly AircraftObservation[],
  displayTime: number,
  { samplesFrom, typeFrom }: HoverBounds,
  silenceAt: (index: number) => SilenceAround,
): HoverMemory | null {
  let memory = previous
  for (const [index, { observedAt: at, heightAboveGround: height, groundspeed: speedKts }] of observations.entries()) {
    if (height === undefined || at < samplesFrom) continue
    if (memory !== null && !isNextSample(memory, at, displayTime)) continue
    memory = withSample(memory, { at, height, speedKts, ...silenceAt(index) }, typeFrom)
  }
  return memory
}

/** The share of the drawn height the height above ground decides, the reported altitude deciding the rest. */
export function hoverHeightShare(height: number): number {
  const span = HOVER_FADE_END_METERS - HOVER_FADE_START_METERS
  return Math.min(1, Math.max(0, (HOVER_FADE_END_METERS - height) / span))
}
