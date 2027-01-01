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

/** Answers the table's path with `tableBody` (404 when null) and every other address with the runway file. */
function stubFetch(csv: string, tableBody: string | null): void {
  vi.stubGlobal(
    'fetch',
    vi.fn<typeof fetch>(async (input) => {
      if (String(input) !== './runway-elevations.json') return new Response(csv)
      return tableBody === null
        ? new Response('missing', { status: 404, statusText: 'Not Found' })
        : new Response(tableBody)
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
