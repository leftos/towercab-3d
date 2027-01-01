import { beforeEach, describe, expect, it } from 'vitest'
import { SOURCE_DISPLAY_DELAYS } from '@/constants/aircraft-timeline'
import { adsbObservations } from '@/services/adsbFeed'
import { geoidService } from '@/services/GeoidService'
import type { AdsbAircraftMemory, AdsbFeedContext, AdsbRecord } from '@/types/adsb'

const NOW = 1_000_000
const LAT = 37.6189
const LON = -122.375
const FOOT = 0.3048

let context: AdsbFeedContext

beforeEach(() => {
  context = {
    receivedAtMs: NOW * 1000,
    fieldElevationM: 4,
    altimeterHpa: null,
    memory: new Map<string, AdsbAircraftMemory>(),
  }
})

function airborne(fields: Partial<AdsbRecord> = {}): AdsbRecord {
  return {
    hex: 'a1b2c3',
    lat: LAT,
    lon: LON,
    seen_pos: 1,
    alt_geom: 1000,
    alt_baro: 900,
    gs: 140,
    track: 280,
    ...fields,
  }
}

function ground(fields: Partial<AdsbRecord> = {}): AdsbRecord {
  return { hex: 'a1b2c3', lat: LAT, lon: LON, seen_pos: 1, alt_baro: 'ground', gs: 12, track: 90, ...fields }
}

/** One answer of the time `now` (s), received at `receivedAt` (s) by this machine's clock */
const run = (records: AdsbRecord[], now = NOW, receivedAt = now) => {
  context.receivedAtMs = receivedAt * 1000
  return adsbObservations(records, now, context)
}
const one = (record: AdsbRecord, now = NOW) => run([record], now)[0]
const msl = (meters: number) => geoidService.mslToEllipsoidal(LAT, LON, meters)

describe('which records are left out', () => {
  it.each<[string, Partial<AdsbRecord>]>([
    ['no latitude', { lat: undefined }],
    ['no longitude', { lon: undefined }],
    ['a latitude that is not finite', { lat: Number.NaN }],
    ['no position age', { seen_pos: undefined }],
    ['a position over 60 s old', { seen_pos: 60.1 }],
    ['no hex', { hex: undefined }],
    ['a made-up address', { hex: '~a1b2c3' }],
    ['a vehicle category', { category: 'C1' }],
    ['TIS-B', { type: 'tisb_icao' }],
  ])('%s', (_name, fields) => {
    expect(run([airborne(fields)])).toEqual([])
  })

  it('keeps a position 60 s old and an MLAT one', () => {
    expect(run([airborne({ seen_pos: 60, type: 'mlat' })])).toHaveLength(1)
  })
})

describe('a bad record', () => {
  it.each<[string, unknown]>([
    ['nothing', null],
    ['no object', 5],
    ['a latitude over 90', airborne({ hex: 'b00001', lat: 90.1 })],
    ['a latitude under -90', airborne({ hex: 'b00001', lat: -90.1 })],
    ['a longitude over 180', airborne({ hex: 'b00001', lon: 180.1 })],
    ['a longitude under -180', airborne({ hex: 'b00001', lon: -180.1 })],
    ['a negative position age', airborne({ hex: 'b00001', seen_pos: -0.1 })],
  ])('costs no other: %s', (_name, bad) => {
    const records = [airborne(), bad as AdsbRecord, airborne({ hex: 'c00001' })]
    expect(run(records).map((item) => item.metadata.cid)).toEqual([0xa1b2c3, 0xc00001])
  })
})

describe('the answer time', () => {
  it.each([Number.NaN, Number.POSITIVE_INFINITY])('gives nothing and keeps the memory when it is %d', (now) => {
    run([airborne()])
    const before = [...context.memory]
    expect(run([airborne({ hex: 'b00001' })], now, NOW)).toEqual([])
    expect([...context.memory]).toEqual(before)
  })

  it.each([
    [-61, 0],
    [-60, 1],
    [0, 1],
    [60, 1],
    [61, 0],
  ])('%d s from the time it was received gives %d observations', (offset, count) => {
    expect(run([airborne()], NOW + offset, NOW)).toHaveLength(count)
    expect(context.memory.size).toBe(count)
  })

  it('is not frozen by one answer from the future', () => {
    expect(run([airborne()], NOW + 3600, NOW)).toEqual([])
    expect(run([airborne()])).toHaveLength(1)
  })

  it('keeps names and headings through an answer 10 minutes in the past', () => {
    run([ground({ r: 'N1', true_heading: 45 })])
    expect(run([ground()], NOW - 600, NOW)).toEqual([])
    const next = one(ground({ flight: 'UAL1', gs: 0 }), NOW + 1)
    expect(next.callsign).toBe('N1')
    expect(next.observation).toMatchObject({ heading: 45, headingIsTrue: true })
  })
})

describe('an observation', () => {
  it('has every field of an airborne aircraft', () => {
    const record = airborne({
      true_heading: 275,
      baro_rate: -640,
      roll: -3,
      flight: 'UAL12 ',
      t: 'B738',
      squawk: '1200',
    })
    expect(run([record])).toEqual([
      {
        callsign: 'UAL12',
        observation: {
          latitude: LAT,
          longitude: LON,
          altitude: 1000 * FOOT,
          heading: 275,
          groundspeed: 140,
          groundTrack: 280,
          headingIsTrue: true,
          onGround: false,
          pitch: null,
          roll: -3,
          verticalRate: -640,
          observedAt: 999_999_000,
          answeredAt: NOW * 1000,
          receivedAt: NOW * 1000,
          source: 'adsb',
          displayDelay: SOURCE_DISPLAY_DELAYS.adsb,
        },
        metadata: {
          cid: 0xa1b2c3,
          aircraftType: 'B738',
          transponder: '1200',
          departure: null,
          arrival: null,
          isParked: false,
        },
      },
    ])
  })

  it('has the round of the poller that asked for it', () => {
    context.roundMs = 16_100
    expect(one(airborne()).observation.roundMs).toBe(16_100)
  })

  it('takes empty values for what the record does not give', () => {
    const item = one(airborne({ gs: undefined, track: undefined }))
    expect(item.observation).toMatchObject({
      groundspeed: 0,
      groundTrack: null,
      heading: 0,
      verticalRate: null,
      roll: null,
    })
    expect(item.metadata).toMatchObject({ aircraftType: null, transponder: '' })
  })
})

describe('each position once', () => {
  const at = (now: number, fields: Partial<AdsbRecord> = {}) => run([airborne(fields)], now).length

  it('sends a new position and not the same one again', () => {
    expect(at(NOW)).toBe(1)
    expect(at(NOW)).toBe(0)
    expect(at(NOW + 2, { seen_pos: 2.8 })).toBe(0)
  })

  it('sends an unmoved aircraft again 300 ms later', () => {
    expect(at(NOW)).toBe(1)
    expect(at(NOW + 0.299)).toBe(0)
    expect(at(NOW + 0.3)).toBe(1)
  })

  it.each([{ lat: LAT + 0.001 }, { lon: LON + 0.001 }])('sends a moved aircraft at the same time: %o', (moved) => {
    expect(at(NOW)).toBe(1)
    expect(at(NOW, moved)).toBe(1)
  })

  it('never sends a time before the last one sent', () => {
    expect(at(NOW)).toBe(1)
    expect(at(NOW, { seen_pos: 2, lat: LAT + 0.001 })).toBe(0)
  })
})

describe('height', () => {
  const altitude = (record: AdsbRecord) => run([record])[0]?.observation.altitude

  it('takes the geometric altitude as it is when airborne', () => {
    expect(altitude(airborne())).toBe(1000 * FOOT)
  })

  it('corrects the pressure altitude by the altimeter', () => {
    context.altimeterHpa = 1003.25
    expect(altitude(airborne({ alt_geom: undefined }))).toBe(msl((900 + (1003.25 - 1013.25) * 27.3) * FOOT))
  })

  it('takes the pressure altitude when no altimeter is known', () => {
    expect(altitude(airborne({ alt_geom: undefined }))).toBe(msl(900 * FOOT))
  })

  it('leaves out an airborne aircraft with no altitude', () => {
    expect(run([airborne({ alt_geom: undefined, alt_baro: undefined })])).toEqual([])
  })

  it('takes the field elevation on the ground', () => {
    expect(altitude(ground({ alt_geom: 500 }))).toBe(msl(4))
  })

  it('takes the geometric altitude on the ground with no field elevation', () => {
    context.fieldElevationM = null
    expect(altitude(ground({ alt_geom: 500 }))).toBe(500 * FOOT)
  })

  it('leaves out a ground aircraft with neither', () => {
    context.fieldElevationM = null
    expect(run([ground()])).toEqual([])
  })
})

describe('heading', () => {
  const headingOf = (record: AdsbRecord, now = NOW) => {
    const { heading, headingIsTrue } = one(record, now).observation
    return { heading, headingIsTrue }
  }

  it('takes the true heading and not the magnetic one', () => {
    expect(headingOf(ground({ true_heading: 45, mag_heading: 33 }))).toEqual({ heading: 45, headingIsTrue: true })
  })

  it.each<[string, AdsbRecord]>([
    ['airborne', airborne({ mag_heading: 33, gs: 0 })],
    ['moving on the ground at 1 kt', ground({ gs: 1, track: 280 })],
  ])('takes the track, then the remembered heading, %s', (_name, record) => {
    one({ ...record, true_heading: 45 })
    expect(headingOf(record, NOW + 1)).toEqual({ heading: 280, headingIsTrue: false })
    expect(headingOf({ ...record, track: undefined }, NOW + 2)).toEqual({ heading: 280, headingIsTrue: false })
  })

  it('keeps the remembered heading at a standstill', () => {
    one(ground({ true_heading: 45 }))
    expect(headingOf(ground({ gs: 0.9 }), NOW + 1)).toEqual({ heading: 45, headingIsTrue: true })
  })

  it('sends a remembered track as true at a standstill', () => {
    one(ground({ gs: 5 }))
    expect(headingOf(ground({ gs: 0, track: 200 }), NOW + 1)).toEqual({ heading: 90, headingIsTrue: true })
  })

  it('keeps a true heading true through a move with no track', () => {
    one(ground({ true_heading: 45 }))
    expect(headingOf(ground({ track: undefined }), NOW + 1)).toEqual({ heading: 45, headingIsTrue: false })
    expect(headingOf(ground({ gs: 0 }), NOW + 2)).toEqual({ heading: 45, headingIsTrue: true })
  })

  it('holds the track that replaced a true heading', () => {
    one(ground({ true_heading: 45 }))
    one(ground(), NOW + 1)
    expect(headingOf(ground({ gs: 0 }), NOW + 2)).toEqual({ heading: 90, headingIsTrue: true })
  })

  it('takes the track at a standstill with no remembered heading, else 0', () => {
    expect(headingOf(ground({ gs: 0 }))).toEqual({ heading: 90, headingIsTrue: false })
    expect(headingOf(ground({ hex: 'b00001', gs: 0, track: undefined }))).toEqual({ heading: 0, headingIsTrue: false })
    expect(headingOf(ground({ hex: 'b00001', gs: 0 }), NOW + 1)).toEqual({ heading: 90, headingIsTrue: false })
  })
})

describe('ground track, vertical rate and roll', () => {
  it.each<[string, AdsbRecord, number | null]>([
    ['airborne', airborne({ true_heading: 45 }), 280],
    ['moving on the ground', ground({ gs: 1, true_heading: 45 }), 45],
    ['moving on the ground with no true heading', ground({ gs: 1 }), 90],
    ['moving on the ground with neither', ground({ gs: 1, track: undefined }), null],
    ['standing', ground({ gs: 0.9, true_heading: 45 }), null],
  ])('ground track %s', (_name, record, expected) => {
    expect(one(record).observation.groundTrack).toBe(expected)
  })

  it('takes the geometric rate without a barometric one', () => {
    expect(one(airborne({ geom_rate: 320 })).observation.verticalRate).toBe(320)
  })

  it('gives no vertical rate or roll on the ground', () => {
    const { observation } = one(ground({ baro_rate: -640, geom_rate: -600, roll: 4 }))
    expect(observation).toMatchObject({ verticalRate: null, roll: null, onGround: true })
  })
})

describe('a speed the record does not give', () => {
  /** The degrees of longitude a distance east takes at LAT */
  const eastDeg = (meters: number) => meters / (111_195 * Math.cos((LAT * Math.PI) / 180))
  const unsaid = (fields: Partial<AdsbRecord> = {}) => ground({ gs: undefined, ...fields })

  it('is the one from the remembered position to this one, and no seed', () => {
    one(unsaid())
    const { observation } = one(unsaid({ lon: LON + eastDeg(20) }), NOW + 2)
    expect(observation.groundspeed).toBeCloseTo(19.44, 1)
    expect(observation).not.toHaveProperty('groundspeedIsSeed')
    expect(observation.groundTrack).toBe(90)
  })

  it('is 0 and a seed with no remembered position', () => {
    expect(one(unsaid()).observation).toMatchObject({ groundspeed: 0, groundspeedIsSeed: true, groundTrack: null })
  })

  it('is 0 and a seed when no time lies between the two positions', () => {
    one(unsaid())
    const { observation } = one(unsaid({ lon: LON + eastDeg(20) }))
    expect(observation).toMatchObject({ groundspeed: 0, groundspeedIsSeed: true })
  })

  it('is the last one sent, marked as it was, within a second of the last position', () => {
    one(ground({ gs: 12 }))
    const { observation } = one(unsaid({ lon: LON + eastDeg(2) }), NOW + 0.1)
    expect(observation.groundspeed).toBe(12)
    expect(observation).not.toHaveProperty('groundspeedIsSeed')
    one(unsaid({ hex: 'b00001' }), NOW + 1)
    const seeded = one(unsaid({ hex: 'b00001', lon: LON + eastDeg(2) }), NOW + 1.1).observation
    expect(seeded).toMatchObject({ groundspeed: 0, groundspeedIsSeed: true })
  })

  it('is a seed when it is measured over a long gap', () => {
    one(unsaid())
    const { observation } = one(unsaid({ lon: LON + eastDeg(100) }), NOW + 240)
    expect(observation.groundspeed).toBeCloseTo(0.81, 2)
    expect(observation.groundspeedIsSeed).toBe(true)
  })

  it('is not measured when the record gives one', () => {
    one(ground())
    const { observation } = one(ground({ gs: 0, lon: LON + eastDeg(20) }), NOW + 2)
    expect(observation.groundspeed).toBe(0)
    expect(observation).not.toHaveProperty('groundspeedIsSeed')
  })
})

describe('pushback', () => {
  /** The observation of an aircraft with its nose to the east after a step of so many metres to the east */
  const afterStep = (meters: number, fields: Partial<AdsbRecord> = {}) => {
    const record = ground({ gs: 3, true_heading: 90, ...fields })
    one(record)
    const lon = LON + meters / (111_195 * Math.cos((LAT * Math.PI) / 180))
    return one({ ...record, lon }, NOW + 2).observation
  }

  it('goes tail first after a step of 3 m or more behind the nose', () => {
    expect(afterStep(-3.01)).toMatchObject({ heading: 90, groundTrack: 270 })
  })

  it.each<[string, number, Partial<AdsbRecord>, number | null]>([
    ['after a step under 3 m', -2.99, {}, 90],
    ['after a step ahead', 20, {}, 90],
    ['at a standstill', -20, { gs: 0.9 }, null],
    ['in the air', -20, { alt_baro: 900, alt_geom: 1000, track: 95 }, 95],
  ])('goes nowhere else %s', (_name, meters, fields, track) => {
    expect(afterStep(meters, fields).groundTrack).toBe(track)
  })
})

describe('the direction of an aircraft with its nose to the east', () => {
  /** A fix this long after the last one (s), at this speed (kt) all the way from it, backwards when negative */
  type Leg = [seconds: number, speedKts: number, fields?: Partial<AdsbRecord>]

  /** The ground tracks of a first fix and of one after each leg */
  const tracks = (legs: Leg[]) => {
    let now = NOW
    let eastM = 0
    return [[0, legs[0][1]] as Leg, ...legs].map(([seconds, speedKts, fields]) => {
      now += seconds
      eastM += speedKts * 0.514444 * seconds
      const lon = LON + eastM / (111_195 * Math.cos((LAT * Math.PI) / 180))
      const record = ground({ gs: Math.abs(speedKts), true_heading: 90, lon, ...fields })
      return one(record, now).observation.groundTrack
    })
  }
  const times = (count: number, leg: Leg) => Array.from({ length: count }, () => leg)

  it('is backwards from the second step of a pushback at 2.5 kt on', () => {
    expect(tracks(times(6, [2, -2.5]))).toEqual([90, 90, 270, 270, 270, 270, 270])
  })

  it('does not flip in a pushback at 2 and 3.2 kt in turn', () => {
    const turns: Leg[] = [
      [2, -2],
      [2, -3.2],
    ]
    expect(tracks([...turns, ...turns, ...turns])).toEqual([90, 90, 270, 270, 270, 270, 270])
  })

  it('turns forwards at the first 3 m after a tug stopped for 6 s', () => {
    const legs = [...times(4, [2, -2.5]), ...times(3, [2, 0]), ...times(2, [2, 2.5])]
    expect(tracks(legs)).toEqual([90, 90, 270, 270, 270, null, null, null, 270, 90])
  })

  it.each([
    { fixes: 'one under 3 m on', dropped: [3] },
    { fixes: 'one 3 m on', dropped: [4] },
    { fixes: 'two in turn', dropped: [3, 4] },
  ])('stays backwards while the true heading drops out: $fixes', ({ dropped }) => {
    const trackOnly = { true_heading: undefined, track: 270 }
    const legs = times(6, [2, -2.5]).map(([seconds, speedKts], i): Leg => {
      return [seconds, speedKts, dropped.includes(i + 1) ? trackOnly : {}]
    })
    expect(tracks(legs)).toEqual([90, 90, 270, 270, 270, 270, 270])
  })

  it('stays forwards while the true heading drops out', () => {
    const dropout: Leg = [2, 2.5, { true_heading: undefined, track: 90 }]
    expect(tracks([...times(2, [2, 2.5]), dropout, dropout, [2, 2.5]])).toEqual([90, 90, 90, 90, 90, 90])
  })

  it('is forwards after a gap of 20 s', () => {
    expect(tracks([[20, -3]])).toEqual([90, 90])
  })

  it.each([
    [10, 270],
    [11, 90],
  ])('at %d kt behind the nose is %d degrees', (speedKts, track) => {
    expect(tracks([[2, -speedKts]])).toEqual([90, track])
  })
})

describe('name', () => {
  const names = (records: AdsbRecord[], now = NOW) => run(records, now).map((item) => item.callsign)

  it('takes the flight, else the registration, else the hex in capitals', () => {
    expect(names([airborne({ flight: ' UAL1 ', r: 'N1' })])).toEqual(['UAL1'])
    expect(names([airborne({ hex: 'b00001', flight: '  ', r: 'N2' })])).toEqual(['N2'])
    expect(names([airborne({ hex: 'b0000a' })])).toEqual(['B0000A'])
  })

  it('keeps the name it was first sent with', () => {
    expect(names([airborne({ r: 'N1' })])).toEqual(['N1'])
    expect(names([airborne({ r: 'N1', flight: 'UAL1' })], NOW + 1)).toEqual(['N1'])
  })

  it('gives a second holder of a name its registration, else its hex', () => {
    const records = [
      airborne({ flight: 'UAL1' }),
      airborne({ hex: 'b00001', flight: 'UAL1', r: 'N2' }),
      airborne({ hex: 'b00002', flight: 'UAL1' }),
      airborne({ hex: 'b00003', flight: 'UAL1', r: 'N2' }),
    ]
    expect(names(records)).toEqual(['UAL1', 'N2', 'B00002', 'B00003'])
  })
})

describe('memory', () => {
  it('forgets an aircraft not sent for 6 minutes, a minute after its hold', () => {
    run([airborne({ r: 'N1' })])
    run([], NOW + 359)
    expect(context.memory.has('a1b2c3')).toBe(true)
    run([], NOW + 360)
    expect(context.memory.has('a1b2c3')).toBe(false)
  })

  it('gives a forgotten aircraft a new name', () => {
    run([airborne({ r: 'N1' })])
    expect(one(airborne({ flight: 'UAL1' }), NOW + 360).callsign).toBe('UAL1')
  })
})
