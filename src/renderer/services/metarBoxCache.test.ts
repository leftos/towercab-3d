import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { metarService } from '@/services/MetarService'

const invoke = vi.hoisted(() => vi.fn())
vi.mock('@tauri-apps/api/core', () => ({ invoke }))

interface TestStation {
  icaoId: string
  lat: number
  lon: number
  rawOb?: string
}

const KJFK = { icaoId: 'KJFK', lat: 40.6398, lon: -73.7789 }
const KLGA = { icaoId: 'KLGA', lat: 40.7772, lon: -73.8726 }
const KEWR = { icaoId: 'KEWR', lat: 40.6925, lon: -74.1687 }
const KISP = { icaoId: 'KISP', lat: 40.7952, lon: -73.1002 }
const NEW_YORK = [KJFK, KLGA, KEWR, KISP]
const START = 1_000_000_000

let now = START
let stations: TestStation[] = []
/** Answers in place of the stations above, for a test that needs a failure or a wait */
let reply: ((query: URLSearchParams) => Promise<Response> | Response) | null = null
let asked: URLSearchParams[] = []

function inBox({ lat, lon }: TestStation, bbox: string): boolean {
  const [south, west, north, east] = bbox.split(',').map(Number)
  return lat >= south && lat <= north && lon >= west && lon <= east
}

function answer(query: URLSearchParams): Response {
  const bbox = query.get('bbox')
  const found = stations.filter((station) => (bbox ? inBox(station, bbox) : station.icaoId === query.get('ids')))
  return found.length > 0 ? new Response(JSON.stringify(found)) : new Response(null, { status: 204 })
}

function kinds(): string[] {
  return asked.map((query) => (query.has('bbox') ? 'box' : query.has('hours') ? 'history' : `id ${query.get('ids')}`))
}

function status(code: number): () => Response {
  return () => new Response(null, { status: code })
}

function crowd(count: number): TestStation[] {
  const others = Array.from({ length: count - NEW_YORK.length }, (_, i) => ({ icaoId: `X${i}`, lat: 41.5, lon: -73.5 }))
  return [...NEW_YORK, ...others]
}

beforeEach(() => {
  now = START
  stations = NEW_YORK
  reply = null
  asked = []
  vi.spyOn(Date, 'now').mockImplementation(() => now)
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  vi.stubGlobal('window', {})
  vi.stubGlobal('fetch', async (proxyUrl: string) => {
    const query = new URL(decodeURIComponent(proxyUrl.replace('/api/proxy?url=', ''))).searchParams
    asked.push(query)
    return (reply ?? answer)(query)
  })
})

afterEach(() => {
  metarService.clearCache()
  invoke.mockReset()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('METAR box reuse', () => {
  it('asks one box for an airport and answers its neighbour from it', async () => {
    expect((await metarService.fetchMetar('kjfk', KJFK))?.icaoId).toBe('KJFK')
    expect((await metarService.fetchMetar('KLGA', KLGA))?.icaoId).toBe('KLGA')

    expect(kinds()).toEqual(['box'])
    const [south, west, north, east] = (asked[0].get('bbox') ?? '').split(',').map(Number)
    expect(north - south).toBeCloseTo(5, 3)
    expect((west + east) / 2).toBeCloseTo(KJFK.lon, 3)
    expect(asked[0].get('format')).toBe('json')
  })

  it("answers interpolation from the airport's box without a second request", async () => {
    await metarService.fetchMetar('KJFK', KJFK)

    const nearby = await metarService.fetchNearestMetars(KJFK.lat, KJFK.lon)

    expect(nearby.map(({ icao }) => icao)).toEqual(['KJFK', 'KLGA', 'KEWR'])
    expect(kinds()).toEqual(['box'])
  })

  it("answers the nearest station from the airport's box without a second request", async () => {
    await metarService.fetchMetar('KJFK', KJFK)

    expect((await metarService.fetchNearestMetar(40.7, -74.1))?.icaoId).toBe('KEWR')
    expect(kinds()).toEqual(['box'])
  })

  it("asks again when the camera's 100 NM circle leaves the held box", async () => {
    await metarService.fetchNearestMetars(KJFK.lat, KJFK.lon)
    await metarService.fetchNearestMetars(KJFK.lat + 49 / 60, KJFK.lon)
    expect(asked).toHaveLength(1)

    await metarService.fetchNearestMetars(KJFK.lat + 51 / 60, KJFK.lon)
    expect(asked).toHaveLength(2)
  })

  it('asks again once the box is a max age old', async () => {
    await metarService.fetchMetar('KJFK', KJFK)
    now = START + 239_999
    await metarService.fetchMetar('KJFK', KJFK)
    expect(asked).toHaveLength(1)

    now = START + 240_000
    await metarService.fetchMetar('KJFK', KJFK)
    expect(kinds()).toEqual(['box', 'box'])
  })

  it('shares one request between two asks in flight', async () => {
    const [airport, nearby] = await Promise.all([
      metarService.fetchMetar('KJFK', KJFK),
      metarService.fetchNearestMetars(KLGA.lat, KLGA.lon),
    ])

    expect(airport?.icaoId).toBe('KJFK')
    expect(nearby).toHaveLength(3)
    expect(asked).toHaveLength(1)
  })

  /** Holds back the answer of the next request, and gives what lets it come */
  function holdNextAnswer(): (stationsThen: TestStation[]) => void {
    let give: (response: Response) => void = () => {}
    reply = () => {
      reply = null
      return new Promise<Response>((resolve) => (give = resolve))
    }
    return (stationsThen) => give(new Response(JSON.stringify(stationsThen)))
  }

  it.each([5_000, 14_999])('shares a request on its way %s ms after it was made', async (elapsed) => {
    const answerFirst = holdNextAnswer()
    const first = metarService.fetchMetar('KJFK', KJFK)
    now = START + elapsed
    const second = metarService.fetchMetar('KLGA', KLGA)
    answerFirst(NEW_YORK)

    expect((await first)?.icaoId).toBe('KJFK')
    expect((await second)?.icaoId).toBe('KLGA')
    expect(asked).toHaveLength(1)
  })

  it.each([15_000, 20_000])('does not wait on a request without an answer after %s ms', async (elapsed) => {
    holdNextAnswer()
    void metarService.fetchMetar('KJFK', KJFK)
    now = START + elapsed

    // Not awaited: a shared request would never end
    void metarService.fetchMetar('KLGA', KLGA)

    expect(kinds()).toEqual(['box', 'box'])
  })

  it('keeps the newer box and reports when a stalled answer comes late', async () => {
    const answerFirst = holdNextAnswer()
    const first = metarService.fetchMetar('KJFK', KJFK)
    now = START + 20_000
    stations = NEW_YORK.map((station) => ({ ...station, rawOb: `${station.icaoId} new` }))
    const second = metarService.fetchMetar('KJFK', KJFK)
    expect(asked).toHaveLength(2)
    await second

    answerFirst([
      { ...KJFK, rawOb: 'KJFK old' },
      { ...KJFK, icaoId: 'KOLD' },
    ])
    await first
    const nearby = await metarService.fetchNearestMetars(KJFK.lat, KJFK.lon)

    expect(nearby.map(({ rawMetar }) => rawMetar)).toEqual(['KJFK new', 'KLGA new', 'KEWR new'])
    expect(asked).toHaveLength(2)
  })

  it('keeps a stalled answer that comes late when there is no newer one', async () => {
    const answerFirst = holdNextAnswer()
    const first = metarService.fetchMetar('KJFK', KJFK)
    now = START + 20_000
    answerFirst(NEW_YORK)
    await first

    expect((await metarService.fetchMetar('KLGA', KLGA))?.icaoId).toBe('KLGA')
    expect(asked).toHaveLength(1)
  })

  it('keeps the newer report of a station when an answer asked for earlier comes last', async () => {
    const between = { icaoId: 'KMID', lat: 41.5, lon: -73.8 }
    let answerFirst: (response: Response) => void = () => {}
    reply = () => new Promise<Response>((resolve) => (answerFirst = resolve))
    const first = metarService.fetchNearestMetars(KJFK.lat, KJFK.lon)
    reply = null
    now = START + 1000
    stations = [{ ...between, rawOb: 'KMID new' }]
    await metarService.fetchNearestMetars(42.5, -73.8)
    answerFirst(new Response(JSON.stringify([{ ...between, rawOb: 'KMID old' }])))

    expect((await first).map(({ rawMetar }) => rawMetar)).toEqual(['KMID new'])
  })
})

describe('METAR box edges', () => {
  it('asks by id for an airport the box does not hold', async () => {
    // Its report has a place outside its own box, so only the request by id finds it
    stations = [KLGA, { icaoId: 'KFAR', lat: 0, lon: 0 }]

    expect((await metarService.fetchMetar('KFAR', KJFK))?.icaoId).toBe('KFAR')
    expect(kinds()).toEqual(['box', 'id KFAR'])
  })

  it('gives no neighbour in place of an airport without a report', async () => {
    stations = [KLGA]

    expect(await metarService.fetchMetar('KJFK', KJFK)).toBeNull()
    expect(kinds()).toEqual(['box', 'id KJFK'])
  })

  it('reads an empty box answer as no stations', async () => {
    stations = []

    expect(await metarService.fetchNearestMetars(KJFK.lat, KJFK.lon)).toEqual([])
    expect(await metarService.fetchNearestMetar(KJFK.lat, KJFK.lon)).toBeNull()
    // Held like any other answer: a failed one would be asked for again
    expect(asked).toHaveLength(1)
  })

  it('does not reuse a full answer', async () => {
    stations = crowd(400)

    expect((await metarService.fetchMetar('KJFK', KJFK))?.icaoId).toBe('KJFK')
    expect((await metarService.fetchMetar('KLGA', KLGA))?.icaoId).toBe('KLGA')

    expect(kinds()).toEqual(['box', 'box'])
    expect(console.warn).toHaveBeenCalledTimes(1)
  })

  it('reuses an answer one short of full', async () => {
    stations = crowd(399)
    await metarService.fetchMetar('KJFK', KJFK)
    await metarService.fetchMetar('KLGA', KLGA)

    expect(asked).toHaveLength(1)
  })

  it('asks a smaller box once when the stations around a place come from a full answer', async () => {
    stations = crowd(400)

    const nearby = await metarService.fetchNearestMetars(KJFK.lat, KJFK.lon)

    expect(nearby[0].icao).toBe('KJFK')
    const heights = asked.map((query) => {
      const [south, , north] = (query.get('bbox') ?? '').split(',').map(Number)
      return Math.round((north - south) * 60)
    })
    expect(heights).toEqual([300, 200])
  })

  it('merges the stations of both sides of the 180th meridian', async () => {
    stations = [
      { icaoId: 'WEST', lat: 0, lon: 179.5 },
      { icaoId: 'EAST', lat: 0, lon: -179.8 },
    ]

    const nearby = await metarService.fetchNearestMetars(0, 180)
    await metarService.fetchNearestMetars(0, -179.9)

    expect(nearby.map(({ icao }) => icao)).toEqual(['EAST', 'WEST'])
    expect(asked).toHaveLength(2)
  })

  it('takes no nearest station beyond the radius', async () => {
    // In the corner of the 150 NM box, some 170 NM away
    stations = [{ icaoId: 'KCOR', lat: KJFK.lat + 2, lon: KJFK.lon + 2.7 }]

    expect(await metarService.fetchNearestMetar(KJFK.lat, KJFK.lon)).toBeNull()
  })
})

describe('METAR request failures', () => {
  it.each([429, 503])(
    'does not fall back station by station on a rate limit (%s), and holds for a minute',
    async (code) => {
      reply = status(code)
      expect(await metarService.fetchMetar('KJFK', KJFK)).toBeNull()
      expect(kinds()).toEqual(['box'])

      reply = null
      now = START + 59_999
      expect(await metarService.fetchMetar('KJFK', KJFK)).toBeNull()
      expect(await metarService.fetchMetar('KJFK')).toBeNull()
      expect(asked).toHaveLength(1)

      now = START + 60_000
      expect((await metarService.fetchMetar('KJFK', KJFK))?.icaoId).toBe('KJFK')
    },
  )

  it('counts the minute from the refusal, not from the request', async () => {
    reply = () => {
      now += 30_000
      return status(429)()
    }
    await metarService.fetchMetar('KJFK', KJFK)
    now = START + 89_999
    await metarService.fetchMetar('KJFK', KJFK)

    expect(asked).toHaveLength(1)
  })

  it('knows the rate limit the desktop app reports as a string', async () => {
    vi.stubGlobal('window', { __TAURI__: {} })
    invoke.mockRejectedValue('HTTP error: 429 Too Many Requests')

    await metarService.fetchMetar('KJFK', KJFK)
    await metarService.fetchMetar('KJFK', KJFK)

    expect(invoke).toHaveBeenCalledTimes(1)
  })

  it('serves what is held during a rate limit', async () => {
    await metarService.fetchMetar('KJFK', KJFK)
    reply = status(429)
    await metarService.fetchNearestMetars(0, 0)

    expect((await metarService.fetchMetar('KLGA', KLGA))?.icaoId).toBe('KLGA')
    now = START + 50_000
    expect(await metarService.fetchNearestMetars(KJFK.lat, KJFK.lon)).toHaveLength(3)
    expect(asked).toHaveLength(2)
  })

  it('fails a history at once during a rate limit, and holds after one of its own', async () => {
    reply = status(429)
    await expect(metarService.fetchHistory('KJFK')).rejects.toThrow()
    reply = null

    await expect(metarService.fetchHistory('KJFK')).rejects.toThrow()
    await metarService.fetchMetar('KJFK', KJFK)
    expect(kinds()).toEqual(['history'])
  })

  it("gives an airport's last report when its box fails, and asks again the next time", async () => {
    await metarService.fetchMetar('KJFK', KJFK)
    now = START + 300_000
    reply = status(500)

    expect((await metarService.fetchMetar('KJFK', KJFK))?.icaoId).toBe('KJFK')
    await metarService.fetchMetar('KJFK', KJFK)
    expect(kinds()).toEqual(['box', 'box', 'box'])
  })

  it.each([
    ['30 minutes', 30, 'KLGA'],
    ['60 minutes', 60, 'KLGA'],
    ['61 minutes', 61, undefined],
    ['5 hours', 300, undefined],
  ])("gives a neighbour's report on failure only within the hour: asked for %s ago", async (_case, minutes, icao) => {
    await metarService.fetchMetar('KJFK', KJFK)
    now = START + minutes * 60_000
    reply = status(500)

    expect((await metarService.fetchMetar('KLGA', KLGA))?.icaoId).toBe(icao)
  })

  describe('of the smaller box after a full answer', () => {
    beforeEach(() => {
      stations = crowd(400)
      reply = (query) => (asked.length === 1 ? answer(query) : status(500)())
    })

    afterEach(() => {
      expect(kinds()).toEqual(['box', 'box'])
      // One for the full answer, one for the failure
      expect(console.warn).toHaveBeenCalledTimes(2)
    })

    it('gives the nearest station of the full answer', async () => {
      expect((await metarService.fetchNearestMetar(KJFK.lat, KJFK.lon))?.icaoId).toBe('KJFK')
    })

    it('gives the stations of the full answer for interpolation', async () => {
      const nearby = await metarService.fetchNearestMetars(KJFK.lat, KJFK.lon)

      expect(nearby.map(({ icao }) => icao)).toEqual(['KJFK', 'KLGA', 'KEWR'])
    })
  })

  it('gives no nearest weather of another place when the request fails', async () => {
    await metarService.fetchNearestMetar(KJFK.lat, KJFK.lon)
    reply = status(500)

    expect(await metarService.fetchNearestMetar(30, -140)).toBeNull()
  })

  it('gives the nearest station of a held box around the place when the request fails', async () => {
    await metarService.fetchNearestMetar(KJFK.lat, KJFK.lon)
    reply = status(500)

    expect((await metarService.fetchNearestMetar(KJFK.lat + 80 / 60, KJFK.lon))?.icaoId).toBe('KLGA')
    expect(asked).toHaveLength(2)
  })
})
