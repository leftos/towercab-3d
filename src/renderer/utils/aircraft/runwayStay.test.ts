import { expect, it } from 'vitest'
import type { AircraftDataSource, AircraftObservation } from '@/types/aircraft-timeline'
import { isReportedOften } from '@/utils/aircraft/runwayStay'

function observation(source: AircraftDataSource): AircraftObservation {
  return {
    latitude: 0,
    longitude: 0,
    altitude: 0,
    heading: 0,
    groundspeed: 0,
    groundTrack: null,
    headingIsTrue: true,
    onGround: true,
    pitch: null,
    roll: null,
    verticalRate: null,
    observedAt: 1000,
    receivedAt: 1000,
    source,
    displayDelay: 0,
  }
}

it.each<[AircraftDataSource, boolean]>([
  ['adsb', true],
  ['vnas', true],
  ['realtraffic', true],
  ['vatsim', false],
])('%s is labelled as a source that reports often: %s', (source, often) => {
  expect(isReportedOften([observation(source)], 1000)).toBe(often)
})
