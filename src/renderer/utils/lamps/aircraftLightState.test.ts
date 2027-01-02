import { describe, expect, it } from 'vitest'
import { aircraftLightState, type LightCues } from './aircraftLightState'

const cues = (more: Partial<LightCues>): LightCues => ({
  isParked: false,
  inContact: true,
  altitudeM: 0,
  groundspeedKt: 0,
  hasMovedLately: false,
  isBackward: false,
  isOnRunway: false,
  isAlongRunway: false,
  isNight: true,
  ...more,
})
const on = (more: Partial<LightCues>) =>
  Object.entries(aircraftLightState(cues(more))).flatMap(([name, isOn]) => (isOn ? [name] : []))

describe('aircraftLightState', () => {
  it.each([
    ['parked', {}, ['navigation']],
    ['pushed back', { groundspeedKt: 3, isBackward: true }, ['navigation', 'beacon']],
    ['taxiing', { groundspeedKt: 15, hasMovedLately: true }, ['navigation', 'beacon', 'taxi']],
    ['holding short', { hasMovedLately: true }, ['navigation', 'beacon']],
    ['crossing a runway', { groundspeedKt: 15, isOnRunway: true }, ['navigation', 'beacon', 'strobe', 'taxi']],
    ['lined up', { isOnRunway: true, isAlongRunway: true }, ['navigation', 'beacon', 'strobe', 'taxi', 'landing']],
    [
      'on final',
      { inContact: false, altitudeM: 500, groundspeedKt: 140 },
      ['navigation', 'beacon', 'strobe', 'landing'],
    ],
    ['high up', { inContact: false, altitudeM: 9000, groundspeedKt: 400 }, ['navigation', 'beacon', 'strobe']],
  ])('has the lights of an aircraft %s', (_, more, expected) => {
    expect(on(more)).toEqual(expected)
  })
  it('leaves the navigation lights off by day', () => {
    expect(on({ isNight: false, groundspeedKt: 15 })).toEqual(['beacon', 'taxi'])
  })
})
