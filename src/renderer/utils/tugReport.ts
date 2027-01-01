/**
 * What is said of the pushback tugs when asked: each one that is tracked, and why an aircraft has none. Asking changes
 * nothing of what is drawn or remembered.
 */

import { PUSH_LOOKAHEAD_MS, PUSH_START } from '@/constants/pushbackTug'
import type { AircraftObservation, AircraftTimeline } from '@/types/aircraft-timeline'
import type { DrawnAircraft } from '@/utils/aircraft/drawnAircraft'
import { headingDifference } from '@/utils/aircraft/geoMath'
import {
  hasBackwardStep,
  type Push,
  phaseOf,
  type TugKind,
  type TugPhase,
  type TugSource,
  tugKindOrReason,
} from '@/utils/aircraft/pushbackTug'
import { metersToDegreesLat, metersToDegreesLon } from '@/utils/cameraGeometry'
import type { NoseWheelRule } from '@/utils/gltf/types'
import { searchPush, type TrackedTug } from '@/utils/tugTracker'

/** One tracked tug */
export interface TugReport {
  callsign: string
  phase: TugPhase
  /** How long it has been in its phase */
  secondsIn: number
  kind: TugKind
  /** The feed that showed the push */
  source: TugSource
  /** The place of the placement's pin */
  latitude: number
  longitude: number
  /** Compass degrees the tug points, away from the aircraft */
  heading: number
  /** From the aircraft's drawn heading to the tug's, 0 when the tug stands straight ahead of the nose */
  angleToAircraftDeg: number
  /** From the hitch to the pin; null for the low tug */
  barLengthM: number | null
  opacity: number
  noseWheelRule: NoseWheelRule
  /** False while its model still loads and past the number of tugs a window draws */
  isDrawn: boolean
}

export type NoTugReason =
  | 'settingOff'
  | 'unknownCallsign'
  | 'notDrawnInView'
  | 'noPushFeed'
  | 'dimensionsLoading'
  | 'unknownType'
  | 'noTugForType'
  | 'tooShort'
  | 'notMovingBack'
  | 'headingNotTrue'
  | 'notOnGround'
  | 'onRunway'
  | 'runwaysLoading'
  | 'movedTooLittle'
  | 'notNow'
  | 'modelLoading'
  | 'noseUnknown'

export interface WhyNoTug {
  hasTug: boolean
  /** Null when it has one */
  reason: NoTugReason | null
}

/** What is known of an aircraft while the setting is on */
export interface TugSearchFacts {
  isSettingOn: true
  /** Null when no feed has the callsign */
  timeline: Pick<AircraftTimeline, 'observations' | 'metadata'> | null
  /** Whether its tug is tracked in this frame */
  isTracked: boolean
  /** The aircraft as the frame shows it, or null when it does not */
  aircraft: Pick<DrawnAircraft, 'displayTime' | 'isStandIn'> | null
  areDimensionsLoaded: boolean
  areRunwaysLoaded: boolean
  /** True for every time while the runways are not loaded */
  isOnRunwayAt: (time: number) => boolean
  /** The samples the tracker holds of it, or null when it holds none: the timeline's are then searched */
  heldSamples: AircraftObservation[] | null
}

export type NoTugFacts = { isSettingOn: false } | TugSearchFacts

/** The place of a tug's pin, written into `result` */
export function pinPlace(
  { placement, pose }: Pick<TrackedTug, 'placement' | 'pose'>,
  result: { latitude: number; longitude: number },
): void {
  result.latitude = pose.latitude + metersToDegreesLat(placement.pin.northM)
  result.longitude = pose.longitude + metersToDegreesLon(placement.pin.eastM, pose.latitude)
}

interface ReportedTug {
  callsign: string
  tug: TrackedTug
  aircraftHeading: number
  isDrawn: boolean
}

/** The report of one tracked tug */
export function tugReport({ callsign, tug, aircraftHeading, isDrawn }: ReportedTug): TugReport {
  const { phase, secondsIn, kind, source, noseWheelRule, placement } = tug
  const { tugHeading: heading, barLengthM, opacity } = placement
  const report: TugReport = {
    callsign,
    phase,
    secondsIn,
    kind,
    source,
    latitude: 0,
    longitude: 0,
    heading,
    angleToAircraftDeg: headingDifference(aircraftHeading, heading),
    barLengthM,
    opacity,
    noseWheelRule,
    isDrawn,
  }
  pinPlace(tug, report)
  return report
}

const showsPushes = ({ source }: AircraftObservation) => Object.hasOwn(PUSH_START, source)

/** Why the aircraft's feeds or type give it no tug, or null when they allow one */
function typeReason(
  { areDimensionsLoaded }: TugSearchFacts,
  samples: AircraftObservation[],
  { aircraftType }: AircraftTimeline['metadata'],
): NoTugReason | null {
  if (!samples.some(showsPushes)) return 'noPushFeed'
  if (!areDimensionsLoaded) return 'dimensionsLoading'
  const kind = tugKindOrReason(aircraftType)
  return kind === 'towBar' || kind === 'towbarless' ? null : kind
}

/** Why a push that is found has no tug tracked */
function foundReason(push: Push, { displayTime, isStandIn }: NonNullable<TugSearchFacts['aircraft']>): NoTugReason {
  if (!phaseOf(push, displayTime)) return 'notNow'
  return isStandIn ? 'modelLoading' : 'noseUnknown'
}

/**
 * Why the samples give no tug, told by which of the facts has to be another for a push to be found. Each search keeps
 * what the ones before it changed: the runway, then the headings, then the ground flag.
 */
function pushReason(
  { isOnRunwayAt, areRunwaysLoaded }: TugSearchFacts,
  samples: AircraftObservation[],
  aircraft: NonNullable<TugSearchFacts['aircraft']>,
): NoTugReason {
  if (!hasBackwardStep(samples)) return 'notMovingBack'
  const upTo = aircraft.displayTime + PUSH_LOOKAHEAD_MS
  const push = searchPush(samples, upTo, isOnRunwayAt)
  if (push) return foundReason(push, aircraft)
  const offRunway = () => false
  if (searchPush(samples, upTo, offRunway)) return areRunwaysLoaded ? 'onRunway' : 'runwaysLoading'
  const headed = samples.map((sample) => ({ ...sample, headingIsTrue: true }))
  if (searchPush(headed, upTo, offRunway)) return 'headingNotTrue'
  const grounded = headed.map((sample) => ({ ...sample, onGround: null }))
  return searchPush(grounded, upTo, offRunway) ? 'notOnGround' : 'movedTooLittle'
}

const none = (reason: NoTugReason): WhyNoTug => ({ hasTug: false, reason })

/**
 * Whether an aircraft has a tug and, when it has none, the first reason that holds.
 *
 * Args:
 *   facts: What is known of the aircraft.
 */
export function whyNoTug(facts: NoTugFacts): WhyNoTug {
  if (!facts.isSettingOn) return none('settingOff')
  const { timeline, isTracked, aircraft } = facts
  if (!timeline) return none('unknownCallsign')
  if (isTracked) return { hasTug: true, reason: null }
  if (!aircraft) return none('notDrawnInView')
  // No search reads further than this, so a push that comes later in a recording says nothing yet
  const upTo = aircraft.displayTime + PUSH_LOOKAHEAD_MS
  const samples = (facts.heldSamples ?? timeline.observations).filter(({ observedAt }) => observedAt <= upTo)
  return none(typeReason(facts, samples, timeline.metadata) ?? pushReason(facts, samples, aircraft))
}
