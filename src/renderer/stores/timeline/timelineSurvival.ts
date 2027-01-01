/**
 * Whether an aircraft that is no longer heard is kept, each source judged by its own silence: under one callsign ADS-B and
 * another source seldom have the same aircraft.
 */
import { AIRCRAFT_TIMEOUT, LISTED_AIRCRAFT_TIMEOUT_MS } from '@/constants'
import { adsbSilenceMs, adsbTimeLeftMs } from '@/stores/timeline/adsbStillness'
import { isNewestStopped } from '@/stores/timeline/vnasStillness'
import type { AircraftTimeline } from '@/types/aircraft-timeline'

/**
 * A timeline with the samples of all sources but ADS-B, received last when the last of those was; as it is without an
 * ADS-B sample.
 */
function withoutAdsb(timeline: AircraftTimeline): AircraftTimeline {
  const observations = timeline.observations.filter(({ source }) => source !== 'adsb')
  if (observations.length === timeline.observations.length) return timeline
  const lastReceivedAt = observations.reduce((last, obs) => Math.max(last, obs.receivedAt), Number.NEGATIVE_INFINITY)
  return { ...timeline, observations, lastReceivedAt }
}

/**
 * How much longer a timeline with no ADS-B samples is kept (ms), negative once it no longer is: for AIRCRAFT_TIMEOUT after
 * its last data, or after VATSIM listed it last (`lastListedAt`), when its newest stored observation is stopped
 * (`isNewestStopped`) or its last data came within LISTED_AIRCRAFT_TIMEOUT_MS. So a parked aircraft stays while it is
 * listed, and a moving one long enough for VATSIM's next newer report.
 */
function timeLeftWithoutAdsbMs(timeline: AircraftTimeline, now: number): number {
  const { callsign, observations, metadata, lastReceivedAt, lastListedAt } = timeline
  const heardUntil = lastReceivedAt + AIRCRAFT_TIMEOUT
  if (lastListedAt === null) return heardUntil - now
  const listedUntil = isNewestStopped(observations, callsign, metadata.aircraftType)
    ? lastListedAt + AIRCRAFT_TIMEOUT
    : Math.min(lastListedAt + AIRCRAFT_TIMEOUT, lastReceivedAt + LISTED_AIRCRAFT_TIMEOUT_MS)
  return Math.max(heardUntil, listedUntil) - now
}

/** How much longer the samples of the sources other than ADS-B keep a timeline by themselves (ms). */
export function othersKeptMs(timeline: AircraftTimeline, now: number): number {
  const others = withoutAdsb(timeline)
  return others.observations.length === 0 ? Number.NEGATIVE_INFINITY : timeLeftWithoutAdsbMs(others, now)
}

/**
 * The time until which the prune keeps a timeline, as judged at `now` (ms), earlier than `now` once it no longer is. Its
 * ADS-B samples keep it through their own silence (`adsbTimeLeftMs`), and those of the other sources by their own rule
 * (`timeLeftWithoutAdsbMs`), whichever is longer.
 */
export function keptUntil(timeline: AircraftTimeline, now: number): number {
  const newestAdsb = timeline.observations.findLast(({ source }) => source === 'adsb')
  if (!newestAdsb) return now + timeLeftWithoutAdsbMs(timeline, now)
  const adsbLeftMs = adsbTimeLeftMs(newestAdsb, adsbSilenceMs(newestAdsb, now))
  return now + Math.max(adsbLeftMs, othersKeptMs(timeline, now))
}

/** Whether the prune keeps a timeline (`keptUntil`). */
export function survivesPrune(timeline: AircraftTimeline, now: number): boolean {
  return keptUntil(timeline, now) >= now
}
