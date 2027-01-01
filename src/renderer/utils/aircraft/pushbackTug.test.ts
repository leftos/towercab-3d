// @vitest-environment node
/** Whether an aircraft's samples hold a push at all, asked before the search for one. */
import { describe, expect, it } from 'vitest'
import type { AircraftObservation } from '@/types/aircraft-timeline'
import { findPush, hasBackwardStep } from '@/utils/aircraft/pushbackTug'

const T0 = Date.UTC(2026, 0, 1, 12)
const LAT = 37.6
const LON = -122.4
const M_PER_DEG = 111_320

/** Samples of an aircraft heading north that stands for 10 s and is pushed south until 30 s, or that stands throughout */
function straightSamples(isPushed: boolean): AircraftObservation[] {
  return Array.from({ length: 101 }, (_, s) => {
    const backM = isPushed ? Math.min(20, Math.max(0, s - 10)) * 1.39 : 0
    return {
      latitude: LAT - backM / M_PER_DEG,
      longitude: LON,
      altitude: 3,
      heading: 0,
      groundspeed: 0,
      groundTrack: null,
      headingIsTrue: true,
      onGround: true,
      pitch: null,
      roll: null,
      verticalRate: null,
      observedAt: T0 + s * 1000,
      receivedAt: T0 + s * 1000,
      source: 'vnas',
      displayDelay: 0,
    }
  })
}

/** Samples every four seconds of an aircraft that backs at a speed and turns at a rate, both constant */
function backingPath(source: 'vnas' | 'realtraffic', mps: number, turnDegPerS: number): AircraftObservation[] {
  const [first] = straightSamples(false)
  let [northM, eastM] = [0, 0]
  return Array.from({ length: 20 }, (_, i) => {
    const heading = (360 + turnDegPerS * i * 4) % 360
    northM -= mps * 4 * Math.cos((heading * Math.PI) / 180)
    eastM -= mps * 4 * Math.sin((heading * Math.PI) / 180)
    return {
      ...first,
      latitude: LAT + northM / M_PER_DEG,
      longitude: LON + eastM / (M_PER_DEG * Math.cos((LAT * Math.PI) / 180)),
      heading,
      source,
      observedAt: T0 + i * 4000,
      receivedAt: T0 + i * 4000,
    }
  })
}

describe('hasBackwardStep', () => {
  it.each([
    ['a straight push', straightSamples(true)],
    ['a turning push', backingPath('vnas', 1.39, 2)],
    ['a slow push that RealTraffic shows', backingPath('realtraffic', 0.7, 0)],
  ])('is true of %s, which findPush finds', (_shape, samples) => {
    const facts = { isOnRunwayAt: () => false, droppedAt: null }
    expect(findPush(samples, samples[samples.length - 1].observedAt, facts)).not.toBeNull()
    expect(hasBackwardStep(samples)).toBe(true)
  })

  it('is false of an aircraft that stands', () => {
    expect(hasBackwardStep(straightSamples(false))).toBe(false)
  })
})
