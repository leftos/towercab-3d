import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const HEADER =
  'id,airport_ref,airport_ident,length_ft,width_ft,surface,lighted,closed,' +
  'le_ident,le_latitude_deg,le_longitude_deg,le_elevation_ft,le_heading_degT,le_displaced_threshold_ft,' +
  'he_ident,he_latitude_deg,he_longitude_deg,he_elevation_ft,he_heading_degT,he_displaced_threshold_ft'

/** One runway 09C/27C at KORD whose two elevation cells hold the given text. */
function runwayFile(lowElevation: string, highElevation: string): string {
  const row = `1,2,"KORD",11245,200,"concrete",1,0,"09C",41.98831,-87.931584,${lowElevation},90,,"27C",41.988326,-87.890211,${highElevation},270,`
  return `${HEADER}\n${row}\n`
}

function table(airports: unknown): string {
  return JSON.stringify({ _meta: { version: 1, generated: '', sources: {} }, airports })
}

/**
 * Answers the heights table's path with `tableBody`, the positions table's with `positionsBody` (404 when null)
 * and every other address with the runway file.
 */
function stubFetch(csv: string, tableBody: string | null, positionsBody: string | null = table({})): void {
  const tables = new Map([
    ['./runway-elevations.json', tableBody],
    ['./runway-positions.json', positionsBody],
  ])
  vi.stubGlobal(
    'fetch',
    vi.fn<typeof fetch>(async (input) => {
      const body = tables.get(String(input))
      if (body === undefined) return new Response(csv)
      return body === null ? new Response('missing', { status: 404, statusText: 'Not Found' }) : new Response(body)
    }),
  )
}

/** The end elevations of the KORD runway, as a freshly loaded service reports them. */
async function loadedElevations(csv: string, tableBody: string | null): Promise<(number | null)[]> {
  stubFetch(csv, tableBody)
  const { runwayService } = await import('@/services/RunwayService')
  await runwayService.loadRunways()
  expect(runwayService.isLoaded()).toBe(true)
  const [runway] = runwayService.getRunwaysForAirport('KORD')
  return [runway.lowEnd.elevationFt, runway.highEnd.elevationFt]
}

describe('RunwayService end coordinates', () => {
  beforeEach(() => {
    vi.resetModules()
    vi.spyOn(console, 'log').mockImplementation(() => {})
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it.each([
    ['latitude', ',-87.931584'],
    ['longitude', '41.98831,'],
  ])('an end without its %s has no coordinates', async (_missing, coordinates) => {
    stubFetch(runwayFile('', '').replace('41.98831,-87.931584', coordinates), table({}))
    const { runwayService } = await import('@/services/RunwayService')
    await runwayService.loadRunways()
    const [{ lowEnd }] = runwayService.getRunwaysForAirport('KORD')
    expect([lowEnd.lat, lowEnd.lon]).toEqual([0, 0])
    expect(runwayService.getRunwaysWithCoordinates('KORD')).toEqual([])
  })
})

describe('RunwayService end elevations', () => {
  let logError: ReturnType<typeof vi.spyOn>

  beforeEach(() => {
    vi.resetModules()
    vi.spyOn(console, 'log').mockImplementation(() => {})
    logError = vi.spyOn(console, 'error').mockImplementation(() => {})
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('an empty elevation is unknown, not sea level', async () => {
    expect(await loadedElevations(runwayFile('', ''), table({}))).toEqual([null, null])
    expect(logError).not.toHaveBeenCalled()
  })

  it('a written 0 is a height', async () => {
    expect(await loadedElevations(runwayFile('0', '0'), table({}))).toEqual([0, 0])
  })

  it('one missing end leaves the other end as written', async () => {
    expect(await loadedElevations(runwayFile('', '652'), table({}))).toEqual([null, 652])
  })

  it('the table fills missing ends', async () => {
    const heights = table({ KORD: { '09C': 673.3, '27C': 652.4 } })
    expect(await loadedElevations(runwayFile('', ''), heights)).toEqual([673.3, 652.4])
  })

  it('the table never replaces a written height, 0 included', async () => {
    const heights = table({ KORD: { '09C': 673.3, '27C': 652.4 } })
    expect(await loadedElevations(runwayFile('0', '650'), heights)).toEqual([0, 650])
  })

  it('a height of 0 in the table fills a missing end', async () => {
    expect(await loadedElevations(runwayFile('', '5'), table({ KORD: { '09C': 0 } }))).toEqual([0, 5])
  })

  it.each([
    ['missing', null],
    ['not JSON', '<html></html>'],
    ['without airports', '{"_meta":{}}'],
    ['with an airport that is no record', table({ KORD: [673.3] })],
    ['with a height that is no number', table({ KORD: { '09C': '673.3', '27C': 652.4 } })],
  ])('a table %s logs an error and the runways load without it', async (_case, body) => {
    expect(await loadedElevations(runwayFile('', '650'), body)).toEqual([null, 650])
    expect(logError).toHaveBeenCalledTimes(1)
    expect(String(logError.mock.calls[0][0])).toContain('runway-elevations.json')
  })
})

/** One runway row: its two ends as "lat,lon" ("," for none) and both displaced thresholds in feet. */
function runwayRow(airport: string, low: string, high: string, displacedFt = 0, idents = ['09C', '27C']): string {
  return (
    `1,2,"${airport}",11245,200,"concrete",1,0,"${idents[0]}",${low},,90,${displacedFt},` +
    `"${idents[1]}",${high},,270,${displacedFt}`
  )
}

/** Degrees of latitude per metre, and of longitude at the test runway's latitude. */
const LAT_PER_M = 1 / 111_195
const LON_PER_M = LAT_PER_M / Math.cos((41.9884 * Math.PI) / 180)

/** The "lat,lon" cells of a point so far east of the table's 09C end, and so far north of its line, in metres. */
const at = (eastM: number, northM = 0) => `${41.9884 + northM * LAT_PER_M},${-87.9316 + eastM * LON_PER_M}`

const CSV_LOW = '41.98831,-87.931584'
const CSV_HIGH = '41.988326,-87.890211'
const TABLE_ENDS = { '09C': [41.9884, -87.9316], '27C': [41.9884, -87.8903] }

/** The runways of KORD, and of KBBB when the file has it, as a freshly loaded service reports them. */
async function loadedRunways(rows: string[], positionsBody: string | null) {
  stubFetch([HEADER, ...rows].join('\n'), table({}), positionsBody)
  const { runwayService } = await import('@/services/RunwayService')
  await runwayService.loadRunways()
  expect(runwayService.isLoaded()).toBe(true)
  return [...runwayService.getRunwaysForAirport('KORD'), ...runwayService.getRunwaysForAirport('KBBB')]
}

type LoadedRunway = Awaited<ReturnType<typeof loadedRunways>>[number]

function points({ lowEnd, highEnd }: LoadedRunway): number[][] {
  return [lowEnd, highEnd].map((end) => [end.lat, end.lon])
}

const CSV_POINTS = [
  [41.98831, -87.931584],
  [41.988326, -87.890211],
]
const TABLE_POINTS = [TABLE_ENDS['09C'], TABLE_ENDS['27C']]

describe('RunwayService end positions', () => {
  let logError: ReturnType<typeof vi.spyOn>
  let logWarn: ReturnType<typeof vi.spyOn>

  beforeEach(() => {
    vi.resetModules()
    vi.spyOn(console, 'log').mockImplementation(() => {})
    logError = vi.spyOn(console, 'error').mockImplementation(() => {})
    logWarn = vi.spyOn(console, 'warn').mockImplementation(() => {})
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('both ends in the table replace both ends', async () => {
    const [runway] = await loadedRunways([runwayRow('KORD', CSV_LOW, CSV_HIGH)], table({ KORD: TABLE_ENDS }))
    expect(points(runway)).toEqual(TABLE_POINTS)
    expect(logWarn).not.toHaveBeenCalled()
    expect(logError).not.toHaveBeenCalled()
  })

  it.each([
    ['one end only', { KORD: { '09C': TABLE_ENDS['09C'] } }],
    ['no entry for the airport', { KBOS: TABLE_ENDS }],
  ])('a table with %s leaves both ends as written', async (_case, airports) => {
    const [runway] = await loadedRunways([runwayRow('KORD', CSV_LOW, CSV_HIGH, 500)], table(airports))
    expect(points(runway)).toEqual(CSV_POINTS)
    expect(runway.lowEnd.displacedThresholdFt).toBe(500)
  })

  it('an end off the line keeps the runway, with one warning for the whole load', async () => {
    const far = { ...TABLE_ENDS, '27C': [41.9944, -87.890211] }
    const rows = [runwayRow('KORD', CSV_LOW, CSV_HIGH), runwayRow('KBBB', CSV_LOW, CSV_HIGH)]
    const runways = await loadedRunways(rows, table({ KORD: far, KBBB: far }))
    expect(runways.map(points)).toEqual([CSV_POINTS, CSV_POINTS])
    expect(logWarn).toHaveBeenCalledTimes(1)
    expect(String(logWarn.mock.calls[0][0])).toMatch(/\b2 runway.*KORD 09C\/27C/)
  })

  it.each([
    ['one end', ',', CSV_HIGH],
    ['the other end', CSV_LOW, ','],
  ])('a runway file without the coordinates of %s takes both from the table', async (_case, low, high) => {
    const [runway] = await loadedRunways([runwayRow('KORD', low, high)], table({ KORD: TABLE_ENDS }))
    expect(points(runway)).toEqual(TABLE_POINTS)
    expect(logWarn).not.toHaveBeenCalled()
  })

  it('a replaced end has no displaced threshold left, another keeps its own', async () => {
    const rows = [runwayRow('KORD', CSV_LOW, CSV_HIGH, 500), runwayRow('KBBB', CSV_LOW, CSV_HIGH, 500)]
    const runways = await loadedRunways(rows, table({ KORD: TABLE_ENDS }))
    const thresholds = runways.map(({ lowEnd, highEnd }) => [lowEnd.displacedThresholdFt, highEnd.displacedThresholdFt])
    expect(thresholds).toEqual([
      [0, 0],
      [500, 500],
    ])
  })

  it.each([
    ['missing', null],
    ['not JSON', '<html></html>'],
    ['without airports', '{"_meta":{}}'],
    ['with an airport that is no record', table({ KORD: [1, 2] })],
    ['with an end that is no pair', table({ KORD: { ...TABLE_ENDS, '27C': [41.9884] } })],
    ['with a position that is no number', table({ KORD: { ...TABLE_ENDS, '27C': ['41.9884', -87.8903] } })],
  ])('a table %s logs an error and the runways load from the runway file', async (_case, body) => {
    const [runway] = await loadedRunways([runwayRow('KORD', CSV_LOW, CSV_HIGH)], body)
    expect(points(runway)).toEqual(CSV_POINTS)
    expect(logError).toHaveBeenCalledTimes(1)
    expect(String(logError.mock.calls[0][0])).toContain('runway-positions.json')
  })

  /** A runway 1,800 m long on the same line, and its positions. */
  const SHORT_ENDS = { '09C': [41.9884, -87.9316], '27C': [41.9884, -87.9316 + 1800 * LON_PER_M] }
  const SHORT_POINTS = [SHORT_ENDS['09C'], SHORT_ENDS['27C']]

  it.each([
    ['short', at(800), at(1800)],
    ['long', at(0), at(2800)],
    ['long the other way', at(-1000), at(1800)],
  ])('an end 1,000 m %s on the same line is moved', async (_case, low, high) => {
    const [runway] = await loadedRunways([runwayRow('KORD', low, high)], table({ KORD: SHORT_ENDS }))
    expect(points(runway)).toEqual(SHORT_POINTS)
    expect(logWarn).not.toHaveBeenCalled()
  })

  it('swapped ends get the position of their own ident', async () => {
    const [runway] = await loadedRunways([runwayRow('KORD', at(1800), at(0))], table({ KORD: SHORT_ENDS }))
    expect(points(runway)).toEqual(SHORT_POINTS)
    expect(logWarn).not.toHaveBeenCalled()
  })

  it('a runway without any coordinates is moved when the table has both ends', async () => {
    const [runway] = await loadedRunways([runwayRow('KORD', ',', ',')], table({ KORD: SHORT_ENDS }))
    expect(points(runway)).toEqual(SHORT_POINTS)
    expect(logWarn).not.toHaveBeenCalled()
  })

  it('a runway without any coordinates is dropped when the table lacks an end', async () => {
    const ends = { '09C': SHORT_ENDS['09C'] }
    expect(await loadedRunways([runwayRow('KORD', ',', ',')], table({ KORD: ends }))).toEqual([])
    const { runwayService } = await import('@/services/RunwayService')
    expect(runwayService.getAirportCount()).toBe(0)
  })

  it.each([
    ['250 m across from the line', at(0, 250), at(1800)],
    ['2,500 m past the end of the line', at(0), at(4300)],
    ['2,500 m before the line', at(-2500), at(1800)],
  ])('a runway with an end %s stays, with a warning', async (_case, low, high) => {
    const row = runwayRow('KORD', low, high, 500)
    const [runway] = await loadedRunways([row], table({ KORD: SHORT_ENDS }))
    expect(points(runway)).toEqual([low, high].map((cells) => cells.split(',').map(Number)))
    expect([runway.lengthFt, runway.lowEnd.displacedThresholdFt]).toEqual([11245, 500])
    expect(logWarn).toHaveBeenCalledTimes(1)
  })

  it.each([
    ['6L in the table, 06L in the file', '6L', '06L'],
    ['06L in the table, 6L in the file', '06L', '6L'],
  ])('%s meet', async (_case, inTable, inFile) => {
    const ends = { [inTable]: SHORT_ENDS['09C'], '24R': SHORT_ENDS['27C'] }
    const row = runwayRow('KORD', at(0, 20), at(1800), 0, [inFile, '24R'])
    const [runway] = await loadedRunways([row], table({ KORD: ends }))
    expect(points(runway)).toEqual(SHORT_POINTS)
  })

  it('a moved runway is as long as the line between its ends, and no surface lies past them', async () => {
    const [runway] = await loadedRunways([runwayRow('KORD', at(0), at(2800), 500)], table({ KORD: SHORT_ENDS }))
    const { haversineDistanceFt } = await import('@/utils/aircraft/geoMath')
    const { isOnRunway } = await import('@/utils/aircraft/runwayGeometry')
    const { lowEnd, highEnd } = runway
    expect(runway.lengthFt).toBe(Math.round(haversineDistanceFt(lowEnd.lat, lowEnd.lon, highEnd.lat, highEnd.lon)))
    expect([lowEnd.displacedThresholdFt, highEnd.displacedThresholdFt]).toEqual([0, 0])
    const [lat, lon] = at(1800 + 100 * 0.3048)
      .split(',')
      .map(Number)
    expect(isOnRunway(lat, lon, runway)).toBe(false)
  })

  const headings = ({ lowEnd, highEnd }: LoadedRunway) => [lowEnd.headingTrue, highEnd.headingTrue]

  it('a swapped runway has the headings of its new line', async () => {
    const swapped = { '09C': SHORT_ENDS['27C'], '27C': SHORT_ENDS['09C'] }
    const row = runwayRow('KORD', at(0), at(1800))
    const [runway] = await loadedRunways([row], table({ KORD: swapped }))
    const [low, high] = headings(runway)
    expect(low).toBeCloseTo(270, 0)
    expect(high).toBeCloseTo(90, 0)
  })

  it('a runway with neither coordinates nor headings gets the headings of its line', async () => {
    const ends = { E: SHORT_ENDS['09C'], W: SHORT_ENDS['27C'] }
    const row = runwayRow('KORD', ',', ',', 0, ['E', 'W']).replace(',,90,', ',,,').replace(',,270,', ',,,')
    const [runway] = await loadedRunways([row], table({ KORD: ends }))
    const [low, high] = headings(runway)
    expect(low).toBeCloseTo(90, 0)
    expect(high).toBeCloseTo(270, 0)
  })

  it('a runway the table does not hold keeps the headings of the runway file', async () => {
    const row = runwayRow('KBBB', CSV_LOW, CSV_HIGH).replace(',,90,', ',,94.5,')
    const [runway] = await loadedRunways([row], table({ KORD: TABLE_ENDS }))
    expect(headings(runway)).toEqual([94.5, 270])
  })
})
