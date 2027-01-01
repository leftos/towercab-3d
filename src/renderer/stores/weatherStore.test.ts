import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { WEATHER_REFRESH_INTERVAL } from '@/constants'
import { type MetarData, metarService } from '@/services/MetarService'
import { useWeatherStore } from '@/stores/weatherStore'
import type { DistancedMetar } from '@/types'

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
  await Promise.resolve()
  await Promise.resolve()
}

function makeMetar(icaoId: string, storm: boolean): MetarData {
  return {
    icaoId,
    visib: storm ? 2 : 10,
    skyObscured: false,
    obscuration: null,
    clouds: storm ? [{ cover: 'BKN', base: 1000, convective: null }] : [],
    fltCat: storm ? 'IFR' : 'VFR',
    obsTime: 0,
    rawOb: storm ? `${icaoId} 121200Z 27010KT 2SM +TSRA BKN010` : `${icaoId} 121200Z 27010KT 10SM SKC`,
    precipitation: storm ? [{ type: 'rain', intensity: 'heavy', code: '+TSRA' }] : [],
    hasThunderstorm: storm,
    blowingSnow: null,
    wind: { direction: 270, speed: 10, gustSpeed: null, isVariable: false },
  }
}

const CLEAR_STATION: DistancedMetar = {
  icao: 'KSFO',
  lat: 37.62,
  lon: -122.37,
  distanceNM: 5,
  visibility: 10,
  fogDensity: 0,
  skyObscured: false,
  obscuration: null,
  cloudLayers: [],
  precipitation: { active: false, types: [], hasThunderstorm: false, blowingSnow: null },
  wind: { direction: 270, speed: 10, gustSpeed: null, isVariable: false },
  rawMetar: 'KSFO 121200Z 27010KT 10SM SKC',
  obsTime: 0,
}

const STORM_STATION: DistancedMetar = {
  ...CLEAR_STATION,
  icao: 'KOAK',
  distanceNM: 2,
  visibility: 2,
  fogDensity: 0.01,
  precipitation: {
    active: true,
    types: [{ type: 'rain', intensity: 'heavy', code: '+TSRA' }],
    hasThunderstorm: true,
    blowingSnow: null,
  },
  rawMetar: 'KOAK 121200Z 27010KT 2SM +TSRA BKN010',
}

beforeEach(() => {
  // The ground state has tests of its own: here the history never comes
  vi.spyOn(metarService, 'fetchHistory').mockReturnValue(new Promise(() => {}))
})

describe('weatherStore.updateCameraPosition', () => {
  it('does not write cameraPosition when the position is unchanged', () => {
    useWeatherStore.setState({
      cameraPosition: { lat: 37.7213, lon: -122.2208 },
      useInterpolation: false,
      useNearestMetar: false,
    })
    const stored = useWeatherStore.getState().cameraPosition
    const listener = vi.fn()
    const unsubscribe = useWeatherStore.subscribe(listener)

    useWeatherStore.getState().updateCameraPosition(37.7213, -122.2208)
    unsubscribe()

    expect(listener).not.toHaveBeenCalled()
    expect(useWeatherStore.getState().cameraPosition).toBe(stored)
  })

  it('writes cameraPosition and notifies when the position moves', () => {
    useWeatherStore.setState({
      cameraPosition: { lat: 37.7213, lon: -122.2208 },
      useInterpolation: false,
      useNearestMetar: false,
    })
    const listener = vi.fn()
    const unsubscribe = useWeatherStore.subscribe(listener)

    useWeatherStore.getState().updateCameraPosition(37.7231, -122.2208)
    unsubscribe()

    expect(listener).toHaveBeenCalledTimes(1)
    expect(useWeatherStore.getState().cameraPosition).toEqual({ lat: 37.7231, lon: -122.2208 })
  })
})

describe('weatherStore request ordering', () => {
  beforeEach(() => {
    useWeatherStore.getState().clearWeather()
    useWeatherStore.getState().setDebugOverriding(false)
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it("keeps the newest airport's weather when an older request answers last", async () => {
    const koak = deferred<MetarData | null>()
    const ksfo = deferred<MetarData | null>()
    vi.spyOn(metarService, 'fetchMetar').mockReturnValueOnce(koak.promise).mockReturnValueOnce(ksfo.promise)
    const store = useWeatherStore.getState()

    const koakFetch = store.fetchWeather('KOAK')
    const ksfoFetch = store.fetchWeather('KSFO')
    ksfo.resolve(makeMetar('KSFO', false))
    await ksfoFetch
    koak.resolve(makeMetar('KOAK', true))
    await koakFetch

    expect(useWeatherStore.getState().currentMetar?.icaoId).toBe('KSFO')
    expect(useWeatherStore.getState().precipitation.hasThunderstorm).toBe(false)
  })

  it('keeps every layer of a five-layer METAR', async () => {
    const metar: MetarData = {
      ...makeMetar('KMET', false),
      clouds: [
        { cover: 'FEW', base: 1000, convective: null },
        { cover: 'SCT', base: 2000, convective: null },
        { cover: 'BKN', base: 3000, convective: null },
        { cover: 'OVC', base: 4000, convective: null },
        { cover: 'BKN', base: 5000, convective: null },
      ],
    }
    vi.spyOn(metarService, 'fetchMetar').mockResolvedValue(metar)
    const store = useWeatherStore.getState()

    await store.fetchWeather('KMET')

    expect(useWeatherStore.getState().cloudLayers).toHaveLength(5)
  })

  it("keeps the airport's weather when an interpolated request started earlier answers last", async () => {
    const interp = deferred<DistancedMetar[]>()
    const airport = deferred<MetarData | null>()
    vi.spyOn(metarService, 'fetchNearestMetars').mockReturnValue(interp.promise)
    vi.spyOn(metarService, 'fetchMetar').mockReturnValue(airport.promise)
    const store = useWeatherStore.getState()

    const interpFetch = store.fetchInterpolatedWeather(37.62, -122.37)
    const airportFetch = store.fetchWeather('KSFO')
    airport.resolve(makeMetar('KSFO', false))
    await airportFetch
    interp.resolve([STORM_STATION])
    await interpFetch

    expect(useWeatherStore.getState().currentMetar?.icaoId).toBe('KSFO')
    expect(useWeatherStore.getState().precipitation.hasThunderstorm).toBe(false)
  })

  it('does not let a superseded request that fails set an error or stop the loading state', async () => {
    const koak = deferred<MetarData | null>()
    const ksfo = deferred<MetarData | null>()
    vi.spyOn(metarService, 'fetchMetar').mockReturnValueOnce(koak.promise).mockReturnValueOnce(ksfo.promise)
    const store = useWeatherStore.getState()

    const koakFetch = store.fetchWeather('KOAK')
    const ksfoFetch = store.fetchWeather('KSFO')
    koak.reject(new Error('KOAK failed'))
    await koakFetch

    expect(useWeatherStore.getState().error).toBeNull()
    expect(useWeatherStore.getState().isLoading).toBe(true)
    ksfo.resolve(makeMetar('KSFO', false))
    await ksfoFetch
  })

  it('writes nothing from a request in flight when the weather is cleared', async () => {
    const koak = deferred<MetarData | null>()
    vi.spyOn(metarService, 'fetchMetar').mockReturnValue(koak.promise)
    const store = useWeatherStore.getState()

    const koakFetch = store.fetchWeather('KOAK')
    store.clearWeather()
    koak.resolve(makeMetar('KOAK', true))
    await koakFetch

    expect(useWeatherStore.getState().currentMetar).toBeNull()
    expect(useWeatherStore.getState().precipitation.hasThunderstorm).toBe(false)
    expect(useWeatherStore.getState().isLoading).toBe(false)
    expect(useWeatherStore.getState().error).toBeNull()
  })

  it('drops an interpolated answer once interpolation is off, and stops loading', async () => {
    const interp = deferred<DistancedMetar[]>()
    vi.spyOn(metarService, 'fetchNearestMetars').mockReturnValue(interp.promise)
    const store = useWeatherStore.getState()

    store.setUseInterpolation(true)
    const interpFetch = store.fetchInterpolatedWeather(37.62, -122.37)
    store.setUseInterpolation(false)
    interp.resolve([STORM_STATION])
    await interpFetch

    expect(useWeatherStore.getState().isLoading).toBe(false)
    expect(useWeatherStore.getState().interpolatedWeather).toBeNull()
    expect(useWeatherStore.getState().precipitation.hasThunderstorm).toBe(false)
  })

  it("lets the airport's METAR land when interpolation is turned off while it is in flight", async () => {
    const airport = deferred<MetarData | null>()
    vi.spyOn(metarService, 'fetchMetar').mockReturnValue(airport.promise)
    const store = useWeatherStore.getState()

    store.setUseInterpolation(true)
    const airportFetch = store.fetchWeather('KSFO')
    store.setUseInterpolation(false)
    airport.resolve(makeMetar('KSFO', false))
    await airportFetch

    expect(useWeatherStore.getState().currentMetar?.icaoId).toBe('KSFO')
    expect(useWeatherStore.getState().isLoading).toBe(false)
  })

  it('asks once for a place while a request is in flight', () => {
    const interp = deferred<DistancedMetar[]>()
    const fetchSpy = vi.spyOn(metarService, 'fetchNearestMetars').mockReturnValue(interp.promise)
    const store = useWeatherStore.getState()

    store.setUseInterpolation(true)
    store.updateCameraPosition(37.62, -122.37)
    store.updateCameraPosition(37.62, -122.37)

    expect(fetchSpy).toHaveBeenCalledTimes(1)
  })

  it('asks again for a still camera once the last attempt is a refresh interval old', () => {
    const start = 1_000_000
    const now = vi.spyOn(Date, 'now').mockReturnValue(start)
    const interp = deferred<DistancedMetar[]>()
    const fetchSpy = vi.spyOn(metarService, 'fetchNearestMetars').mockReturnValue(interp.promise)
    const store = useWeatherStore.getState()

    store.setUseInterpolation(true)
    store.updateCameraPosition(37.62, -122.37)
    now.mockReturnValue(start + WEATHER_REFRESH_INTERVAL - 1)
    store.updateCameraPosition(37.62, -122.37)
    expect(fetchSpy).toHaveBeenCalledTimes(1)

    now.mockReturnValue(start + WEATHER_REFRESH_INTERVAL)
    store.updateCameraPosition(37.62, -122.37)
    expect(fetchSpy).toHaveBeenCalledTimes(2)
  })

  it('does not ask again every frame after a failed request', async () => {
    const interp = deferred<DistancedMetar[]>()
    const fetchSpy = vi.spyOn(metarService, 'fetchNearestMetars').mockReturnValue(interp.promise)
    const store = useWeatherStore.getState()

    store.setUseInterpolation(true)
    store.updateCameraPosition(37.62, -122.37)
    interp.reject(new Error('network down'))
    await flushMicrotasks()
    store.updateCameraPosition(37.62, -122.37)
    store.updateCameraPosition(37.62, -122.37)
    store.updateCameraPosition(37.62, -122.37)

    expect(fetchSpy).toHaveBeenCalledTimes(1)
  })

  it('asks at once when interpolation is turned on again at the same place', async () => {
    const first = deferred<DistancedMetar[]>()
    const second = deferred<DistancedMetar[]>()
    const fetchSpy = vi
      .spyOn(metarService, 'fetchNearestMetars')
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise)
    const store = useWeatherStore.getState()

    store.setUseInterpolation(true)
    store.updateCameraPosition(37.62, -122.37)
    first.resolve([CLEAR_STATION])
    await flushMicrotasks()

    store.setUseInterpolation(false)
    store.setUseInterpolation(true)
    store.updateCameraPosition(37.62, -122.37)

    expect(fetchSpy).toHaveBeenCalledTimes(2)
  })

  it("replaces an airport's weather with interpolated weather equal to the last interpolation", async () => {
    vi.spyOn(metarService, 'fetchNearestMetars').mockResolvedValue([CLEAR_STATION])
    const airport = deferred<MetarData | null>()
    vi.spyOn(metarService, 'fetchMetar').mockReturnValue(airport.promise)
    const store = useWeatherStore.getState()

    store.setUseInterpolation(true)
    await store.fetchInterpolatedWeather(37.62, -122.37)
    expect(useWeatherStore.getState().interpolatedWeather).not.toBeNull()

    const airportFetch = store.fetchWeather('KOAK')
    airport.resolve(makeMetar('KOAK', true))
    await airportFetch
    expect(useWeatherStore.getState().precipitation.hasThunderstorm).toBe(true)

    store.setUseInterpolation(false)
    store.setUseInterpolation(true)
    await store.fetchInterpolatedWeather(37.82, -122.37)

    expect(useWeatherStore.getState().precipitation.hasThunderstorm).toBe(false)
  })

  it('replaces a stored interpolation that differs only in skyObscured', async () => {
    const visible = { ...CLEAR_STATION, skyObscured: false }
    const obscured = { ...CLEAR_STATION, skyObscured: true }
    vi.spyOn(metarService, 'fetchNearestMetars').mockResolvedValueOnce([visible]).mockResolvedValueOnce([obscured])
    const store = useWeatherStore.getState()

    store.setUseInterpolation(true)
    await store.fetchInterpolatedWeather(37.62, -122.37)
    expect(useWeatherStore.getState().interpolatedWeather?.skyObscured).toBe(false)

    await store.fetchInterpolatedWeather(37.82, -122.37)
    expect(useWeatherStore.getState().interpolatedWeather?.skyObscured).toBe(true)
  })

  it('tells a subscriber of a stored interpolation that differs only in blowingSnow', async () => {
    const blowing: DistancedMetar = {
      ...CLEAR_STATION,
      precipitation: { ...CLEAR_STATION.precipitation, blowingSnow: 'blowing' },
    }
    vi.spyOn(metarService, 'fetchNearestMetars').mockResolvedValueOnce([CLEAR_STATION]).mockResolvedValueOnce([blowing])
    const store = useWeatherStore.getState()
    store.setUseInterpolation(true)
    await store.fetchInterpolatedWeather(37.62, -122.37)
    const heard: unknown[] = []
    const unsubscribe = useWeatherStore.subscribe((state) => heard.push(state.precipitation.blowingSnow))

    await store.fetchInterpolatedWeather(37.82, -122.37)
    unsubscribe()

    expect(heard).toContain('blowing')
    expect(useWeatherStore.getState().interpolatedWeather?.precipitation.blowingSnow).toBe('blowing')
  })

  it('replaces a stored interpolation that differs only in obscuration', async () => {
    const clear: DistancedMetar = { ...CLEAR_STATION, obscuration: null }
    const hazy: DistancedMetar = { ...CLEAR_STATION, obscuration: 'haze' }
    vi.spyOn(metarService, 'fetchNearestMetars').mockResolvedValueOnce([clear]).mockResolvedValueOnce([hazy])
    const store = useWeatherStore.getState()

    store.setUseInterpolation(true)
    await store.fetchInterpolatedWeather(37.62, -122.37)
    expect(useWeatherStore.getState().interpolatedWeather?.obscuration).toBeNull()

    await store.fetchInterpolatedWeather(37.82, -122.37)
    expect(useWeatherStore.getState().interpolatedWeather?.obscuration).toBe('haze')
  })

  it('replaces a stored interpolation that differs only in a layer convective suffix', async () => {
    const plain: DistancedMetar = {
      ...CLEAR_STATION,
      cloudLayers: [{ altitude: 600, coverage: 0.6875, type: 'BKN', convective: null }],
    }
    const convective: DistancedMetar = {
      ...CLEAR_STATION,
      cloudLayers: [{ altitude: 600, coverage: 0.6875, type: 'BKN', convective: 'CB' }],
    }
    vi.spyOn(metarService, 'fetchNearestMetars').mockResolvedValueOnce([plain]).mockResolvedValueOnce([convective])
    const store = useWeatherStore.getState()

    store.setUseInterpolation(true)
    await store.fetchInterpolatedWeather(37.62, -122.37)
    expect(useWeatherStore.getState().interpolatedWeather?.cloudLayers[0]?.convective).toBeNull()

    await store.fetchInterpolatedWeather(37.82, -122.37)

    expect(useWeatherStore.getState().interpolatedWeather?.cloudLayers[0]?.convective).toBe('CB')
    expect(useWeatherStore.getState().cloudLayers[0]?.convective).toBe('CB')
  })

  it('keeps the interpolated weather when a refresh finds no stations', async () => {
    vi.spyOn(metarService, 'fetchNearestMetars').mockResolvedValueOnce([STORM_STATION]).mockResolvedValueOnce([])
    const store = useWeatherStore.getState()

    store.setUseInterpolation(true)
    await store.fetchInterpolatedWeather(37.62, -122.37)
    const landed = useWeatherStore.getState()

    await store.fetchInterpolatedWeather(37.82, -122.37)

    const state = useWeatherStore.getState()
    expect(state.interpolatedWeather).toBe(landed.interpolatedWeather)
    expect(state.nearbyMetars).toBe(landed.nearbyMetars)
    expect(state.fogDensity).toBe(landed.fogDensity)
    expect(state.cloudLayers).toBe(landed.cloudLayers)
    expect(state.precipitation).toBe(landed.precipitation)
    expect(state.isLoading).toBe(false)
    expect(state.error).toBe('No nearby METAR stations for interpolation')
  })

  it('asks again for an interpolated answer a nearest-station request dropped', async () => {
    const first = deferred<DistancedMetar[]>()
    const second = deferred<DistancedMetar[]>()
    const fetchSpy = vi
      .spyOn(metarService, 'fetchNearestMetars')
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise)
    const nearest = deferred<MetarData | null>()
    vi.spyOn(metarService, 'fetchNearestMetar').mockReturnValue(nearest.promise)
    const store = useWeatherStore.getState()

    store.setUseInterpolation(true)
    store.updateCameraPosition(37.62, -122.37)
    void store.fetchNearestWeather(37.62, -122.37)
    first.resolve([CLEAR_STATION])
    await flushMicrotasks()

    store.updateCameraPosition(37.62, -122.37)

    expect(fetchSpy).toHaveBeenCalledTimes(2)
  })

  it('does not ask again when a newer interpolated request dropped the older one', async () => {
    const first = deferred<DistancedMetar[]>()
    const second = deferred<DistancedMetar[]>()
    const fetchSpy = vi
      .spyOn(metarService, 'fetchNearestMetars')
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise)
    const store = useWeatherStore.getState()

    store.setUseInterpolation(true)
    store.updateCameraPosition(37.62, -122.37)
    store.updateCameraPosition(37.82, -122.37)
    first.resolve([CLEAR_STATION])
    await flushMicrotasks()

    store.updateCameraPosition(37.82, -122.37)

    expect(fetchSpy).toHaveBeenCalledTimes(2)
  })

  it('reads the debug override when the answer lands, not when it was asked for', async () => {
    const interp = deferred<DistancedMetar[]>()
    vi.spyOn(metarService, 'fetchNearestMetars').mockReturnValue(interp.promise)
    const store = useWeatherStore.getState()

    store.setUseInterpolation(true)
    const interpFetch = store.fetchInterpolatedWeather(37.62, -122.37)
    store.setDebugOverriding(true)
    interp.resolve([STORM_STATION])
    await interpFetch

    const state = useWeatherStore.getState()
    expect(state.nearbyMetars).toEqual([STORM_STATION])
    expect(state.interpolatedWeather).not.toBeNull()
    expect(state.fogDensity).toBe(STORM_STATION.fogDensity)
    expect(state.precipitation.hasThunderstorm).toBe(false)
    expect(state.cloudLayers).toEqual([])
  })
})

describe('weatherStore weather of another place', () => {
  const NO_METAR = 'No METAR data available'
  const state = () => useWeatherStore.getState()
  const held = () => {
    const { currentMetar, fogDensity, cloudLayers, precipitation, wind, lastFetchTime } = state()
    return { currentMetar, fogDensity, cloudLayers, precipitation, wind, lastFetchTime }
  }

  beforeEach(() => {
    state().clearWeather()
    state().setDebugOverriding(false)
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  async function landStorm(icao: string) {
    const spy = vi.spyOn(metarService, 'fetchMetar').mockResolvedValue(makeMetar(icao, true))
    await state().fetchWeather(icao)
    return spy
  }

  function expectDropped() {
    expect(held()).toMatchObject({ currentMetar: null, fogDensity: 0, cloudLayers: [], lastFetchTime: 0 })
    expect(state().precipitation).toEqual({ active: false, types: [], hasThunderstorm: false, blowingSnow: null })
    expect(state().wind).toEqual({ direction: 0, speed: 0, gustSpeed: null, isVariable: false })
  }

  it("drops the last airport's weather at an airport without a METAR", async () => {
    const spy = await landStorm('KOAK')
    spy.mockResolvedValue(null)

    await state().fetchWeather('KSFO')

    expectDropped()
    expect(state().error).toBe(NO_METAR)
    expect(state().isLoading).toBe(false)
  })

  it("drops the last airport's weather when another airport's request fails", async () => {
    const spy = await landStorm('KOAK')
    spy.mockRejectedValue(new Error('network down'))

    await state().fetchWeather('KSFO')

    expectDropped()
    expect(state().error).toBe('network down')
  })

  it('keeps the weather when a refresh of the same airport finds no METAR', async () => {
    const spy = await landStorm('KOAK')
    const landed = held()
    spy.mockResolvedValue(null)

    await state().fetchWeather('koak')

    expect(held()).toEqual(landed)
    expect(state().error).toBe(NO_METAR)
  })

  it('keeps the weather when a refresh of the same airport fails', async () => {
    const spy = await landStorm('KOAK')
    const landed = held()
    spy.mockRejectedValue(new Error('network down'))

    await state().fetchWeather('KOAK')

    expect(held()).toEqual(landed)
    expect(state().error).toBe('network down')
  })

  it('drops interpolated weather at an airport without a METAR', async () => {
    vi.spyOn(metarService, 'fetchNearestMetars').mockResolvedValue([STORM_STATION])
    vi.spyOn(metarService, 'fetchMetar').mockResolvedValue(null)
    state().setUseInterpolation(true)
    await state().fetchInterpolatedWeather(37.62, -122.37)

    await state().fetchWeather('KSFO')

    expectDropped()
    expect(state().interpolatedWeather).toBeNull()
    expect(state().nearbyMetars).toEqual([])
  })

  it('leaves no debug rain after an override over an airport without a METAR', async () => {
    const spy = await landStorm('KOAK')
    state().setDebugOverriding(true)
    spy.mockResolvedValue(null)
    await state().fetchWeather('KSFO')

    state().setDebugOverriding(false)

    expect(state().lastFetchTime).toBe(0)
    expect(state().cloudLayers).toEqual([])
    expect(state().precipitation).toEqual({ active: false, types: [], hasThunderstorm: false, blowingSnow: null })
    expect(state().wind).toEqual({ direction: 0, speed: 0, gustSpeed: null, isVariable: false })
  })

  it('drops the interpolated stations under a debug override and keeps the rain and its time', async () => {
    vi.spyOn(metarService, 'fetchNearestMetars').mockResolvedValue([STORM_STATION])
    vi.spyOn(metarService, 'fetchMetar').mockResolvedValue(null)
    state().setUseInterpolation(true)
    await state().fetchInterpolatedWeather(37.62, -122.37)
    state().setDebugOverriding(true)
    const landed = held()

    await state().fetchWeather('KSFO')

    expect(state().nearbyMetars).toEqual([])
    expect(state().interpolatedWeather).toBeNull()
    expect(held()).toEqual({ ...landed, fogDensity: 0 })
    expect(state().precipitation.hasThunderstorm).toBe(true)
  })

  it.each([
    ['at the same place', 37.72],
    ['50 NM on', 38.553],
  ])('keeps a nearest-station answer when no station is found %s', async (_case, lat) => {
    const spy = vi.spyOn(metarService, 'fetchNearestMetar').mockResolvedValueOnce(makeMetar('KOAK', true))
    await state().fetchNearestWeather(37.72, -122.22)
    const landed = held()
    spy.mockResolvedValueOnce(null)

    await state().fetchNearestWeather(lat, -122.22)

    expect(held()).toEqual(landed)
    expect(state().error).toBe('No nearby METAR stations')
  })

  it('drops a nearest-station answer when no station is found 150 NM on', async () => {
    const spy = vi.spyOn(metarService, 'fetchNearestMetar').mockResolvedValueOnce(makeMetar('KOAK', true))
    await state().fetchNearestWeather(37.72, -122.22)
    spy.mockResolvedValueOnce(null)

    await state().fetchNearestWeather(40.22, -122.22)

    expectDropped()
    expect(state().error).toBe('No nearby METAR stations')
  })

  it('keeps interpolated weather when a nearest request at the same place finds nothing', async () => {
    vi.spyOn(metarService, 'fetchNearestMetars').mockResolvedValue([STORM_STATION])
    vi.spyOn(metarService, 'fetchNearestMetar').mockResolvedValue(null)
    state().setUseInterpolation(true)
    await state().fetchInterpolatedWeather(37.62, -122.37)
    const landed = held()

    await state().fetchNearestWeather(37.62, -122.37)

    expect(held()).toEqual(landed)
    expect(state().interpolatedWeather).not.toBeNull()
  })

  it('keeps a nearest-station answer when the next nearest request fails', async () => {
    const spy = vi.spyOn(metarService, 'fetchNearestMetar').mockResolvedValueOnce(makeMetar('KOAK', true))
    await state().fetchNearestWeather(37.72, -122.22)
    const landed = held()
    spy.mockRejectedValueOnce(new Error('network down'))

    await state().fetchNearestWeather(37.82, -122.22)

    expect(held()).toEqual(landed)
    expect(state().error).toBe('network down')
  })

  it("drops an airport's weather when a nearest request fails", async () => {
    await landStorm('KOAK')
    vi.spyOn(metarService, 'fetchNearestMetar').mockRejectedValue(new Error('network down'))

    await state().fetchNearestWeather(30, -140)

    expectDropped()
    expect(state().error).toBe('network down')
  })

  it.each([
    ['has no METAR', () => Promise.resolve(null)],
    ['fails', () => Promise.reject(new Error('network down'))],
  ])("keeps the debug override's effects when another airport %s", async (_case, answer) => {
    const spy = await landStorm('KOAK')
    state().setDebugOverriding(true)
    const landed = held()
    spy.mockImplementation(answer)

    await state().fetchWeather('KSFO')

    expect(held()).toEqual({ ...landed, currentMetar: null, fogDensity: 0 })
    expect(state().precipitation).toBe(landed.precipitation)
  })

  it("keeps an airport's weather through a failed refresh after interpolation", async () => {
    vi.spyOn(metarService, 'fetchNearestMetars').mockResolvedValue([CLEAR_STATION])
    state().setUseInterpolation(true)
    await state().fetchInterpolatedWeather(37.62, -122.37)
    const spy = await landStorm('KOAK')
    const landed = held()
    spy.mockRejectedValue(new Error('network down'))

    await state().fetchWeather('KOAK')

    expect(held()).toEqual(landed)
    expect(state().error).toBe('network down')
  })

  it("drops an airport's weather when the first nearest request of the auto refresh fails", async () => {
    await landStorm('KOAK')
    vi.spyOn(metarService, 'fetchNearestMetar').mockRejectedValue(new Error('network down'))
    state().startNearestAutoRefresh()

    await state().fetchNearestWeather(30, -140)
    state().stopAutoRefresh()

    expectDropped()
  })

  it("keeps the newer airport's weather when an older request fails after it answered", async () => {
    const koak = deferred<MetarData | null>()
    vi.spyOn(metarService, 'fetchMetar')
      .mockReturnValueOnce(koak.promise)
      .mockResolvedValueOnce(makeMetar('KSFO', true))
    const koakFetch = state().fetchWeather('KOAK')
    await state().fetchWeather('KSFO')
    const landed = held()

    koak.reject(new Error('KOAK failed'))
    await koakFetch

    expect(held()).toEqual(landed)
    expect(state().error).toBeNull()
  })
})

describe('weatherStore METAR box', () => {
  const KJFK = { icaoId: 'KJFK', lat: 40.6398, lon: -73.7789, visib: 10, rawOb: 'KJFK 121200Z 27010KT 10SM SKC' }
  const KLGA = { icaoId: 'KLGA', lat: 40.7772, lon: -73.8726, visib: 2, rawOb: 'KLGA 121200Z 27010KT 2SM +TSRA' }
  const state = () => useWeatherStore.getState()

  /** Answers a box with the stations given and any request by id with nothing */
  function stubBox(stations: object[]) {
    const fetched = vi.fn(async (url: string) => new Response(url.includes('bbox') ? JSON.stringify(stations) : ''))
    vi.stubGlobal('window', {})
    vi.stubGlobal('fetch', fetched)
    return fetched
  }

  beforeEach(() => {
    state().clearWeather()
    state().setDebugOverriding(false)
  })

  afterEach(() => {
    state().clearWeather()
    metarService.clearCache()
    vi.useRealTimers()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it("hands the airport's position to the METAR request", async () => {
    vi.useFakeTimers()
    const position = { lat: KJFK.lat, lon: KJFK.lon }
    const spy = vi.spyOn(metarService, 'fetchMetar').mockResolvedValue(makeMetar('KJFK', false))

    await state().fetchWeather('KJFK', position)
    state().startAutoRefresh('KJFK', position)
    vi.advanceTimersByTime(WEATHER_REFRESH_INTERVAL)

    expect(spy.mock.calls).toEqual([
      ['KJFK', position],
      ['KJFK', position],
    ])
  })

  it("never shows a neighbour's report at an airport without its own", async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    stubBox([KLGA])

    await state().fetchWeather('KJFK', KJFK)

    expect(state().currentMetar).toBeNull()
    expect(state().precipitation.hasThunderstorm).toBe(false)
    expect(state().nearbyMetars).toEqual([])
    expect(state().error).toBe('No METAR data available')
  })

  it('writes nothing from a held box once the weather is cleared', async () => {
    const fetched = stubBox([KJFK, KLGA])
    await state().fetchWeather('KJFK', KJFK)

    const fromHeldBox = state().fetchWeather('KLGA', KLGA)
    expect(state().isLoading).toBe(true)
    state().clearWeather()
    await fromHeldBox

    expect(fetched).toHaveBeenCalledTimes(1)
    expect(state().currentMetar).toBeNull()
  })

  it("keeps the second airport's weather when both were answered by one box", async () => {
    const fetched = stubBox([KJFK, KLGA])

    await Promise.all([state().fetchWeather('KLGA', KLGA), state().fetchWeather('KJFK', KJFK)])

    expect(fetched).toHaveBeenCalledTimes(1)
    expect(state().currentMetar?.icaoId).toBe('KJFK')
    expect(state().precipitation.hasThunderstorm).toBe(false)
  })
})

describe('weatherStore after a rate limit', () => {
  const EGLL = { icaoId: 'EGLL', lat: 51.4775, lon: -0.4614, visib: 10, rawOb: 'EGLL 121200Z 27010KT 9999' }
  const KLGA = { icaoId: 'KLGA', lat: 40.7772, lon: -73.8726, visib: 2, rawOb: 'KLGA 121200Z 27010KT 2SM' }
  const START = 1_800_000_000_000
  const state = () => useWeatherStore.getState()
  /** Each weather request as its second and the latitude of its box, each history as its second and station */
  let asked: string[] = []
  let refusals = 0

  function answer(proxyUrl: string) {
    const query = new URL(decodeURIComponent(proxyUrl.replace('/api/proxy?url=', ''))).searchParams
    const [south, , north] = (query.get('bbox') ?? '').split(',').map(Number)
    const what = query.has('hours') ? `history ${query.get('ids')}` : `box ${((south + north) / 2).toFixed(2)}`
    asked.push(`${(Date.now() - START) / 1000} ${what}`)
    if (refusals > 0) {
      refusals--
      return { ok: false, status: 429 }
    }
    const found = query.has('hours') ? [] : [EGLL, KLGA].filter(({ lat }) => lat > south && lat < north)
    return { ok: true, status: 200, text: async () => JSON.stringify(found) }
  }

  const until = (second: number) => vi.advanceTimersByTimeAsync(START + second * 1000 - Date.now())

  /** Has the history of KJFK refused at 0 s, and opens EGLL at 10 s */
  async function openDuringHold() {
    refusals = 1
    await expect(metarService.fetchHistory('KJFK')).rejects.toThrow()
    await until(10)
    void state().fetchWeather('EGLL', EGLL)
    state().startAutoRefresh('EGLL', EGLL)
    await until(20)
    asked = []
  }

  beforeEach(() => {
    vi.mocked(metarService.fetchHistory).mockRestore()
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    vi.useFakeTimers({ now: START })
    vi.stubGlobal('window', {})
    vi.stubGlobal('fetch', async (url: string) => answer(url))
    asked = []
    refusals = 0
    state().clearWeather()
  })

  afterEach(() => {
    state().clearWeather()
    metarService.clearCache()
    vi.useRealTimers()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('asks for the airport and its history once the hold is over', async () => {
    await openDuringHold()
    expect(state().currentMetar).toBeNull()
    await until(59.999)
    expect(asked).toEqual([])

    await until(100)

    expect(asked).toEqual(['60 history EGLL', '60 box 51.48'])
    expect(state().currentMetar?.icaoId).toBe('EGLL')
  })

  it('asks only for the airport picked last', async () => {
    await openDuringHold()
    void state().fetchWeather('KLGA', KLGA)

    await until(100)

    expect(asked).toEqual(['60 history KLGA', '60 box 40.78'])
    expect(state().currentMetar?.icaoId).toBe('KLGA')
  })

  it.each(['clearWeather', 'stopAutoRefresh'] as const)('asks nothing after %s', async (end) => {
    await openDuringHold()
    state()[end]()

    await until(200)

    expect(asked).toEqual([])
  })

  it('asks again after each further refusal', async () => {
    await openDuringHold()
    refusals = 2

    await until(150)

    expect(asked).toEqual(['60 history EGLL', '60 box 51.48', '120 history EGLL', '120 box 51.48'])
    expect(state().currentMetar?.icaoId).toBe('EGLL')
  })

  it.each([
    ['without a request of its own', () => {}],
    ['with one held off', () => void state().fetchNearestWeather(40.5, -73.9)],
  ])('asks for the nearest station where the camera is, switched to it %s', async (_case, ask) => {
    await openDuringHold()
    state().updateCameraPosition(40.5, -73.9)
    state().stopAutoRefresh()
    state().startNearestAutoRefresh()
    ask()
    await until(40)
    state().updateCameraPosition(40.54, -73.9)

    await until(100)

    expect(asked).toEqual(['60 box 40.54'])
    expect(state().currentMetar?.icaoId).toBe('KLGA')
  })

  it('asks for interpolated weather where the camera is, whatever its throttle', async () => {
    await openDuringHold()
    state().setUseInterpolation(true)
    state().updateCameraPosition(40.5, -73.9)
    await until(40)
    state().updateCameraPosition(40.54, -73.9)

    await until(100)

    expect(asked).toEqual(['60 box 40.54'])
    expect(state().nearbyMetars.map(({ icao }) => icao)).toEqual(['KLGA'])
  })

  it('asks for interpolated weather when its refresh starts again after a held-off request', async () => {
    await openDuringHold()
    state().setUseInterpolation(true)
    state().updateCameraPosition(40.5, -73.9)
    await until(30)
    state().stopAutoRefresh()
    state().startInterpolatedAutoRefresh()

    await until(100)

    expect(asked).toEqual(['60 box 40.50'])
  })

  it('does not ask again for an airport whose refresh stopped before the refusal came', async () => {
    refusals = 2
    void state().fetchWeather('EGLL', EGLL)
    state().stopAutoRefresh()

    await until(200)

    expect(asked).toEqual(['0 history EGLL', '0 box 51.48'])
  })

  it('asks for the nearest station when the refusal of the airport left comes after the switch', async () => {
    state().updateCameraPosition(40.5, -73.9)
    refusals = 2
    void state().fetchWeather('EGLL', EGLL)
    state().stopAutoRefresh()
    state().startNearestAutoRefresh()

    await until(100)

    expect(asked.slice(2)).toEqual(['60 box 40.50'])
  })
})
