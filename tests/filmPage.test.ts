import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { filmDriver } from '../scripts/dev/film/filmPage'
import { pageApplyWeather } from '../scripts/dev/stills/compare'
import { buildStillsMetar, SETTINGS_SETTERS } from '../scripts/dev/stills/plan'
import type { WeatherPlan } from '../scripts/dev/stills/plan'
import { createFakeApp, type FakeApp, finish, viewOf } from './filmFakeApp'

const modules: Record<string, any> = {}
vi.mock('/constants/index.ts', () => ({ PRECIP_VIS_THRESHOLD_LOW: undefined }))
vi.mock('/utils/metarDerived.ts', () => ({ visibilityToFogDensity: (miles: number) => 1 / miles, cloudCoverage: () => 0.5 }))
vi.mock('/utils/groundWetness.ts', () => ({ steadyWetness: (rate: number) => rate, groundRainRate: () => 0 }))

const weather: WeatherPlan = {
  precipitation: null,
  clouds: [],
  wind: { direction: 280, speed: 10, gustSpeed: null },
  visibilitySM: 10,
}
const expected = buildStillsMetar(weather)
const pose = { lat: 37.6, lon: -122.4, heightM: 20, heading: 90, pitch: -4 }
const camera = pose
const view = { name: 'push', airport: 'KSFO', hour: 14, weather, camera }
const take = { ...view, seconds: 2, path: { from: { ...pose, fov: 30 }, to: { ...pose, fov: 30 }, ease: 'linear' } }

let app: FakeApp
const film = (): any => (globalThis as any).__film
const stills = (): any => (globalThis as any).__stills
const wait = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))

/** The app of a person at an airport, its report loaded and its refresh running. */
async function atAirport(icao: string | null): Promise<void> {
  if (icao) app.airports().selectAirport(icao)
  await vi.advanceTimersByTimeAsync(6000)
  app.app.viewer.camera.frustum.fov = (50 * Math.PI) / 180
}

async function start(): Promise<void> {
  filmDriver(SETTINGS_SETTERS, 'run-1')
  await finish(film().keep())
}

/** Brings the page to the start of the take, as the script does. */
async function arrive(): Promise<void> {
  await finish(film().leave())
  await finish(stills().setState(view, expected))
  await finish(film().arrive(view, expected))
  await finish(film().hold(take, 0, view, expected))
}

const run = (): Promise<any> => finish(film().run(view, expected))

async function putBack(): Promise<string[]> {
  const problems = await finish<string[]>(film().putBack())
  Reflect.deleteProperty(globalThis, '__film')
  Reflect.deleteProperty(globalThis, '__stills')
  await vi.advanceTimersByTimeAsync(20000)
  return problems
}

beforeEach(() => {
  vi.useFakeTimers({ now: Date.UTC(2026, 0, 15, 12) })
  for (const key of Object.keys(modules)) delete modules[key]
  app = createFakeApp(modules)
})

afterEach(() => {
  Reflect.deleteProperty(globalThis, '__film')
  Reflect.deleteProperty(globalThis, '__stills')
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('film put-back in the page', () => {
  it.each([['the filmed airport', 'KSFO'], ['another airport', 'KSJC'], ['no airport', null]])(
    'gives back an app that stood at %s',
    async (_, icao) => {
      await atAirport(icao)
      const before = app.snapshot()
      await start()
      await arrive()
      const report = await run()
      expect(report.error).toBeNull()
      expect(app.snapshot()).not.toEqual(before)
      expect(await putBack()).toEqual([])
      expect(app.snapshot()).toEqual(before)
    },
  )

  it('waits for the flight back to land, and says so when it never does', async () => {
    await atAirport('KSJC')
    await start()
    await arrive()
    app.faults.lands = false
    const problems = await putBack()
    expect(problems.map((line) => line.split(':')[0])).toEqual(['the camera', 'the airport'])
  })

  it('starts the refresh again that ran before, and none where none ran', async () => {
    await atAirport('KSFO')
    app.app.stores.weather.getState().stopAutoRefresh()
    await start()
    await arrive()
    await putBack()
    expect(app.app.stores.weather.getState().refreshIntervalId).toBeNull()
    app.app.stores.weather.getState().startNearestAutoRefresh()
    await start()
    await arrive()
    await putBack()
    expect(app.app.stores.weather.getState().refreshIntervalId).toBe('nearest')
  })

  it('puts the other parts back when one throws, and names it', async () => {
    await atAirport('KSJC')
    const before = app.snapshot()
    await start()
    await arrive()
    app.app.wetGround.hold = () => {
      throw new Error('no ground')
    }
    expect(await putBack()).toEqual(['the wet-ground hold: no ground'])
    expect(app.snapshot()).toEqual({ ...before, wetness: 0 })
  })
})

describe('film ground snow', () => {
  const ground = { waterMm: 20, depthMm: 200, isLoose: true, wetness: 0, standingMm: 0 }
  const own = { stationIcao: 'KDEN', ...ground }
  const held = (): unknown => app.app.stores.weather.getState().heldGroundState

  it('keeps the state found at its start held, and lets go of it in the end', async () => {
    await atAirport('KSJC')
    const found = app.app.groundSnow.state()
    expect(found.stationIcao).toBe('KSJC')
    await start()
    expect(held()).toEqual(found)
    await arrive()
    expect(app.app.stores.weather.getState().groundState).not.toEqual(found)
    expect(held()).toEqual(found)
    expect(await putBack()).toEqual([])
    expect(held()).toBeNull()
    expect(app.app.groundSnow.state()).toEqual(found)
  })

  it("holds a take's own ground for that take, and puts back what a person held", async () => {
    await atAirport('KSFO')
    app.app.groundSnow.hold(own)
    await start()
    await finish(stills().setState({ ...view, ground: { ...ground, depthMm: 5 } }, expected))
    expect(held()).toEqual({ ...own, stationIcao: 'KSFO', depthMm: 5 })
    await arrive()
    expect(held()).toEqual(own)
    app.app.groundSnow.hold(null)
    expect(await putBack()).toEqual([])
    expect(held()).toEqual(own)
  })

  it('films bare ground where none was found', async () => {
    await atAirport(null)
    await start()
    expect(held()).toBeNull()
    await arrive()
    expect(held()).toMatchObject({ stationIcao: 'KSFO', waterMm: 0, depthMm: 0, wetness: 0, standingMm: 0 })
  })
})

describe('film put-back at the airport', () => {
  const stops = ['before a flight', 'during a flight', 'after a flight']
  const airports = [['the filmed airport', 'KSFO'], ['another airport', 'KSJC'], ['no airport', null]] as const
  const rows = [false, true].flatMap((isOn) => airports.flatMap(([name, icao]) => stops.map((stop) => ({ isOn, name, icao, stop }))))

  it.each(rows)('gives back $name with the airport switch $isOn, stopped $stop', async ({ isOn, icao, stop }) => {
    await atAirport(icao)
    app.settings.getState().updateCameraSettings({ enableAutoAirportSwitch: isOn })
    const before = app.snapshot()
    await start()
    await finish(stills().setState(view, expected))
    if (stop !== stops[0]) await vi.advanceTimersByTimeAsync(2000)
    if (stop === stops[2]) await arrive()
    expect(await putBack()).toEqual([])
    expect(app.snapshot()).toEqual(before)
  })

  it('films with the airport switch off, far from the airport too', async () => {
    await atAirport('KSJC')
    app.settings.getState().updateCameraSettings({ enableAutoAirportSwitch: true })
    await start()
    const far = { ...pose, lat: 37.8, lon: -122.75 }
    await finish(stills().setState({ ...view, camera: far }, expected))
    expect(app.settings.getState().camera.enableAutoAirportSwitch).toBe(false)
    await finish(film().arrive(view, expected))
    await finish(film().hold({ ...take, path: { from: far, to: far, ease: 'linear' } }, 0, view, expected))
    await vi.advanceTimersByTimeAsync(5000)
    expect(app.airports().currentAirport.icao).toBe('KSFO')
  })

  it('names the airport the app stands at when it is another one in the end', async () => {
    await atAirport('KSJC')
    await start()
    await arrive()
    app.airports().selectAirport('KOAK')
    const { selectAirport } = app.airports()
    modules.airports.setState({ selectAirport: () => selectAirport('KOAK') })
    expect(await putBack()).toContain('the airport: KOAK instead of KSJC')
  })
})

describe('film storm', () => {
  const stormy: WeatherPlan = { ...weather, clouds: [{ type: 'BKN', altitudeFt: 4500, convective: 'CB' }], thunderstorm: true }
  const metar = buildStillsMetar(stormy)
  // A tenth of a degree of latitude is 6 NM.
  const away = { ...pose, lat: 37.5 }

  async function stormAt(from: typeof pose, to = from): Promise<void> {
    const planned = { ...view, weather: stormy, camera: from }
    const path = { from, to, ease: 'linear' }
    await finish(film().leave())
    await finish(stills().setState(planned, metar))
    await finish(film().arrive(planned, metar))
    await finish(film().hold({ ...take, path }, 0, planned, metar))
  }

  it.each([
    ['6 NM out at the airport already selected', 'KSFO', away],
    ['near the tower of the airport already selected', 'KSFO', pose],
    ['6 NM out at a newly selected airport', 'KSJC', away],
    ['near the tower of a newly selected airport', 'KSJC', pose],
  ])('runs %s', async (_, icao, from) => {
    await atAirport(icao)
    await vi.advanceTimersByTimeAsync(15000)
    await start()
    await stormAt(from)
    await vi.advanceTimersByTimeAsync(15000)
    expect(app.app.lightning.state().stormActive).toBe(true)
  })

  it('runs again after a rehearsal that ended far from its start', async () => {
    await atAirport('KSFO')
    await vi.advanceTimersByTimeAsync(15000)
    await start()
    await stormAt(pose, away)
    await finish(film().rehearse())
    const planned = { ...view, weather: stormy }
    await finish(film().hold({ ...take, path: { from: pose, to: away, ease: 'linear' } }, 0, planned, metar))
    await vi.advanceTimersByTimeAsync(15000)
    expect(app.app.lightning.state().stormActive).toBe(true)
  })

  it('says why no storm runs', async () => {
    await atAirport('KSFO')
    await start()
    await stormAt(pose)
    const planned = { ...view, weather: stormy }
    expect(await finish(film().stormProblem(planned))).toBeNull()
    app.settings.getState().updateWeatherSettings({ showLightning: false })
    const lightningOff = await finish(film().stormProblem(planned))
    expect(await finish(film().stormProblem(view))).toBeNull()
    app.settings.getState().updateWeatherSettings({ showLightning: true, showWeatherEffects: false })
    const effectsOff = await finish(film().stormProblem(planned))
    for (const problem of [lightningOff, effectsOff]) expect(problem.match(/" is off/g)).toHaveLength(1)
    expect(lightningOff).not.toBe(effectsOff)
    app.settings.getState().updateWeatherSettings({ showWeatherEffects: true })
    app.app.stores.weather.getState().setPrecipitation({ active: false, types: [], hasThunderstorm: false })
    await vi.advanceTimersByTimeAsync(10000)
    const heldBack = await finish(film().stormProblem(planned))
    expect(heldBack).toContain('holds the thunderstorm report back')
    expect(heldBack).not.toContain('is off')
  })

  it("gives a person's own storm back after filming 6 NM away at the same airport", async () => {
    await atAirport('KSFO')
    app.app.stores.viewport.getState().resetToAppDefault()
    app.app.stores.weather.getState().setDebugOverriding(true)
    app.app.stores.weather.getState().setPrecipitation({ active: false, types: [], hasThunderstorm: true })
    await vi.advanceTimersByTimeAsync(15000)
    expect(app.app.lightning.state().stormActive).toBe(true)
    await start()
    const planned = { ...view, camera: away }
    await finish(stills().setState(planned, expected))
    await finish(film().arrive(planned, expected))
    await finish(film().hold({ ...take, path: { from: away, to: away, ease: 'linear' } }, 0, planned, expected))
    expect(await putBack()).toEqual([])
    expect(app.app.lightning.state().stormActive).toBe(true)
  })
})

describe('film calls still running', () => {
  const writeLate = async (): Promise<void> => {
    await wait(5000)
    app.settings.getState().updateCesiumSettings({ buildings3D: 'off' })
  }

  it('waits for a cue that still runs when another one failed the take', async () => {
    await atAirport('KSFO')
    const before = app.snapshot()
    await start()
    await arrive()
    film().addCue(0.1, writeLate)
    film().addCue(0.2, () => {
      throw new Error('broke')
    })
    const report = await run()
    expect(report.error).toContain('cue 2 (at 0.2 s): broke')
    expect(await putBack()).toEqual([])
    expect(app.snapshot()).toEqual(before)
  })

  it('names a cue that never ends, in the take and to the put-back', async () => {
    await atAirport('KSFO')
    await start()
    await arrive()
    film().addCue(0.1, () => new Promise(() => {}))
    const report = await run()
    expect(report.error).toContain('cue 1 (at 0.1 s)')
    expect(await finish(film().leave())).toEqual(['cue 1 (at 0.1 s)'])
    expect(await finish(film().stop())).toEqual(['cue 1 (at 0.1 s)'])
  })

  it('waits for a prepare that still runs, and names one that never ends', async () => {
    await atAirport('KSFO')
    const before = app.snapshot()
    await start()
    await arrive()
    film().prepare(writeLate)
    expect(await putBack()).toEqual([])
    expect(app.snapshot()).toEqual(before)
    await start()
    film().prepare(() => new Promise(() => {}))
    expect(await finish(film().leave())).toEqual(['prepare'])
  })

  it('stops a take that runs, its cue and its slate before it puts back', async () => {
    await atAirport('KSFO')
    const before = app.snapshot()
    await start()
    await arrive()
    film().addCue(0.1, writeLate)
    const running = film().run(view, expected)
    await vi.advanceTimersByTimeAsync(3500)
    expect(await putBack()).toEqual([])
    expect((await running).error).toContain('stopped')
    expect(app.snapshot()).toEqual(before)
  })

  it('ends an old take in leave, and waits for its call', async () => {
    await atAirport('KSFO')
    await start()
    await arrive()
    let isOver = false
    const running = film().run(view, expected).then((report: any) => {
      isOver = true
      return report
    })
    await vi.advanceTimersByTimeAsync(3000)
    app.faults.draws = false
    await vi.advanceTimersByTimeAsync(5000)
    expect(await finish(film().leave())).toEqual([])
    expect(isOver).toBe(true)
    expect((await running).error).not.toBeNull()
    expect(app.elements.has('tc3d-film-slate')).toBe(false)
  })
})

describe('compare weather', () => {
  it('reports the thunderstorm of the plan as the stills do', async () => {
    const storm = { ...weather, thunderstorm: true }
    await pageApplyWeather(app.app.stores.weather, storm, buildStillsMetar(storm))
    expect(app.app.stores.weather.getState().precipitation.hasThunderstorm).toBe(true)
    await pageApplyWeather(app.app.stores.weather, weather, expected)
    expect(app.app.stores.weather.getState().precipitation.hasThunderstorm).toBe(false)
  })
})

describe('film take in the page', () => {
  it('films in 3D an airport whose saved view is top-down', async () => {
    const saved = { viewports: [viewOf({ viewMode: 'topdown' }), { ...viewOf(), id: 'inset' }], activeViewportId: 'inset' }
    app.app.stores.viewport.setState({ airportViewportConfigs: { KSFO: saved } })
    await atAirport('KSJC')
    const before = app.snapshot()
    await start()
    await arrive()
    const { viewports, activeViewportId } = app.app.stores.viewport.getState()
    expect([activeViewportId, viewports[0].cameraState.viewMode]).toEqual(['main', '3d'])
    expect(await finish(film().holdProblem())).toBeNull()
    app.app.stores.viewport.getState().setViewMode('topdown')
    expect(await finish(film().holdProblem())).toContain('topdown')
    await putBack()
    expect(app.snapshot()).toEqual(before)
  })

  it('gives the field of view back after a cue released the camera', async () => {
    await atAirport('KSFO')
    await start()
    await arrive()
    const { frustum } = app.app.viewer.camera
    expect(frustum.fov).toBeCloseTo(Math.PI / 6)
    film().addCue(1, () => {
      film().releaseCamera()
      frustum.fov = 0.2
    })
    await run()
    expect(frustum.fov).toBe(0.2)
    await finish(film().leave())
    expect(frustum.fov).not.toBe(0.2)
    expect(frustum.fov).not.toBeCloseTo(Math.PI / 6)
  })

  it('keeps a weather report that comes round out of the take', async () => {
    await atAirport('KSJC')
    await start()
    await arrive()
    const running = film().run(view, expected)
    await vi.advanceTimersByTimeAsync(3500)
    app.app.stores.weather.report()
    const report = await finish<any>(running)
    expect(report.error).toBeNull()
    expect(app.app.stores.weather.getState().currentMetar).toEqual(expected)
  })

  it('checks the weather after a cue, unless the cue changed it', async () => {
    await atAirport('KSFO')
    await start()
    const fog = (): void => app.app.stores.weather.setState({ fogDensity: 0.9 })
    await arrive()
    film().addCue(0.1, () => {})
    const running = film().run(view, expected)
    await vi.advanceTimersByTimeAsync(3500)
    fog()
    expect((await finish<any>(running)).error).toContain('weather')
    await arrive()
    film().addCue(0.1, fog)
    expect((await run()).error).toBeNull()
  })
})
