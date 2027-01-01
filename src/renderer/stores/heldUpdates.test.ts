import { beforeEach, describe, expect, it } from 'vitest'
import { AIRCRAFT_TIMEOUT } from '@/constants/aircraft-timeline'
import {
  clearHeldUpdates,
  type HeldUpdate,
  heldCallsigns,
  holdDrops,
  holdUpdates as holdUpdatesWithin,
  takeHeldRounds,
} from '@/stores/heldUpdates'
import type { AircraftDataSource, AircraftMetadata, AircraftObservation } from '@/types/aircraft-timeline'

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

/** A drop of `callsign`'s `source` samples at `at` ms, without a seed. */
function drop(callsign: string, at: number, source: AircraftDataSource = 'vnas') {
  return { callsign, source, seed: null, at }
}

const MAX_AGE_MS = 15 * 60_000
const holdUpdates = (batch: HeldUpdate[]) => holdUpdatesWithin(batch, MAX_AGE_MS)

const takeHeldUpdates = () => takeHeldRounds().flatMap((round) => round.updates)

/** The rounds taken, each as its updates' receive times and its drops' times, by aircraft. */
const takenRounds = () =>
  takeHeldRounds().map(({ updates, drops }) => ({
    updates: updates.map((held) => `${held.callsign} ${held.observation.receivedAt}`),
    drops: drops.map((held) => `${held.callsign} ${held.source} ${held.at}`),
  }))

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
    holdUpdates([0, 1, 2, MAX_AGE_MS + 1].map((at) => update('ONE', at)))
    expect(takenTimes()).toEqual([1, 2, MAX_AGE_MS + 1])
  })

  it('keep two whatever their age', () => {
    const times = [0, 2 * MAX_AGE_MS, 4 * MAX_AGE_MS]
    holdUpdates(times.map((at) => update('ONE', at)))
    expect(takenTimes()).toEqual(times.slice(1))
  })

  it('all stay within the age limit, however many', () => {
    holdUpdates(Array.from({ length: 401 }, (_, at) => update('ONE', at)))
    expect(takenTimes()).toHaveLength(401)
  })

  it('are split into runs at a silence longer than the timeout', () => {
    const silentUntil = 1000 + AIRCRAFT_TIMEOUT
    holdUpdates([0, 1000, silentUntil, 2 * silentUntil].map((at) => update('ONE', at)))
    holdDrops([drop('ONE', 2 * silentUntil)])
    expect(takenRounds()).toEqual([
      { updates: ['ONE 0', 'ONE 1000', `ONE ${silentUntil}`], drops: [] },
      { updates: [`ONE ${2 * silentUntil}`], drops: [`ONE vnas ${2 * silentUntil}`] },
    ])
  })

  it('are not split at a silence that two rounds of their poller explain', () => {
    const every16s = (receivedAt: number): HeldUpdate => {
      const { observation, ...rest } = update('ONE', receivedAt)
      return { ...rest, observation: { ...observation, source: 'realtraffic', roundMs: 16_100 } }
    }
    holdUpdates([0, 32_200, 32_200 + 37_200, 32_200 + 2 * 37_200 + 1].map(every16s))
    expect(takenRounds().map(({ updates }) => updates)).toEqual([['ONE 0', 'ONE 32200', 'ONE 69400'], ['ONE 106601']])
  })

  it('tell the newest one the age limit took out, once', () => {
    holdUpdates([0, 1, 2, MAX_AGE_MS + 2].map((at) => update('ONE', at)))
    expect(takeHeldRounds()[0].trimmed.get('ONE')?.receivedAt).toBe(1)
    holdUpdates([update('ONE', 3)])
    expect(takeHeldRounds()[0].trimmed.size).toBe(0)
  })

  it('are forgotten all at once', () => {
    holdUpdates([update('ONE', 1), update('TWO', 2)])
    clearHeldUpdates()
    expect(takenTimes()).toEqual([])
  })
})

describe('the drops held during a buffer replay', () => {
  beforeEach(clearHeldUpdates)

  it("end each aircraft's runs, which come back round by round", () => {
    holdUpdates([update('ONE', 1), update('TWO', 1)])
    holdDrops([drop('ONE', 2)])
    holdUpdates([update('ONE', 3), update('TWO', 3)])
    holdDrops([drop('ONE', 4), drop('TWO', 4)])
    holdUpdates([update('ONE', 5)])
    expect(takenRounds()).toEqual([
      { updates: ['ONE 1', 'TWO 1', 'TWO 3'], drops: ['ONE vnas 2', 'TWO vnas 4'] },
      { updates: ['ONE 3'], drops: ['ONE vnas 4'] },
      { updates: ['ONE 5'], drops: [] },
    ])
    expect(takenRounds()).toEqual([])
  })

  it('come back for an aircraft with no update held', () => {
    holdDrops([drop('ONE', 1)])
    expect(takenRounds()).toEqual([{ updates: [], drops: ['ONE vnas 1'] }])
  })

  it('are not repeated for one source without an update between them, and are for another source', () => {
    holdUpdates([update('ONE', 1)])
    holdDrops([drop('ONE', 2)])
    holdDrops([drop('ONE', 3)])
    holdDrops([drop('ONE', 4, 'realtraffic')])
    expect(takenRounds()).toEqual([
      { updates: ['ONE 1'], drops: ['ONE vnas 2'] },
      { updates: [], drops: ['ONE realtraffic 4'] },
    ])
  })

  it('stay when the updates before them age out, of which the two newest stay', () => {
    holdUpdates([update('ONE', 0), update('ONE', 1)])
    holdDrops([drop('ONE', 2)])
    holdUpdates([update('ONE', 3 * MAX_AGE_MS)])
    expect(takenRounds()).toEqual([
      { updates: ['ONE 1'], drops: ['ONE vnas 2'] },
      { updates: [`ONE ${3 * MAX_AGE_MS}`], drops: [] },
    ])
    holdUpdates([update('ONE', 0)])
    holdDrops([drop('ONE', 2)])
    holdUpdates([3, 4].map((times) => update('ONE', times * MAX_AGE_MS)))
    expect(takenRounds()).toEqual([
      { updates: [], drops: ['ONE vnas 2'] },
      { updates: [`ONE ${3 * MAX_AGE_MS}`], drops: [] },
      { updates: [`ONE ${4 * MAX_AGE_MS}`], drops: [] },
    ])
  })

  it('can name the aircraft that have a held update of a source', () => {
    holdUpdates([update('ONE', 1), update('TWO', 1)])
    holdDrops([drop('ONE', 2), drop('THREE', 2)])
    expect(heldCallsigns('vnas')).toEqual(['ONE', 'TWO'])
    expect(heldCallsigns('vatsim')).toEqual([])
  })

  it('are forgotten all at once', () => {
    holdDrops([drop('ONE', 1), drop('TWO', 1)])
    clearHeldUpdates()
    expect(takenRounds()).toEqual([])
  })
})
