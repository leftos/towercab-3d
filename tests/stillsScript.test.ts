import { EventEmitter } from 'node:events'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { groundRainRate, steadyWetness } from '../src/renderer/utils/groundWetness'
import {
  chooseBrowser,
  parseDevToolsActivePort,
  probeDevToolsActivePort,
  scrub,
  startInOrder,
  whenSpawned,
} from '../scripts/dev/stills/browser'
import { pageBuildPrecip, pageHoldSnow, pageScript } from '../scripts/dev/stills/page'
import {
  buildStillsMetar,
  cameraOutcome,
  costRefusal,
  parseCli,
  parseReadyPort,
  runExitCode,
  selectViews,
  staleOutputFiles,
  validatePlan,
  wetnessToHold,
  withoutIonToken,
} from '../scripts/dev/stills/shoot'

const baseView = (over: Record<string, unknown> = {}) => ({ name: 'day', airport: 'KSFO', hour: 13, ...over })
const basePlan = (views: unknown[] = [baseView()], over: Record<string, unknown> = {}) => ({
  size: [1920, 1080],
  views,
  ...over,
})

function errorsOf(raw: unknown): string[] {
  const result = validatePlan(raw)
  if ('errors' in result) return result.errors
  throw new Error('expected validation errors, got a valid plan')
}

function expectRefusal(raw: unknown, path: string): void {
  const errors = errorsOf(raw)
  expect(errors.some((line) => line.startsWith(`${path}:`)), `expected a refusal at ${path}, got ${errors.join(' | ')}`).toBe(
    true,
  )
}

const validWeather = {
  precipitation: { type: 'rain', intensity: 'moderate' },
  clouds: [{ type: 'OVC', altitudeFt: 2500, convective: null }],
  wind: { direction: 270, speed: 10, gustSpeed: null },
  visibilitySM: 10,
}

describe('stills plan validation', () => {
  it('accepts a complete plan', () => {
    const raw = basePlan([
      baseView({
        camera: { heading: 120, pitch: -3, fov: 60 },
        weather: validWeather,
        testAircraft: { lat: 37.62, lon: -122.38, heightM: 10, heading: 280 },
        settings: { cesium: { buildings3D: 'all' }, weather: { showClouds: true } },
        prepare: 'window.__stillsReady = true',
        waitMs: 2000,
        hideUi: false,
      }),
      baseView({
        name: 'override',
        camera: { lat: 37.6188, lon: -122.3754, heightM: 30, heading: 90, pitch: -10 },
      }),
    ])
    const result = validatePlan(raw)
    expect('plan' in result).toBe(true)
  })

  it('refuses unknown fields, a missing airport and bad values with their paths', () => {
    expectRefusal(basePlan([baseView()], { extra: 1 }), 'extra')
    expectRefusal(basePlan([baseView({ extra: 1 })]), 'views[0].extra')
    expectRefusal(basePlan([{ name: 'day', hour: 13 }]), 'views[0].airport')
    expectRefusal(basePlan([baseView({ airport: 'ksfo' })]), 'views[0].airport')
    expectRefusal(basePlan([baseView({ airport: 'KSF' })]), 'views[0].airport')
    expectRefusal(basePlan([baseView({ name: 'Day One' })]), 'views[0].name')
    expectRefusal({ size: [0, 1080], views: [baseView()] }, 'size')
    expectRefusal({ size: [1920, 1080], views: [] }, 'views')
    expectRefusal(basePlan([baseView({ hour: 25 })]), 'views[0].hour')
    expectRefusal(basePlan([baseView({ hour: '13' })]), 'views[0].hour')
    expectRefusal(basePlan([baseView({ waitMs: -1 })]), 'views[0].waitMs')
    expectRefusal(basePlan([baseView({ hideUi: 'yes' })]), 'views[0].hideUi')
    expectRefusal(basePlan([baseView({ prepare: 42 })]), 'views[0].prepare')
  })

  it('refuses duplicate view names, bad cameras, weather, test aircraft and settings', () => {
    expectRefusal(basePlan([baseView(), baseView()]), 'views[1].name')
    expectRefusal(basePlan([baseView({ camera: { lat: 95, lon: 0, heightM: 10, heading: 0, pitch: 0 } })]), 'views[0].camera.lat')
    expectRefusal(basePlan([baseView({ camera: { heading: 0, pitch: -3, fov: 200 } })]), 'views[0].camera.fov')
    expectRefusal(basePlan([baseView({ camera: { lat: 37, lon: -122, heightM: 10, heading: 0 } })]), 'views[0].camera.pitch')
    expectRefusal(basePlan([baseView({ camera: { heading: 0, pitch: -3, fov: 60, zoom: 1 } })]), 'views[0].camera.zoom')
    expectRefusal(basePlan([baseView({ weather: { ...validWeather, clouds: undefined } })]), 'views[0].weather.clouds')
    expectRefusal(
      basePlan([baseView({ weather: { ...validWeather, precipitation: { type: 'sleet', intensity: 'light' } } })]),
      'views[0].weather.precipitation.type',
    )
    expectRefusal(
      basePlan([baseView({ weather: { ...validWeather, clouds: [{ type: 'OVC', altitudeFt: -5, convective: null }] } })]),
      'views[0].weather.clouds[0].altitudeFt',
    )
    expectRefusal(
      basePlan([baseView({ weather: { ...validWeather, clouds: [{ type: 'OVC', altitudeFt: 100, convective: 'XX' }] } })]),
      'views[0].weather.clouds[0].convective',
    )
    expectRefusal(
      basePlan([baseView({ weather: { ...validWeather, wind: { direction: 400, speed: 5, gustSpeed: null } } })]),
      'views[0].weather.wind.direction',
    )
    expectRefusal(basePlan([baseView({ weather: { ...validWeather, visibilitySM: 0 } })]), 'views[0].weather.visibilitySM')
    expectRefusal(basePlan([baseView({ testAircraft: { lat: 200, lon: 0, heightM: 0, heading: 0 } })]), 'views[0].testAircraft.lat')
    expectRefusal(basePlan([baseView({ settings: { sound: { volume: 1 } } })]), 'views[0].settings.sound')
    expectRefusal(basePlan([baseView({ settings: { ui: 'dark' } })]), 'views[0].settings.ui')
  })

  it('reports every error together', () => {
    const errors = errorsOf(
      basePlan([
        baseView({ airport: 'bad', hour: 99 }),
        baseView({ name: 'night', extra: true }),
      ]),
    )
    expect(errors.some((line) => line.startsWith('views[0].airport:'))).toBe(true)
    expect(errors.some((line) => line.startsWith('views[0].hour:'))).toBe(true)
    expect(errors.some((line) => line.startsWith('views[1].extra:'))).toBe(true)
  })
})

describe('stills plan wetness override', () => {
  it('accepts the optional wetness field from 0 to 1 and refuses values outside it', () => {
    expect('plan' in validatePlan(basePlan([baseView({ wetness: 0 })]))).toBe(true)
    expect('plan' in validatePlan(basePlan([baseView({ wetness: 1 })]))).toBe(true)
    expectRefusal(basePlan([baseView({ wetness: -0.1 })]), 'views[0].wetness')
    expectRefusal(basePlan([baseView({ wetness: 1.1 })]), 'views[0].wetness')
    expectRefusal(basePlan([baseView({ wetness: 'wet' })]), 'views[0].wetness')
  })
})

describe('stills ground wetness held', () => {
  const rain = {
    active: true,
    types: [{ type: 'rain', intensity: 'heavy', code: '+RA' }],
    hasThunderstorm: false,
    blowingSnow: null,
  }
  const snow = {
    active: true,
    types: [{ type: 'snow', intensity: 'heavy', code: '+SN' }],
    hasThunderstorm: false,
    blowingSnow: null,
  }
  const noRain = { active: false, types: [], hasThunderstorm: false }

  it("holds the steady wetness of the plan's rain", () => {
    const held = wetnessToHold({}, rain, groundRainRate, steadyWetness)
    expect(held).toBe(steadyWetness(groundRainRate(rain)))
    expect(held).toBeGreaterThan(0.99)
  })

  it('holds 0 without rain', () => {
    expect(wetnessToHold({}, noRain, groundRainRate, steadyWetness)).toBe(0)
  })

  it('holds 0 for snow', () => {
    expect(wetnessToHold({}, snow, groundRainRate, steadyWetness)).toBe(0)
  })

  it("holds the plan's wetness override instead of the precipitation's steady wetness", () => {
    expect(wetnessToHold({ wetness: 0.35 }, rain, groundRainRate, steadyWetness)).toBe(0.35)
    expect(wetnessToHold({ wetness: 0 }, rain, groundRainRate, steadyWetness)).toBe(0)
    expect(wetnessToHold({ wetness: 0.8 }, noRain, groundRainRate, steadyWetness)).toBe(0.8)
  })
})

describe('stills ground block', () => {
  const ground = { waterMm: 4.8, depthMm: 46, isLoose: true, wetness: 0.2, standingMm: 0.5 }
  const planned = (over: Record<string, unknown>) => basePlan([baseView({ ground: { ...ground, ...over } })])

  it('keeps the five values of a view', () => {
    const result = validatePlan(planned({}))
    if ('errors' in result) throw new Error(result.errors.join(' | '))
    expect(result.plan.views[0].ground).toEqual(ground)
  })

  it.each([
    ['waterMm', -1],
    ['depthMm', -1],
    ['depthMm', '46'],
    ['isLoose', 1],
    ['wetness', 1.1],
    ['wetness', -0.1],
    ['standingMm', -0.5],
    ['snow', 3],
  ])('refuses %s of %s with its path', (field, value) => {
    expectRefusal(planned({ [field]: value }), `views[0].ground.${field}`)
  })

  it.each(Object.keys(ground))('refuses a block without %s', (field) => {
    expectRefusal(planned({ [field]: undefined }), `views[0].ground.${field}`)
  })

  it('refuses a block that is no object', () => {
    expectRefusal(basePlan([baseView({ ground: null })]), 'views[0].ground')
  })

  const heldBy = (view: Record<string, unknown>, foundGround: unknown = null): unknown => {
    let held: unknown = null
    const groundSnow = {
      hold: (state: unknown) => {
        held = state
      },
    }
    pageHoldSnow({ app: { groundSnow }, state: { foundGround } }, view)
    return held
  }

  it("holds a view's block at its airport", () => {
    expect(heldBy(baseView({ ground }))).toEqual({ stationIcao: 'KSFO', ...ground })
  })

  it('holds bare, dry ground for a view without one', () => {
    const bare = { waterMm: 0, depthMm: 0, isLoose: false, wetness: 0, standingMm: 0 }
    expect(heldBy(baseView())).toEqual({ stationIcao: 'KSFO', ...bare })
  })

  it('says so when the app has no handle to hold it with', () => {
    expect(() => pageHoldSnow({ app: {}, state: {} }, baseView())).toThrow('groundSnow')
  })

  it('sends the page what holds it', () => {
    expect(pageScript()).toContain('function pageHoldSnow(')
  })
})

describe('stills CLI and view selection', () => {
  it('parses options and refuses an unknown --only view', () => {
    const cli = parseCli(['plans/example.json', '--only', 'day,night', '--out', 'shots', '--cost'])
    expect('options' in cli).toBe(true)
    if (!('options' in cli)) return
    expect(cli.options).toEqual({ planPath: 'plans/example.json', only: ['day', 'night'], out: 'shots', cost: true })
    const planResult = validatePlan(basePlan([baseView(), baseView({ name: 'night', hour: 22 })]))
    expect('plan' in planResult).toBe(true)
    if (!('plan' in planResult)) return
    const selected = selectViews(planResult.plan, ['day', 'nope'])
    expect('errors' in selected).toBe(true)
    if (!('errors' in selected)) return
    expect(selected.errors.join(' ')).toContain('nope')
    const good = selectViews(planResult.plan, ['night'])
    expect('views' in good).toBe(true)
    if ('views' in good) expect(good.views.map((view) => view.name)).toEqual(['night'])
  })

  it('refuses unknown CLI flags and missing values', () => {
    expect('errors' in parseCli([])).toBe(true)
    expect('errors' in parseCli(['plan.json', '--bogus'])).toBe(true)
    expect('errors' in parseCli(['plan.json', '--only'])).toBe(true)
    expect('errors' in parseCli(['plan.json', '--out'])).toBe(true)
    expect('errors' in parseCli(['plan.json', '--only', 'day,,night'])).toBe(true)
  })
})

describe('stills browser choice', () => {
  const existsAlways = () => true
  const shellIn = (root: string, build: number) =>
    join(root, `chromium_headless_shell-${build}`, 'chrome-headless-shell-win64', 'chrome-headless-shell.exe')

  it('uses TC3D_BROWSER when set', () => {
    const browsers = chooseBrowser({ TC3D_BROWSER: 'D:/custom/browser.exe' }, existsAlways, () => [])
    expect(browsers).toEqual(['D:/custom/browser.exe'])
  })

  it('uses only TC3D_BROWSER even when a shell, a Chromium and Edge are installed', () => {
    const env = { TC3D_BROWSER: 'D:/custom/browser.exe', PLAYWRIGHT_BROWSERS_PATH: 'M:/playwright' }
    const browsers = chooseBrowser(env, existsAlways, () => ['chromium_headless_shell-1260', 'chromium-1260'])
    expect(browsers).toEqual(['D:/custom/browser.exe'])
  })

  it('puts the headless shell before Chromium and Edge', () => {
    const root = 'M:/playwright'
    const names = ['chromium-1300', 'chromium_headless_shell-1260']
    const browsers = chooseBrowser({ PLAYWRIGHT_BROWSERS_PATH: root }, existsAlways, () => names)
    expect(browsers).toHaveLength(3)
    expect(browsers[0]).toBe(shellIn(root, 1260))
    expect(browsers[1]).toBe(join(root, 'chromium-1300', 'chrome-win64', 'chrome.exe'))
    expect(browsers[2].toLowerCase()).toContain('msedge.exe')
  })

  it('picks the newest of several shells by number, under LOCALAPPDATA when no browsers path is set', () => {
    const read: string[] = []
    const readdir = (path: string) => {
      read.push(path)
      return ['chromium_headless_shell-999', 'chromium_headless_shell-1260', 'chromium_headless_shell-1148']
    }
    const root = join('L:/local', 'ms-playwright')
    const browsers = chooseBrowser({ LOCALAPPDATA: 'L:/local' }, existsAlways, readdir)
    expect(browsers[0]).toBe(shellIn(root, 1260))
    expect(browsers.filter((path) => path.includes('chromium_headless_shell'))).toHaveLength(1)
    expect(read).toEqual([root])
  })

  it('skips a shell folder without its exe', () => {
    const root = 'M:/playwright'
    const names = ['chromium_headless_shell-1260', 'chromium_headless_shell-1255']
    const exists = (path: string) => !path.includes('1260')
    const browsers = chooseBrowser({ PLAYWRIGHT_BROWSERS_PATH: root }, exists, () => names)
    expect(browsers[0]).toBe(shellIn(root, 1255))
  })

  it('skips a missing browsers folder and raises any other read error', () => {
    const failing = (code: string) => () => {
      throw Object.assign(new Error(code), { code })
    }
    const env = { LOCALAPPDATA: 'L:/local' }
    const browsers = chooseBrowser(env, existsAlways, failing('ENOENT'))
    expect(browsers).toHaveLength(1)
    expect(browsers[0].toLowerCase()).toContain('msedge.exe')
    expect(() => chooseBrowser(env, existsAlways, failing('EACCES'))).toThrow('EACCES')
  })

  it('picks the newest Chromium under PLAYWRIGHT_BROWSERS_PATH', () => {
    const root = 'M:/playwright'
    const names = ['chromium-999', 'chromium-1234', 'chromium-headless-shell', 'ffmpeg-1011']
    const expected = join(root, 'chromium-1234', 'chrome-win64', 'chrome.exe')
    const exists = (path: string) => path === expected
    const browsers = chooseBrowser({ PLAYWRIGHT_BROWSERS_PATH: root }, exists, () => names)
    expect(browsers).toEqual([expected])
  })

  it('falls back to installed Edge when no override is set', () => {
    const browsers = chooseBrowser({}, existsAlways, () => [])
    expect(browsers).toHaveLength(1)
    expect(browsers[0].toLowerCase()).toContain('msedge.exe')
  })
})

describe('stills browser start', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('starts the next browser after a failed start and names the reason in one line', async () => {
    const lines = vi.spyOn(console, 'error').mockImplementation(() => {})
    const tried: string[] = []
    const result = await startInOrder(['shell.exe', 'edge.exe'], async (path) => {
      tried.push(path)
      if (path === 'shell.exe') throw new Error('the browser exited with code 3')
      return 'session'
    })
    expect(result).toEqual({ browser: 'edge.exe', launched: 'session' })
    expect(tried).toEqual(['shell.exe', 'edge.exe'])
    expect(lines).toHaveBeenCalledTimes(1)
    expect(lines.mock.calls[0][0]).toContain('shell.exe')
    expect(lines.mock.calls[0][0]).toContain('the browser exited with code 3')
  })

  it('leaves the rest alone when the first browser starts', async () => {
    const start = vi.fn(async () => 'session')
    const result = await startInOrder(['shell.exe', 'edge.exe'], start)
    expect(result.browser).toBe('shell.exe')
    expect(start).toHaveBeenCalledTimes(1)
  })

  it('fails the run when a browser named by TC3D_BROWSER does not start', async () => {
    const env = { TC3D_BROWSER: 'D:/custom/browser.exe', LOCALAPPDATA: 'L:/local' }
    const browsers = chooseBrowser(
      env,
      () => true,
      () => ['chromium_headless_shell-1260'],
    )
    const start = vi.fn(async (): Promise<string> => {
      throw new Error('the browser exited with code 3')
    })
    await expect(startInOrder(browsers, start)).rejects.toThrow('the browser exited with code 3')
    expect(start).toHaveBeenCalledTimes(1)
  })
})

describe('stills console scrubbing', () => {
  it('cuts an address query holding a token', () => {
    const line = 'GET https://api.cesium.com/v1/assets/96188/endpoint?access_token=abcdefghijklmnopqrstuvwxyz0123456789ABCDEFG&v=1 failed 401'
    const out = scrub(line)
    expect(out).toContain('https://api.cesium.com/v1/assets/96188/endpoint?…')
    expect(out).not.toContain('access_token=')
    expect(out).not.toContain('abcdefghijklmnopqrstuvwxyz0123456789')
    expect(out).toContain('failed 401')
  })

  it('replaces a long token-like run in plain text and keeps short text', () => {
    const token = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.signaturevalue12345'
    const out = scrub(`Authorization: Bearer ${token} rejected`)
    expect(out).toBe('Authorization: Bearer … rejected')
    expect(scrub('plain https://example.com/path short words stay')).toBe('plain https://example.com/path short words stay')
  })
})

describe('stills cost guard', () => {
  it('refuses --cost on a gate builder and on a routed token run', () => {
    const builder = costRefusal({ GATE_BOX_JOB: 'gate-remote-k-0123456789ab' })
    expect(builder).not.toBeNull()
    expect(builder).toContain('GATE_BOX_JOB')
    const token = costRefusal({ TC3D_ION_TOKEN: 'placeholder-value' })
    expect(token).not.toBeNull()
    expect(token).toContain('TC3D_ION_TOKEN')
    expect(costRefusal({})).toBeNull()
  })
})

describe('stills browser environment and ports', () => {
  it('spawns the browser with a copy of the environment that has no Cesium ion token', () => {
    const env = { TC3D_ION_TOKEN: 'placeholder-secret', PATH: 'C:/bin', TC3D_BROWSER: 'C:/browser.exe' }
    const browserEnv = withoutIonToken(env)
    expect(browserEnv).not.toHaveProperty('TC3D_ION_TOKEN')
    expect(browserEnv.PATH).toBe('C:/bin')
    expect(browserEnv.TC3D_BROWSER).toBe('C:/browser.exe')
    expect(env.TC3D_ION_TOKEN).toBe('placeholder-secret')
  })

  it("reads the dev server's port from its coloured ready line", () => {
    const coloured =
      '\u001b[32m➜\u001b[39m  \u001b[1mLocal\u001b[22m:   \u001b[36mhttp://localhost:\u001b[1m53123\u001b[22m/\u001b[39m'
    expect(parseReadyPort(coloured)).toBe(53123)
    expect(parseReadyPort('  ➜  Local:   http://localhost:5174/')).toBe(5174)
    expect(parseReadyPort('VITE v8.4.1  ready in 300 ms')).toBeNull()
  })

  it('reads the debugging port and browser path from DevToolsActivePort', () => {
    expect(parseDevToolsActivePort('54321\n/devtools/browser/0f6c9a1e-3c4d\n')).toEqual({
      port: 54321,
      path: '/devtools/browser/0f6c9a1e-3c4d',
    })
    expect(parseDevToolsActivePort('')).toBeNull()
    expect(parseDevToolsActivePort('notaport\n/devtools/browser/x\n')).toBeNull()
  })

  it('rejects the start with a clear line when a spawned child emits an error', async () => {
    const child = new EventEmitter()
    const started = whenSpawned(child, 'the browser')
    child.emit('error', new Error('spawn ENOENT'))
    await expect(started).rejects.toThrow('could not start the browser: spawn ENOENT')
  })
})

describe('stills neutral METAR', () => {
  it('builds a neutral METAR from an empty weather block', () => {
    const metar = buildStillsMetar({
      precipitation: null,
      clouds: [],
      wind: { direction: 0, speed: 0, gustSpeed: null },
      visibilitySM: 10,
    })
    expect(metar).toEqual({
      icaoId: 'STILLS',
      visib: 10,
      skyObscured: false,
      obscuration: null,
      clouds: [],
      fltCat: 'VFR',
      obsTime: 0,
      rawOb: '',
      precipitation: [],
      hasThunderstorm: false,
      blowingSnow: null,
      wind: { direction: 0, speed: 0, gustSpeed: null, isVariable: false },
    })
  })

  it('builds a full weather block METAR with neutral fields the plan does not name', () => {
    const metar = buildStillsMetar({
      precipitation: { type: 'rain', intensity: 'moderate' },
      clouds: [{ type: 'OVC', altitudeFt: 2500, convective: 'CB' }],
      wind: { direction: 270, speed: 10, gustSpeed: 15 },
      visibilitySM: 0.5,
    })
    expect(metar).toEqual({
      icaoId: 'STILLS',
      visib: 0.5,
      skyObscured: false,
      obscuration: null,
      clouds: [{ cover: 'OVC', base: 2500, convective: 'CB' }],
      fltCat: 'VFR',
      obsTime: 0,
      rawOb: '',
      precipitation: [{ type: 'rain', intensity: 'moderate', code: 'RA' }],
      hasThunderstorm: false,
      blowingSnow: null,
      wind: { direction: 270, speed: 10, gustSpeed: 15, isVariable: false },
    })
  })
})

describe('stills blowing snow', () => {
  it.each(['drifting', 'blowing'] as const)('reports %s snow in the METAR and beside what falls', (blowingSnow) => {
    const result = validatePlan(basePlan([baseView({ weather: { ...validWeather, precipitation: null, blowingSnow } })]))
    if ('errors' in result) throw new Error(result.errors.join(' | '))
    const weather = result.plan.views[0].weather
    if (!weather) throw new Error('the plan lost its weather')
    expect(buildStillsMetar(weather)).toMatchObject({ blowingSnow, precipitation: [] })
    expect(pageBuildPrecip(weather)).toEqual({ active: false, types: [], hasThunderstorm: false, blowingSnow })
  })

  it.each(['snow', true, null])('refuses %s', (blowingSnow) => {
    expectRefusal(basePlan([baseView({ weather: { ...validWeather, blowingSnow } })]), 'views[0].weather.blowingSnow')
  })
})

describe('stills thunderstorm', () => {
  const storm = { ...validWeather, clouds: [{ type: 'BKN', altitudeFt: 4500, convective: 'CB' }], thunderstorm: true }

  function weatherOf(weather: unknown) {
    const result = validatePlan(basePlan([baseView({ weather })]))
    if ('errors' in result) throw new Error(result.errors.join(' | '))
    const planned = result.plan.views[0].weather
    if (!planned) throw new Error('the plan lost its weather')
    return planned
  }

  it('reports the storm beside the rain in the METAR and the precipitation', () => {
    const weather = weatherOf(storm)
    const rain = [{ type: 'rain', intensity: 'moderate', code: 'RA' }]
    expect(buildStillsMetar(weather)).toMatchObject({ hasThunderstorm: true, precipitation: rain })
    expect(pageBuildPrecip(weather)).toEqual({ active: true, types: rain, hasThunderstorm: true, blowingSnow: null })
  })

  it('reports a storm without rain', () => {
    const weather = weatherOf({ ...storm, precipitation: null })
    expect(buildStillsMetar(weather)).toMatchObject({ hasThunderstorm: true, precipitation: [] })
    expect(pageBuildPrecip(weather)).toEqual({ active: false, types: [], hasThunderstorm: true, blowingSnow: null })
  })

  it('refuses a thunderstorm that is no boolean', () => {
    expectRefusal(basePlan([baseView({ weather: { ...validWeather, thunderstorm: 'yes' } })]), 'views[0].weather.thunderstorm')
    expectRefusal(basePlan([baseView({ weather: { ...validWeather, thunderstorm: null } })]), 'views[0].weather.thunderstorm')
  })

  it('leaves the METAR and the precipitation of a plan without the field as they are', () => {
    const weather = weatherOf(validWeather)
    expect(weather).toEqual(validWeather)
    expect(buildStillsMetar(weather)).toEqual({
      icaoId: 'STILLS',
      visib: 10,
      skyObscured: false,
      obscuration: null,
      clouds: [{ cover: 'OVC', base: 2500, convective: null }],
      fltCat: 'VFR',
      obsTime: 0,
      rawOb: '',
      precipitation: [{ type: 'rain', intensity: 'moderate', code: 'RA' }],
      hasThunderstorm: false,
      blowingSnow: null,
      wind: { direction: 270, speed: 10, gustSpeed: null, isVariable: false },
    })
    expect(pageBuildPrecip(weather)).toEqual({
      active: true,
      types: [{ type: 'rain', intensity: 'moderate', code: 'RA' }],
      hasThunderstorm: false,
      blowingSnow: null,
    })
  })
})

describe('stills output and outcome', () => {
  it('deletes only the selected views and report.json before a run', () => {
    expect(staleOutputFiles(['plain'])).toEqual(['plain.png', 'report.json'])
    expect(staleOutputFiles(['clear-day', 'aircraft-night'])).toEqual([
      'clear-day.png',
      'aircraft-night.png',
      'report.json',
    ])
  })

  it('exits 1 when one view is not settled', () => {
    expect(runExitCode([{ settled: true }, { settled: false }], false)).toBe(1)
    expect(runExitCode([{ settled: true }], false)).toBe(0)
    expect(runExitCode([{ settled: true }], true)).toBe(1)
  })
})

describe('stills DevToolsActivePort states', () => {
  it('treats an absent port file as not ready yet', () => {
    expect(probeDevToolsActivePort({ errorCode: 'ENOENT' })).toEqual({ ready: false, reason: 'ENOENT' })
  })

  it('treats a locked port file as not ready yet', () => {
    for (const code of ['EBUSY', 'EPERM', 'EACCES']) {
      expect(probeDevToolsActivePort({ errorCode: code })).toEqual({ ready: false, reason: code })
    }
  })

  it('treats a half-written port file as not ready yet', () => {
    expect(probeDevToolsActivePort({ text: '54321\n' })).toEqual({
      ready: false,
      reason: 'incomplete DevToolsActivePort',
    })
    expect(probeDevToolsActivePort({ text: '543' })).toEqual({
      ready: false,
      reason: 'incomplete DevToolsActivePort',
    })
  })

  it('reads a whole port file as ready', () => {
    expect(probeDevToolsActivePort({ text: '54321\n/devtools/browser/0f6c9a1e-3c4d\n' })).toEqual({
      ready: true,
      active: { port: 54321, path: '/devtools/browser/0f6c9a1e-3c4d' },
    })
  })
})

describe('stills camera correction', () => {
  it('takes the picture without settling again when the camera is right at once', () => {
    expect(cameraOutcome({ ok: true })).toEqual({ retries: 0, settles: 1, failure: null })
  })

  it('settles the view again when the camera was wrong once and is then right', () => {
    expect(cameraOutcome({ ok: false, problem: 'heading is 10 deg, plan says 96.1 deg' }, { ok: true })).toEqual({
      retries: 1,
      settles: 2,
      failure: null,
    })
  })

  it('fails the view when the camera is still wrong after being set again', () => {
    expect(
      cameraOutcome(
        { ok: false, problem: 'heading is 10 deg, plan says 96.1 deg' },
        { ok: false, problem: 'heading is 10 deg, plan says 96.1 deg' },
      ),
    ).toEqual({ retries: 1, settles: 2, failure: 'heading is 10 deg, plan says 96.1 deg' })
  })
})

describe('stills dev-server child environment', () => {
  it('strips the Cesium ion token through the shared child environment helper', async () => {
    const modulePath = '../scripts/dev/childEnv'
    const helper = (await import(modulePath)) as {
      withoutIonToken: (env: NodeJS.ProcessEnv) => NodeJS.ProcessEnv
    }
    const env = { TC3D_ION_TOKEN: 'placeholder-secret', PATH: 'C:/bin', TC3D_MODS_DIR: 'C:/mods' }
    const childEnv = helper.withoutIonToken(env)
    expect(childEnv).not.toHaveProperty('TC3D_ION_TOKEN')
    expect(childEnv.PATH).toBe('C:/bin')
    expect(childEnv.TC3D_MODS_DIR).toBe('C:/mods')
    expect(env.TC3D_ION_TOKEN).toBe('placeholder-secret')
  })
})
