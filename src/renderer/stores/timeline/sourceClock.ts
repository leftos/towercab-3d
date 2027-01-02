/**
 * The clock of the source whose aircraft are all drawn at one moment (FIXED_DELAY_SOURCES): how far the feed's own time
 * lies from this PC's, taken from the answers as they come in. It is one for the whole source, so no aircraft's display
 * time hangs on its own samples, and an error of this PC's clock cancels out. With it goes how far behind that clock they are
 * drawn: the source's display delay, longer while several airports take turns in a long round. The window that polls works it
 * out; an inset or a browser takes it over from the samples it is sent.
 *
 * The module imports no store.
 */
import {
  CLOCK_STEP_OFFSET_TOLERANCE_MS,
  DYNAMIC_DELAY_MAX_MS,
  FIXED_DELAY_SOURCES,
  SOURCE_CLOCK_RATE_MS_PER_S,
  SOURCE_CLOCK_START_MS,
  SOURCE_CLOCK_STEP_MS,
  SOURCE_CLOCK_WINDOW_MS,
  SOURCE_DISPLAY_DELAYS,
} from '@/constants'
import type { AircraftObservation } from '@/types/aircraft-timeline'

/** The round the source's own delay (SOURCE_DISPLAY_DELAYS) covers (ms): that of one airport */
const ROUND_IN_DELAY_MS = 2000

/**
 * How far this window's delay may lie from the polling window's before it is taken over at once (ms): more than their samples'
 * different ways here make of a slide, too little to see between two windows
 */
const DELAY_APART_MAX_MS = 100

/**
 * How much longer than the first told round a shorter delay is still taken at once (ms): by a round and this, every airport has
 * been asked again, and nothing of a slow first request is left in what the poller tells
 */
const SETTLE_MARGIN_MS = 2000

/** One answer of the feed */
interface Answer {
  receivedAt: number
  /** The feed's time less this PC's as it came (ms). Lateness only ever makes it smaller */
  offsetMs: number
  /** How long a round of the poller took then (ms), when the answer tells */
  roundMs?: number
  /** The delay of the window that polls as it came there (ms), in a window that was sent it */
  sentDelayMs?: number
}

/** A value on its way to its target, which it had `fromMs` of at `since`; it moves by SOURCE_CLOCK_RATE_MS_PER_S */
interface Slide {
  fromMs: number
  since: number
  targetMs: number
}

/** The delay, and the end of the time after the first told round in which a shorter one is taken at once */
interface Delay extends Slide {
  /** Null while no round was told: there is no delay of a round to slide from */
  settlesUntilMs: number | null
}

interface SourceClock {
  /** The answers that count, in the order received */
  answers: Answer[]
  /** When the source's first answer was received; null once its start is over */
  startedAt: number | null
  offset: Slide
  /** How far behind the clock the source's aircraft are drawn */
  delay: Delay
}

let clock: SourceClock | null = null

/** The clock before its last answer, for a sample that turns out to be of that answer too */
let beforeLastAnswer: SourceClock | null = null

/** The offset of a sample's answer (ms), by its position's own time when the answer's is not known. */
export function answerOffsetMs({ answeredAt, observedAt, receivedAt }: AircraftObservation): number {
  return (answeredAt ?? observedAt) - receivedAt
}

/** What a slide has come to at `now`. */
function movedValue({ fromMs, since, targetMs }: Slide, now: number): number {
  const reachMs = (Math.max(0, now - since) / 1000) * SOURCE_CLOCK_RATE_MS_PER_S
  return Math.max(fromMs - reachMs, Math.min(fromMs + reachMs, targetMs))
}

/** The delay for a round so long (ms): the source's own and what the round takes beyond ROUND_IN_DELAY_MS, up to a limit. */
function delayForRound(roundMs: number): number {
  return Math.min(DYNAMIC_DELAY_MAX_MS, SOURCE_DISPLAY_DELAYS.adsb + Math.max(0, roundMs - ROUND_IN_DELAY_MS))
}

/** The end set by the first told round, which this one is when there is none yet; a later one does not move it. */
function settlingEnd(before: Delay | undefined, now: number, roundMs: number): number {
  return before?.settlesUntilMs ?? now + roundMs + SETTLE_MARGIN_MS
}

/**
 * The delay after an answer in the window that polls. The first that tells its round takes the delay to its target at once.
 * Until that round and SETTLE_MARGIN_MS have passed, so does one that gives a shorter delay than the one in force; a longer
 * one slides, and after that time every one does. An answer without a round leaves the delay on its way.
 */
function delayWorkedOut(before: Delay | undefined, { receivedAt: now, roundMs }: Answer): Delay {
  if (roundMs === undefined) {
    if (before) return { ...before, fromMs: movedValue(before, now), since: now }
    return {
      fromMs: SOURCE_DISPLAY_DELAYS.adsb,
      since: now,
      targetMs: SOURCE_DISPLAY_DELAYS.adsb,
      settlesUntilMs: null,
    }
  }
  const targetMs = delayForRound(roundMs)
  const settlesUntilMs = settlingEnd(before, now, roundMs)
  if (!before || before.settlesUntilMs === null) return { fromMs: targetMs, since: now, targetMs, settlesUntilMs }
  const inForceMs = movedValue(before, now)
  const isAtOnce = now <= before.settlesUntilMs && targetMs < inForceMs
  return { fromMs: isAtOnce ? targetMs : inForceMs, since: now, targetMs, settlesUntilMs }
}

/**
 * The delay after an answer that came with the one of the window that polls. It is taken over at once when this window has
 * none or another (DELAY_APART_MAX_MS). Between answers it goes where the other goes: to the target of its round, or while no
 * round was told, to what was sent last.
 */
function delayTakenOver(before: Delay | undefined, { receivedAt: now, roundMs }: Answer, sentMs: number): Delay {
  const ownMs = before ? movedValue(before, now) : Number.NaN
  const isSame = Math.abs(ownMs - sentMs) <= DELAY_APART_MAX_MS
  const fromMs = isSame ? ownMs : sentMs
  if (roundMs !== undefined) {
    return { fromMs, since: now, targetMs: delayForRound(roundMs), settlesUntilMs: settlingEnd(before, now, roundMs) }
  }
  if (isSame && before && before.settlesUntilMs !== null) return { ...before, fromMs, since: now }
  return { fromMs, since: now, targetMs: sentMs, settlesUntilMs: null }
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
  const { receivedAt: now, offsetMs, sentDelayMs } = answer
  const delay =
    sentDelayMs === undefined
      ? delayWorkedOut(before?.delay, answer)
      : delayTakenOver(before?.delay, answer, sentDelayMs)
  if (!before) {
    return { answers: [answer], startedAt: now, offset: { fromMs: offsetMs, since: now, targetMs: offsetMs }, delay }
  }
  const current = movedValue(before.offset, now)
  const previous = before.answers[before.answers.length - 1]
  const isSetForward = wasSetForward(previous, answer, current)
  const answers = isSetForward ? [previous, answer] : [...answersWithinWindow(before.answers, now), answer]
  const targetMs = Math.max(...answers.map((one) => one.offsetMs))
  const startedAt = startWithin(before.startedAt, now)
  const snaps = isSetForward || startedAt !== null || targetMs - current > SOURCE_CLOCK_STEP_MS
  return { answers, startedAt, offset: { fromMs: snaps ? targetMs : current, since: now, targetMs }, delay }
}

/** The longer of two rounds (ms), either of which may be missing. */
function longerRound(a: number | undefined, b: number | undefined): number | undefined {
  return a === undefined || b === undefined ? (a ?? b) : Math.max(a, b)
}

/**
 * Takes one sample's answer into the clock. Samples received together are of one answer, which has their largest offset,
 * their longest round and the delay sent with the newest.
 */
function noteAnswer(answer: Answer): void {
  const last = clock?.answers[clock.answers.length - 1]
  if (last?.receivedAt === answer.receivedAt) {
    const offsetMs = Math.max(answer.offsetMs, last.offsetMs)
    const roundMs = longerRound(answer.roundMs, last.roundMs)
    const sentDelayMs = answer.sentDelayMs ?? last.sentDelayMs
    if (offsetMs !== last.offsetMs || roundMs !== last.roundMs || sentDelayMs !== last.sentDelayMs) {
      clock = afterAnswer(beforeLastAnswer, { receivedAt: answer.receivedAt, offsetMs, roundMs, sentDelayMs })
    }
    return
  }
  beforeLastAnswer = clock
  clock = afterAnswer(clock, answer)
}

/**
 * Takes the answers that updates came in into the source's clock, in the order the feed gave them; those of other
 * sources are left out. The order holds also for updates grouped by aircraft, and when this PC's clock was set between.
 * Each sample is given the delay the source had as it was received (`drawnDelayMs`), which a replay and the windows it is
 * sent to go by. One that was sent here has it already, and the clock goes by that.
 */
export function noteAnswers(updates: { observation: AircraftObservation }[]): void {
  const samples = updates.map(({ observation }) => observation).filter(({ source }) => FIXED_DELAY_SOURCES.has(source))
  const givenAt = ({ answeredAt, receivedAt }: AircraftObservation) => answeredAt ?? receivedAt
  samples.sort((a, b) => givenAt(a) - givenAt(b) || a.receivedAt - b.receivedAt)
  for (const sample of samples) {
    const { receivedAt, roundMs, drawnDelayMs } = sample
    noteAnswer({ receivedAt, offsetMs: answerOffsetMs(sample), roundMs, sentDelayMs: drawnDelayMs })
    sample.drawnDelayMs ??= delayAt(receivedAt)
  }
}

/**
 * How far the feed's time lies from this PC's at `now` (ms), or null before the first answer. A stall leaves it: the
 * last offset never expires.
 */
export function offsetAt(now: number): number | null {
  return clock && movedValue(clock.offset, now)
}

/** How far behind the source's clock its aircraft are drawn at `now` (ms), all alike; its own delay before the first answer. */
export function delayAt(now: number): number {
  return clock ? movedValue(clock.delay, now) : SOURCE_DISPLAY_DELAYS.adsb
}

/** The same as a sample was received, read from the sample alone: its source's own delay in a file that does not tell. */
export function delayAtReceipt({ drawnDelayMs }: AircraftObservation): number {
  return drawnDelayMs ?? SOURCE_DISPLAY_DELAYS.adsb
}

/** Forgets every answer, as when the timelines are cleared. */
export function clearSourceClock(): void {
  clock = null
  beforeLastAnswer = null
}
