import { beforeEach, describe, expect, it } from 'vitest'
import { MAX_OBSERVATION_AGE_MS } from '@/constants/aircraft-timeline'
import { clearHeldUpdates, forgetHeldUpdates, holdUpdates, takeHeldUpdates } from '@/stores/heldUpdates'
import type { AircraftMetadata, AircraftObservation } from '@/types/aircraft-timeline'

const METADATA: AircraftMetadata = { cid: 1, aircraftType: 'B738', transponder: '1200', departure: null, arrival: null }

/** An update of `callsign` received at `receivedAt` ms. */
function update(callsign: string, receivedAt: number) {
  const observation: AircraftObservation = {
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
    observedAt: receivedAt,
    receivedAt,
    source: 'vnas',
    displayDelay: 0,
  }
  return { callsign, observation, metadata: METADATA }
}

const takenTimes = () => takeHeldUpdates().map((held) => held.observation.receivedAt)

describe('the updates held during a buffer replay', () => {
  beforeEach(clearHeldUpdates)

  it("come back as one batch, each aircraft's in the order received, and are taken once", () => {
    holdUpdates([update('ONE', 3), update('TWO', 1)])
    holdUpdates([update('ONE', 2)])
    expect(takeHeldUpdates().map((held) => [held.callsign, held.observation.receivedAt])).toEqual([
      ['ONE', 3],
      ['ONE', 2],
      ['TWO', 1],
    ])
    expect(takeHeldUpdates()).toEqual([])
  })

  it('lose those received more than the age limit before the newest', () => {
    holdUpdates([0, 1, 2, MAX_OBSERVATION_AGE_MS + 1].map((at) => update('ONE', at)))
    expect(takenTimes()).toEqual([1, 2, MAX_OBSERVATION_AGE_MS + 1])
  })

  it('keep two whatever their age', () => {
    const times = [0, 2 * MAX_OBSERVATION_AGE_MS, 4 * MAX_OBSERVATION_AGE_MS]
    holdUpdates(times.map((at) => update('ONE', at)))
    expect(takenTimes()).toEqual(times.slice(1))
  })

  it('all stay within the age limit, however many', () => {
    holdUpdates(Array.from({ length: 401 }, (_, at) => update('ONE', at)))
    expect(takenTimes()).toHaveLength(401)
  })

  it('are forgotten for one aircraft, or for all', () => {
    holdUpdates([update('ONE', 1), update('TWO', 2)])
    forgetHeldUpdates('ONE')
    expect(takenTimes()).toEqual([2])
    holdUpdates([update('ONE', 3)])
    clearHeldUpdates()
    expect(takenTimes()).toEqual([])
  })
})
