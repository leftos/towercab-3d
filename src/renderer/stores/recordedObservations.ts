/**
 * What a recording has of an aircraft's samples: those of its live timeline and those kept beside it
 * (`stores/droppedSamples.ts`), without the reports a live frame leaves out, and with the end of each run marked.
 *
 * The module imports no store.
 */
import { VNAS_PREFERENCE_THRESHOLD_MS } from '@/constants/aircraft-timeline'
import { STOPPED_SPEED_KTS } from '@/constants/flightPhase'
import type { AircraftObservation } from '@/types/aircraft-timeline'
import { lerp, lerpAngle } from '@/utils/geoMath'

/** Sorts samples by observed time, the order every timeline is kept in. */
export function byObservedAt(a: AircraftObservation, b: AircraftObservation): number {
  return a.observedAt - b.observedAt
}

/**
 * Whether an aircraft has one report only, and that one moves: it is not drawn before its second, since held at the
 * first it would hang in the air.
 *
 * Args:
 *   reports: How many reports have come.
 *   groundspeedKts: The speed the newest of them reports (kt).
 */
export function isLoneMovingReport(reports: number, groundspeedKts: number): boolean {
  return reports < 2 && groundspeedKts >= STOPPED_SPEED_KTS
}

/**
 * The stretches of a recorded list the aircraft was there in, one after another: a stretch ends with the sample the
 * aircraft was gone after. Each has its own reports, as live began a new timeline at the return: one of a source that
 * lags more can have been observed before the end of the stretch before. A list with one stretch is given as it is.
 */
export function stretchesOf(observations: AircraftObservation[]): AircraftObservation[][] {
  const stretches: AircraftObservation[][] = []
  let from = 0
  for (const [i, { sourceEnd }] of observations.entries()) {
    if (!sourceEnd?.gone || i === observations.length - 1) continue
    stretches.push(observations.slice(from, i + 1))
    from = i + 1
  }
  return [...stretches, from === 0 ? observations : observations.slice(from)]
}

/** A stretch the aircraft was there in, and when live drew it: by receipt, whatever order its samples were observed in. */
export interface Stretch {
  samples: AircraftObservation[]
  /** When the first of its samples was received (ms), as live began its timeline */
  startAt: number
  /** When live could draw it first (ms): from the start, or from the second receipt when the first is a moving report */
  drawnFrom: number
}

function asStretch(samples: AircraftObservation[]): Stretch {
  if (samples.length === 0) return { samples, startAt: Number.NEGATIVE_INFINITY, drawnFrom: Number.POSITIVE_INFINITY }
  const [first, second] = [...samples].sort((a, b) => a.receivedAt - b.receivedAt)
  const startAt = first.receivedAt
  if (!isLoneMovingReport(1, first.groundspeed)) return { samples, startAt, drawnFrom: startAt }
  return { samples, startAt, drawnFrom: second?.receivedAt ?? Number.POSITIVE_INFINITY }
}

const stretchesByList = new WeakMap<AircraftObservation[], Stretch[]>()

/** The stretches of a recorded list that no longer changes (`stretchesOf`), worked out once for it. */
export function playedStretches(observations: AircraftObservation[]): Stretch[] {
  const known = stretchesByList.get(observations)
  if (known) return known
  const stretches = stretchesOf(observations).map(asStretch)
  stretchesByList.set(observations, stretches)
  return stretches
}

/** The stretch live had by `now` (ms) of a recorded list (`playedStretches`): the last one started, or the first. */
export function stretchAt(observations: AircraftObservation[], now: number): Stretch {
  const stretches = playedStretches(observations)
  return stretches.findLast(({ startAt }) => startAt <= now) ?? stretches[0]
}

/** A sample moved to `at` (ms), where the aircraft was by then on the straight line to a later sample. */
function movedAlong(last: AircraftObservation, next: AircraftObservation, at: number): AircraftObservation {
  const t = (at - last.observedAt) / (next.observedAt - last.observedAt)
  const [fromHeight, toHeight] = [last.heightAboveGround, next.heightAboveGround]
  return {
    ...last,
    observedAt: at,
    receivedAt: at,
    latitude: lerp(last.latitude, next.latitude, t),
    longitude: lerp(last.longitude, next.longitude, t),
    altitude: lerp(last.altitude, next.altitude, t),
    heading: lerpAngle(last.heading, next.heading, t),
    ...(fromHeight !== undefined && toHeight !== undefined ? { heightAboveGround: lerp(fromHeight, toHeight, t) } : {}),
  }
}

/**
 * A stretch cut off at `startAt`. For its samples observed before that stand copies at `startAt`, 1 ms apart, and two
 * where it had two or more, so that it still has more than one report: with a sample after them, where the aircraft was
 * by then (`movedAlong`). With none it has been silent since and stands, so its last two are written where they were
 * with no speed, as live drew it.
 */
function cutAt(startAt: number, stretch: AircraftObservation[]): AircraftObservation[] {
  const inside = stretch.filter((obs) => obs.observedAt >= startAt)
  const before = stretch.filter((obs) => obs.observedAt < startAt).slice(-2)
  if (inside.length === 0) {
    return before.map((obs, i) => ({ ...obs, observedAt: startAt + i, receivedAt: startAt + i, groundspeed: 0 }))
  }
  const [next] = inside
  const last = before[before.length - 1]
  return [...before.map((_, i) => movedAlong(last, next, Math.min(startAt + i, next.observedAt))), ...inside]
}

/** A recorded list as a time from `startAt` (ms) on needs it, without the stretches that ended before; never emptied. */
export function samplesFrom(observations: AircraftObservation[], startAt: number): AircraftObservation[] {
  return stretchesOf(observations).flatMap((stretch, i, all) => {
    const endAt = stretch.at(-1)?.sourceEnd?.at ?? Number.POSITIVE_INFINITY
    return i < all.length - 1 && endAt < startAt ? [] : cutAt(startAt, stretch)
  })
}

/** Whether a sample is the last of a run the aircraft stood at the end of (`withRunEnd`), and so stood there until it. */
export function stoodUntilEnd({ sourceEnd, observedAt }: AircraftObservation): boolean {
  return sourceEnd !== undefined && sourceEnd.at > observedAt
}

/**
 * The samples of a stretch, by observed time, that a file plays after the end of the one before, at `goneAt`: those
 * observed after it. With none, the last sample stands just after the end, so that the aircraft is there again.
 */
function returnAfter(goneAt: number, stretch: AircraftObservation[]): AircraftObservation[] {
  const later = stretch.filter((obs) => obs.observedAt > goneAt)
  if (later.length > 0 || stretch.length === 0) return later
  return [{ ...stretch[stretch.length - 1], observedAt: goneAt + 1, receivedAt: goneAt + 1 }]
}

/**
 * A file's samples of an aircraft by observed time, the only time a file is played on. Reports of a return that were
 * observed before the aircraft left are left out while it has a later one (`returnAfter`), so nothing of the return is
 * drawn before it left, nor behind where it left.
 */
export function byPlayedTime(observations: AircraftObservation[]): AircraftObservation[] {
  const played: AircraftObservation[] = []
  let goneAt = Number.NEGATIVE_INFINITY
  for (const stretch of stretchesOf(observations)) {
    const samples = returnAfter(goneAt, [...stretch].sort(byObservedAt))
    for (const obs of samples) played.push(obs)
    goneAt = Math.max(goneAt, samples.at(-1)?.sourceEnd?.at ?? Number.NEGATIVE_INFINITY)
  }
  return played
}

/**
 * The observations less every other source's late report: one received after a vNAS sample observed later than it.
 * Observations are stored by observed time, so one pass from the newest keeps the least receive time of the vNAS
 * samples observed later than each report. A vNAS sample with the report's own observed time does not make it late.
 */
export function withoutLateReports(observations: AircraftObservation[]): AircraftObservation[] {
  const drawn: AircraftObservation[] = []
  let leastReceivedLater = Number.POSITIVE_INFINITY
  let instant = Number.POSITIVE_INFINITY
  let leastReceivedAtInstant = Number.POSITIVE_INFINITY
  for (let i = observations.length - 1; i >= 0; i--) {
    const obs = observations[i]
    if (obs.observedAt < instant) {
      leastReceivedLater = Math.min(leastReceivedLater, leastReceivedAtInstant)
      leastReceivedAtInstant = Number.POSITIVE_INFINITY
      instant = obs.observedAt
    }
    if (obs.source === 'vnas') {
      leastReceivedAtInstant = Math.min(leastReceivedAtInstant, obs.receivedAt)
      drawn.push(obs)
    } else if (obs.receivedAt <= leastReceivedLater) {
      drawn.push(obs)
    }
  }
  return drawn.reverse()
}

/**
 * The samples less every other source's report that lies between two vNAS samples of one run at most
 * VNAS_PREFERENCE_THRESHOLD_MS apart, which the preference for recent vNAS leaves out of a live frame. A run ends at a
 * sample with a `sourceEnd`.
 */
function withoutReportsInsideRuns(observations: AircraftObservation[]): AircraftObservation[] {
  const recorded: AircraftObservation[] = []
  let reports: AircraftObservation[] = []
  let runNewestAt = Number.NEGATIVE_INFINITY
  for (const obs of observations) {
    if (obs.source === 'vnas') {
      if (obs.observedAt - runNewestAt > VNAS_PREFERENCE_THRESHOLD_MS) recorded.push(...reports)
      reports = []
      recorded.push(obs)
      runNewestAt = obs.observedAt
    } else {
      reports.push(obs)
    }
    if (obs.sourceEnd) runNewestAt = Number.NEGATIVE_INFINITY
  }
  return [...recorded, ...reports]
}

/**
 * Args:
 *   kept: The samples kept beside the live timeline, stretch by stretch.
 *   live: The samples of the live timeline.
 *
 * Returns:
 *   The recorded list, to be drawn whole: its stretches (`stretchesOf`) one after another, each by observed time.
 */
export function recordedObservations(kept: AircraftObservation[], live: AircraftObservation[]): AircraftObservation[] {
  return stretchesOf([...kept, ...live]).flatMap((stretch) =>
    withoutReportsInsideRuns(withoutLateReports([...stretch].sort(byObservedAt))),
  )
}

/**
 * How an imported list is played.
 *
 * Args:
 *   observations: The file's samples, by observed time.
 *
 * Returns:
 *   The samples, drawn whole when a run in them has its end marked. So is a list of vNAS and another source, without the
 *   reports inside its vNAS runs: the preference for recent vNAS would hide the other reports up to 30 s past the last
 *   vNAS sample of the file.
 */
export function importedPlayback(observations: AircraftObservation[]): {
  observations: AircraftObservation[]
  drawnWhole: true | undefined
} {
  const hasVnas = observations.some((obs) => obs.source === 'vnas')
  const hasOther = observations.some((obs) => obs.source !== 'vnas')
  if (hasVnas && hasOther) return { observations: withoutReportsInsideRuns(observations), drawnWhole: true }
  return { observations, drawnWhole: observations.some((obs) => obs.sourceEnd) || undefined }
}

/**
 * The samples with the last one marked as the end of its run (`sourceEnd`), a copy: an aircraft that stood then was
 * there until `now`, on the clock of its samples, and any other until its last sample.
 */
export function withRunEnd(
  run: AircraftObservation[],
  end: { stood: boolean; gone: boolean },
  now: number,
): AircraftObservation[] {
  return run.map((obs, i) => {
    if (i !== run.length - 1) return obs
    const at = end.stood ? obs.observedAt + (now - obs.receivedAt) : obs.observedAt
    return { ...obs, sourceEnd: { at, gone: end.gone } }
  })
}
