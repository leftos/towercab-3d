import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// Tauri-shaped window before the store modules load — see vnasStore.subscribe.test.ts.
const { invokeMock } = vi.hoisted(() => {
  const invoke = vi.fn(async () => null)
  globalThis.window = { __TAURI_INTERNALS__: { invoke } } as unknown as Window & typeof globalThis
  return { invokeMock: invoke }
})

/**
 * airportStore is the module that closes the aircraftTimelineStore → viewportStore →
 * airportStore → vnasStore import cycle. Cut it here, as vnasStore.subscribe.test.ts does.
 */
vi.mock('../src/renderer/stores/airportStore', () => ({
  useAirportStore: { getState: () => ({ currentAirport: null }) },
}))

import { useAircraftTimelineStore } from '../src/renderer/stores/aircraftTimelineStore'
import { useReplayStore } from '../src/renderer/stores/replayStore'
import { useVnasStore } from '../src/renderer/stores/vnasStore'
import type { AircraftMetadata, AircraftObservation } from '../src/renderer/types/aircraft-timeline'
import type { VnasAircraft } from '../src/renderer/types/vnas'
import { restingHeightFor } from '../src/renderer/utils/aircraft/restingHeight'

const T0 = 1_700_000_000_000
const LAT0 = 37.7
const LON0 = -122.2
const EARTH_RADIUS_M = 6_371_000
const KT_TO_MPS = 1852 / 3600

const METADATA: AircraftMetadata = {
  cid: 1234567,
  aircraftType: 'B738',
  transponder: '1200',
  departure: null,
  arrival: null,
}

interface Position {
  lat: number
  lon: number
}

function northOf(position: Position, meters: number): Position {
  return { lat: position.lat + (meters / EARTH_RADIUS_M) * (180 / Math.PI), lon: position.lon }
}

function eastOf(position: Position, meters: number): Position {
  const dLon = meters / (EARTH_RADIUS_M * Math.cos((position.lat * Math.PI) / 180))
  return { lat: position.lat, lon: position.lon + dLon * (180 / Math.PI) }
}

function northLine(seconds: number, knots = 120): Position {
  return northOf({ lat: LAT0, lon: LON0 }, seconds * knots * KT_TO_MPS)
}

function eastLine(seconds: number, knots = 120): Position {
  return eastOf({ lat: LAT0, lon: LON0 }, seconds * knots * KT_TO_MPS)
}

function aircraftAt(callsign: string, position: Position, timestamp: number): VnasAircraft {
  return {
    callsign,
    typeCode: 'B738',
    isHeavy: false,
    lat: position.lat,
    lon: position.lon,
    trueHeading: 0,
    trueGroundTrack: 0,
    altitudeTrue: 3000,
    altitudeAgl: 3000,
    voiceType: 1,
    timestamp,
  }
}

/** 1 Hz samples along a line, each delivered `copiesPerSample` times 1 ms apart. */
function deliveriesAlong(
  callsign: string,
  positions: Position[],
  copiesPerSample: number,
): VnasAircraft[] {
  const deliveries: VnasAircraft[] = []
  for (let i = 0; i < positions.length; i++) {
    const sample = aircraftAt(callsign, positions[i], T0 + i * 1000)
    for (let copy = 0; copy < copiesPerSample; copy++) {
      deliveries.push({ ...sample, timestamp: sample.timestamp + copy })
    }
  }
  return deliveries
}

function northPositions(sampleCount: number, knots = 120): Position[] {
  return Array.from({ length: sampleCount }, (_, i) => northLine(i, knots))
}

/** Fake wall clock: Date.now() equals the timestamp of the delivery being made (receivedAt follows observedAt). */
let clockNow = T0

function deliver(aircraft: VnasAircraft): void {
  clockNow = aircraft.timestamp
  useVnasStore.getState().handleAircraftUpdate(aircraft)
}

function deliverBatch(aircraftBatch: VnasAircraft[]): void {
  for (const aircraft of aircraftBatch) {
    clockNow = aircraft.timestamp
    useVnasStore.getState().handleAircraftUpdate(aircraft)
  }
}

function groundspeedOf(callsign: string): number {
  const state = useVnasStore.getState().aircraftStates.get(callsign)
  if (!state) throw new Error(`no aircraft state for ${callsign}`)
  return state.groundspeed
}

function newestStoredObservation(callsign: string): AircraftObservation {
  const timeline = useAircraftTimelineStore.getState().getTimeline(callsign)
  const newest = timeline?.observations[timeline.observations.length - 1]
  if (!newest) throw new Error(`no stored observation for ${callsign}`)
  return newest
}

function newestStoredGroundspeed(callsign: string): number {
  return newestStoredObservation(callsign).groundspeed
}

/** Assert on the groundspeed in aircraftStates and on the newest stored timeline observation. */
function expectBoth(callsign: string, assertSpeed: (speed: number) => void): void {
  assertSpeed(groundspeedOf(callsign))
  assertSpeed(newestStoredGroundspeed(callsign))
}

function expectWithin(callsign: string, target: number, tolerance: number): void {
  expectBoth(callsign, (speed) => {
    expect(speed).toBeGreaterThanOrEqual(target - tolerance)
    expect(speed).toBeLessThanOrEqual(target + tolerance)
  })
}

function expectClose(callsign: string, expected: number): void {
  expectBoth(callsign, (speed) => expect(speed).toBeCloseTo(expected, 1))
}

function expectExact(callsign: string, expected: number): void {
  expectBoth(callsign, (speed) => expect(speed).toBe(expected))
}

const originalAddObservation = useAircraftTimelineStore.getState().addObservation

interface RecordedDelivery {
  callsign: string
  observedAt: number
}

let recordedDeliveries: RecordedDelivery[] = []
/** The groundspeedIsSeed of each recorded delivery, in the same order. */
let recordedSeedFlags: (true | undefined)[] = []

function seedTimelineVatsim(callsign: string, groundspeed: number, observedAt: number): void {
  const observation: AircraftObservation = {
    latitude: LAT0,
    longitude: LON0,
    altitude: 1000,
    heading: 0,
    groundspeed,
    groundTrack: 0,
    headingIsTrue: false,
    onGround: false,
    pitch: null,
    roll: null,
    verticalRate: null,
    observedAt,
    receivedAt: observedAt,
    source: 'vatsim',
    displayDelay: 0,
  }
  useAircraftTimelineStore.getState().addObservation(callsign, observation, METADATA)
}

beforeEach(() => {
  useReplayStore.setState({ playbackMode: 'live' })
  useAircraftTimelineStore.setState({
    addObservation: originalAddObservation,
  })
  useAircraftTimelineStore.getState().clear()
  useVnasStore.setState({ aircraftStates: new Map() })
  clockNow = T0
  vi.spyOn(Date, 'now').mockImplementation(() => clockNow)
  invokeMock.mockReset()
  invokeMock.mockImplementation(async () => null)
  recordedDeliveries = []
  recordedSeedFlags = []
  useAircraftTimelineStore.setState({
    addObservation: (callsign, observation, metadata) => {
      recordedDeliveries.push({ callsign, observedAt: observation.observedAt })
      recordedSeedFlags.push(observation.groundspeedIsSeed)
      originalAddObservation(callsign, observation, metadata)
    },
  })
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('vNAS groundspeed', () => {
  const name = 'handleAircraftUpdate'

  it('reads within 2 kt of 120 from the third sample on for northbound samples delivered nine times 1 ms apart', () => {
    const callsign = `NORTH9_${name}`
    const copies = 9
    const deliveries = deliveriesAlong(callsign, northPositions(11), copies)

    for (let i = 0; i < deliveries.length; i++) {
      deliver(deliveries[i])
      if (Math.floor(i / copies) >= 2) expectWithin(callsign, 120, 2)
    }
  })

  it('reads within 2 kt of 120 from the third sample on for eastbound samples delivered nine times 1 ms apart', () => {
    const callsign = `EAST9_${name}`
    const copies = 9
    const positions = Array.from({ length: 11 }, (_, i) => eastLine(i))
    const deliveries = deliveriesAlong(callsign, positions, copies)

    for (let i = 0; i < deliveries.length; i++) {
      deliver(deliveries[i])
      if (Math.floor(i / copies) >= 2) expectWithin(callsign, 120, 2)
    }
  })

  it('reads the same per-sample values delivered once as delivered nine times', () => {
    const manyCallsign = `MANY_${name}`
    const onceCallsign = `ONCE_${name}`
    const sampleCount = 11
    const positions = northPositions(sampleCount)

    const many: { states: number[]; timeline: number[] } = { states: [], timeline: [] }
    const manyDeliveries = deliveriesAlong(manyCallsign, positions, 9)
    for (let i = 0; i < manyDeliveries.length; i++) {
      deliver(manyDeliveries[i])
      if ((i + 1) % 9 === 0) {
        many.states.push(groundspeedOf(manyCallsign))
        many.timeline.push(newestStoredGroundspeed(manyCallsign))
      }
    }

    const once: { states: number[]; timeline: number[] } = { states: [], timeline: [] }
    for (const delivery of deliveriesAlong(onceCallsign, positions, 1)) {
      deliver(delivery)
      once.states.push(groundspeedOf(onceCallsign))
      once.timeline.push(newestStoredGroundspeed(onceCallsign))
    }

    expect(once.states).toEqual(many.states)
    expect(once.timeline).toEqual(many.timeline)
    expect(many.states[many.states.length - 1]).toBeCloseTo(120, 1)
  })

  it('reads the same values when each sample and its nine copies arrive in one delivery call', () => {
    const batchedCallsign = `BATCH9_${name}`
    const onceCallsign = `BATCHONCE_${name}`
    const sampleCount = 11
    const positions = northPositions(sampleCount)

    const batched: { states: number[]; timeline: number[] } = { states: [], timeline: [] }
    const batchedDeliveries = deliveriesAlong(batchedCallsign, positions, 9)
    for (let i = 0; i < batchedDeliveries.length; i += 9) {
      deliverBatch(batchedDeliveries.slice(i, i + 9))
      batched.states.push(groundspeedOf(batchedCallsign))
      batched.timeline.push(newestStoredGroundspeed(batchedCallsign))
    }

    const once: { states: number[]; timeline: number[] } = { states: [], timeline: [] }
    for (const delivery of deliveriesAlong(onceCallsign, positions, 1)) {
      deliver(delivery)
      once.states.push(groundspeedOf(onceCallsign))
      once.timeline.push(newestStoredGroundspeed(onceCallsign))
    }

    expect(batched.states).toEqual(once.states)
    expect(batched.timeline).toEqual(once.timeline)
    expect(batched.states[batched.states.length - 1]).toBeCloseTo(120, 1)
  })

  it('leaves the speed unchanged for a copy of the newest sample 899 ms later', () => {
    const callsign = `COPY899_${name}`
    for (const delivery of deliveriesAlong(callsign, northPositions(5), 1)) deliver(delivery)
    const before = groundspeedOf(callsign)

    deliver(aircraftAt(callsign, northLine(4), T0 + 4000 + 899))

    expectBoth(callsign, (speed) => expect(speed).toBe(before))
  })

  it('reads the 3 s chord for a copy of the newest sample 900 ms later', () => {
    const callsign = `COPY900_${name}`
    for (const delivery of deliveriesAlong(callsign, northPositions(5), 1)) deliver(delivery)

    deliver(aircraftAt(callsign, northLine(4), T0 + 4000 + 900))

    // The front sample is 1 s along the line (3900 ms before the copy) and the copy sits 4 s along it.
    const expected = (120 * 3000) / 3900
    expectClose(callsign, expected)
    expect(groundspeedOf(callsign)).toBeGreaterThan(0)
    expect(groundspeedOf(callsign)).toBeLessThan(120)
  })

  it('keeps within 2 kt of 120 for late copies arriving in order P1, P2, P1, P2', () => {
    const callsign = `LATECOPY_${name}`
    for (const delivery of deliveriesAlong(callsign, northPositions(3), 1)) deliver(delivery)

    const lateCopies = [
      aircraftAt(callsign, northLine(1), T0 + 2001),
      aircraftAt(callsign, northLine(2), T0 + 2002),
      aircraftAt(callsign, northLine(1), T0 + 2003),
      aircraftAt(callsign, northLine(2), T0 + 2004),
    ]
    for (const copy of lateCopies) {
      deliver(copy)
      expectWithin(callsign, 120, 2)
    }
  })

  it('reads 0 for one still sample 1 s after braking 20, 16, 12, 8, 4 kt', () => {
    const callsign = `BRAKING_${name}`
    let meters = 0
    const positions: Position[] = [{ lat: LAT0, lon: LON0 }]
    for (const knots of [20, 16, 12, 8, 4]) {
      meters += knots * KT_TO_MPS
      positions.push(northOf({ lat: LAT0, lon: LON0 }, meters))
    }
    for (const delivery of deliveriesAlong(callsign, positions.slice(0, 5), 1)) deliver(delivery)
    // The 8 kt sample reads the 3 s chord (16+12+8)/3 = 12 kt.
    expectClose(callsign, 12)

    deliver(aircraftAt(callsign, positions[5], T0 + 5000))
    // The 4 kt sample reads the 3 s chord (12+8+4)/3 = 8 kt.
    expectClose(callsign, 8)

    deliver(aircraftAt(callsign, positions[5], T0 + 6000))
    expectExact(callsign, 0)
  })

  it('reads 0 at each still sample 6 s apart after a stop', () => {
    const callsign = `STILL6S_${name}`
    for (const delivery of deliveriesAlong(callsign, northPositions(5), 1)) deliver(delivery)
    expectWithin(callsign, 120, 2)

    const stopPosition = northLine(4)
    for (const offset of [10_000, 16_000, 22_000]) {
      deliver(aircraftAt(callsign, stopPosition, T0 + offset))
      expectExact(callsign, 0)
    }
  })

  it('seeds from the timeline after a 20 s silence and measures only the restarted record', () => {
    const callsign = `SILENCE_${name}`
    for (const delivery of deliveriesAlong(callsign, northPositions(5, 80), 1)) deliver(delivery)
    seedTimelineVatsim(callsign, 250, T0 + 10_000)

    const newPosition = northOf({ lat: LAT0, lon: LON0 }, 8000)
    deliver(aircraftAt(callsign, newPosition, T0 + 24_000))
    expectExact(callsign, 250)

    const movedPosition = northOf(newPosition, 150 * KT_TO_MPS)
    deliver(aircraftAt(callsign, movedPosition, T0 + 25_000))
    expectWithin(callsign, 150, 2)
  })

  it('seeds from the timeline for a delivery exactly 5000 ms after the newest sample at a new position', () => {
    const callsign = `GAP5000_${name}`
    for (const delivery of deliveriesAlong(callsign, northPositions(5), 1)) deliver(delivery)
    seedTimelineVatsim(callsign, 250, T0 + 6000)

    deliver(aircraftAt(callsign, northLine(5), T0 + 9000))

    expectExact(callsign, 250)
  })

  it('reads the chord for a delivery 4999 ms after the newest sample at a new position', () => {
    const callsign = `GAP4999_${name}`
    for (const delivery of deliveriesAlong(callsign, northPositions(5), 1)) deliver(delivery)
    seedTimelineVatsim(callsign, 250, T0 + 6000)

    deliver(aircraftAt(callsign, northLine(5), T0 + 8999))

    // The front sample is the newest sample before the gap (4000), one 120 kt second behind.
    const expected = (120 * 1000) / 4999
    expectClose(callsign, expected)
    expect(groundspeedOf(callsign)).toBeGreaterThan(0)
    expect(groundspeedOf(callsign)).toBeLessThan(120)
  })

  it('reads 0 at the first still sample 1 s after the clock steps back 10 s at the same position', () => {
    const callsign = `CLOCKBACK_${name}`
    for (const delivery of deliveriesAlong(callsign, northPositions(5), 1)) deliver(delivery)

    const stopPosition = northLine(4)
    deliver(aircraftAt(callsign, stopPosition, T0 + 4000 - 10_000))
    deliver(aircraftAt(callsign, stopPosition, T0 + 4000 - 9000))

    expect(groundspeedOf(callsign)).toBe(0)
  })

  it('leaves the record unchanged for a new position at the newest sample timestamp', () => {
    const callsign = `SAMETIME_${name}`
    for (const delivery of deliveriesAlong(callsign, northPositions(5), 1)) deliver(delivery)
    const before = groundspeedOf(callsign)

    const newPosition = northOf({ lat: LAT0, lon: LON0 }, 5000)
    deliver(aircraftAt(callsign, newPosition, T0 + 4000))
    expectBoth(callsign, (speed) => expect(speed).toBe(before))

    deliver(aircraftAt(callsign, northLine(5), T0 + 5000))
    expectWithin(callsign, 120, 2)
  })

  it('keeps the previous speed for one jump over 600 kt and returns to the normal speed within 4 samples', () => {
    const callsign = `JUMP_${name}`
    for (const delivery of deliveriesAlong(callsign, northPositions(5), 1)) deliver(delivery)
    const before = groundspeedOf(callsign)

    const jumpPosition = northOf(northLine(4), ((0.5 * Math.PI) / 180) * EARTH_RADIUS_M)
    deliver(aircraftAt(callsign, jumpPosition, T0 + 5000))
    expectBoth(callsign, (speed) => expect(speed).toBe(before))

    for (let i = 1; i <= 4; i++) {
      const position = northOf(jumpPosition, i * 120 * KT_TO_MPS)
      deliver(aircraftAt(callsign, position, T0 + 5000 + i * 1000))
      expectWithin(callsign, 120, 2)
    }
  })

  it('keeps the seed when the first two samples are 400 ms apart', () => {
    const callsign = `TWO400_${name}`
    seedTimelineVatsim(callsign, 250, T0 - 15_000)

    deliver(aircraftAt(callsign, { lat: LAT0, lon: LON0 }, T0))
    expectExact(callsign, 250)

    deliver(aircraftAt(callsign, northOf({ lat: LAT0, lon: LON0 }, 20), T0 + 400))
    expectExact(callsign, 250)
  })

  it('seeds the first delivery from a 250 kt VATSIM observation in the timeline', () => {
    const callsign = `SEED_${name}`
    seedTimelineVatsim(callsign, 250, T0 - 15_000)

    deliver(aircraftAt(callsign, { lat: LAT0, lon: LON0 }, T0))

    expectExact(callsign, 250)
  })

  it('hands every delivery to the timeline store with its own observedAt', () => {
    const callsign = `OBSERVE_${name}`
    const positions = northPositions(3)
    const deliveries = deliveriesAlong(callsign, positions, 3)
    deliveries.push(aircraftAt(callsign, positions[1], T0 + 2003))
    recordedDeliveries = []

    for (const delivery of deliveries) deliver(delivery)

    expect(recordedDeliveries).toEqual(deliveries.map((d) => ({ callsign, observedAt: d.timestamp })))
  })

  it('hands every copy delivered in a row to the timeline store with its own observedAt', () => {
    const callsign = `OBSERVEBATCH_${name}`
    const copies = deliveriesAlong(callsign, [{ lat: LAT0, lon: LON0 }], 9)
    recordedDeliveries = []

    deliverBatch(copies)

    expect(recordedDeliveries).toEqual(copies.map((d) => ({ callsign, observedAt: d.timestamp })))
  })

  it('reads 8 kt within 1 kt and never 0 for a taxi due east sampled every second', () => {
    const callsign = `TAXIEAST_${name}`
    const positions = Array.from({ length: 8 }, (_, i) => eastLine(i, 8))
    for (const [index, delivery] of deliveriesAlong(callsign, positions, 1).entries()) {
      deliver(delivery)
      if (index >= 1) {
        expectWithin(callsign, 8, 1)
        expectBoth(callsign, (speed) => expect(speed).toBeGreaterThan(0))
      }
    }
  })

  it('counts eastbound samples 500 ms apart as new samples, reading 120 kt after slowing from 160 kt', () => {
    const callsign = `EAST500_${name}`
    const distanceAt = (time: number): number => {
      const ms = time - T0
      if (ms <= 4000) return 160 * KT_TO_MPS * (ms / 1000)
      return 160 * KT_TO_MPS * 4 + 120 * KT_TO_MPS * ((ms - 4000) / 1000)
    }
    const deliveries: VnasAircraft[] = []
    for (let i = 0; i <= 16; i++) {
      const time = T0 + i * 500
      deliveries.push(aircraftAt(callsign, eastOf({ lat: LAT0, lon: LON0 }, distanceAt(time)), time))
    }
    for (const [index, delivery] of deliveries.entries()) {
      deliver(delivery)
      if (index >= 2) {
        const time = delivery.timestamp
        const frontTime = time - T0 >= 3000 ? time - 3000 : T0
        const expected = (distanceAt(time) - distanceAt(frontTime)) / ((time - frontTime) / 1000) / KT_TO_MPS
        expectWithin(callsign, expected, 1)
      }
    }
    expectWithin(callsign, 120, 2)
  })

  it('takes no eastbound delivery 500 ms apart for a late copy of an older position', () => {
    const callsign = `EASTLATE_${name}`
    const deliveries = [0, 1, 2, 3].map((i) => aircraftAt(callsign, eastLine(i * 0.5, 120), T0 + i * 500))
    for (const [index, delivery] of deliveries.entries()) {
      deliver(delivery)
      if (index >= 2) expectWithin(callsign, 120, 2)
    }
  })

  it('reads the 12 kt chord for one repeated position on a roll', () => {
    const callsign = `ROLL12_${name}`
    const positions = [
      { lat: LAT0, lon: LON0 },
      northOf({ lat: LAT0, lon: LON0 }, 20 * KT_TO_MPS),
      northOf({ lat: LAT0, lon: LON0 }, 36 * KT_TO_MPS),
      northOf({ lat: LAT0, lon: LON0 }, 36 * KT_TO_MPS),
    ]
    for (const delivery of deliveriesAlong(callsign, positions, 1)) deliver(delivery)
    expectClose(callsign, 12)
  })

  it('reads 0 for a repeated position on a roll whose chord is 9 kt', () => {
    const callsign = `ROLL9_${name}`
    const positions = [
      { lat: LAT0, lon: LON0 },
      northOf({ lat: LAT0, lon: LON0 }, 14 * KT_TO_MPS),
      northOf({ lat: LAT0, lon: LON0 }, 27 * KT_TO_MPS),
      northOf({ lat: LAT0, lon: LON0 }, 27 * KT_TO_MPS),
    ]
    for (const delivery of deliveriesAlong(callsign, positions, 1)) deliver(delivery)
    expectExact(callsign, 0)
  })

  it('takes a 590 kt chord', () => {
    const callsign = `SPEED590_${name}`
    seedTimelineVatsim(callsign, 250, T0 - 15_000)
    deliver(aircraftAt(callsign, { lat: LAT0, lon: LON0 }, T0))
    deliver(aircraftAt(callsign, northOf({ lat: LAT0, lon: LON0 }, 590 * KT_TO_MPS), T0 + 1000))
    expectWithin(callsign, 590, 1)
  })

  it('keeps the previous speed for a 610 kt chord', () => {
    const callsign = `SPEED610_${name}`
    seedTimelineVatsim(callsign, 250, T0 - 15_000)
    deliver(aircraftAt(callsign, { lat: LAT0, lon: LON0 }, T0))
    deliver(aircraftAt(callsign, northOf({ lat: LAT0, lon: LON0 }, 610 * KT_TO_MPS), T0 + 1000))
    expectExact(callsign, 250)
  })

  it('seeds from the timeline after a timeline removal clears the record', () => {
    const callsign = `CLEARREMOVE_${name}`
    for (const delivery of deliveriesAlong(callsign, northPositions(5), 1)) deliver(delivery)

    useAircraftTimelineStore.getState().removeAircraft(callsign)
    seedTimelineVatsim(callsign, 250, T0 + 4500)
    deliver(aircraftAt(callsign, northOf(northLine(4), 10 * KT_TO_MPS), T0 + 5000))

    expectExact(callsign, 250)
  })

  it('seeds from the timeline after the store removes an aircraft and clears the record', () => {
    const callsign = `CLEARREMOVEAC_${name}`
    for (const delivery of deliveriesAlong(callsign, northPositions(5), 1)) deliver(delivery)
    seedTimelineVatsim(callsign, 250, T0 + 4500)

    useVnasStore.getState().removeAircraft(callsign)
    deliver(aircraftAt(callsign, northOf(northLine(4), 10 * KT_TO_MPS), T0 + 5000))

    expectExact(callsign, 250)
  })

  it('seeds from the timeline after the session ends and clears the record', () => {
    const callsign = `CLEARSESSION_${name}`
    for (const delivery of deliveriesAlong(callsign, northPositions(5), 1)) deliver(delivery)
    seedTimelineVatsim(callsign, 250, T0 + 4500)

    useVnasStore.getState().handleSessionEnded()
    deliver(aircraftAt(callsign, northOf(northLine(4), 10 * KT_TO_MPS), T0 + 5000))

    expectExact(callsign, 250)
  })

  it('seeds from the timeline after a successful disconnect clears the record', async () => {
    const callsign = `CLEARDISCONNECT_${name}`
    for (const delivery of deliveriesAlong(callsign, northPositions(5), 1)) deliver(delivery)
    const seed = groundspeedOf(callsign)

    await useVnasStore.getState().disconnect()
    deliver(aircraftAt(callsign, northOf(northLine(4), 10 * KT_TO_MPS), T0 + 5000))

    expectBoth(callsign, (speed) => expect(speed).toBe(seed))
  })

  it('seeds from the timeline after a failed disconnect clears the record', async () => {
    const callsign = `CLEARDISCONNECTFAIL_${name}`
    for (const delivery of deliveriesAlong(callsign, northPositions(5), 1)) deliver(delivery)
    const seed = groundspeedOf(callsign)

    invokeMock.mockRejectedValueOnce(new Error('disconnect failed'))
    await useVnasStore.getState().disconnect()
    deliver(aircraftAt(callsign, northOf(northLine(4), 10 * KT_TO_MPS), T0 + 5000))

    expectBoth(callsign, (speed) => expect(speed).toBe(seed))
  })
})

describe('a groundspeed that is only a seed', () => {
  const start: Position = { lat: LAT0, lon: LON0 }

  /** The flag on the observation the newest delivery handed to the timeline store. */
  function newestSeedFlag(): true | undefined {
    if (recordedSeedFlags.length === 0) throw new Error('no delivery was recorded')
    return recordedSeedFlags.at(-1)
  }

  /** Deliver two samples 1 s apart along the north line, so the record's speed is measured. */
  function deliverMeasured(callsign: string): void {
    for (const delivery of deliveriesAlong(callsign, northPositions(2), 1)) deliver(delivery)
  }

  it('flags the first delivery of an aircraft with no timeline, reading 0', () => {
    deliver(aircraftAt('SEEDFIRST', start, T0))

    expect(groundspeedOf('SEEDFIRST')).toBe(0)
    expect(newestSeedFlag()).toBe(true)
  })

  it('flags the first delivery of an aircraft seeded from the timeline', () => {
    seedTimelineVatsim('SEEDTIMELINE', 250, T0 - 1000)

    deliver(aircraftAt('SEEDTIMELINE', start, T0))

    expect(groundspeedOf('SEEDTIMELINE')).toBe(250)
    expect(newestSeedFlag()).toBe(true)
  })

  it('keeps the flag of a seeded record on a repeated sample', () => {
    deliver(aircraftAt('SEEDREPEAT', start, T0))
    deliver(aircraftAt('SEEDREPEAT', start, T0 + 1))

    expect(newestSeedFlag()).toBe(true)
  })

  it('leaves a repeated sample of a measured record unflagged', () => {
    deliverMeasured('MEASUREDREPEAT')
    deliver(aircraftAt('MEASUREDREPEAT', northLine(1), T0 + 1001))

    expect(newestSeedFlag()).toBe(undefined)
  })

  it('flags a delivery earlier than the newest sample', () => {
    deliverMeasured('SEEDEARLIER')
    deliver(aircraftAt('SEEDEARLIER', northLine(2), T0 - 2000))

    expect(newestSeedFlag()).toBe(true)
  })

  it('flags a restart after a gap at a new position', () => {
    deliverMeasured('SEEDGAP')
    deliver(aircraftAt('SEEDGAP', northLine(9), T0 + 9000))

    expect(newestSeedFlag()).toBe(true)
  })

  it('leaves a restart after a gap at the same position unflagged, reading 0', () => {
    deliverMeasured('STILLGAP')
    deliver(aircraftAt('STILLGAP', northLine(1), T0 + 9000))

    expect(groundspeedOf('STILLGAP')).toBe(0)
    expect(newestSeedFlag()).toBe(undefined)
  })

  it('keeps the flag of a seeded record for a span under the repeat window', () => {
    deliver(aircraftAt('SEEDSHORT', start, T0))
    deliver(aircraftAt('SEEDSHORT', northLine(0.5), T0 + 500))

    expect(newestSeedFlag()).toBe(true)
  })

  it('keeps a measured record unflagged for a span under the repeat window', () => {
    deliverMeasured('MEASUREDSHORT')
    deliver(aircraftAt('MEASUREDSHORT', northLine(1), T0 + 9000))
    deliver(aircraftAt('MEASUREDSHORT', northLine(1.5), T0 + 9500))

    expect(newestSeedFlag()).toBe(undefined)
  })

  it('keeps the flag of a seeded record for a speed over the maximum', () => {
    deliver(aircraftAt('SEEDJUMP', start, T0))
    deliver(aircraftAt('SEEDJUMP', northOf(start, 5000), T0 + 1000))

    expect(newestSeedFlag()).toBe(true)
  })

  it('keeps a measured record unflagged for a speed over the maximum', () => {
    deliverMeasured('MEASUREDJUMP')
    deliver(aircraftAt('MEASUREDJUMP', northOf(start, 5000), T0 + 2000))

    expect(newestSeedFlag()).toBe(undefined)
  })

  it('leaves a measured speed unflagged', () => {
    deliverMeasured('MEASURED')

    expect(newestSeedFlag()).toBe(undefined)
  })

  it('leaves a still sample unflagged', () => {
    deliver(aircraftAt('STILL', start, T0))
    deliver(aircraftAt('STILL', start, T0 + 1000))

    expect(groundspeedOf('STILL')).toBe(0)
    expect(newestSeedFlag()).toBe(undefined)
  })

  it('teaches nothing from a restart after a gap one grid step away, and learns from the samples after it', () => {
    const type = 'B190'
    const restMetres = 9 * 0.3048
    const stepped: Position = { lat: LAT0 + 0.00001, lon: LON0 }
    const deliverLow = (position: Position, afterMs: number): void => {
      deliver({ ...aircraftAt('GRIDSTEP', position, T0 + afterMs), typeCode: type, altitudeAgl: 9 })
    }
    deliverLow(start, 0)
    deliverLow(start, 1000)

    deliverLow(stepped, 10_000)
    // Soft, so a restart that loses its flag also reports what that sample goes on to teach
    expect.soft(newestSeedFlag(), 'the flag of the restart').toBe(true)
    expect(groundspeedOf('GRIDSTEP')).toBe(0)
    expect(restingHeightFor('GRIDSTEP', type), 'after the restart').toBeNull()

    deliverLow(stepped, 11_000)
    expect(newestSeedFlag()).toBeUndefined()
    expect(restingHeightFor('GRIDSTEP', type), 'after two measured samples').toBeNull()

    deliverLow(stepped, 12_000)
    for (const callsign of ['GRIDSTEP', 'GRIDOTHER']) {
      expect(restingHeightFor(callsign, type), callsign).toBeCloseTo(restMetres, 9)
    }
  })

  it('teaches no resting height from aircraft seen once each, low and with no timeline', () => {
    const type = 'AT72'
    const callsigns = ['LOWFINAL1', 'LOWFINAL2', 'LOWFINAL3']
    for (const callsign of callsigns) deliver({ ...aircraftAt(callsign, start, T0), typeCode: type, altitudeAgl: 10 })

    for (const callsign of [...callsigns, 'LOWFINAL4']) expect(restingHeightFor(callsign, type), callsign).toBeNull()
  })
})
