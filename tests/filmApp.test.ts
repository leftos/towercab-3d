import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { attachedRun, createInterrupt, runLost, withPutBack } from '../scripts/dev/film/filmApp'
import type { AppLink } from '../scripts/dev/film/filmApp'
import { filmDriver } from '../scripts/dev/film/filmPage'
import { buildStillsMetar, SETTINGS_SETTERS } from '../scripts/dev/stills/plan'
import { createFakeApp, type FakeApp, finish } from './filmFakeApp'

const modules = vi.hoisted((): Record<string, any> => ({}))
vi.mock('/stores/airportStore.ts', () => ({
  useAirportStore: { getState: () => modules.airports.getState(), setState: (patch: unknown) => modules.airports.setState(patch) },
}))
vi.mock('/stores/weatherStageStore.ts', () => ({ useWeatherStageStore: { getState: () => modules.stage.getState() } }))
vi.mock('/stores/globalSettingsStore.ts', () => ({ useGlobalSettingsStore: { getState: () => modules.global.getState() } }))
vi.mock('/constants/index.ts', () => ({ GLOBE_VIEW_HEIGHT: 20_000_000 }))
vi.mock('/utils/towerHeight.ts', () => ({ getTowerPosition: () => ({ longitude: -122.4 }) }))
vi.mock('/utils/metarDerived.ts', () => ({ visibilityToFogDensity: (miles: number) => 1 / miles, cloudCoverage: () => 0.5 }))
vi.mock('/utils/groundWetness.ts', () => ({ steadyWetness: (rate: number) => rate, groundRainRate: () => 0 }))

const INSTALL = 'the page script'
const weather = { precipitation: null, clouds: [], wind: { direction: 280, speed: 10, gustSpeed: null }, visibilitySM: 10 }
const metar = JSON.stringify(buildStillsMetar(weather))
const pose = { lat: 37.6, lon: -122.4, heightM: 20, heading: 90, pitch: -4 }
const VIEW = JSON.stringify({ name: 'push', airport: 'KSFO', hour: 14, weather, camera: pose })
const TAKE = JSON.stringify({ seconds: 2, path: { from: pose, to: pose, ease: 'linear' } })

let app: FakeApp
let said: string[]
let sent: string[]
/** The page as the link sees it: `gone` answers nothing more, `cut` until it is connected again. */
let state: 'open' | 'cut' | 'gone'
let link: AppLink

/** Runs a text in the fake page as the debugger does: what goes in and out is JSON. */
async function evaluate(expression: string): Promise<unknown> {
  if (state !== 'open') throw new Error('the browser went away')
  sent.push(expression)
  if (expression === INSTALL) return filmDriver(SETTINGS_SETTERS, 'run-1')
  const value = await (0, eval)(expression)
  return value === undefined ? undefined : JSON.parse(JSON.stringify(value))
}

const run = () => attachedRun(link, { id: 'run-1', install: INSTALL, say: (line) => said.push(line) })

async function goToTake(): Promise<void> {
  await finish(evaluate(`__stills.setState(${VIEW}, ${metar})`))
  await finish(evaluate(`__film.arrive(${VIEW}, ${metar})`))
  await finish(evaluate(`__film.hold(${TAKE}, 0, ${VIEW}, ${metar})`))
}

async function later(): Promise<void> {
  await vi.advanceTimersByTimeAsync(20000)
}

beforeEach(async () => {
  vi.useFakeTimers({ now: Date.UTC(2026, 0, 15, 12) })
  for (const key of Object.keys(modules)) delete modules[key]
  app = createFakeApp(modules)
  said = []
  sent = []
  state = 'open'
  link = {
    evaluate,
    isClosed: () => state !== 'open',
    reconnect: async () => {
      if (state === 'gone') throw new Error('the app could not be reached')
      state = 'open'
    },
    waitForApp: async () => {
      if (!('__tc3d' in globalThis)) throw new Error('the app did not come up')
    },
  }
  app.airports().selectAirport('KSJC')
  await vi.advanceTimersByTimeAsync(3000)
  app.app.viewer.camera.frustum.fov = (50 * Math.PI) / 180
})

afterEach(() => {
  Reflect.deleteProperty(globalThis, '__film')
  Reflect.deleteProperty(globalThis, '__stills')
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('film run in an attached app', () => {
  it('gives the app back and leaves nothing of its own', async () => {
    const before = app.snapshot()
    const attached = run()
    await finish(attached.begin())
    expect(await runLost(link, 'run-1')).toBeNull()
    await goToTake()
    expect(await finish(attached.putBack())).toEqual([])
    await later()
    expect(app.snapshot()).toEqual(before)
    expect(said).toEqual([])
  })

  it('gives the app back after the page was loaded anew in a take', async () => {
    const before = app.snapshot()
    const attached = run()
    await finish(attached.begin())
    await goToTake()
    app.reload()
    expect(app.snapshot()).not.toEqual(before)
    expect(await runLost(link, 'run-1')).toBe('the page was loaded anew')
    expect(await finish(attached.putBack())).toEqual([])
    await later()
    expect(app.snapshot()).toEqual(before)
    expect(sent.join()).not.toMatch(/ion-secret|licence-secret/)
  })

  it('gives the app back when the page is loaded anew in the middle of the put-back', async () => {
    const before = app.snapshot()
    const attached = run()
    await finish(attached.begin())
    await goToTake()
    let isFirst = true
    link.evaluate = async (expression) => {
      if (isFirst && expression.includes('.putBack(')) {
        isFirst = false
        app.reload()
        throw new Error('the page was loaded')
      }
      return evaluate(expression)
    }
    expect(await finish(attached.putBack())).toEqual([])
    await later()
    expect(app.snapshot()).toEqual(before)
  })

  it('gives the app back over a new connection when the link broke off', async () => {
    const before = app.snapshot()
    const attached = run()
    await finish(attached.begin())
    await goToTake()
    state = 'cut'
    expect(await runLost(link, 'run-1')).toBe('the connection to the app broke off')
    expect(await finish(attached.putBack())).toEqual([])
    await later()
    expect(app.snapshot()).toEqual(before)
  })

  it('says what is not given back when the page is gone, and still reports the error of the take', async () => {
    const attached = run()
    await finish(attached.begin())
    state = 'gone'
    const work = async (): Promise<never> => {
      throw new Error('take broke')
    }
    await expect(finish(withPutBack(work, attached.putBack, (line) => said.push(line)))).rejects.toThrow('take broke')
    expect(said.at(-1)).toContain('could not put back the app')
  })

  it('removes a script whose installation was sent and never answered', async () => {
    const before = app.snapshot()
    link.evaluate = (expression) => {
      const answer = evaluate(expression)
      return expression === INSTALL ? new Promise(() => {}) : answer
    }
    const attached = run()
    void attached.begin()
    await vi.advanceTimersByTimeAsync(10)
    expect('__film' in globalThis).toBe(true)
    expect(await finish(attached.putBack())).toEqual([])
    expect(app.snapshot()).toEqual(before)
  })

  it('leaves alone an app whose installation never came through', async () => {
    const before = app.snapshot()
    link.evaluate = async (expression) => (expression === INSTALL ? new Promise(() => {}) : evaluate(expression))
    const attached = run()
    void attached.begin()
    expect(await finish(attached.putBack())).toEqual([])
    expect(app.snapshot()).toEqual(before)
    expect(await finish(run().putBack())).toEqual([])
  })

  it('gives the app back when it is stopped while its state is being kept', async () => {
    const before = app.snapshot()
    const attached = run()
    const beginning = attached.begin().catch(() => {})
    expect(await finish(attached.putBack())).toEqual([])
    await finish(beginning)
    await later()
    expect(app.snapshot()).toEqual(before)
  })

  it('never touches the script of another run', async () => {
    filmDriver(SETTINGS_SETTERS, 'run-2')
    const attached = run()
    await expect(finish(attached.begin())).rejects.toThrow('did not put the app back')
    expect(await finish(attached.putBack())).toEqual([])
    expect((globalThis as any).__film.runId).toBe('run-2')
  })

  it.each([['in a take', true], ['between takes', false]])('gives the app back when it is stopped %s', async (_, isRunning) => {
    const before = app.snapshot()
    const attached = run()
    const interrupt = createInterrupt()
    await finish(attached.begin())
    await goToTake()
    let report: any = null
    const work = async (): Promise<void> => {
      if (isRunning) report = await evaluate(`__film.run(${VIEW}, ${metar})`)
      await new Promise(() => {})
    }
    const over = withPutBack(() => interrupt.race(work()), attached.putBack, (line) => said.push(line))
    over.catch(() => {})
    await vi.advanceTimersByTimeAsync(3500)
    interrupt.trip()
    await expect(finish(over)).rejects.toThrow('interrupted')
    await later()
    expect(app.snapshot()).toEqual(before)
    expect(said).toEqual([])
    if (isRunning) expect(report.error).toContain('stopped')
  })

  it('names a cue that never ends before it puts the app back', async () => {
    const attached = run()
    await finish(attached.begin())
    await goToTake()
    await evaluate('__film.addCue(0.1, () => new Promise(() => {}))')
    void evaluate(`__film.run(${VIEW}, ${metar})`)
    await vi.advanceTimersByTimeAsync(3500)
    expect(await finish(attached.putBack())).toEqual([])
    expect(said).toHaveLength(1)
    expect(said[0]).toContain('cue 1 (at 0.1 s)')
  })
})
