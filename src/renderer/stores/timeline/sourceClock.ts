/**
 * The clock of the source whose aircraft are all drawn at one moment (FIXED_DELAY_SOURCES): how far the feed's own time
 * lies from this PC's, taken from the answers as they come in. It is one for the whole source, so no aircraft's display
 * time hangs on its own samples, and an error of this PC's clock cancels out.
 *
 * The module imports no store.
 */
import {
  CLOCK_STEP_OFFSET_TOLERANCE_MS,
  FIXED_DELAY_SOURCES,
  SOURCE_CLOCK_RATE_MS_PER_S,
  SOURCE_CLOCK_START_MS,
  SOURCE_CLOCK_STEP_MS,
  SOURCE_CLOCK_WINDOW_MS,
} from '@/constants'
import type { AircraftObservation } from '@/types/aircraft-timeline'

/** One answer of the feed */
interface Answer {
  receivedAt: number
  /** The feed's time less this PC's as it came (ms). Lateness only ever makes it smaller */
  offsetMs: number
}

interface SourceClock {
  /** The answers that count, in the order received */
  answers: Answer[]
  /** When the source's first answer was received; null once its start is over */
  startedAt: number | null
  /** The offset at `since`, from which it moves to `targetMs` */
  offsetMs: number
  since: number
  targetMs: number
}

let clock: SourceClock | null = null

/** The clock before its last answer, for a sample that turns out to be of that answer too */
let beforeLastAnswer: SourceClock | null = null

/** The offset of a sample's answer (ms), by its position's own time when the answer's is not known. */
export function answerOffsetMs({ answeredAt, observedAt, receivedAt }: AircraftObservation): number {
  return (answeredAt ?? observedAt) - receivedAt
}

/** The clock's offset at `now`, on its way to the target. */
function movedOffset({ offsetMs, since, targetMs }: SourceClock, now: number): number {
  const reachMs = (Math.max(0, now - since) / 1000) * SOURCE_CLOCK_RATE_MS_PER_S
  return Math.max(offsetMs - reachMs, Math.min(offsetMs + reachMs, targetMs))
}

/**
 * Whether this PC's clock was set forward: two answers in a row lie over SOURCE_CLOCK_STEP_MS below the clock and within
 * CLOCK_STEP_OFFSET_TOLERANCE_MS of each other. A feed that stands still falls further behind with each answer instead.
 */
function wasSetForward(previous: Answer, answer: Answer, offsetMs: number): boolean {
  const isBelow = (one: Answer) => one.offsetMs < offsetMs - SOURCE_CLOCK_STEP_MS
  const isSame = Math.abs(answer.offsetMs - previous.offsetMs) <= CLOCK_STEP_OFFSET_TOLERANCE_MS
  return isSame && isBelow(previous) && isBelow(answer)
}

/** The answers that still count when one is received at `now`. One received later is from before the PC's clock was set back. */
function answersWithinWindow(answers: Answer[], now: number): Answer[] {
  return answers.filter(({ receivedAt }) => receivedAt <= now && now - receivedAt <= SOURCE_CLOCK_WINDOW_MS)
}

/** When the source started, if an answer received at `now` still belongs to its start, else null. */
function startWithin(startedAt: number | null, now: number): number | null {
  if (startedAt === null || now < startedAt || now - startedAt > SOURCE_CLOCK_START_MS) return null
  return startedAt
}

/** The clock after one more answer. */
function afterAnswer(before: SourceClock | null, answer: Answer): SourceClock {
  const { receivedAt: now, offsetMs } = answer
  if (!before) return { answers: [answer], startedAt: now, offsetMs, since: now, targetMs: offsetMs }
  const current = movedOffset(before, now)
  const previous = before.answers[before.answers.length - 1]
  const isSetForward = wasSetForward(previous, answer, current)
  const answers = isSetForward ? [previous, answer] : [...answersWithinWindow(before.answers, now), answer]
  const targetMs = Math.max(...answers.map((one) => one.offsetMs))
  const startedAt = startWithin(before.startedAt, now)
  const snaps = isSetForward || startedAt !== null || targetMs - current > SOURCE_CLOCK_STEP_MS
  return { answers, startedAt, offsetMs: snaps ? targetMs : current, since: now, targetMs }
}

/** Takes one sample's answer into the clock. Samples received together are of one answer, which has their largest offset. */
function noteAnswer(answer: Answer): void {
  const last = clock?.answers[clock.answers.length - 1]
  if (last?.receivedAt === answer.receivedAt) {
    if (answer.offsetMs > last.offsetMs) clock = afterAnswer(beforeLastAnswer, answer)
    return
  }
  beforeLastAnswer = clock
  clock = afterAnswer(clock, answer)
}

/**
 * Takes the answers that updates came in into the source's clock, in the order the feed gave them; those of other
 * sources are left out. The order holds also for updates grouped by aircraft, and when this PC's clock was set between.
 */
export function noteAnswers(updates: { observation: AircraftObservation }[]): void {
  const samples = updates.map(({ observation }) => observation).filter(({ source }) => FIXED_DELAY_SOURCES.has(source))
  const givenAt = ({ answeredAt, receivedAt }: AircraftObservation) => answeredAt ?? receivedAt
  samples.sort((a, b) => givenAt(a) - givenAt(b) || a.receivedAt - b.receivedAt)
  for (const sample of samples) noteAnswer({ receivedAt: sample.receivedAt, offsetMs: answerOffsetMs(sample) })
}

/**
 * How far the feed's time lies from this PC's at `now` (ms), or null before the first answer. A stall leaves it: the
 * last offset never expires.
 */
export function offsetAt(now: number): number | null {
  return clock && movedOffset(clock, now)
}

/** Forgets every answer, as when the timelines are cleared. */
export function clearSourceClock(): void {
  clock = null
  beforeLastAnswer = null
}
