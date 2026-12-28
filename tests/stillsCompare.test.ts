import { EventEmitter } from 'node:events'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import {
  captionLines,
  joinLayout,
  mergeReports,
  missingScenery,
  outFolder,
  staleReports,
  parseCompareCli,
  picturesExitCode,
  runToExit,
  settingProblems,
  takeBuild,
  takeRuns,
  validateComparePlan,
  viewsFor,
  windProblems,
  type CompareReport,
  type ExitHost,
  type PictureReport,
} from '../scripts/dev/stills/compare'
import releasePlan from '../scripts/dev/stills/plans/release.json'

const weather = {
  precipitation: null,
  clouds: [],
  wind: { direction: 0, speed: 0, gustSpeed: null },
  visibilitySM: 10,
}
const camera = { lat: 37.6185, lon: -122.3745, heightM: 20, heading: 255, pitch: -4 }
const baseView = (over: Record<string, unknown> = {}) => ({
  name: 'day',
  airport: 'KSFO',
  hour: 14,
  caption: 'KSFO by day, 3D buildings on in every build',
  camera,
  weather,
  ...over,
})
const basePlan = (views: unknown[] = [baseView()], over: Record<string, unknown> = {}) => ({
  date: '2026-06-21T20:00:00Z',
  views,
  ...over,
})
const LABELS = ['v0.2.0-alpha', 'v0.3.0-alpha', 'main']

function cliErrors(argv: string[]): string {
  const result = parseCompareCli(argv)
  if ('errors' in result) return result.errors.join('\n')
  throw new Error('expected the arguments to be refused')
}

function planErrors(raw: unknown, labels: readonly string[] = LABELS): string {
  const result = validateComparePlan(raw, labels)
  if ('errors' in result) return result.errors.join('\n')
  throw new Error('expected the plan to be refused')
}

function validPlan(raw: unknown) {
  const result = validateComparePlan(raw, LABELS)
  if ('errors' in result) throw new Error(result.errors.join('\n'))
  return result.plan
}

describe('compare arguments', () => {
  it('reads the plan, the builds in order, the views and the folder', () => {
    const argv = ['plan.json', '--builds', 'v0.2.0-alpha=X:/old,main=.', '--only', 'day,night', '--out', 'shots']
    expect(parseCompareCli(argv)).toEqual({
      options: {
        mode: 'take',
        planPath: 'plan.json',
        builds: [
          { label: 'v0.2.0-alpha', tree: 'X:/old' },
          { label: 'main', tree: '.' },
        ],
        only: ['day', 'night'],
        out: 'shots',
      },
    })
  })

  it('takes one build of the list with --take', () => {
    const result = parseCompareCli(['plan.json', '--builds', 'old=X:/old,main=.', '--take', 'main'])
    expect(result).toMatchObject({ options: { mode: 'take', take: 'main' } })
    expect(cliErrors(['plan.json', '--builds', 'old=X:/old', '--take', 'main'])).toContain(
      '--take: unknown build "main" (--builds has: old)',
    )
  })

  it('refuses a build with no tree', () => {
    expect(cliErrors(['plan.json', '--builds', 'old=X:/old,main'])).toContain('--builds: "main" has no tree')
    expect(cliErrors(['plan.json', '--builds', 'main='])).toContain('--builds: "main" has no tree')
  })

  it('refuses a repeated label', () => {
    expect(cliErrors(['plan.json', '--builds', 'main=X:/a,main=X:/b'])).toContain('--builds: label "main" is given twice')
  })

  it('refuses a label that cannot stand in a file name', () => {
    expect(cliErrors(['plan.json', '--builds', '../up=X:/a'])).toContain('--builds: label "../up" must match')
  })

  it('refuses missing builds, a missing plan and an unknown option', () => {
    expect(cliErrors(['plan.json'])).toContain('--builds: required')
    expect(cliErrors(['--builds', 'main=.'])).toContain('usage:')
    expect(cliErrors(['plan.json', '--builds', 'main=.', '--bogus'])).toContain('unknown option: --bogus')
    expect(cliErrors(['plan.json', '--builds'])).toContain('--builds: missing value')
  })

  it('reads --join alone and refuses it beside the taking options', () => {
    expect(parseCompareCli(['--join', 'shots'])).toEqual({ options: { mode: 'join', dir: 'shots' } })
    expect(cliErrors(['plan.json', '--join', 'shots'])).toContain('--join: takes only a folder')
    expect(cliErrors(['--join', 'shots', '--builds', 'main=.'])).toContain('--join: takes only a folder')
  })
})

describe('compare plan', () => {
  it('accepts the fixed release plan, eight views with a caption each', () => {
    const plan = validPlan(releasePlan)
    expect(plan.views).toHaveLength(8)
    for (const view of plan.views) expect(view.caption).toMatch(/3D buildings (and night darkening )?on/)
  })

  it('has night darkening on in the night view of the release plan', () => {
    const night = validPlan(releasePlan).views.find((view) => view.name === 'terminal-night')
    expect(night?.settings?.cesium).toMatchObject({ enableLighting: true })
    expect(night?.settings?.graphics).toMatchObject({ enableNightDarkening: true, nightDarkeningIntensity: 0.7 })
    expect(night?.caption).toContain('3D buildings and night darkening on')
  })

  it('gives the 3D buildings of every release view under the older key too, for the older builds', () => {
    const groups = validPlan(releasePlan).views.map((view) => view.settings?.cesium as Record<string, unknown> | undefined)
    const giving = groups.filter((cesium) => cesium?.buildings3D !== undefined)
    expect(giving).not.toHaveLength(0)
    expect(giving.map((cesium) => cesium?.show3DBuildings)).toEqual(
      giving.map((cesium) => cesium?.buildings3D === 'all'),
    )
  })

  it('refuses an unknown field in the plan, a view and an inset', () => {
    expect(planErrors(basePlan([baseView()], { extra: 1 }))).toContain('extra: unknown field')
    expect(planErrors(basePlan([baseView({ extra: 1 })]))).toContain('views[0].extra: unknown field')
    const inset = { camera, layout: { x: 0.7, y: 0.02, width: 0.28, height: 0.3 }, zoom: 2 }
    expect(planErrors(basePlan([baseView({ inset })]))).toContain('views[0].inset.zoom: unknown field')
  })

  it("refuses the still script's own fields that this script does not set", () => {
    expect(planErrors(basePlan([baseView({ prepare: 'x()' })]))).toContain('views[0].prepare: unknown field')
  })

  it('refuses a missing or empty caption', () => {
    expect(planErrors(basePlan([baseView({ caption: undefined })]))).toContain('views[0].caption: required')
    expect(planErrors(basePlan([baseView({ caption: ' ' })]))).toContain('views[0].caption: must not be empty')
  })

  it('refuses a "since" that names no build', () => {
    expect(planErrors(basePlan([baseView({ since: 'v9' })]))).toContain(
      'views[0].since: names no build "v9" (builds: v0.2.0-alpha, v0.3.0-alpha, main)',
    )
  })

  it('needs a held camera, a weather block and a date', () => {
    expect(planErrors(basePlan([baseView({ camera: { heading: 0, pitch: 0, fov: 60 } })]))).toContain(
      'views[0].camera: must give lat, lon, heightM, heading and pitch',
    )
    expect(planErrors(basePlan([baseView({ weather: undefined })]))).toContain('views[0].weather: required')
    expect(planErrors(basePlan([baseView()], { date: 'June' }))).toContain('date: must be')
  })

  it("keeps the still script's own checks", () => {
    expect(planErrors(basePlan([baseView({ hour: 25 })]))).toContain('views[0].hour: must be at most 24')
  })
})

describe('compare view selection', () => {
  const plan = validPlan(basePlan([baseView(), baseView({ name: 'new', since: 'v0.3.0-alpha' })]))

  it('takes a view with "since" in that build and the later ones only', () => {
    const names = (label: string) => {
      const result = viewsFor(plan, LABELS, label, undefined)
      return 'views' in result ? result.views.map((view) => view.name) : result.errors
    }
    expect(names('v0.2.0-alpha')).toEqual(['day'])
    expect(names('v0.3.0-alpha')).toEqual(['day', 'new'])
    expect(names('main')).toEqual(['day', 'new'])
  })

  it('narrows to --only and refuses an unknown view', () => {
    expect(viewsFor(plan, LABELS, 'main', ['new'])).toMatchObject({ views: [{ name: 'new' }] })
    expect(viewsFor(plan, LABELS, 'v0.2.0-alpha', ['new'])).toEqual({ views: [] })
    expect(viewsFor(plan, LABELS, 'main', ['nope'])).toEqual({
      errors: ['--only: unknown view "nope" (plan has: day, new)'],
    })
  })
})

describe('compare picture layout', () => {
  it('puts two builds side by side with a bar above each and the caption below', () => {
    const layout = joinLayout(2, 1)
    expect(layout.width).toBe(1920)
    expect(layout.parts).toEqual([
      { bar: { left: 0, top: 0, width: 960, height: 36 }, picture: { left: 0, top: 36, width: 960, height: 540 } },
      { bar: { left: 960, top: 0, width: 960, height: 36 }, picture: { left: 960, top: 36, width: 960, height: 540 } },
    ])
    expect(layout.caption).toMatchObject({ left: 0, top: 576, width: 1920 })
    expect(layout.height).toBe(576 + layout.caption.height)
  })

  it('puts three builds side by side', () => {
    const layout = joinLayout(3, 1)
    expect(layout.width).toBe(2880)
    expect(layout.parts.map((part) => part.picture.left)).toEqual([0, 960, 1920])
    expect(layout.caption.width).toBe(2880)
  })

  it('makes room for a caption that needs a second line', () => {
    expect(joinLayout(1, 2).height).toBeGreaterThan(joinLayout(1, 1).height)
  })

  it('breaks a caption between words only when it is wider than the picture', () => {
    const caption = 'one two three four five six seven eight nine ten '.repeat(4).trim()
    expect(captionLines(caption, 2880)).toEqual([caption])
    const lines = captionLines(caption, 960)
    expect(lines.length).toBeGreaterThan(1)
    expect(lines.join(' ')).toBe(caption)
  })
})

describe('compare ways out', () => {
  const deps = (over: Record<string, unknown> = {}) => {
    const stopped = vi.fn()
    return {
      stopped,
      serve: vi.fn(async () => 'http://localhost:5190'),
      open: vi.fn(async () => 'session'),
      take: vi.fn(async () => ['picture']),
      stop: stopped,
      ...over,
    }
  }

  it('stops the server and the browser after a build is taken', async () => {
    const fakes = deps()
    await expect(takeBuild(fakes)).resolves.toEqual(['picture'])
    expect(fakes.open).toHaveBeenCalledWith('http://localhost:5190')
    expect(fakes.stopped).toHaveBeenCalledTimes(1)
  })

  it.each(['serve', 'open', 'take'])('stops them when "%s" fails', async (step) => {
    const fakes = deps({
      [step]: async () => {
        throw new Error(step + ' failed')
      },
    })
    await expect(takeBuild(fakes)).rejects.toThrow(step + ' failed')
    expect(fakes.stopped).toHaveBeenCalledTimes(1)
  })

  const host = () => {
    const signals = new EventEmitter()
    const exits: number[] = []
    const fake: ExitHost = {
      once: (event, listener) => signals.once(event, listener),
      exit: (code) => exits.push(code),
    }
    return { signals, exits, fake }
  }

  it("stops everything and passes on the run's exit code", async () => {
    const { exits, fake } = host()
    const stop = vi.fn()
    await runToExit(async () => 0, stop, fake)
    expect(stop).toHaveBeenCalled()
    expect(exits).toEqual([0])
  })

  it('stops everything and exits 1 when the run throws', async () => {
    const lines = vi.spyOn(console, 'error').mockImplementation(() => {})
    const { exits, fake } = host()
    const stop = vi.fn()
    await runToExit(
      async () => {
        throw new Error('no browser')
      },
      stop,
      fake,
    )
    expect(stop).toHaveBeenCalled()
    expect(exits).toEqual([1])
    expect(lines.mock.calls[0][0]).toContain('no browser')
    lines.mockRestore()
  })

  it.each([
    ['SIGINT', 130],
    ['SIGTERM', 143],
  ])('stops everything on %s', (signal, code) => {
    const { signals, exits, fake } = host()
    const stop = vi.fn()
    void runToExit(() => new Promise<number>(() => {}), stop, fake)
    signals.emit(signal)
    expect(stop).toHaveBeenCalledTimes(1)
    expect(exits).toEqual([code])
  })
})

describe('compare reports from several runs', () => {
  const report = (build: string, over: Partial<CompareReport> = {}): CompareReport => ({
    plan: 'release',
    date: '2026-06-21T20:00:00Z',
    builds: LABELS,
    views: [{ name: 'day', caption: 'By day' }],
    pictures: [{ view: 'day', build, file: `day--${build}.png`, settled: true, state: null, missing: [], problems: [], thrown: [] }],
    ...over,
  })

  it('joins them in the order of the builds, whatever order they are read in', () => {
    const merged = mergeReports([
      { folder: 'main', report: report('main') },
      { folder: 'old', report: report('v0.2.0-alpha') },
    ])
    expect(merged.pictures.map((picture) => picture.file)).toEqual(['old/day--v0.2.0-alpha.png', 'main/day--main.png'])
  })

  it('lets a later run replace the same picture', () => {
    const merged = mergeReports([
      { folder: '', report: report('main') },
      { folder: 'again', report: report('main') },
    ])
    expect(merged.pictures.map((picture) => picture.file)).toEqual(['again/day--main.png'])
  })

  it('refuses runs over different plans, dates or builds, and an empty folder', () => {
    const other = report('main', { builds: ['main'] })
    expect(() =>
      mergeReports([
        { folder: 'a', report: report('main') },
        { folder: 'b', report: other },
      ]),
    ).toThrow('b/report.json')
    expect(() => mergeReports([])).toThrow('no report.json')
  })
})

const picture = (over: Partial<PictureReport> = {}): PictureReport => ({
  view: 'day',
  build: 'main',
  file: 'day--main.png',
  settled: true,
  state: null,
  missing: [],
  problems: [],
  thrown: [],
  ...over,
})

describe('compare builds that fail and pictures with errors', () => {
  it('keeps an entry per view of a build that cannot start, and takes the builds after it', async () => {
    const problems = vi.spyOn(console, 'error').mockImplementation(() => {})
    const lines = vi.spyOn(console, 'log').mockImplementation(() => {})
    const stop = vi.fn()
    const runs = [
      { build: { label: 'old' }, views: [{ name: 'day' }, { name: 'night' }] },
      { build: { label: 'main' }, views: [{ name: 'day' }] },
    ]
    const pictures = await takeRuns(runs, (run) => ({
      serve: async () => {
        if (run.build.label === 'old') throw new Error('no dev server')
        return 'http://localhost:5190'
      },
      open: async () => 'session',
      take: async () => [picture()],
      stop,
    }))
    const failed = { build: 'old', file: null, settled: false, problems: ['no dev server'] }
    expect(pictures).toMatchObject([{ ...failed, view: 'day' }, { ...failed, view: 'night' }, picture()])
    expect(stop).toHaveBeenCalledTimes(2)
    expect(picturesExitCode(pictures)).toBe(1)
    problems.mockRestore()
    lines.mockRestore()
  })

  it('exits 1 for problems or uncaught errors, and 0 with neither', () => {
    expect(picturesExitCode([picture(), picture({ problems: ['not settled'] })])).toBe(1)
    expect(picturesExitCode([picture({ thrown: ['TypeError: x'] })])).toBe(1)
    expect(picturesExitCode([picture(), picture({ missing: ['wet ground'] })])).toBe(0)
  })
})

describe('compare what the page holds', () => {
  const wanted = { cesium: { terrainQuality: 3, buildingQuality: 'low' } }

  it('reports a setting that is not the planned one', () => {
    const held = { cesium: { terrainQuality: 2, buildingQuality: 'low' } }
    expect(settingProblems(wanted, held, [])).toEqual(['setting cesium.terrainQuality is 2, not 3'])
    expect(settingProblems(wanted, wanted, [])).toEqual([])
    expect(settingProblems(undefined, {}, [])).toEqual([])
  })

  it('says nothing of a setting the build does not have', () => {
    const held = { cesium: { buildingQuality: 'low' } }
    expect(settingProblems(wanted, held, ['setting cesium.terrainQuality'])).toEqual([])
    expect(settingProblems(wanted, {}, ['store settingsStore'])).toEqual([])
  })

  it('reports a wind that is not the planned one', () => {
    const wind = { direction: 280, speed: 12, gustSpeed: null }
    expect(windProblems(wind, { ...wind, isVariable: false }, [])).toEqual([])
    expect(windProblems(wind, { direction: 0, speed: 12, gustSpeed: 20 }, [])).toEqual([
      'the wind direction is 0, not 280',
      'the wind gustSpeed is 20, not null',
    ])
    expect(windProblems(wind, undefined, ['store weatherStore'])).toEqual([])
  })

  it('takes the scenery as there only for an official entry of the airport', () => {
    const entry = { modType: 'scenery', official: true, path: 'scenery/kden' }
    const missing = ['official scenery (the served app lists none for KDEN)']
    expect(missingScenery('KDEN', [entry])).toEqual([])
    expect(missingScenery('KDEN', [])).toEqual(missing)
    expect(missingScenery('KDEN', [{ ...entry, official: false }])).toEqual(missing)
    expect(missingScenery('KDEN', [{ ...entry, modType: 'tower' }])).toEqual(missing)
    expect(missingScenery('KDEN', [{ ...entry, path: 'scenery/KSFO' }])).toEqual(missing)
  })
})

describe('compare output folder', () => {
  it("is the label's own folder for --take without --out", () => {
    const shared = join('.tmp', 'routed', 'release-stills')
    expect(outFolder({})).toBe(shared)
    expect(outFolder({ take: 'main' })).toBe(join(shared, 'main'))
    expect(outFolder({ take: 'main', out: 'shots' })).toBe('shots')
  })

  it("lists, for a full run, the root report and each build's own", () => {
    const builds = [{ label: 'v0.2.0-alpha' }, { label: 'main' }]
    expect(staleReports({ builds }, 'shots')).toEqual([
      join('shots', 'report.json'),
      join('shots', 'v0.2.0-alpha', 'report.json'),
      join('shots', 'main', 'report.json'),
    ])
  })

  it('lists only its own report for a --take run', () => {
    const builds = [{ label: 'v0.2.0-alpha' }, { label: 'main' }]
    expect(staleReports({ builds, take: 'main' }, 'shots')).toEqual([join('shots', 'report.json')])
  })
})
