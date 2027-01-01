import { describe, expect, it } from 'vitest'
import type { Obscuration, WindState } from '@/types'
import {
  parseConvectiveClouds,
  parseGroundRemarks,
  parseObscuration,
  parsePresentWeather,
  parseSkyObscured,
  parseTemperature,
  parseVisibilitySM,
  parseWind,
} from '@/utils/metarParser'

/** A whole report with one present-weather group (or several) in its place */
const withWeather = (group: string) => `KMSN 261753Z 07007KT 5SM ${group} BKN020 M01/M03 A2990`

/** A whole dry report with a forecast, a remark or a last token after it */
const withEnding = (ending: string) => `KMSN 261753Z 07007KT 10SM BKN020 M01/M03 A2990 ${ending}`

/** The parsed weather as its codes in order, with a last 'TS' when the thunderstorm flag is set */
function summary(rawOb: string): string {
  const { precipitation, hasThunderstorm } = parsePresentWeather(rawOb)
  return [...precipitation.map((p) => p.code), ...(hasThunderstorm ? ['TS'] : [])].join(' ')
}

describe('parsePresentWeather', () => {
  it.each([
    ['METAR KMSN 261753Z 07007KT 10SM SCT150 BKN250', ''],
    ['METAR COR KMSN 261753Z 07007KT 10SM SCT150 BKN250', ''],
    ['KLBX 080721Z AUTO 09023G50KT 2SM +RA BR FEW012 OVC023 26/26 A2958 RMK AO2 PK WND 12050/0712 PRESFR P0016', '+RA'],
    ['KMCE 130453Z AUTO 14005KT 6SM -RA BR OVC043 13/12 A3011 RMK AO2 RAB0354E08B11E21B37 SLP197 P0003', '-RA'],
    ['KE16 130535Z AUTO 17003KT 2 1/2SM BR FEW008 OVC015 13/12 A3013 RMK AO2 PWINO PNO', ''],
  ])('reads the real report %s as "%s"', (rawOb, expected) => {
    expect(summary(rawOb)).toBe(expected)
  })

  it.each(['LIRA', 'EGGS', 'KSUP', 'KE16'].flatMap((id) => ['METAR ', 'SPECI ', ''].map((word) => [`${word}${id}`])))(
    'reads no weather from the identifier in "%s"',
    (start) => {
      expect(summary(`${start} 261820Z 16004KT CAVOK 12/08 Q1015`)).toBe('')
    },
  )

  it.each([['FZIC'], ['METAR FZIC'], ['SPECI FZIC'], ['METAR COR FZIC']])(
    'drops by its position the identifier that spells a weather group in "%s"',
    (start) => {
      expect(summary(`${start} 261820Z 16004KT CAVOK 12/08 Q1015`)).toBe('')
    },
  )

  it.each([
    ['-RA', 'rain', 'light'],
    ['RA', 'rain', 'moderate'],
    ['+RA', 'rain', 'heavy'],
    ['DZ', 'drizzle', 'moderate'],
    ['SN', 'snow', 'moderate'],
    ['SG', 'snow', 'moderate'],
    ['IC', 'snow', 'moderate'],
    ['PL', 'ice', 'moderate'],
    ['GR', 'hail', 'moderate'],
    ['GS', 'hail', 'moderate'],
    ['UP', 'unknown', 'moderate'],
  ])('reads %s as %s, %s', (code, type, intensity) => {
    expect(parsePresentWeather(withWeather(code))).toEqual({
      precipitation: [{ type, intensity, code }],
      hasThunderstorm: false,
      blowingSnow: null,
    })
  })

  it.each([
    ['RASN', 'RA SN'],
    ['-SHRASN', '-RA -SN'],
    ['+TSRAGRSN', '+RA +GR +SN TS'],
    ['+TSRASNGRPL', '+RA +SN +GR +PL TS'],
    ['TS', 'TS'],
    ['+TS', 'TS'],
    ['TSRA', 'RA TS'],
    ['+TSRA', '+RA TS'],
    ['SHRA', 'RA'],
    ['SHSN', 'SN'],
    ['FZRA', 'RA'],
    ['-FZDZ', '-DZ'],
    ['TSUP', 'UP TS'],
    ['SHUP', 'UP'],
    ['FZUP', 'UP'],
    ['VCTS', 'TS'],
    ['-RA +SN', '-RA +SN'],
    ['TS RA', 'RA TS'],
    ['TSFZRA', 'RA TS'],
    ['-TSFZRA', '-RA TS'],
    ['TSFZRAPL', 'RA PL TS'],
    ['TSSHRA', 'RA TS'],
    ['-RABR', '-RA'],
    ['RAFG', 'RA'],
    ['-SNBR', '-SN'],
    ['-DZBR', '-DZ'],
    ['VCSHRA', ''],
    ['VCTSRA', 'TS'],
    ['-VCTSRA', 'TS'],
    ['+VCTSRA', 'TS'],
  ])('reads the group %s as "%s"', (group, expected) => {
    expect(summary(withWeather(group))).toBe(expected)
  })

  it.each([
    ...['VCSH', 'VCFG', 'VCBLSN', 'VCFC'],
    ...['BLSN', 'DRSN', 'BLDU', '+BLSN'],
    ...['RERA', 'RESN', 'REFZRA', 'RESHRA', 'RETS', 'RETSRA'],
    ...['MIFG', 'BCFG', 'PRFG', 'FZFG', 'FG', 'BR', 'HZ', 'FU', 'SQ', '+FC', 'DS', 'NSW', '//'],
    ...['TSNO', 'FZRANO', 'BLU', 'WHT', '-LIRA', '+LIRA', 'NIL', '$'],
  ])('reads nothing falling and no thunderstorm from the group %s', (group) => {
    expect(summary(withWeather(group))).toBe('')
  })

  it.each([
    ['DRSN', '', 'drifting'],
    ['BLSN', '', 'blowing'],
    ['-BLSN', '', 'blowing'],
    ['+BLSN', '', 'blowing'],
    ['VCBLSN', '', null],
    ['SN BLSN', 'SN', 'blowing'],
    ['DRSN BLSN', '', 'blowing'],
    ['BLDU', '', null],
    ['SHSN', 'SN', null],
    ['', '', null],
  ])('reads the group "%s" as falling "%s" with blowing snow %s', (group, falling, blowingSnow) => {
    expect(summary(withWeather(group))).toBe(falling)
    expect(parsePresentWeather(withWeather(group)).blowingSnow).toBe(blowingSnow)
  })

  it.each([
    ['BR=', ''],
    ['RA=', 'RA'],
    ['TEMPO +TSRA', ''],
    ['BECMG SN', ''],
    ['RMK AO2 TSNO', ''],
    ['RMK FZRANO', ''],
    ['RMK SNINCR 2/10', ''],
    ['RMK TS OHD MOV E', ''],
    ['RMK GR LESS THAN 1/4', ''],
  ])('reads a report that ends in "%s" as "%s"', (ending, expected) => {
    expect(summary(withEnding(ending))).toBe(expected)
  })

  it('keeps the weather before NOSIG', () => {
    expect(summary('EGLL 261820Z 16004KT 5000 -RA BR NOSIG')).toBe('-RA')
  })

  it.each([[''], ['RA'], ['KMSN'], ['METAR'], ['METAR LIRA']])('reads nothing from the fragment "%s"', (rawOb) => {
    expect(summary(rawOb)).toBe('')
  })
})

describe('parseSkyObscured', () => {
  it.each([
    'KSFO 121256Z 00000KT 1/4SM FG VV002 11/11 A3001',
    'EGLL 120620Z 00000KT 0200 FG VV/// 05/05 Q1020',
    'METAR KBOS 121254Z 04010KT 1/2SM SN VV008 M01/M02 A2990',
  ])('reports an obscured sky for %s', (rawOb) => {
    expect(parseSkyObscured(rawOb)).toBe(true)
  })

  it.each([
    'KSFO 121256Z 28009KT 10SM FEW010 A3001',
    'KMSN 261753Z 07007KT 5SM BKN020 M01/M03 A2990 TEMPO 0200 FG VV001',
    'KMSN 261753Z 07007KT 5SM BKN020 M01/M03 A2990 RMK VV002',
    'KMSN 261753Z 07007KT 5SM FG VV01 10/10 A2990',
    'KMSN 261753Z 07007KT 5SM FG VV0020 10/10 A2990',
    'VVTS 121256Z 28009KT 10SM FEW010 A3001',
    'METAR VVTS 121256Z 28009KT 10SM FEW010 A3001',
    '',
  ])('reports a visible sky for %s', (rawOb) => {
    expect(parseSkyObscured(rawOb)).toBe(false)
  })
})

describe('parseConvectiveClouds', () => {
  it.each<[string, Array<{ cover: string; base: number; convective: 'CB' | 'TCU' }>]>([
    ['FEW020CB SCT045', [{ cover: 'FEW', base: 2000, convective: 'CB' }]],
    ['SCT045TCU BKN080', [{ cover: 'SCT', base: 4500, convective: 'TCU' }]],
    ['FEW020CB BKN020', [{ cover: 'FEW', base: 2000, convective: 'CB' }]],
    ['BKN030 OVC080', []],
    ['FEW///TCU', []],
    ['//////CB', []],
    ['///CB', []],
    [
      'FEW020CB FEW020CB',
      [
        { cover: 'FEW', base: 2000, convective: 'CB' },
        { cover: 'FEW', base: 2000, convective: 'CB' },
      ],
    ],
  ])('reads the convective cloud groups of "%s"', (body, expected) => {
    expect(parseConvectiveClouds(withWeather(body))).toEqual(expected)
  })

  it.each([
    ['a TEMPO group', 'TEMPO BKN020CB'],
    ['a BECMG group', 'BECMG SCT040TCU'],
    ['a remark with CB', 'RMK CB DSNT W'],
    ['a remark with a cloud group', 'RMK AO2 BKN020CB'],
  ])('reads nothing from %s', (_case, ending) => {
    expect(parseConvectiveClouds(withEnding(ending))).toEqual([])
  })

  it('reads nothing from an empty report', () => {
    expect(parseConvectiveClouds('')).toEqual([])
  })
})

describe('parseObscuration', () => {
  it.each<[string, Obscuration | null]>([
    ['FG', 'fog'],
    ['BR', 'mist'],
    ['HZ', 'haze'],
    ['FU', 'smoke'],
    ['DU', 'haze'],
    ['SA', 'haze'],
    ['SS', 'haze'],
    ['VA', 'smoke'],
    ['-RABR', 'mist'],
    ['+SNFG', 'fog'],
    ['FZFG', 'fog'],
    ['MIFG', 'fog'],
    ['BLDU', 'haze'],
    ['DRSA', null],
    ['BLSN', null],
    ['VCFG', null],
    ['REFG', null],
    ['HZ FU', 'smoke'],
    ['FG BR', 'fog'],
  ])('reads %s as %s', (group, expected) => {
    expect(parseObscuration(withWeather(group))).toBe(expected)
  })

  it('reads no obscuration from a BR after RMK or an FG inside a TEMPO group', () => {
    expect(parseObscuration(withEnding('RMK BR'))).toBeNull()
    expect(parseObscuration(withEnding('TEMPO FG'))).toBeNull()
  })

  it.each([[''], ['METAR '], ['SPECI '], ['METAR COR ']])(
    'reads no obscuration from the identifier in "%sEGSS"',
    (start) => {
      expect(parseObscuration(`${start}EGSS 261820Z 16004KT 10SM FEW020 12/08 Q1015`)).toBeNull()
    },
  )

  it('reads no obscuration from a report without one', () => {
    expect(parseObscuration(withWeather(''))).toBeNull()
    expect(parseObscuration('KMSN 261753Z 07007KT 10SM SCT150 07/02 A2990')).toBeNull()
    expect(parseObscuration('')).toBeNull()
  })
})

describe('parseVisibilitySM', () => {
  it.each<[unknown, number]>([
    ['6+', 10],
    ['10+', 10],
    [5.59, 5.59],
    [0.25, 0.25],
    [0, 0],
    [15, 15],
    ['3', 3],
    ['2.5', 2.5],
    ['', 10],
    [null, 10],
    [undefined, 10],
    ['abc', 10],
  ])('reads visib %s as %s SM', (visib, expected) => {
    expect(parseVisibilitySM(visib)).toBe(expected)
  })
})

describe('parseWind', () => {
  const calm: WindState = { direction: 0, speed: 0, gustSpeed: null, isVariable: false }

  it.each<[string, WindState]>([
    ['28009KT', { direction: 280, speed: 9, gustSpeed: null, isVariable: false }],
    ['28009G15KT', { direction: 280, speed: 9, gustSpeed: 15, isVariable: false }],
    ['VRB05KT', { direction: 0, speed: 5, gustSpeed: null, isVariable: true }],
    ['00000KT', calm],
    ['25005MPS', { direction: 250, speed: 10, gustSpeed: null, isVariable: false }],
    ['25005G10MPS', { direction: 250, speed: 10, gustSpeed: 19, isVariable: false }],
  ])('reads the wind group %s', (group, expected) => {
    expect(parseWind(`METAR KMSN 261753Z ${group} 10SM SCT150 07/02 A2990`)).toEqual(expected)
  })

  it.each([
    ['a missing wind before a forecast wind', 'EGLL 261820Z /////KT 9999 SCT030 12/08 Q1015 TEMPO 27030KT'],
    ['no wind group', 'KMSN 261753Z 10SM SCT150 07/02 A2990'],
    ['a wind-like token after RMK', 'KMSN 261753Z 10SM SCT150 07/02 A2990 RMK AO2 27030KT'],
    ['an empty report', ''],
  ])('gives calm for %s', (_case, rawOb) => {
    expect(parseWind(rawOb)).toEqual(calm)
  })
})

/** A US report with the given body and remarks */
const withRemarks = (body: string, remarks: string) => `METAR KMSP 261753Z 07007KT 2SM ${body} A2990 RMK AO2 ${remarks}`

describe('parseTemperature', () => {
  it("reads the tenths temperature of the T group over the body's", () => {
    expect(parseTemperature(withRemarks('M05/M07', 'T10561067'))).toBeCloseTo(-5.6, 6)
    expect(parseTemperature(withRemarks('04/02', 'T00420020'))).toBeCloseTo(4.2, 6)
  })

  it.each([
    ['M05/M07', -5],
    ['04/02', 4],
    ['12/', 12],
    ['M00/M01', 0],
  ])('reads %s of the body as %s', (group, expected) => {
    expect(parseTemperature(withRemarks(group, 'SLP197'))).toBe(expected)
  })

  it('reads no temperature where the body has none and the remarks no T group', () => {
    expect(parseTemperature('KMSP 261753Z 07007KT 1/2SM SN')).toBeNull()
    expect(parseTemperature(withRemarks('SN', '04/02'))).toBeNull()
  })

  it('reads no T group before the remarks', () => {
    expect(parseTemperature('KMSP 261753Z T10561067 04/02')).toBe(4)
  })
})

describe('parseGroundRemarks', () => {
  const none = { hourlyMm: null, periodMm: null, depthIn: null, snincrDepthIn: null }

  it('reads P, 6RRRR, 4/sss and SNINCR from the remarks and not the 4-group of daily extremes', () => {
    const remarks = parseGroundRemarks(withRemarks('-SN M05/M07', 'P0004 60030 4/004 SNINCR 2/010 410561094'))

    expect(remarks.hourlyMm).toBeCloseTo(1.016, 6)
    expect(remarks.periodMm).toBeCloseTo(7.62, 6)
    expect(remarks.depthIn).toBe(4)
    expect(remarks.snincrDepthIn).toBe(10)
  })

  it('reads a trace as 0.1 mm', () => {
    const remarks = parseGroundRemarks(withRemarks('-SN', 'P0000 60000'))

    expect([remarks.hourlyMm, remarks.periodMm]).toEqual([0.1, 0.1])
  })

  it.each(['410561094', '4/', '6////', '70025', '933021', 'SLP197'])('reads nothing from %s', (group) => {
    expect(parseGroundRemarks(withRemarks('-SN', group))).toEqual(none)
  })

  it('reads no group of the body as a remark', () => {
    expect(parseGroundRemarks('KMSP 261753Z P6SM 4/004 60030 P0004 SNINCR 2/010')).toEqual(none)
    expect(parseGroundRemarks(withRemarks('P6SM', 'SLP197'))).toEqual(none)
  })
})
