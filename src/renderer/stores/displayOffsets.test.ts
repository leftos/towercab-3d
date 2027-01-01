import { describe, expect, it } from 'vitest'
import type { LoggedPoint } from '@/stores/displayLagLog'
import { displayLagAt, lagTrackOf, type MeasureDelay } from '@/stores/displayOffsets'
import type { AircraftDataSource, AircraftObservation } from '@/types/aircraft-timeline'

/** A sample observed at second `s` and received `lagS` later. */
function sample(source: AircraftDataSource, s: number, lagS: number): AircraftObservation {
  return {
    latitude: 37.7,
    longitude: -122.2,
    altitude: 0,
    heading: 0,
    groundspeed: 0,
    groundTrack: 0,
    headingIsTrue: true,
    onGround: true,
    pitch: null,
    roll: null,
    verticalRate: null,
    observedAt: s * 1000,
    receivedAt: (s + lagS) * 1000,
    source,
    displayDelay: 0,
  }
}

/** vNAS samples each second, received 1 s late. */
const vnas = (fromS: number, toS: number) =>
  Array.from({ length: toS - fromS + 1 }, (_, i) => sample('vnas', fromS + i, 1))

/** VATSIM reports each 15 s, received 21 s late. */
const vatsim = (fromS: number, toS: number) =>
  Array.from({ length: Math.floor((toS - fromS) / 15) + 1 }, (_, i) => sample('vatsim', fromS + i * 15, 21))

/** ADS-B positions each 2 s, 1 s old but for a first one of 40 s, in answers received half a second after their time. */
const adsb = (fromS: number, toS: number) =>
  Array.from({ length: (toS - fromS) / 2 + 1 }, (_, i) => {
    const answerS = fromS + i * 2
    const ageS = i === 0 ? 40 : 1
    return { ...sample('adsb', answerS - ageS, ageS + 0.5), answeredAt: answerS * 1000 }
  })

/** A delay of 2 s after 3 vNAS samples and of 16 s after 3 of VATSIM; before that each source's own, 1.5 and 17 s. */
const measure: MeasureDelay = (samples) => {
  const isVnas = samples[samples.length - 1].source === 'vnas'
  const [measured, first] = isVnas ? [2, 1.5] : [16, 17]
  return (samples.length >= 3 ? measured : first) * 1000
}

/** What live wrote down in one stretch, from [second, lag in seconds] points. */
const drawn = (...points: [number, number][]): LoggedPoint[] =>
  points.map(([s, lagS], i) => ({ at: s * 1000, lagMs: lagS * 1000, isAfterGap: i === 0 }))

/** The lag at each second, in seconds. */
const lagsAt = (observations: AircraftObservation[], logged: LoggedPoint[], seconds: number[], isTracked = false) => {
  const track = lagTrackOf(observations, logged, measure, isTracked)
  return seconds.map((s) => displayLagAt(track, s * 1000) / 1000)
}

describe('the lag of a recorded list', () => {
  it('is what live wrote down, the first and the last value outside of it', () => {
    const logged = drawn([101, 3], [150, 3], [160, 8], [200, 8])
    expect(lagsAt(vnas(100, 200), logged, [50, 101, 150, 155, 160, 200, 300])).toEqual([3, 3, 3, 5.5, 8, 8, 8])
  })

  it.each([
    { list: 'vNAS', samples: vnas(100, 200), lagS: 3 },
    { list: 'VATSIM', samples: vatsim(100, 200), lagS: 37 },
    { list: 'one sample', samples: vnas(100, 100), lagS: 2.5 },
    { list: 'vNAS whose first sample came late', samples: [sample('vnas', 100, 9), ...vnas(101, 200)], lagS: 3 },
    { list: 'ADS-B whose first position was old', samples: adsb(100, 200), lagS: 16.5 },
  ])('is that of its source where live drew nothing: $list', ({ samples, lagS }) => {
    expect(lagsAt(samples, [], [0, 130, 400])).toEqual([lagS, lagS, lagS])
  })

  it('has no points for an empty list', () => {
    expect(lagTrackOf([], [], measure, false)).toEqual([])
  })

  it('spreads a sudden fall of what live wrote down over as long as it is', () => {
    const logged = drawn([101, 40], [200, 40], [200.016, 25.5], [300, 25.5])
    const lags = lagsAt(vnas(100, 300), logged, [200, 201, 207, 215, 260])
    for (const [i, lagS] of [40, 39, 33, 25.5, 25.5].entries()) expect(lags[i]).toBeCloseTo(lagS, 6)
  })

  it('leaves a sudden fall of an aircraft with a drawn track as live wrote it down', () => {
    const logged = drawn([101, 40], [200, 40], [200.016, 25.5], [300, 25.5])
    expect(lagsAt(adsb(100, 300), logged, [200, 201, 207], true)).toEqual([40, 25.5, 25.5])
  })

  it('keeps a step between two points at one time', () => {
    const logged = drawn([101, 40], [150, 40], [150, 10], [200, 10])
    expect(lagsAt(vnas(100, 200), logged, [149, 150, 151, 200])).toEqual([40, 10, 10, 10])
  })

  it.each([
    {
      name: 'a first position of ADS-B older than the vNAS sample received before it',
      samples: [sample('adsb', -5, 10), sample('vnas', 0, 0)],
      logged: drawn([3, 2], [20, 2]),
      startS: 0,
    },
    {
      name: 'a VATSIM report received on a clock set back since the vNAS sample observed before it',
      samples: [sample('vnas', 20, 80), sample('vatsim', 30, 21)],
      logged: drawn([55, 20], [90, 20]),
      startS: 51,
    },
  ])('starts with the first receipt and never goes back in time: $name', ({ samples, logged, startS }) => {
    const times = lagTrackOf(samples, logged, measure, false).map(({ at }) => at)
    expect(times[0]).toBe(startS * 1000)
    expect(times[0]).toBeLessThanOrEqual(logged[0].at)
    expect(times.filter((at, i) => i > 0 && at < times[i - 1])).toEqual([])
  })

  it('changes with the source where live drew nothing, by half a second a second', () => {
    // VATSIM from 121 s, vNAS from 171 s, and VATSIM from 226 s
    const samples = [...vatsim(100, 145), ...vnas(170, 200), ...vatsim(205, 400)]
    expect(lagsAt(samples, [], [170, 171, 181, 226, 246, 281, 400])).toEqual([37, 37, 32, 9.5, 19.5, 37, 37])
  })

  it('leaves the lag before a stretch live did not draw, and comes to the one after it, by half a second a second', () => {
    const logged = [...drawn([101, 13], [130, 13]), ...drawn([180, 8], [200, 8])]
    expect(lagsAt(vnas(100, 200), logged, [130, 140, 150, 160, 170, 178, 180])).toEqual([13, 8, 3, 3, 3, 7, 8])
  })

  it('goes on forward past a stretch too short to come to the lag after it', () => {
    const logged = [...drawn([101, 3], [130, 3]), ...drawn([134, 13], [200, 13])]
    expect(lagsAt(vnas(100, 200), logged, [130, 134, 144, 150, 160])).toEqual([3, 5, 10, 13, 13])
  })

  it('goes on from the last frame live drew when samples came after it', () => {
    const logged = drawn([121, 37], [160, 37])
    expect(lagsAt([...vatsim(100, 145), ...vnas(170, 200)], logged, [160, 170, 181, 201, 300])).toEqual([
      37, 37, 32, 22, 3,
    ])
  })
})
