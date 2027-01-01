// @vitest-environment node
/** What is said of a tracked tug, and why an aircraft has none. */
import { describe, expect, it, vi } from 'vitest'

vi.mock('@/services/AircraftDimensionsService', () => {
  const lengths: Record<string, number> = { B738: 39.5, C172: 8.3, DC3: 19.7 }
  const getDimensions = (type: string) => (lengths[type] ? { length: lengths[type], wingspan: 30 } : null)
  return { aircraftDimensionsService: { getDimensions } }
})

import type { AircraftObservation } from '@/types/aircraft-timeline'
import { metersToDegreesLat, metersToDegreesLon } from '@/utils/cameraGeometry'
import { type NoTugReason, type TugSearchFacts, tugReport, whyNoTug } from '@/utils/tugReport'
import type { TrackedTug } from '@/utils/tugTracker'

const T0 = Date.UTC(2026, 0, 1, 12)
const LAT = 37.6
const LON = -122.4
const M_PER_DEG = 111_320

interface Path {
  /** The second it starts to back */
  startS?: number
  /** How fast it backs from 10 s to 30 s */
  mps?: number
  /** How long it backs */
  pushS?: number
  source?: AircraftObservation['source']
  headingIsTrue?: boolean
}

/** Samples, one a second from T0, of an aircraft heading north that stands and then backs south */
function samplesOf({ startS = 10, mps = 1.39, pushS = 20, source = 'vnas', headingIsTrue = true }: Path = {}) {
  return Array.from({ length: 101 }, (_, s): AircraftObservation => {
    const backM = Math.min(pushS, Math.max(0, s - startS)) * mps
    return {
      latitude: LAT - backM / M_PER_DEG,
      longitude: LON,
      altitude: 3,
      heading: 0,
      groundspeed: 0,
      groundTrack: null,
      headingIsTrue,
      onGround: true,
      pitch: null,
      roll: null,
      verticalRate: null,
      observedAt: T0 + s * 1000,
      receivedAt: T0 + s * 1000,
      source,
      displayDelay: 0,
    }
  })
}

const timelineOf = (observations: AircraftObservation[], aircraftType: string | null = 'B738') => ({
  observations,
  metadata: { cid: 0, aircraftType, transponder: '', departure: '', arrival: '' },
})

const STANDING = samplesOf({ pushS: 0 })
const at = (second: number, isStandIn = false) => ({ displayTime: T0 + second * 1000, isStandIn })

/** An aircraft in its push, off any runway, shown by its own model */
const facts = (changed: Partial<TugSearchFacts> = {}): TugSearchFacts => ({
  isSettingOn: true,
  timeline: timelineOf(samplesOf()),
  isTracked: false,
  aircraft: at(20),
  areDimensionsLoaded: true,
  areRunwaysLoaded: true,
  isOnRunwayAt: () => false,
  heldSamples: null,
  ...changed,
})

const onRunway = { isOnRunwayAt: () => true }
const unturned = { timeline: timelineOf(samplesOf({ source: 'realtraffic', headingIsTrue: false })) }

const airborne = (observations: AircraftObservation[]) => observations.map((sample) => ({ ...sample, onGround: false }))
const inAir = { timeline: timelineOf(airborne(samplesOf())) }
const untrueInAir = { timeline: timelineOf(airborne(samplesOf({ source: 'realtraffic', headingIsTrue: false }))) }
/** VATSIM alone until the second 60 */
const vnasLater = samplesOf({ startS: 70 }).map(
  (sample, s): AircraftObservation => (s < 60 ? { ...sample, source: 'vatsim' } : sample),
)

const CASES: [string, Partial<TugSearchFacts>, NoTugReason][] = [
  ['no feed has the callsign', { timeline: null }, 'unknownCallsign'],
  ['the view does not show it', { aircraft: null }, 'notDrawnInView'],
  ['no feed of it shows pushes', { timeline: timelineOf(samplesOf({ source: 'vatsim' })) }, 'noPushFeed'],
  ['the dimensions are not loaded', { areDimensionsLoaded: false }, 'dimensionsLoading'],
  ['it has no type', { timeline: timelineOf(samplesOf(), null) }, 'unknownType'],
  ['its type has no length', { timeline: timelineOf(samplesOf(), 'ZZZZ') }, 'unknownType'],
  ['it is a rotorcraft', { timeline: timelineOf(samplesOf(), 'R44') }, 'noTugForType'],
  ['it is a tailwheel type', { timeline: timelineOf(samplesOf(), 'DC3') }, 'noTugForType'],
  ['it is short', { timeline: timelineOf(samplesOf(), 'C172') }, 'tooShort'],
  ['it stands', { timeline: timelineOf(STANDING) }, 'notMovingBack'],
  ['it backs on a runway', onRunway, 'onRunway'],
  ['the runways are not loaded', { ...onRunway, areRunwaysLoaded: false }, 'runwaysLoading'],
  ['its heading is not true', unturned, 'headingNotTrue'],
  ['it backs less than a push', { timeline: timelineOf(samplesOf({ mps: 0.5, pushS: 1 })) }, 'movedTooLittle'],
  ['its push is over', { aircraft: at(90) }, 'notNow'],
  ['a stand-in model shows it', { aircraft: at(20, true) }, 'modelLoading'],
  ['nothing else holds', {}, 'noseUnknown'],
  [
    'its push comes a minute after the drawn instant',
    { timeline: timelineOf(samplesOf({ startS: 70 })), aircraft: at(5) },
    'notMovingBack',
  ],
  [
    'the feed that shows its push begins after the drawn instant',
    { timeline: timelineOf(vnasLater), aircraft: at(5) },
    'noPushFeed',
  ],
  ['its ground flag says airborne', inAir, 'notOnGround'],
  ['it is airborne on a runway', { ...inAir, ...onRunway }, 'notOnGround'],
  ['it is airborne with a heading that is not true', untrueInAir, 'notOnGround'],
  ['it is short and stands', { timeline: timelineOf(STANDING, 'C172') }, 'tooShort'],
  ['it is on a runway with a heading that is not true', { ...unturned, ...onRunway }, 'headingNotTrue'],
]

describe('why an aircraft has no tug', () => {
  it('says the setting is off before anything else', () => {
    expect(whyNoTug({ isSettingOn: false })).toEqual({ hasTug: false, reason: 'settingOff' })
  })

  it('says it has one while its tug is tracked, shown or not', () => {
    expect(whyNoTug(facts({ isTracked: true, aircraft: null }))).toEqual({ hasTug: true, reason: null })
  })

  it.each(CASES)('gives the reason when %s', (_when, changed, reason) => {
    expect(whyNoTug(facts(changed))).toEqual({ hasTug: false, reason })
  })
})

describe('the report of a tracked tug', () => {
  it('gives the place of its pin and its angle to the aircraft', () => {
    const tug: TrackedTug = {
      kind: 'towBar',
      phase: 'hitched',
      secondsIn: 4,
      source: 'vnas',
      noseWheelRule: 2,
      pose: { latitude: LAT, longitude: LON, heading: 350 },
      placement: {
        origin: { eastM: 0, northM: 0 },
        pin: { eastM: 3, northM: 20 },
        tugHeading: 10,
        barHeading: 10,
        barLengthM: 4.5,
        gateOpenDeg: 0,
        rolledM: 0,
        noseWheelDeg: 0,
        opacity: 0.5,
      },
    }
    const report = tugReport({ callsign: 'AAL1', tug, aircraftHeading: 350, isDrawn: false })
    expect(report).toEqual({
      callsign: 'AAL1',
      phase: 'hitched',
      secondsIn: 4,
      kind: 'towBar',
      source: 'vnas',
      latitude: LAT + metersToDegreesLat(20),
      longitude: LON + metersToDegreesLon(3, LAT),
      heading: 10,
      angleToAircraftDeg: 20,
      barLengthM: 4.5,
      opacity: 0.5,
      noseWheelRule: 2,
      isDrawn: false,
    })
  })
})
