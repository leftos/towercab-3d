// @vitest-environment node
import { describe, expect, it } from 'vitest'
import type { Runway } from '@/types/airport'
import { type AircraftLights, flashShiftS, LightStates, type LightSubject } from '@/utils/aircraft/lightState'

const LAT = 37.62
const LON = -122.38
const M_PER_DEG_LAT = 111320
const M_PER_DEG_LON = M_PER_DEG_LAT * Math.cos((LAT * Math.PI) / 180)
const FIVE_MINUTES_MS = 300_000
const M_PER_FT = 0.3048

/** A point this many metres east and north of the origin */
const at = (x: number, y: number) => ({ latitude: LAT + y / M_PER_DEG_LAT, longitude: LON + x / M_PER_DEG_LON })

const end = (ident: string, x: number, headingTrue: number) => ({
  ident,
  lat: at(x, 0).latitude,
  lon: at(x, 0).longitude,
  headingTrue,
  elevationFt: null,
  displacedThresholdFt: 0,
})

/** A runway 3000 m long running east from the origin */
const RUNWAYS: Runway[] = [
  {
    ident: '09/27',
    lowEnd: end('09', 0, 90),
    highEnd: end('27', 3000, 270),
    lengthFt: 3000 / M_PER_FT,
    widthFt: 150,
    surface: 'ASPH',
    lighted: true,
    closed: false,
  },
]

const NARROW: Runway[] = RUNWAYS.map((runway) => ({ ...runway, widthFt: 75 }))

const ON_RUNWAY = at(1500, 0)
const OFF_RUNWAY = at(1500, 500)

/** An aircraft standing off the runway, heading east, with the given changes */
const subject = (changes: Partial<LightSubject> = {}): LightSubject => ({
  callsign: 'UAL1',
  isParked: false,
  hovers: false,
  inContact: true,
  groundspeedKt: 0,
  track: 90,
  heading: 90,
  altitudeM: 10,
  ...OFF_RUNWAY,
  timeMs: 0,
  ...changes,
})

const lights = (
  beacon: boolean,
  navigation: boolean,
  strobe: boolean,
  taxi: boolean,
  landing: boolean,
): AircraftLights => ({
  beacon,
  navigation,
  strobe,
  taxi,
  landing,
})

const DARK = lights(false, true, false, false, false)
const BEACON_ONLY = lights(true, true, false, false, false)
const TAXIING = lights(true, true, false, true, false)
const ACROSS = lights(true, true, true, true, false)
const ALL_ON = lights(true, true, true, true, true)
const IN_THE_AIR = lights(true, true, true, false, true)

/** Lights whose recorded data has no move, unless a reader is given */
const newStates = (readLastMove: (callsign: string, timeMs: number) => number | null = () => null) =>
  new LightStates(readLastMove)

const look = (states: LightStates, changes: Partial<LightSubject> = {}, runways: readonly Runway[] | null = RUNWAYS) =>
  states.of(subject(changes), runways, true, 0)

const first = (changes: Partial<LightSubject>, runways: readonly Runway[] | null = RUNWAYS) =>
  look(newStates(), changes, runways)

describe('the rows of the rule, by night', () => {
  it('shows a parked aircraft that does not move its navigation lights alone', () => {
    expect(first({ isParked: true, ...ON_RUNWAY })).toEqual(DARK)
  })

  it('lights an airborne aircraft with the landing light by height', () => {
    expect(first({ inContact: false, groundspeedKt: 130, altitudeM: 1000 })).toEqual(IN_THE_AIR)
  })

  it('lights everything for an aircraft on a runway and along it', () => {
    expect(first({ groundspeedKt: 5, ...ON_RUNWAY })).toEqual(ALL_ON)
  })

  it('counts an aircraft standing along a runway without having moved as lined up', () => {
    expect(first(ON_RUNWAY)).toEqual(ALL_ON)
  })

  it('lights everything for a fast aircraft on the ground while the runways are not loaded', () => {
    expect(first({ groundspeedKt: 45 }, null)).toEqual(ALL_ON)
  })

  it('lights everything for a fast aircraft on the ground with no runway under it', () => {
    expect(first({ groundspeedKt: 130 })).toEqual(ALL_ON)
  })

  it('keeps strobe and landing on for a fast aircraft in contact before the threshold', () => {
    expect(first({ groundspeedKt: 140, ...at(-200, 0) })).toEqual(ALL_ON)
  })

  it('keeps the landing light off for an aircraft moving across a runway', () => {
    expect(first({ groundspeedKt: 5, heading: 0, track: 0, ...ON_RUNWAY })).toEqual(ACROSS)
  })

  it('keeps a still aircraft across a runway lit for five minutes after it moved', () => {
    const states = newStates()
    const across = { heading: 0, track: 0, ...ON_RUNWAY }
    look(states, { groundspeedKt: 5, ...across })
    expect(look(states, { timeMs: FIVE_MINUTES_MS, ...across })).toEqual(ACROSS)
    expect(look(states, { timeMs: FIVE_MINUTES_MS + 1000, ...across })).toEqual(DARK)
  })

  it('shows the beacon alone for an aircraft moving against its heading', () => {
    expect(first({ groundspeedKt: 3, track: 270 })).toEqual(BEACON_ONLY)
  })

  it('shows the taxi light for a moving aircraft', () => {
    expect(first({ groundspeedKt: 15 })).toEqual(TAXIING)
  })

  it('shows the beacon alone for a still aircraft up to five minutes sharp, then none', () => {
    const states = newStates()
    look(states, { groundspeedKt: 5 })
    expect(look(states, { timeMs: FIVE_MINUTES_MS })).toEqual(BEACON_ONLY)
    expect(look(states, { timeMs: FIVE_MINUTES_MS + 1000 })).toEqual(DARK)
  })

  it('leaves an aircraft never seen moving without a beacon', () => {
    expect(first({})).toEqual(DARK)
  })
})

describe('by day', () => {
  it.each([
    ['parked', { isParked: true }],
    ['airborne', { inContact: false, groundspeedKt: 130 }],
    ['lined up', ON_RUNWAY],
    ['taxiing', { groundspeedKt: 15 }],
    ['still', {}],
  ])('puts the navigation lights out for an aircraft %s', (_, changes) => {
    expect(newStates().of(subject(changes), RUNWAYS, false, 0).navigation).toBe(false)
  })
})

describe('the edges', () => {
  it('moves from 2 kt', () => {
    expect(first({ groundspeedKt: 2 })).toEqual(TAXIING)
    expect(first({ groundspeedKt: 1.9 })).toEqual(DARK)
  })

  it('moves against its heading up to 10 kt', () => {
    expect(first({ groundspeedKt: 10, track: 270 })).toEqual(BEACON_ONLY)
    expect(first({ groundspeedKt: 10.1, track: 270 })).toEqual(TAXIING)
  })

  it('moves against its heading past 120 degrees apart', () => {
    expect(first({ groundspeedKt: 5, heading: 350, track: 110 })).toEqual(TAXIING)
    expect(first({ groundspeedKt: 5, heading: 350, track: 111 })).toEqual(BEACON_ONLY)
    expect(first({ groundspeedKt: 5, heading: 110, track: 349 })).toEqual(BEACON_ONLY)
  })

  it.each([
    ['loaded', RUNWAYS],
    ['not loaded', null],
  ])('lights everything on the ground from 40 kt with the runways %s', (_, runways) => {
    expect(first({ groundspeedKt: 40 }, runways)).toEqual(ALL_ON)
    expect(first({ groundspeedKt: 39.9 }, runways)).toEqual(TAXIING)
  })

  it.each([false, null])('takes an aircraft with contact %s as airborne from 30 kt', (inContact) => {
    expect(first({ inContact, groundspeedKt: 29.9 })).toEqual(TAXIING)
    expect(first({ inContact, groundspeedKt: 30 })).toEqual(IN_THE_AIR)
  })

  it('leaves a standing aircraft without contact at a gate dark, and without a beacon once contact settles', () => {
    const states = newStates()
    expect(look(states, { inContact: false })).toEqual(DARK)
    expect(look(states, { timeMs: 1000 })).toEqual(DARK)
  })

  it('takes a helicopter at a standstill as airborne only once it is known to have no contact', () => {
    expect(first({ hovers: true, inContact: false })).toEqual(IN_THE_AIR)
    expect(first({ hovers: true, inContact: null })).toEqual(DARK)
  })

  it('lights a parked aircraft that taxies, rolls or flies by what it does', () => {
    expect(first({ isParked: true, groundspeedKt: 5 })).toEqual(TAXIING)
    expect(first({ isParked: true, groundspeedKt: 130, ...ON_RUNWAY })).toEqual(ALL_ON)
    expect(first({ isParked: true, groundspeedKt: 130, inContact: false })).toEqual(IN_THE_AIR)
    expect(first({ isParked: true, groundspeedKt: 2 })).toEqual(TAXIING)
    expect(first({ isParked: true, groundspeedKt: 1.9 })).toEqual(DARK)
  })

  it('leaves an aircraft holding short 125 ft from a narrow runway off it', () => {
    const states = newStates()
    look(states, { groundspeedKt: 5 }, NARROW)
    expect(look(states, { heading: 0, timeMs: 10_000, ...at(1500, 125 * M_PER_FT) }, NARROW)).toEqual(BEACON_ONLY)
  })

  it('leaves an aircraft on a parallel taxiway 150 ft from the centreline off the runway', () => {
    expect(first({ groundspeedKt: 15, ...at(1500, 150 * M_PER_FT) }, NARROW)).toEqual(TAXIING)
  })

  it('shows the beacon alone up to 10 kt while no track is known', () => {
    expect(first({ groundspeedKt: 3, track: null })).toEqual(BEACON_ONLY)
    expect(first({ groundspeedKt: 10.1, track: null })).toEqual(TAXIING)
  })

  it('switches the landing light off above 3,109 m and on again under 3,048 m', () => {
    const states = newStates()
    const landingAt = (altitudeM: number) => look(states, { inContact: false, groundspeedKt: 130, altitudeM }).landing
    const heights = [3000, 3048, 3109, 3110, 3109, 3048, 3047]
    expect(heights.map(landingAt)).toEqual([true, true, true, false, false, false, true])
  })

  it('has the landing light on at a first look between the two heights', () => {
    expect(first({ inContact: false, groundspeedKt: 130, altitudeM: 3080 }).landing).toBe(true)
  })
})

describe('the memory', () => {
  it('counts an airborne aircraft as moving', () => {
    const states = newStates()
    look(states, { inContact: false, groundspeedKt: 130 })
    expect(look(states, { timeMs: 4000 })).toEqual(TAXIING)
    expect(look(states, { timeMs: 4001 })).toEqual(BEACON_ONLY)
  })

  it('keeps the beacons of a queue when the clock steps 20 ms back, and forgets them at 2 s', () => {
    const states = newStates()
    const queue = ['UAL1', 'DAL2']
    const beacons = (timeMs: number) => queue.map((callsign) => look(states, { callsign, timeMs }).beacon)
    for (const callsign of queue) look(states, { callsign, groundspeedKt: 5, timeMs: 10_000 })
    expect(beacons(9980)).toEqual([true, true])
    expect(beacons(9000)).toEqual([true, true])
    expect(beacons(8000)).toEqual([false, false])
  })

  it('is forgotten by a replay set back while holding short, until the aircraft moves again', () => {
    const states = newStates()
    look(states, { groundspeedKt: 5, timeMs: 10_000 })
    expect(look(states, { timeMs: 20_000 })).toEqual(BEACON_ONLY)
    expect(look(states, { timeMs: 15_000 })).toEqual(DARK)
    expect(look(states, { timeMs: 16_000 })).toEqual(DARK)
    expect(look(states, { groundspeedKt: 5, timeMs: 17_000 })).toEqual(TAXIING)
    expect(look(states, { timeMs: 21_000 })).toEqual(TAXIING)
    expect(look(states, { timeMs: 21_001 })).toEqual(BEACON_ONLY)
  })

  it('forgets the callsigns that are not kept', () => {
    const states = newStates()
    look(states, { groundspeedKt: 5 })
    look(states, { callsign: 'DAL2', groundspeedKt: 5 })
    states.keepOnly(new Set(['DAL2']))
    expect(look(states)).toEqual(DARK)
    expect(look(states, { callsign: 'DAL2' })).toEqual(TAXIING)
  })

  it('is each callsign’s own', () => {
    const states = newStates()
    const moved = look(states, { groundspeedKt: 5 })
    const still = look(states, { callsign: 'DAL2' })
    expect(still).toEqual(DARK)
    expect(moved).toEqual(TAXIING)
    expect(look(states)).toBe(moved)
  })
})

describe('a parked flag that stays set', () => {
  it.each([
    ['on a taxiway', OFF_RUNWAY, BEACON_ONLY],
    ['lined up', ON_RUNWAY, ALL_ON],
  ])('keeps the lights of an aircraft standing %s for five minutes after it moved', (_, place, expected) => {
    const states = newStates()
    const parked = { isParked: true, ...place }
    look(states, { groundspeedKt: 5, ...parked })
    expect(look(states, { timeMs: 60_000, ...parked })).toEqual(expected)
    expect(look(states, { timeMs: 360_000, ...parked })).toEqual(DARK)
  })
})

describe('a speed that wavers round 2 kt', () => {
  const lookAtSpeeds = (track: number, stoppedTrack = track) => {
    const states = newStates()
    const speeds = [1, 2, 1, 3, 1]
    const wavering = speeds.map((groundspeedKt, i) => ({ ...look(states, { groundspeedKt, track, timeMs: i * 1000 }) }))
    const stopped = [7000, 7100].map((timeMs) => ({ ...look(states, { track: stoppedTrack, timeMs }) }))
    return [...wavering, ...stopped]
  }

  it('does not blink the taxi light, which goes off 4 s after the last move', () => {
    expect(lookAtSpeeds(90)).toEqual([DARK, TAXIING, TAXIING, TAXIING, TAXIING, TAXIING, BEACON_ONLY])
  })

  it('never shows the taxi light of a pushback', () => {
    const pushed = [DARK, BEACON_ONLY, BEACON_ONLY, BEACON_ONLY, BEACON_ONLY, BEACON_ONLY, BEACON_ONLY]
    // A standing aircraft is drawn with its track on its heading
    expect(lookAtSpeeds(270, 90)).toEqual(pushed)
  })
})

describe('the end of a pushback', () => {
  const pushed = () => {
    const states = newStates()
    look(states, { groundspeedKt: 3, track: 270 })
    return states
  }

  it('keeps the beacon alone for the 4 s after the last move and after them', () => {
    const states = pushed()
    const stopped = [1000, 4000, 4001, 10_000].map((timeMs) => ({ ...look(states, { timeMs }) }))
    expect(stopped).toEqual([BEACON_ONLY, BEACON_ONLY, BEACON_ONLY, BEACON_ONLY])
  })

  it('shows the taxi light at the first look of a taxi forward', () => {
    const states = pushed()
    expect(look(states, { timeMs: 2000 })).toEqual(BEACON_ONLY)
    expect(look(states, { groundspeedKt: 3, timeMs: 3000 })).toEqual(TAXIING)
    expect(look(states, { timeMs: 4000 })).toEqual(TAXIING)
  })

  it('goes by the track of now where the last move was read from the recorded data', () => {
    const recorded = () => newStates((_, timeMs) => timeMs - 1000)
    expect(look(recorded(), {})).toEqual(TAXIING)
    expect(look(recorded(), { track: 270 })).toEqual(BEACON_ONLY)
  })
})

describe('a forward jump', () => {
  const HOUR_MS = 3_600_000
  const TEN = 10 * HOUR_MS
  const minutesPastTen = (minutes: number) => TEN + minutes * 60_000

  /** Taxiing at 10:00, then standing at 10:20, with what a reader answers there */
  const jumped = (answer: number | null) => {
    const asked: number[] = []
    const states = newStates((_, timeMs) => {
      asked.push(timeMs)
      return timeMs === TEN ? null : answer
    })
    look(states, { groundspeedKt: 5, timeMs: TEN })
    const standing = { ...look(states, { timeMs: minutesPastTen(20) }) }
    return { states, asked, standing }
  }

  it.each([
    ['a later move', minutesPastTen(18), BEACON_ONLY],
    ['an earlier move', minutesPastTen(-1), DARK],
    ['no move', null, DARK],
  ])('reads the last move again, and goes by %s', (_, answer, expected) => {
    const { asked, standing } = jumped(answer)
    expect(standing).toEqual(expected)
    expect(asked).toEqual([TEN, minutesPastTen(20)])
  })

  it('keeps a move in memory over no answer, and asks nothing up to 2 s past the last look', () => {
    const asked: number[] = []
    const states = newStates((_, timeMs) => {
      asked.push(timeMs)
      return null
    })
    look(states, { groundspeedKt: 5, timeMs: 10_000 })
    expect(look(states, { timeMs: 12_000 })).toEqual(TAXIING)
    expect(asked).toEqual([10_000])
    expect(look(states, { timeMs: 14_001 })).toEqual(BEACON_ONLY)
    expect(asked).toEqual([10_000, 14_001])
    look(states, { timeMs: 15_901 })
    expect(asked).toEqual([10_000, 14_001])
  })
})

describe('the landing light over a high field', () => {
  const airborneAt = (fieldElevationM: number, heights: number[]) => {
    const states = newStates()
    return heights.map((altitudeM) => {
      const flying = subject({ inContact: false, groundspeedKt: 130, altitudeM })
      return { ...states.of(flying, RUNWAYS, true, fieldElevationM) }
    })
  }
  const LANDING_OFF = lights(true, true, true, false, false)

  it('goes by the height over the field where that is higher', () => {
    expect(airborneAt(4061, [4250, 5585, 5646, 5700, 5585, 5584])).toEqual([
      IN_THE_AIR,
      IN_THE_AIR,
      IN_THE_AIR,
      LANDING_OFF,
      LANDING_OFF,
      IN_THE_AIR,
    ])
    expect(airborneAt(0, [3047, 3110])).toEqual([IN_THE_AIR, LANDING_OFF])
  })
})

describe('a replay set back', () => {
  const MINUTE_MS = 60_000

  it('ends dark when scrubbed back in steps of 0.6 s past every move', () => {
    const states = newStates()
    look(states, { groundspeedKt: 5, timeMs: 8 * MINUTE_MS })
    for (let timeMs = 8 * MINUTE_MS - 600; timeMs > 2 * MINUTE_MS; timeMs -= 600) look(states, { timeMs })
    expect(look(states, { timeMs: 2 * MINUTE_MS })).toEqual(DARK)
  })

  it('keeps the beacon of an aircraft that the recorded data has moving 20 s before', () => {
    const states = newStates((_, timeMs) => timeMs - 20_000)
    look(states, { groundspeedKt: 5, timeMs: 100_000 })
    expect(look(states, { timeMs: 85_000 })).toEqual(BEACON_ONLY)
  })

  it('reads the last move at the first look and after a forget alone', () => {
    const asked: [string, number][] = []
    const states = newStates((callsign, timeMs) => {
      asked.push([callsign, timeMs])
      return null
    })
    for (const timeMs of [20_000, 21_000, 22_000, 10_000, 10_100, 10_200]) look(states, { timeMs })
    expect(asked).toEqual([
      ['UAL1', 20_000],
      ['UAL1', 10_000],
    ])
  })
})

describe('flashShiftS', () => {
  const callsigns = Array.from({ length: 100 }, (_, i) => `UAL${100 + i}`)

  it('stays from 0 up to but not including the period', () => {
    for (const callsign of callsigns) {
      const shift = flashShiftS(callsign, 1.2)
      expect(shift).toBeGreaterThanOrEqual(0)
      expect(shift).toBeLessThan(1.2)
    }
  })

  it('gives a callsign the same share of any period', () => {
    expect(flashShiftS('UAL1', 1)).toBe(flashShiftS('UAL1', 1))
    expect(flashShiftS('UAL1', 2)).toBeCloseTo(2 * flashShiftS('UAL1', 1), 12)
  })

  it('spreads callsigns that differ in the last character alone over more than half the period', () => {
    const shares = callsigns.slice(0, 10).map((callsign) => flashShiftS(callsign, 1))
    shares.sort((a, b) => a - b)
    expect(shares[9] - shares[0]).toBeGreaterThan(0.5)
  })

  it('differs for most of 100 callsigns', () => {
    expect(new Set(callsigns.map((callsign) => flashShiftS(callsign, 1))).size).toBeGreaterThan(90)
  })
})
