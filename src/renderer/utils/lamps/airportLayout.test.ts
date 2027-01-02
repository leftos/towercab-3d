import { describe, expect, it } from 'vitest'
import { type AirfieldData, airportLamps, type RunwayEndData } from './airportLayout'
import { LAMP_RULE } from './lampMath'

const LAT = 40
const end = (id: string, lon: number, more: Partial<RunwayEndData> = {}): RunwayEndData => ({
  id,
  lat: LAT,
  lon,
  displacedM: 0,
  als: 0,
  tdz: false,
  reil: 0,
  ...more,
})
/** A runway from west to east, about 2,560 m long */
const field = (
  more: Partial<AirfieldData['runways'][number]> = {},
  lines: AirfieldData['lines'] = [],
): AirfieldData => ({
  elevationM: 0,
  runways: [{ widthM: 45, centre: false, edge: 2, ends: [end('09', -100), end('27', -99.97)], ...more }],
  lines,
  objects: [],
})
const kinds = (airfield: AirfieldData) => new Set(airportLamps(airfield).map(({ kind }) => kind))

describe('airportLamps', () => {
  it('leaves a runway without edge lights dark, its approach included', () => {
    expect(
      airportLamps(field({ edge: 0, centre: true, ends: [end('09', -100, { als: 2, tdz: true }), end('27', -99.97)] })),
    ).toEqual([])
  })
  it('gives no lights to an airport without runways', () => {
    expect(airportLamps({ elevationM: 0, runways: [], lines: [], objects: [] })).toEqual([])
  })
  it('shows the last 2,000 ft yellow to the aircraft that run toward them alone', () => {
    const yellow = airportLamps(field()).filter(({ kind }) => kind === 'edgeYellow')
    for (const { lon, facing } of yellow) {
      // Light to the west is for aircraft that run east.
      if (facing[0] < 0) expect(lon).toBeGreaterThan(-99.978)
      else expect(lon).toBeLessThan(-99.992)
    }
    expect(yellow.some(({ facing }) => facing[0] < 0)).toBe(true)
  })
  it('shows green to an aircraft that lands and red to one that runs out', () => {
    const atWest = airportLamps(field()).filter(({ lon }) => lon < -99.9999)
    expect(atWest.filter(({ kind }) => kind === 'threshold').every(({ facing }) => facing[0] < 0)).toBe(true)
    expect(atWest.filter(({ kind }) => kind === 'runwayEnd').every(({ facing }) => facing[0] > 0)).toBe(true)
  })
  it('moves the green lights to a displaced threshold', () => {
    const green = airportLamps(field({ ends: [end('09', -100, { displacedM: 300 }), end('27', -99.97)] })).filter(
      ({ kind, facing }) => kind === 'threshold' && facing[0] < 0,
    )
    for (const { lon } of green) expect((lon + 100) * 85_400).toBeCloseTo(300, -1)
  })
  it('has centreline, touchdown and approach lights only where the data says so', () => {
    expect(kinds(field())).toEqual(new Set(['edgeWhiteBoth', 'edgeWhite', 'edgeYellow', 'threshold', 'runwayEnd']))
    const full = kinds(field({ centre: true, ends: [end('09', -100, { als: 2, tdz: true }), end('27', -99.97)] }))
    for (const kind of ['centreRed', 'centreWhite', 'touchdown', 'approach', 'approachRed', 'approachFlash'] as const) {
      expect(full).toContain(kind)
    }
  })
  it('lights the stop bar of a hold line in low visibility only, toward its right, where the taxiway is', () => {
    const line: [number, number][] = [
      [40.01, -100],
      [40.0105, -100],
    ]
    const bars = airportLamps(field({}, [{ code: 104, points: line }])).filter(({ kind }) => kind === 'stopBar')
    expect(bars.length).toBeGreaterThan(15)
    for (const { rule, facing } of bars) {
      expect(rule).toBe(LAMP_RULE.lowVisibility)
      expect(facing[0]).toBeCloseTo(1, 5)
    }
  })
  it('has a stop bar take the place of the hold bar beside it, and leaves a hold bar elsewhere lit', () => {
    const beside: [number, number][] = [
      [40.01, -100],
      [40.0105, -100],
    ]
    const apart: [number, number][] = [
      [40.02, -100],
      [40.0205, -100],
    ]
    const lines = [
      { code: 4, points: beside },
      { code: 103, points: beside },
      { code: 103, points: apart },
    ]
    const holds = airportLamps(field({}, lines)).filter(({ kind }) => kind === 'hold')
    expect(holds).toHaveLength(6)
    for (const { lat, rule } of holds) {
      expect(rule).toBe(lat < 40.015 ? LAMP_RULE.steppedGoodVisibility : LAMP_RULE.stepped)
    }
  })
  it('gives a clearance bar the three lamps of its middle, 1.5 m apart, and a guard bar its full row', () => {
    const points: [number, number][] = [
      [40.01, -100],
      [40.0105, -100],
    ]
    const norths = (code: number, kind: string) =>
      airportLamps(field({}, [{ code, points }]))
        .filter((lamp) => lamp.kind === kind)
        .map(({ lat }) => (lat - 40.01025) * 110_990)
    const bar = norths(103, 'hold')
    expect(bar).toHaveLength(3)
    for (const [i, north] of bar.entries()) expect(north).toBeCloseTo((i - 1) * 1.5, 3)
    expect(norths(104, 'guard').length).toBeGreaterThan(15)
  })
  it('puts one lamp where two lines run on top of each other', () => {
    const points: [number, number][] = [
      [40.01, -100],
      [40.01, -99.99],
    ]
    const count = (lines: AirfieldData['lines']) =>
      airportLamps(field({}, lines)).filter(({ kind }) => kind === 'taxiEdge').length
    expect(count([{ code: 102, points }])).toBeGreaterThan(20)
    expect(
      count([
        { code: 102, points },
        { code: 102, points },
      ]),
    ).toBe(count([{ code: 102, points }]))
  })
})
