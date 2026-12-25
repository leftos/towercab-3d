import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { chooseBrowser, costRefusal, parseCli, scrub, selectViews, validatePlan } from '../scripts/dev/stills/shoot'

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
        settings: { cesium: { show3DBuildings: true }, weather: { showClouds: true } },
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

  it('uses TC3D_BROWSER when set', () => {
    const path = chooseBrowser({ TC3D_BROWSER: 'D:/custom/browser.exe' }, existsAlways, () => [])
    expect(path).toBe('D:/custom/browser.exe')
  })

  it('picks the newest Chromium under PLAYWRIGHT_BROWSERS_PATH', () => {
    const root = 'M:/playwright'
    const names = ['chromium-999', 'chromium-1234', 'chromium-headless-shell', 'ffmpeg-1011']
    const expected = join(root, 'chromium-1234', 'chrome-win64', 'chrome.exe')
    const exists = (path: string) => path === expected
    const path = chooseBrowser({ PLAYWRIGHT_BROWSERS_PATH: root }, exists, () => names)
    expect(path).toBe(expected)
  })

  it('falls back to installed Edge when no override is set', () => {
    const path = chooseBrowser({}, existsAlways, () => [])
    expect(path.toLowerCase()).toContain('msedge.exe')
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
