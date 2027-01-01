import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { groundSnowHandle } from '@/hooks/weather/groundSnowHandle'
import { type MetarData, metarService } from '@/services/MetarService'
import { groundStateInForce } from '@/stores/weather/groundState'
import { useWeatherStore } from '@/stores/weatherStore'
import { groundStateFrom, type WeatherReport } from '@/utils/groundSnow'
import { serializedWeather } from '@/utils/serializedWeather'

const NOW = Date.UTC(2026, 0, 15, 12)
const HOUR = 3_600_000
const MINUTE = 60_000

const HELD = { stationIcao: 'KDEN', waterMm: 20, depthMm: 200, isLoose: true, wetness: 0, standingMm: 0 }

interface Deferred<T> {
  promise: Promise<T>
  resolve: (value: T) => void
  reject: (reason?: unknown) => void
}

function deferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void
  let reject!: (reason?: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

async function flushMicrotasks(): Promise<void> {
  for (let i = 0; i < 10; i++) await Promise.resolve()
}

/** Light snow at 5 below, reported each hour up to an hour before NOW */
function snowfall(icao: string, hours: number): WeatherReport[] {
  return Array.from({ length: hours }, (_, i) => ({
    obsTime: NOW - (i + 1) * HOUR,
    rawOb: `METAR ${icao} 150000Z 27010KT 5SM -SN BKN010 M05/M07`,
    tempC: -5,
  }))
}

/** The report of now's hour, half an hour old */
function todays(icao: string): MetarData {
  return {
    icaoId: icao,
    visib: 5,
    skyObscured: false,
    obscuration: null,
    clouds: [],
    fltCat: 'VFR',
    obsTime: NOW - 30 * MINUTE,
    rawOb: `METAR ${icao} 151130Z 27010KT 5SM SN BKN010 M05/M07`,
    precipitation: [{ type: 'snow', intensity: 'moderate', code: 'SN' }],
    hasThunderstorm: false,
    blowingSnow: null,
    wind: { direction: 270, speed: 10, gustSpeed: null, isVariable: false },
  }
}

/** What the store holds for a station whose reports are a history and today's */
function stateOf(icao: string, history: WeatherReport[], now = NOW) {
  const { obsTime, rawOb } = todays(icao)
  return { stationIcao: icao, ...groundStateFrom([...history, { obsTime, rawOb, tempC: null }], now) }
}

/** Steady light snow at 5 below, reported at each full hour of NOW's day from one to another */
function steadySnow(icao: string, fromHour: number, toHour: number): WeatherReport[] {
  return Array.from({ length: toHour - fromHour + 1 }, (_, i) => {
    const time = String(fromHour + i).padStart(2, '0')
    const rawOb = `METAR ${icao} 15${time}00Z 27010KT 5SM -SN BKN010 M05/M07`
    return { obsTime: NOW + (fromHour + i - 12) * HOUR, rawOb, tempC: null }
  })
}

const state = () => useWeatherStore.getState()

/** Lets each request for a history or a report be answered by hand, in the order they were made */
function answersByHand() {
  const histories: Deferred<WeatherReport[]>[] = []
  const reports: Deferred<MetarData | null>[] = []
  vi.spyOn(metarService, 'fetchHistory').mockImplementation(() => {
    histories.push(deferred())
    return histories[histories.length - 1].promise
  })
  vi.spyOn(metarService, 'fetchMetar').mockImplementation(() => {
    reports.push(deferred())
    return reports[reports.length - 1].promise
  })
  const answer = async <T>(request: Deferred<T>, value: T) => {
    request.resolve(value)
    await flushMicrotasks()
  }
  const fail = async (request: Deferred<never[]> | Deferred<WeatherReport[]> | Deferred<MetarData | null>) => {
    request.reject(new Error('network down'))
    await flushMicrotasks()
  }
  return { histories, reports, answer, fail }
}

/** Refreshes an airport at the time of its newest report; the history request fails, is answered, or stays open */
async function refreshAt(
  requests: ReturnType<typeof answersByHand>,
  icao: string,
  report: WeatherReport,
  history: WeatherReport[] | 'fails' | 'open',
) {
  vi.setSystemTime(report.obsTime)
  void state().fetchWeather(icao)
  const { obsTime, rawOb } = report
  await requests.answer(requests.reports[requests.reports.length - 1], { ...todays(icao), obsTime, rawOb })
  const request = requests.histories[requests.histories.length - 1]
  if (history === 'fails') await requests.fail(request)
  else if (history !== 'open') await requests.answer(request, history)
}

/** The state of a station from exactly these reports, now */
function stateFrom(icao: string, reports: WeatherReport[]) {
  return { stationIcao: icao, ...groundStateFrom(reports, Date.now()) }
}

/** An airport whose report and history have both come */
async function landed(icao: string, history: WeatherReport[]) {
  const requests = answersByHand()
  void state().fetchWeather(icao)
  await requests.answer(requests.reports[0], todays(icao))
  await requests.answer(requests.histories[0], history)
  return requests
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: NOW })
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  state().clearWeather()
  state().setDebugOverriding(false)
  state().holdGroundState(null)
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.useRealTimers()
})

describe("weatherStore ground state of the airport's station", () => {
  it('shows the report while the history is on its way, with no ground state yet', async () => {
    const { reports, answer } = answersByHand()
    void state().fetchWeather('KOAK')
    await answer(reports[0], todays('KOAK'))

    expect(state().currentMetar?.icaoId).toBe('KOAK')
    expect(state().isLoading).toBe(false)
    expect(state().groundState).toBeNull()
  })

  it('adds up the history and the report when the history comes last', async () => {
    await landed('koak', snowfall('KOAK', 8))

    expect(state().groundState).toEqual(stateOf('KOAK', snowfall('KOAK', 8)))
    expect(state().groundState?.waterMm).toBeGreaterThan(4.8)
  })

  it('adds up the history and the report when the history comes first', async () => {
    const { histories, reports, answer } = answersByHand()
    void state().fetchWeather('KOAK')
    await answer(histories[0], snowfall('KOAK', 8))
    expect(state().groundState).toBeNull()

    await answer(reports[0], todays('KOAK'))

    expect(state().groundState).toEqual(stateOf('KOAK', snowfall('KOAK', 8)))
  })

  it('counts a report that is already in the history once, with the temperature the history gives', async () => {
    const { obsTime } = todays('KOAK')
    const rawOb = 'METAR KOAK 151130Z 27010KT 5SM SN BKN010'
    const history = [{ obsTime, rawOb, tempC: -5 }]
    const { histories, reports, answer } = answersByHand()
    void state().fetchWeather('KOAK')
    await answer(reports[0], { ...todays('KOAK'), rawOb })
    await answer(histories[0], history)

    expect(state().groundState).toEqual({ stationIcao: 'KOAK', ...groundStateFrom(history, NOW) })
    expect(state().groundState?.isLoose).toBe(true)
  })

  it('works the state out anew at a refresh, before its history has come', async () => {
    const { reports, answer } = await landed('KOAK', snowfall('KOAK', 8))
    vi.setSystemTime(NOW + 5 * MINUTE)
    void state().fetchWeather('KOAK')
    await answer(reports[1], todays('KOAK'))

    expect(state().groundState).toEqual(stateOf('KOAK', snowfall('KOAK', 8), NOW + 5 * MINUTE))
    expect(state().groundState).not.toEqual(stateOf('KOAK', snowfall('KOAK', 8)))
  })

  it('a history answer leaves lastFetchTime, the error and the loading state', async () => {
    const { histories, answer } = await landed('KOAK', snowfall('KOAK', 2))
    vi.setSystemTime(NOW + 5 * MINUTE)
    void state().fetchWeather('KOAK')
    useWeatherStore.setState({ error: 'from the report' })
    const { lastFetchTime, precipitation } = state()
    await answer(histories[1], snowfall('KOAK', 8))

    expect(state().groundState?.waterMm).toBeGreaterThan(4.8)
    expect(state().lastFetchTime).toBe(lastFetchTime)
    expect(state().precipitation).toBe(precipitation)
    expect(state().error).toBe('from the report')
    expect(state().isLoading).toBe(true)
  })
})

describe('weatherStore ground state when a request fails', () => {
  it("a failed history request keeps the report's state and is asked again at the next refresh", async () => {
    const { histories, reports, answer, fail } = answersByHand()
    void state().fetchWeather('KOAK')
    await answer(reports[0], todays('KOAK'))
    const { lastFetchTime } = state()
    await fail(histories[0])

    expect(state().groundState).toEqual(stateOf('KOAK', []))
    expect(state()).toMatchObject({ lastFetchTime, error: null, isLoading: false })
    expect(vi.mocked(console.warn).mock.calls.flat().join(' ')).toContain('KOAK')

    void state().fetchWeather('KOAK')
    await answer(reports[1], todays('KOAK'))
    expect(state().groundState).toEqual(stateOf('KOAK', []))
    await answer(histories[1], snowfall('KOAK', 8))
    expect(state().groundState).toEqual(stateOf('KOAK', snowfall('KOAK', 8)))
  })

  it('a history request that fails before the report comes leaves the state to the report', async () => {
    const { histories, reports, answer, fail } = answersByHand()
    void state().fetchWeather('KOAK')
    await fail(histories[0])
    expect(state()).toMatchObject({ groundState: null, error: null, isLoading: true })

    await answer(reports[0], todays('KOAK'))

    expect(state().groundState).toEqual(stateOf('KOAK', []))
  })

  it('keeps the last good history when a refresh of it fails', async () => {
    const { histories, reports, answer, fail } = await landed('KOAK', snowfall('KOAK', 8))
    vi.setSystemTime(NOW + 5 * MINUTE)
    void state().fetchWeather('KOAK')
    await answer(reports[1], todays('KOAK'))
    await fail(histories[1])

    expect(state().groundState).toEqual(stateOf('KOAK', snowfall('KOAK', 8), NOW + 5 * MINUTE))
  })

  it('takes a good history when the refresh of the report fails', async () => {
    const { histories, reports, answer, fail } = await landed('KOAK', snowfall('KOAK', 2))
    void state().fetchWeather('KOAK')
    await fail(reports[1])
    await answer(histories[1], snowfall('KOAK', 8))

    expect(state().groundState).toEqual(stateOf('KOAK', snowfall('KOAK', 8)))
    expect(state().error).toBe('network down')
  })

  it('has no state while no report has come, and uses the history once one does', async () => {
    const { histories, reports, answer, fail } = answersByHand()
    void state().fetchWeather('KOAK')
    await fail(reports[0])
    await answer(histories[0], snowfall('KOAK', 8))
    expect(state().groundState).toBeNull()

    void state().fetchWeather('KOAK')
    await answer(reports[1], todays('KOAK'))

    expect(state().groundState).toEqual(stateOf('KOAK', snowfall('KOAK', 8)))
  })

  it('a history that cannot be read does not fail the report', async () => {
    const broken = [{ obsTime: NOW - HOUR, rawOb: 42 as unknown as string, tempC: null }]
    const { histories, reports, answer } = answersByHand()
    void state().fetchWeather('KOAK')
    await answer(histories[0], broken)
    await answer(reports[0], todays('KOAK'))

    expect(state()).toMatchObject({ error: null, isLoading: false, groundState: null })
    expect(state().currentMetar?.icaoId).toBe('KOAK')
    expect(console.warn).toHaveBeenCalled()
  })
})

describe('weatherStore ground state while history requests fail', () => {
  it('keeps the history held when the next reply is empty', async () => {
    const { histories, reports, answer } = await landed('KOAK', snowfall('KOAK', 8))
    void state().fetchWeather('KOAK')
    await answer(reports[1], todays('KOAK'))
    await answer(histories[1], [])

    expect(state().groundState).toEqual(stateOf('KOAK', snowfall('KOAK', 8)))
  })

  it('adds every report that comes to the last good history', async () => {
    const all = steadySnow('KOAK', 4, 16)
    const requests = answersByHand()
    await refreshAt(requests, 'KOAK', all[8], all.slice(0, 9))
    for (const report of all.slice(9)) await refreshAt(requests, 'KOAK', report, 'fails')

    expect(state().groundState).toEqual(stateFrom('KOAK', all))
  })

  it('uses the reports that have come where no history ever did, from the first failure on', async () => {
    const all = steadySnow('KOAK', 12, 15)
    const requests = answersByHand()
    await refreshAt(requests, 'KOAK', all[0], 'open')
    await refreshAt(requests, 'KOAK', all[1], 'open')
    expect(state().groundState).toBeNull()

    await refreshAt(requests, 'KOAK', all[2], 'fails')
    await refreshAt(requests, 'KOAK', all[3], 'fails')

    expect(state().groundState).toEqual(stateFrom('KOAK', all))
  })

  it('takes a good reply in place of the reports added, which it holds too', async () => {
    const all = steadySnow('KOAK', 4, 15)
    // The reply corrects the 13:00 report and has one that was never seen here
    const reply = all.map((report, i) => (i === 9 ? { ...report, rawOb: report.rawOb.replace('-SN', '+SN') } : report))
    reply.push({ ...all[9], obsTime: all[9].obsTime + 20 * MINUTE })
    const requests = answersByHand()
    await refreshAt(requests, 'KOAK', all[8], all.slice(0, 9))
    await refreshAt(requests, 'KOAK', all[9], 'fails')
    await refreshAt(requests, 'KOAK', all[10], 'fails')
    await refreshAt(requests, 'KOAK', all[11], reply)

    expect(state().groundState).toEqual(stateFrom('KOAK', reply))
  })

  it('keeps the reports newer than the newest one of a good reply', async () => {
    const all = steadySnow('KOAK', 4, 15)
    const requests = answersByHand()
    await refreshAt(requests, 'KOAK', all[8], all.slice(0, 9))
    await refreshAt(requests, 'KOAK', all[9], 'fails')
    await refreshAt(requests, 'KOAK', all[10], 'fails')
    await refreshAt(requests, 'KOAK', all[11], all.slice(0, 10))

    expect(state().groundState).toEqual(stateFrom('KOAK', all))
  })

  it('never mixes in the reports of another airport', async () => {
    const [oakland, sanFrancisco] = [steadySnow('KOAK', 12, 15), steadySnow('KSFO', 12, 15)]
    const requests = answersByHand()
    await refreshAt(requests, 'KOAK', oakland[0], 'fails')
    await refreshAt(requests, 'KSFO', sanFrancisco[1], 'fails')
    expect(state().groundState).toEqual(stateFrom('KSFO', [sanFrancisco[1]]))

    await refreshAt(requests, 'KOAK', oakland[2], 'fails')
    await refreshAt(requests, 'KOAK', oakland[3], 'fails')

    expect(state().groundState).toEqual(stateFrom('KOAK', oakland.slice(2)))
  })

  it('starts anew once the weather was cleared', async () => {
    const all = steadySnow('KOAK', 12, 15)
    const requests = answersByHand()
    await refreshAt(requests, 'KOAK', all[0], 'fails')
    await refreshAt(requests, 'KOAK', all[1], 'fails')
    state().clearWeather()
    await refreshAt(requests, 'KOAK', all[2], 'open')
    expect(state().groundState).toBeNull()
    await refreshAt(requests, 'KOAK', all[3], 'fails')

    expect(state().groundState).toEqual(stateFrom('KOAK', all.slice(2)))
  })

  it('counts a report seen at two refreshes once, as the history has it', async () => {
    const [report] = steadySnow('KOAK', 12, 12)
    const untold = { ...report, rawOb: report.rawOb.replace(' M05/M07', ''), tempC: -5 }
    const requests = answersByHand()
    await refreshAt(requests, 'KOAK', untold, [untold])
    await refreshAt(requests, 'KOAK', untold, 'fails')
    vi.setSystemTime(NOW + 30 * MINUTE)
    void state().fetchWeather('KOAK')
    await requests.answer(requests.reports[2], { ...todays('KOAK'), obsTime: untold.obsTime, rawOb: untold.rawOb })

    expect(state().groundState).toEqual(stateFrom('KOAK', [untold]))
    expect(state().groundState?.isLoose).toBe(true)
  })

  it('drops what is older than 24 hours when a report is added', async () => {
    const all = steadySnow('KOAK', 4, 32)
    const requests = answersByHand()
    await refreshAt(requests, 'KOAK', all[8], all.slice(0, 9))
    await refreshAt(requests, 'KOAK', all[28], 'fails')

    expect(state().groundState).toEqual(stateFrom('KOAK', [...all.slice(4, 9), all[28]]))
  })
})

describe('weatherStore ground state of another place', () => {
  it("another airport drops the last station's ground state with its weather, not before", async () => {
    const { histories, reports, answer } = await landed('KOAK', snowfall('KOAK', 8))
    const oakland = state().groundState
    void state().fetchWeather('KSFO')
    await answer(histories[1], snowfall('KSFO', 3))
    expect(state().currentMetar?.icaoId).toBe('KOAK')
    expect(state().groundState).toBe(oakland)

    await answer(reports[1], todays('KSFO'))

    expect(state().groundState).toEqual(stateOf('KSFO', snowfall('KSFO', 3)))
  })

  it('has no state at another airport until its own history has come', async () => {
    const { reports, answer } = await landed('KOAK', snowfall('KOAK', 8))
    void state().fetchWeather('KSFO')
    await answer(reports[1], todays('KSFO'))

    expect(state().groundState).toBeNull()
  })

  it.each([
    ['has no METAR', false],
    ['fails', true],
  ])('drops the state when the report of another airport %s', async (_case, isFailure) => {
    const { reports, answer, fail } = await landed('KOAK', snowfall('KOAK', 8))
    state().setDebugOverriding(true)
    void state().fetchWeather('KSFO')
    expect(state().groundState).not.toBeNull()
    await (isFailure ? fail(reports[1]) : answer(reports[1], null))

    expect(state().groundState).toBeNull()
  })

  it('a history answer for the previous airport writes nothing', async () => {
    const { histories, reports, answer } = answersByHand()
    void state().fetchWeather('KOAK')
    await answer(reports[0], todays('KOAK'))
    void state().fetchWeather('KSFO')
    await answer(reports[1], todays('KSFO'))
    await answer(histories[0], snowfall('KOAK', 8))
    expect(state().groundState).toBeNull()

    await answer(histories[1], snowfall('KSFO', 3))
    expect(state().groundState).toEqual(stateOf('KSFO', snowfall('KSFO', 3)))
  })

  it('keeps the state through a switch to another airport and back', async () => {
    const { histories, reports, answer } = await landed('KOAK', snowfall('KOAK', 8))
    void state().fetchWeather('KSFO')
    void state().fetchWeather('KOAK')
    await answer(histories[1], snowfall('KSFO', 3))
    await answer(reports[1], todays('KSFO'))
    await answer(reports[2], todays('KOAK'))
    expect(state().groundState).toEqual(stateOf('KOAK', snowfall('KOAK', 8)))

    await answer(histories[2], snowfall('KOAK', 5))
    expect(state().groundState).toEqual(stateOf('KOAK', snowfall('KOAK', 5)))
  })

  it('starts anew at an airport whose weather was dropped in between', async () => {
    const { histories, reports, answer } = await landed('KOAK', snowfall('KOAK', 8))
    void state().fetchWeather('KSFO')
    await answer(reports[1], todays('KSFO'))
    void state().fetchWeather('KOAK')
    await answer(reports[2], todays('KOAK'))
    expect(state().groundState).toBeNull()

    await answer(histories[2], snowfall('KOAK', 5))
    expect(state().groundState).toEqual(stateOf('KOAK', snowfall('KOAK', 5)))
  })

  it('leaves out the first history answer when it comes after that of a later refresh', async () => {
    const { histories, reports, answer } = answersByHand()
    void state().fetchWeather('KOAK')
    await answer(reports[0], todays('KOAK'))
    void state().fetchWeather('KOAK')
    await answer(reports[1], todays('KOAK'))
    await answer(histories[1], snowfall('KOAK', 8))
    await answer(histories[0], snowfall('KOAK', 1))

    expect(state().groundState).toEqual(stateOf('KOAK', snowfall('KOAK', 8)))
  })

  it.each([
    ['the nearest station', () => state().fetchNearestWeather(37.7, -122.2)],
    ['interpolated weather', () => state().fetchInterpolatedWeather(37.7, -122.2)],
  ])('has none with %s, also when a history comes late', async (_case, fetchOther) => {
    const { histories, answer } = await landed('KOAK', snowfall('KOAK', 8))
    void state().fetchWeather('KOAK')
    const { visib: visibility, skyObscured, obscuration, wind, rawOb: rawMetar, obsTime } = todays('KSFO')
    const precipitation = { active: false, types: [], hasThunderstorm: false, blowingSnow: null }
    const place = { icao: 'KSFO', lat: 37.62, lon: -122.37, distanceNM: 5, fogDensity: 0, cloudLayers: [] }
    const station = { ...place, visibility, skyObscured, obscuration, precipitation, wind, rawMetar, obsTime }
    vi.spyOn(metarService, 'fetchNearestMetar').mockResolvedValue(todays('KSFO'))
    vi.spyOn(metarService, 'fetchNearestMetars').mockResolvedValue([station])

    await fetchOther()
    expect(state().groundState).toBeNull()
    await answer(histories[1], snowfall('KOAK', 8))

    expect(state().groundState).toBeNull()
  })
})

describe('weatherStore ground state cleared, overridden and held', () => {
  it('clearWeather drops the state and what is in flight, and keeps a held value', async () => {
    const { histories, reports, answer } = await landed('KOAK', snowfall('KOAK', 8))
    state().holdGroundState(HELD)
    void state().fetchWeather('KOAK')
    state().clearWeather()
    await answer(histories[1], snowfall('KOAK', 8))
    expect(state().groundState).toBeNull()
    expect(state().heldGroundState).toBe(HELD)

    void state().fetchWeather('KOAK')
    await answer(reports[2], todays('KOAK'))
    expect(state().groundState).toBeNull()
  })

  it('a debug override leaves the state to the reports', async () => {
    const { histories, reports, answer } = await landed('KOAK', snowfall('KOAK', 2))
    const before = state().groundState
    state().setDebugOverriding(true)
    state().setPrecipitation({ active: false, types: [], hasThunderstorm: false, blowingSnow: null })
    expect(state().groundState).toBe(before)

    void state().fetchWeather('KOAK')
    await answer(reports[1], todays('KOAK'))
    await answer(histories[1], snowfall('KOAK', 8))
    state().setDebugOverriding(false)

    expect(state().groundState).toEqual(stateOf('KOAK', snowfall('KOAK', 8)))
  })

  it('the test hook holds and reads the state that insets get', async () => {
    await landed('KOAK', snowfall('KOAK', 8))
    const { groundState } = state()
    expect(groundSnowHandle.state()).toBe(groundState)

    groundSnowHandle.hold(HELD)
    expect(groundSnowHandle.state()).toBe(HELD)
    expect(serializedWeather(state()).groundState).toEqual(HELD)

    groundSnowHandle.hold(null)
    expect(groundSnowHandle.state()).toBe(groundState)
    expect(serializedWeather(state()).groundState).toEqual(groundState)
  })

  it('reads the held state while there is one, and the reports go on beneath it', async () => {
    state().holdGroundState(HELD)
    expect(groundStateInForce(state())).toBe(HELD)
    await landed('KOAK', snowfall('KOAK', 8))
    expect(groundStateInForce(state())).toBe(HELD)

    state().holdGroundState(null)

    expect(groundStateInForce(state())).toEqual(stateOf('KOAK', snowfall('KOAK', 8)))
  })
})
