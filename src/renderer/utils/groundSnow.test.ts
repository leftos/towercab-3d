import { describe, expect, it } from 'vitest'
import { type GroundState, groundStateFrom, type WeatherReport } from '@/utils/groundSnow'

const HOUR_MS = 3_600_000
const BASE_MS = Date.UTC(2026, 0, 10)

const at = (hour: number) => BASE_MS + hour * HOUR_MS

/** Temperature and dewpoint groups by the temperature in degrees Celsius */
const MINUS_5 = 'M05/M07'
const MINUS_2 = 'M02/M04'
const MINUS_1 = 'M01/M03'
const ZERO = '00/M01'
const PLUS_1 = '01/M01'
const PLUS_2 = '02/00'
const PLUS_3 = '03/01'
const PLUS_5 = '05/03'
const PLUS_8 = '08/06'

/** One report at an hour from the base, with a 10 kt wind */
function report(hour: number, weather: string, temperature: string, remarks = '', start = 'METAR'): WeatherReport {
  const rawOb = `${start} KMSP 100000Z 27010KT 5SM ${weather} ${temperature} A2990 RMK AO2 ${remarks}`
  return { obsTime: at(hour), rawOb, tempC: null }
}

/** The same report once an hour from the first hour to the last */
function hourly(first: number, last: number, weather: string, temperature: string, remarks = ''): WeatherReport[] {
  return Array.from({ length: last - first + 1 }, (_, i) => report(first + i, weather, temperature, remarks))
}

/** Eight reports of light snow at -5, hours 00 to 07 */
const base = () => hourly(0, 7, '-SN', MINUS_5)

function stateAt(reports: WeatherReport[], hour: number): GroundState {
  const state = groundStateFrom(reports, at(hour))
  if (!state) throw new Error('no state from these reports')
  return state
}

type Expected = [water: number, depth: number, isLoose: boolean, wetness: number, standing: number]

function expectGround(state: GroundState, [water, depth, isLoose, wetness, standing]: Expected): void {
  expect(Math.abs(state.waterMm - water), `water ${state.waterMm}`).toBeLessThanOrEqual(0.02)
  expect(Math.abs(state.depthMm - depth), `depth ${state.depthMm}`).toBeLessThanOrEqual(Math.max(depth * 0.005, 0.1))
  expect(state.isLoose).toBe(isLoose)
  expect(Math.abs(state.wetness - wetness), `wetness ${state.wetness}`).toBeLessThanOrEqual(0.01)
  expect(Math.abs(state.standingMm - standing), `standing ${state.standingMm}`).toBeLessThanOrEqual(0.01)
}

describe('groundStateFrom: snow and melt', () => {
  it('dry snow all night', () => {
    expectGround(stateAt(base(), 8), [4.8, 45.7, true, 0, 0])
  })

  it('snow then thaw', () => {
    expectGround(stateAt([...base(), ...hourly(8, 13, '', PLUS_3)], 14), [2.82, 25.2, false, 0.26, 0.33])
  })

  it('full thaw', () => {
    expectGround(stateAt([...base(), ...hourly(8, 31, '', PLUS_3)], 32), [0, 0, false, 0, 0])
  })

  it('rain on snow', () => {
    expectGround(stateAt([...base(), ...hourly(8, 9, 'RA', PLUS_2)], 10), [3.45, 32.2, false, 0.99, 4.04])
  })

  it('heavy rain clears it', () => {
    expectGround(stateAt([...base(), ...hourly(8, 11, '+RA', PLUS_3)], 12), [0, 0, false, 1, 12.85])
  })

  it('goes on melting when the history ended five hours ago above freezing', () => {
    const state = stateAt([...hourly(0, 3, '-SN', MINUS_5), report(4, '', PLUS_3)], 9)

    expect(state.waterMm).toBeCloseTo(0.75, 2)
    expect(state.isLoose).toBe(false)
  })
})

describe('groundStateFrom: standing water', () => {
  /** Standing water after moderate rain that ended some hours ago */
  function afterRain(rainHours: number, dryHours: number): number {
    const reports = [...hourly(0, Math.ceil(rainHours) - 1, 'RA', PLUS_8), report(rainHours, '', PLUS_8)]
    return stateAt(reports, rainHours + dryHours).standingMm
  }

  it.each([
    [0.5, 0, 1.574],
    [1, 0, 2.528],
    [3, 0, 3.801],
    [3, 1, 1.398],
    [3, 2, 0.514],
  ])('holds after %s h of moderate rain and %s h without', (rainHours, dryHours, standing) => {
    expect(afterRain(rainHours, dryHours)).toBeCloseTo(standing, 3)
  })

  it('leaves more after 3 h of rain than after 30 min, and under 15% of it two hours later', () => {
    expect(afterRain(3, 0)).toBeGreaterThan(2 * afterRain(0.5, 0))
    expect(afterRain(3, 2)).toBeLessThan(0.15 * afterRain(3, 0))
  })

  it('has none in freezing rain, though the ground is wet', () => {
    const state = stateAt(hourly(0, 2, 'FZRA', MINUS_2), 3)
    expect(state.standingMm).toBe(0)
    expect(state.wetness).toBeGreaterThan(0.9)
  })
})

describe('groundStateFrom: measured depth and amounts', () => {
  it('measured depth 4/004', () => {
    const reports = base()
    reports[6] = report(6, '-SN', MINUS_5, '4/004')

    expectGround(stateAt(reports, 8), [11.83, 112.3, true, 0, 0])
  })

  it('SNINCR 2/010', () => {
    expectGround(stateAt([...base(), report(8, '-SN', MINUS_5, 'SNINCR 2/010')], 8), [26.66, 254, true, 0, 0])
  })

  it('takes a depth on bare ground, at a density of 0.2', () => {
    expectGround(stateAt([report(0, '', MINUS_5, '4/004')], 0), [20.32, 101.6, false, 0, 0])
  })

  it('measured P0004', () => {
    const measured = hourly(1, 8, '-SN', MINUS_5, 'P0004')

    expectGround(stateAt([report(0, '-SN', MINUS_5), ...measured], 8), [8.13, 77.4, true, 0, 0])
  })

  it('reads P0000 as a trace', () => {
    const state = stateAt([report(0, '-SN', MINUS_5), report(1, '-SN', MINUS_5, 'P0000')], 1)

    expect(state.waterMm).toBeCloseTo(0.1, 6)
  })

  it('ignores a P on a special', () => {
    const special = report(0.5, '-SN', MINUS_5, 'P0100', 'SPECI')

    expect(stateAt([report(0, '-SN', MINUS_5), special], 1).waterMm).toBeCloseTo(0.6, 6)
  })

  it('ignores an amount with no precipitation reported in its window', () => {
    const state = stateAt([report(0, '', MINUS_5), report(1, '', MINUS_5, 'P0100')], 1)

    expect(state.waterMm).toBe(0)
  })

  /** Light snow from 22 UTC to 06 UTC: the last report is hour 08 of the case */
  function sixHourCase(fifth: string): WeatherReport[] {
    const reports = hourly(-2, 6, '-SN', MINUS_5)
    reports[5] = report(3, '-SN', MINUS_5, fifth)
    reports[8] = report(6, '-SN', MINUS_5, '60030')
    return reports
  }

  it('6-hour group 60030', () => {
    expectGround(stateAt(sixHourCase(''), 6), [8.82, 84, true, 0, 0])
  })

  it.each([
    ['below the group', 'P0004', 8.82],
    ['above the group', 'P0100', 26.6],
  ])('leaves an hour with its own P out of the 6-hour group, %s', (_case, remarks, water) => {
    expect(stateAt(sixHourCase(remarks), 6).waterMm).toBeCloseTo(water, 2)
  })
})

describe('groundStateFrom: what a measured amount covers', () => {
  /** Minutes past an hour, as hours from the base */
  const clock = (hour: number, minute: number) => hour + minute / 60

  it.each([
    ['-SN', 'P0004', 1.016],
    ['+SN', 'P0001', 0.254],
  ])('gives %s still in force the amount of a dry report, %s', (weather, remarks, water) => {
    const reports = [report(clock(0, 53), weather, MINUS_5), report(clock(1, 54), '', MINUS_5, remarks)]

    expect(stateAt(reports, clock(1, 54)).waterMm).toBeCloseTo(water, 3)
  })

  it("takes the type of a report still in force when the amount's time starts", () => {
    const reports = [report(clock(0, 30), '-SN', MINUS_5, '', 'SPECI'), report(clock(1, 54), '', MINUS_5, 'P0004')]

    expect(stateAt(reports, clock(1, 54)).waterMm).toBeCloseTo(0.6 * 0.4 + 1.016, 3)
  })

  /** Snow from 12 to 18 UTC with 2.54 mm in the 3 hours to 15 and 7.62 mm in the 6 hours to 18 */
  function threeInSix(lastWeather: string): WeatherReport[] {
    const reports = hourly(12, 17, '-SN', ZERO)
    reports[3] = report(15, '-SN', ZERO, '60010')
    return [...reports, report(18, lastWeather, ZERO, '60030')]
  }

  it('adds what the 6-hour amount has over the 3-hour one', () => {
    expect(stateAt(threeInSix('-SN'), 18).waterMm).toBeCloseTo(7.62, 3)
  })

  it('keeps the 3-hour amount as measured, of its own type', () => {
    const state = stateAt(threeInSix('-RA'), 18)

    expect(state.waterMm).toBeCloseTo(2.54, 3)
    expect(state.standingMm).toBeCloseTo((5.08 / 3) * (1 - Math.exp(-3)), 3)
  })

  it.each([
    ['6-hour', clock(16, 53), 'METAR', '60100', 25.4 / 6, 1],
    ['hourly', clock(17, 23), 'SPECI', 'P0100', 25.4 / 2, 0.5],
  ])('counts a %s amount only for the share the reports cover', (_case, first, start, remarks, water, hours) => {
    const reports = [report(first, '-RA', PLUS_5, '', start), report(clock(17, 53), '-RA', PLUS_5, remarks)]

    const standing = (water / hours) * (1 - Math.exp(-hours))
    expect(stateAt(reports, clock(17, 53)).standingMm).toBeCloseTo(standing, 3)
  })
})

describe('groundStateFrom: what a measured amount has over the measured hours', () => {
  /** Snow to 12 UTC, then two hours of the weather with 0.254 mm each, four dry hours and 0.762 mm for all six */
  function twoWetInSix(weather: string, temperature: string, after: string, later: string): WeatherReport[] {
    return [
      ...hourly(0, 11, '-SN', MINUS_5),
      report(12, weather, temperature),
      report(13, weather, temperature, 'P0001'),
      report(14, '', after, 'P0001'),
      ...hourly(15, 17, '', later),
      report(18, '', later, '60003'),
    ]
  }

  it('adds it to the wet hours and leaves the dry ones to the dry melt', () => {
    const windKmh = 10 * 1.852
    const rainMelt = ((1.33 + 0.239 * windKmh + 0.0126 * 0.381 * 24) * 3 + 2.3) / 24
    const dryMelt = 0.11 * 3

    const state = stateAt(twoWetInSix('-RA', PLUS_3, PLUS_3, PLUS_3), 18)

    expect(state.waterMm).toBeCloseTo(7.2 - 2 * rainMelt - 4 * dryMelt, 3)
  })

  it('gives refrozen snow nothing loose in the dry hours', () => {
    const state = stateAt(twoWetInSix('-SN', MINUS_5, PLUS_3, MINUS_5), 18)

    expect(state.waterMm).toBeCloseTo(7.2 + 0.762 - 0.11 * 3, 3)
    expect(state.isLoose).toBe(false)
  })
})

describe('groundStateFrom: which reports count, and for how long', () => {
  it('missing reports', () => {
    const reports = [0, 1, 7].map((hour) => report(hour, '-SN', MINUS_5))

    expectGround(stateAt(reports, 8), [1.95, 18.5, true, 0, 0])
  })

  it.each([
    ['COR', 'METAR COR', 4.8, 45.7],
    ['the same without the COR', 'METAR', 5.95, 56.8],
  ])('%s', (_case, start, water, depth) => {
    const again = report(7, '-SN', MINUS_5, '', start)
    const reports = [...hourly(0, 6, '-SN', MINUS_5), again, report(7, 'SN', MINUS_5)]

    expectGround(stateAt(reports, 8), [water, depth, true, 0, 0])
  })

  it('specials', () => {
    const reports = [
      report(0, '', MINUS_5),
      report(1 / 3, '+SN', MINUS_5, '', 'SPECI'),
      report(2 / 3, '-SN', MINUS_5, '', 'SPECI'),
    ]

    expectGround(stateAt(reports, 1), [1.37, 13.2, true, 0, 0])
  })

  it('station never gives amounts', () => {
    expectGround(stateAt(hourly(0, 2, 'SN', MINUS_1), 3), [5.25, 37.6, true, 0, 0])
  })

  it('out of order', () => {
    expectGround(stateAt(base().reverse(), 8), [4.8, 45.7, true, 0, 0])
  })

  it('empty history', () => {
    expect(groundStateFrom([], at(8))).toBeNull()
  })

  it('gives no state when every report is after now', () => {
    expect(groundStateFrom(base(), at(-1))).toBeNull()
  })

  it('leaves out a report after now', () => {
    expect(stateAt([...base(), report(9, '+SN', MINUS_5)], 8)).toEqual(stateAt(base(), 8))
  })

  it('failed history, a report 30 minutes old', () => {
    expectGround(stateAt([report(0, '-SN', MINUS_5)], 0.5), [0.3, 2.9, true, 0, 0])
  })

  it('failed history, a report just issued', () => {
    expectGround(stateAt([report(0, '-SN', MINUS_5)], 0), [0, 0, false, 0, 0])
  })

  it('takes two reports 5 minutes apart', () => {
    const reports = [report(0, '-SN', MINUS_5), report(1 / 12, '+SN', MINUS_5, '', 'SPECI')]

    expect(stateAt(reports, 1).waterMm).toBeCloseTo(0.6 / 12 + (3.5 * 11) / 12, 6)
  })
})

describe('groundStateFrom: types of precipitation and temperature', () => {
  it('freezing rain', () => {
    expectGround(stateAt(hourly(0, 2, '-FZRA', MINUS_2), 3), [0, 0, false, 0.6, 0])
  })

  it('day of light rain', () => {
    expectGround(stateAt(hourly(0, 23, '-RA', PLUS_8), 24), [0, 0, false, 0.6, 1])
  })

  it('rain ended an hour ago', () => {
    expectGround(stateAt([...hourly(0, 22, '-RA', PLUS_8), report(23, '', PLUS_8)], 24), [0, 0, false, 0, 0.37])
  })

  it('sleet mix', () => {
    expectGround(stateAt(hourly(0, 2, '-RASN', PLUS_1), 3), [0, 0, false, 0.52, 0.76])
  })

  it('takes half of each of a mix', () => {
    expectGround(stateAt([report(0, '-RASN', MINUS_5)], 1), [0.3, 2.89, false, 0.37, 0])
  })

  it('wets the ground with drizzle', () => {
    expectGround(stateAt([report(0, '-DZ', PLUS_5)], 1), [0, 0, false, 0.09, 0.06])
  })

  it('adds ice pellets at a density of 0.4, not loose', () => {
    expectGround(stateAt([report(0, 'PL', MINUS_5)], 1), [1.75, 4.375, false, 0, 0])
  })

  it('has no loose snow and no melt with no temperature at all', () => {
    const unknown = stateAt([report(0, '-SN', '')], 1)

    expect(unknown).toEqual(stateAt([report(0, '-SN', ZERO)], 1))
    expect([unknown.waterMm, unknown.isLoose]).toEqual([0.6, false])
  })

  it('takes the temperature of the report data where the text has none', () => {
    const state = stateAt([{ ...report(0, '-SN', ''), tempC: -5 }], 1)

    expect(state).toEqual(stateAt([report(0, '-SN', MINUS_5)], 1))
  })

  it('keeps the last known temperature where a report has none', () => {
    const state = stateAt([report(0, '-SN', MINUS_5), report(1, '-SN', '')], 2)

    expect(state).toEqual(stateAt(hourly(0, 1, '-SN', MINUS_5), 2))
  })
})
