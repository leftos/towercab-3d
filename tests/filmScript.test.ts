import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import examplePlan from '../scripts/dev/film/plans/example.json'
import { createInterrupt, sizeProblem, warnReplayLoss, withPutBack } from '../scripts/dev/film/filmApp'
import { filmAccept, filmKeep, filmPack, filmParts, filmRunParts, filmUnpack } from '../scripts/dev/film/filmPage'
import { filmLoadReplay, filmReplayProgress, filmSetReplay, readReplays } from '../scripts/dev/film/filmReplay'
import { filmHoldProblem, filmStartPlay, filmState, filmStep, filmTakeProblems } from '../scripts/dev/film/filmTake'
import type { PageCue, PageTake } from '../scripts/dev/film/filmTake'
import { pathAim, pathEase, pathGap, pathHourAt, pathInstant, pathPoseAt, pathPosition } from '../scripts/dev/film/filmPath'
import type { CameraPose, DrawnPose, FilmPath } from '../scripts/dev/film/filmPath'
import { parseFilmCli, selectTakes, validateFilmPlan } from '../scripts/dev/film/filmPlan'
import type { TakePlan } from '../scripts/dev/film/filmPlan'
import { getAircraftDataSource } from '../src/renderer/hooks/useAircraftDataSource'
import { useAircraftTimelineStore } from '../src/renderer/stores/aircraftTimelineStore'
import { useReplayStore } from '../src/renderer/stores/replayStore'

type Fields = Record<string, unknown>

const pose = (over: Fields = {}): Fields => ({ lat: 37.6, lon: -122.4, heightM: 20, heading: 90, pitch: -4, ...over })
const place = (over: Fields = {}): Fields => ({ lat: 37.6, lon: -122.4, heightM: 20, ...over })
const pathOf = (over: Fields = {}): Fields => ({ from: pose(), to: pose(), ease: 'linear', ...over })
const take = (over: Fields = {}): Fields => ({ name: 'push', airport: 'KSFO', hour: 14, seconds: 4, path: pathOf(), ...over })
const plan = (...takes: unknown[]): Fields => ({ size: [1920, 1080], takes })

function errorsOf(raw: unknown): string[] {
  const result = validateFilmPlan(raw)
  return 'errors' in result ? result.errors : []
}

function expectRefusal(raw: unknown, path: string): void {
  const errors = errorsOf(raw)
  expect(errors.some((line) => line.startsWith(`${path}:`)), `expected a refusal at ${path}, got ${errors.join(' | ')}`).toBe(true)
}

const PLANS_DIR = join(import.meta.dirname, '../scripts/dev/film/plans')

describe('film plan validation', () => {
  it.each(readdirSync(PLANS_DIR).filter((name) => name.endsWith('.json')))('accepts the tracked plan %s', (name) => {
    expect(errorsOf(JSON.parse(readFileSync(join(PLANS_DIR, name), 'utf8')))).toEqual([])
  })

  it('accepts the example plan and a take with every field', () => {
    expect(errorsOf(examplePlan)).toEqual([])
    const full = take({
      path: pathOf({ from: place({ fov: 60 }), to: place({ fov: 30 }), ease: 'smooth', aim: place({ heightM: 5 }) }),
      clock: { fromHour: 17, toHour: 27 },
      cues: [{ at: 0, run: 'a()' }, { at: 4, run: 'b()' }, { at: 4, run: 'c()' }],
      rehearse: true,
      replay: { file: '.tmp/routed/replays/ksfo.json', fromSeconds: 0 },
      hideUi: false,
      wetness: 0.5,
      waitMs: 100,
    })
    const result = validateFilmPlan(plan(full))
    expect(result).toEqual({ plan: { size: [1920, 1080], takes: [full] } })
  })

  it.each<[string, unknown, string]>([
    ['a plan field it does not know', { ...plan(take()), views: [] }, 'views'],
    ['a missing size', { takes: [take()] }, 'size'],
    ['no takes', plan(), 'takes'],
    ['a take that is no object', plan('push'), 'takes[0]'],
    ['a take field it does not know', plan(take({ frames: 3 })), 'takes[0].frames'],
    ['a camera beside the path', plan(take({ camera: pose() })), 'takes[0].camera'],
    ['two takes of one name', plan(take(), take()), 'takes[1].name'],
    ['a bad stills field', plan(take({ wetness: 2 })), 'takes[0].wetness'],
    ['a missing length', plan(take({ seconds: undefined })), 'takes[0].seconds'],
    ['a take that is too short', plan(take({ seconds: 0.4 })), 'takes[0].seconds'],
    ['a take that is too long', plan(take({ seconds: 121 })), 'takes[0].seconds'],
    ['a missing path', plan(take({ path: undefined })), 'takes[0].path'],
    ['a path field it does not know', plan(take({ path: pathOf({ via: 1 }) })), 'takes[0].path.via'],
    ['a missing end', plan(take({ path: pathOf({ to: undefined }) })), 'takes[0].path.to'],
    ['an unknown ease', plan(take({ path: pathOf({ ease: 'in' }) })), 'takes[0].path.ease'],
    ['a pose off the globe', plan(take({ path: pathOf({ from: pose({ lat: 91 }) }) })), 'takes[0].path.from.lat'],
    ['a pose without heading', plan(take({ path: pathOf({ to: pose({ heading: undefined }) }) })), 'takes[0].path.to.heading'],
    ['a pose without pitch', plan(take({ path: pathOf({ from: pose({ pitch: undefined }) }) })), 'takes[0].path.from.pitch'],
    [
      'a heading beside an aim',
      plan(take({ path: pathOf({ from: place({ heading: 1 }), to: place(), aim: place() }) })),
      'takes[0].path.from.heading',
    ],
    [
      'a pitch beside an aim',
      plan(take({ path: pathOf({ from: place(), to: place({ pitch: 1 }), aim: place() }) })),
      'takes[0].path.to.pitch',
    ],
    ['an aim without height', plan(take({ path: pathOf({ aim: place({ heightM: undefined }) }) })), 'takes[0].path.aim.heightM'],
    ['a field of view in one pose', plan(take({ path: pathOf({ to: pose({ fov: 30 }) }) })), 'takes[0].path'],
    ['a field of view too wide', plan(take({ path: pathOf({ to: pose({ fov: 130 }) }) })), 'takes[0].path.to.fov'],
    ['a clock that runs back', plan(take({ clock: { fromHour: 17, toHour: 16 } })), 'takes[0].clock.toHour'],
    ['a clock over a day long', plan(take({ clock: { fromHour: 1, toHour: 25.5 } })), 'takes[0].clock.toHour'],
    ['a clock from past midnight', plan(take({ clock: { fromHour: 25, toHour: 26 } })), 'takes[0].clock.fromHour'],
    ['cues that are no list', plan(take({ cues: {} })), 'takes[0].cues'],
    ['a cue after the end', plan(take({ cues: [{ at: 4.1, run: '' }] })), 'takes[0].cues[0].at'],
    ['a cue before the start', plan(take({ cues: [{ at: -1, run: '' }] })), 'takes[0].cues[0].at'],
    ['a cue with nothing to run', plan(take({ cues: [{ at: 1 }] })), 'takes[0].cues[0].run'],
    ['cues out of order', plan(take({ cues: [{ at: 2, run: '' }, { at: 1, run: '' }] })), 'takes[0].cues'],
    ['a secret among the settings', plan(take({ settings: { cesium: { cesiumIonToken: 'x' } } })), 'takes[0].settings.cesium.cesiumIonToken'],
    [
      'the airport switch among the settings',
      plan(take({ settings: { camera: { enableAutoAirportSwitch: false } } })),
      'takes[0].settings.camera.enableAutoAirportSwitch',
    ],
    ['a rehearse that is no boolean', plan(take({ rehearse: 1 })), 'takes[0].rehearse'],
    ['a replay that is no object', plan(take({ replay: 'a.json' })), 'takes[0].replay'],
    ['a replay field it does not know', plan(take({ replay: { file: 'a.json', fromSeconds: 0, speed: 2 } })), 'takes[0].replay.speed'],
    ['a replay without a file', plan(take({ replay: { fromSeconds: 0 } })), 'takes[0].replay.file'],
    ['a replay file that is no path in the repo', plan(take({ replay: { file: 'X:/a.json', fromSeconds: 0 } })), 'takes[0].replay.file'],
    ['a replay without a start', plan(take({ replay: { file: 'a.json' } })), 'takes[0].replay.fromSeconds'],
    ['a replay from before its start', plan(take({ replay: { file: 'a.json', fromSeconds: -1 } })), 'takes[0].replay.fromSeconds'],
  ])('refuses %s', (_, raw, path) => {
    expectRefusal(raw, path)
  })

  it('selects takes by name and names an unknown one', () => {
    const result = validateFilmPlan(plan(take({ name: 'a' }), take({ name: 'b' })))
    if ('errors' in result) throw new Error(result.errors.join(' | '))
    expect(selectTakes(result.plan, ['b'])).toEqual({ takes: [result.plan.takes[1]] })
    expect(selectTakes(result.plan, ['c'])).toEqual({ errors: ['--only: unknown take "c" (plan has: a, b)'] })
  })
})

describe('film CLI', () => {
  it('reads every option', () => {
    expect(parseFilmCli(['p.json', '--only', 'a,b', '--out', 'o', '--port', '9222', '--pictures'])).toEqual({
      options: { planPath: 'p.json', only: ['a', 'b'], out: 'o', port: 9222, pictures: true },
    })
    expect(parseFilmCli(['p.json'])).toEqual({ options: { planPath: 'p.json', pictures: false } })
    expect(parseFilmCli(['p.json', '--render', '30'])).toEqual({ options: { planPath: 'p.json', pictures: false, render: 30 } })
    expect(parseFilmCli(['p.json', '--render', '60'])).toEqual({ options: { planPath: 'p.json', pictures: false, render: 60 } })
    expect(parseFilmCli(['p.json', '--dev-server'])).toEqual({ options: { planPath: 'p.json', pictures: false, devServer: true } })
  })

  it.each([
    [[]],
    [['p.json', 'q.json']],
    [['p.json', '--port', 'x']],
    [['p.json', '--port', '70000']],
    [['p.json', '--only']],
    [['p.json', '--out', '--pictures']],
    [['p.json', '--cost']],
    [['p.json', '--render']],
    [['p.json', '--render', '25']],
    [['p.json', '--render', 'x']],
    [['p.json', '--render', '60', '--port', '9222']],
    [['p.json', '--render', '60', '--pictures']],
    [['p.json', '--dev-server', '--port', '9222']],
  ])('refuses %j', (argv) => {
    expect(parseFilmCli(argv)).toHaveProperty('errors')
  })
})

describe('film path', () => {
  it('eases at the quarters', () => {
    expect([0, 0.25, 0.5, 1].map((share) => pathEase('linear', share))).toEqual([0, 0.25, 0.5, 1])
    expect([0, 0.25, 0.5, 1].map((share) => pathEase('smooth', share))).toEqual([0, 0.15625, 0.5, 1])
    expect([-1, 2].map((share) => pathEase('smooth', share))).toEqual([0, 1])
  })

  it('turns from 350 to 10 degrees through north', () => {
    const path = pathOf({ from: pose({ heading: 350 }), to: pose({ heading: 10 }) }) as unknown as FilmPath
    const headings = [0, 0.25, 0.5, 0.75, 1].map((share) => pathPoseAt(path, share).heading)
    expect(headings).toEqual([350, 355, 0, 5, 10])
    const back = { ...path, from: path.to, to: path.from }
    expect(pathPoseAt(back, 0.75).heading).toBe(355)
  })

  it('places points on the ellipsoid', () => {
    const equator = pathPosition({ lat: 0, lon: 0, heightM: 100 })
    expect(equator).toEqual({ x: 6378237, y: 0, z: 0 })
    expect(pathPosition({ lat: 90, lon: 0, heightM: 100 }).z).toBeCloseTo(6356852.314, 3)
  })

  // Over a hundredth of a degree the ground falls away by half of that: the line dips by 0.005 degrees.
  it('aims due north, due east and straight below', () => {
    const eye = pathPosition({ lat: 0, lon: 0, heightM: 0 })
    const north = pathAim(eye, pathPosition({ lat: 0.01, lon: 0, heightM: 0 }))
    expect(north.heading).toBeCloseTo(0, 6)
    expect(north.pitch).toBeCloseTo(-0.005, 5)
    const east = pathAim(eye, pathPosition({ lat: 0, lon: 0.01, heightM: 0 }))
    expect(east.heading).toBeCloseTo(90, 6)
    expect(east.pitch).toBeCloseTo(-0.005, 5)
    const over = pathPosition({ lat: 37.6, lon: -122.4, heightM: 500 })
    const below = pathAim(over, pathPosition({ lat: 37.6, lon: -122.4, heightM: 0 }))
    expect(below.heading).toBe(0)
    expect(below.pitch).toBeCloseTo(-90, 3)
  })

  it('moves along the straight line, with pitch and field of view, and follows its aim', () => {
    const from = place({ fov: 60, heightM: 0 })
    const path = { from, to: { ...from, heightM: 100, fov: 30 }, ease: 'linear', aim: place({ lat: 37.7 }) } as unknown as FilmPath
    const middle = pathPoseAt(path, 0.5)
    expect(pathGap({ ...middle, position: pathPosition({ lat: 37.6, lon: -122.4, heightM: 50 }) }, middle).metres).toBeLessThan(1e-6)
    expect(middle.fov).toBe(45)
    expect(middle.heading).toBeCloseTo(0, 6)
    expect(pathPoseAt(path, 1).pitch).toBeLessThan(pathPoseAt(path, 0).pitch)
  })

  it('stands still when both ends are the same', () => {
    const path = pathOf({ ease: 'smooth' }) as unknown as FilmPath
    const start = pathPoseAt(path, 0)
    expect(start).toMatchObject({ heading: 90, pitch: -4, fov: null })
    for (const share of [0.3, 0.5, 1]) expect(pathPoseAt(path, share)).toEqual(start)
  })

  // 121.93 / 15 is 8 h 7 min 43.2 s behind UTC.
  it('runs the clock from 17 to 27 at KSJC past midnight', () => {
    const clock = { fromHour: 17, toHour: 27 }
    const day = Date.UTC(2026, 0, 15, 20, 30)
    const at = (share: number) => new Date(Math.round(pathInstant(pathHourAt(clock, share), -121.93, day))).toISOString()
    expect(at(0)).toBe('2026-01-16T01:07:43.200Z')
    expect(at(0.5)).toBe('2026-01-16T06:07:43.200Z')
    expect(at(1)).toBe('2026-01-16T11:07:43.200Z')
  })
})

/** A page whose camera and clock are plain values. */
function fakePage(over: Partial<PageTake> = {}) {
  const page = {
    camera: { position: { x: 0, y: 0, z: 0 }, heading: 0, pitch: 0 } as CameraPose,
    fov: 60,
    clockMs: 0,
    replayCalls: [] as [number, number][],
  }
  const film = filmState({
    read: () => structuredClone(page.camera),
    write: ({ position, heading, pitch, fov }: DrawnPose) => {
      page.camera = { position, heading, pitch }
      if (fov !== null) page.fov = fov
    },
    setClock: (epochMs) => {
      page.clockMs = epochMs
    },
    setReplay: (fromSeconds, elapsedSeconds) => page.replayCalls.push([fromSeconds, elapsedSeconds]),
    clock: () => new Date(page.clockMs).toISOString(),
    wall: () => '2026-01-15T00:00:00.000Z',
    weather: () => null,
    viewMode: () => '3d',
  })
  const path = pathOf({ to: pose({ heading: 100 }) }) as unknown as FilmPath
  film.take = { seconds: 2, path, longitude: 0, dayMs: 0, ...over }
  return { page, film }
}

const cueAt = (at: number, run: () => unknown): PageCue => ({ at, run })

describe('film take', () => {
  it('goes by the time passed and not by the frames drawn', async () => {
    const { film, page } = fakePage({ clock: { fromHour: 1, toHour: 3 } })
    filmStep(film, 500)
    const play = filmStartPlay(film, [], false)
    for (const now of [1000, 1010, 1500, 2500]) filmStep(film, now)
    expect(page.camera.heading).toBeCloseTo(97.5)
    filmStep(film, 3100)
    await play.done
    expect(page.camera.heading).toBe(100)
    expect(play).toMatchObject({ frames: 5, longestGapMs: 1000, foreignFrames: 0 })
    expect([play.start?.pageMs, play.end?.pageMs]).toEqual([1000, 3100])
    expect([play.clockStart, play.clockEnd]).toEqual(['1970-01-01T01:00:00.000Z', '1970-01-01T03:00:00.000Z'])
    expect(filmTakeProblems(film, play)).toEqual([])
  })

  it('leaves the clock at its start in a rehearsal', async () => {
    const { film, page } = fakePage({ clock: { fromHour: 1, toHour: 3 } })
    const play = filmStartPlay(film, [], true)
    filmStep(film, 0)
    filmStep(film, 1900)
    expect(page.camera.heading).toBeCloseTo(99.5)
    expect(page.clockMs).toBe(3600000)
  })

  it('holds the replay at the time of each frame, up to the end of the take', async () => {
    const { film, page } = fakePage({ replay: { fromSeconds: 100 } })
    film.share = 0.5
    filmStep(film, 0)
    film.share = 0
    const play = filmStartPlay(film, [], false)
    for (const now of [1000, 1010, 2500, 3100]) filmStep(film, now)
    await play.done
    filmStep(film, 4000)
    expect(page.replayCalls).toEqual([[100, 1], [100, 0], [100, 0.01], [100, 1.5], [100, 2], [100, 2]])
  })

  it('leaves the replay at its start in a rehearsal, and alone without one', () => {
    const { film, page } = fakePage({ replay: { fromSeconds: 100 } })
    filmStartPlay(film, [], true)
    for (const now of [0, 1900]) filmStep(film, now)
    expect(page.replayCalls).toEqual([[100, 0], [100, 0]])
    const without = fakePage()
    filmStartPlay(without.film, [], false)
    for (const now of [0, 1900]) filmStep(without.film, now)
    expect(without.page.replayCalls).toEqual([])
  })

  it('runs cues once and in order, at the start, together and at the very end', async () => {
    const { film } = fakePage()
    const ran: string[] = []
    const cues = [
      cueAt(0, () => ran.push('start')),
      cueAt(1, () => ran.push('first')),
      cueAt(1, () => ran.push('second')),
      cueAt(2, () => ran.push('end')),
    ]
    const play = filmStartPlay(film, cues, false)
    filmStep(film, 100)
    expect(ran).toEqual(['start'])
    filmStep(film, 1099)
    expect(ran).toEqual(['start'])
    filmStep(film, 1100)
    filmStep(film, 1200)
    expect(ran).toEqual(['start', 'first', 'second'])
    filmStep(film, 2100)
    filmStep(film, 2200)
    await play.done
    expect(ran).toEqual(['start', 'first', 'second', 'end'])
    expect(play.cueMarks.map(({ at, pageMs }) => [at, pageMs])).toEqual([[0, 100], [1, 1100], [1, 1100], [2, 2100]])
  })

  it.each<[string, () => unknown]>([
    ['throws', () => { throw new Error('no such store') }],
    ['rejects', () => Promise.reject(new Error('no such store'))],
  ])('fails when a cue %s, with its number and message', async (_, run) => {
    const { film } = fakePage()
    const play = filmStartPlay(film, [cueAt(0, () => {}), cueAt(0.5, run)], false)
    filmStep(film, 0)
    filmStep(film, 600)
    await expect(play.done).rejects.toThrow('cue 2 (at 0.5 s): no such store')
    expect(film.play).toBeNull()
  })

  it('leaves the camera alone once a cue released it', async () => {
    const { film, page } = fakePage()
    const release = () => {
      film.released = true
      page.camera = { ...page.camera, heading: 200 }
    }
    const play = filmStartPlay(film, [cueAt(1, release)], false)
    for (const now of [0, 1000, 1500, 2000]) filmStep(film, now)
    await play.done
    expect(page.camera.heading).toBe(200)
    expect(filmTakeProblems(film, play)).toEqual([])
  })

  it('counts every frame on which another writer moved the camera', async () => {
    const { film, page } = fakePage()
    filmStep(film, 0)
    const play = filmStartPlay(film, [], false)
    filmStep(film, 10)
    page.camera = { ...page.camera, heading: page.camera.heading + 0.02 }
    filmStep(film, 20)
    page.camera = { ...page.camera, position: { ...page.camera.position, x: page.camera.position.x + 0.02 } }
    filmStep(film, 30)
    page.camera = { ...page.camera, heading: page.camera.heading + 0.005 }
    filmStep(film, 40)
    filmStep(film, 2010)
    await play.done
    expect(filmTakeProblems(film, play)).toEqual(['another writer moved the camera on 2 frame(s)'])
  })

  it('fails a camera that does not stand at the end of the path', async () => {
    const { film, page } = fakePage()
    const play = filmStartPlay(film, [], false)
    filmStep(film, 0)
    filmStep(film, 2000)
    await play.done
    const end = page.camera
    page.camera = { ...end, heading: 100.04 }
    expect(filmHoldProblem(film)).toBeNull()
    page.camera = { ...end, heading: 100.06 }
    expect(filmTakeProblems(film, play)).toHaveLength(1)
    page.camera = { ...end, position: { ...end.position, z: end.position.z + 0.6 } }
    expect(filmTakeProblems(film, play)).toHaveLength(1)
  })

  it('names a window of another size', () => {
    expect(sizeProblem([1920, 1080], [1920, 1080])).toBeNull()
    expect(sizeProblem([1920, 1080], [1600, 900])).toBe("the plan's size is 1920x1080, but the app's window is 1600x900")
  })
})

describe('film kept state', () => {
  it('comes back unchanged through JSON, with maps, gaps and numbers JSON has none for', () => {
    const kept = {
      settings: { cesium: { timeMode: 'real', ceiling: Infinity } },
      liveViews: { viewports: [{ id: 'main', bookmarks: new Map([[3, { name: 'gate', fov: undefined }]]) }], cameraAtSelection: null },
      weather: { gust: Number.NaN, layers: [undefined, 1] },
    }
    expect(filmUnpack(JSON.parse(JSON.stringify(filmPack(kept, ''))), {})).toStrictEqual(kept)
  })

  it('leaves secrets in the page and takes them from there again', () => {
    const settings = { cesium: { cesiumIonToken: 'ion-secret', timeMode: 'real' }, realtraffic: { licenseKey: 'licence-secret' } }
    const packed = JSON.stringify(filmPack({ settings }, ''))
    expect(packed).not.toMatch(/ion-secret|licence-secret/)
    const now = { settings: { ...settings, cesium: { cesiumIonToken: 'ion-secret', timeMode: 'fixed' } } }
    expect(filmUnpack(JSON.parse(packed), now)).toStrictEqual({ settings })
  })
})

describe('film put-back', () => {
  const parts = (ran: string[], broken?: string) =>
    ['settings', 'weather', 'views'].map((name) => ({
      name,
      run: () => {
        if (name === broken) throw new Error('store gone')
        ran.push(name)
      },
    }))

  it('runs after a take that ends well, and gives its result', async () => {
    const ran: string[] = []
    const said: string[] = []
    const result = await withPutBack(async () => 7, () => filmRunParts(parts(ran)), (line) => said.push(line))
    expect([result, ran, said]).toEqual([7, ['settings', 'weather', 'views'], []])
  })

  it('runs when the take throws, and reports the error of the take', async () => {
    const ran: string[] = []
    const work = async () => {
      throw new Error('take broke')
    }
    await expect(withPutBack(work, () => filmRunParts(parts(ran)), () => {})).rejects.toThrow('take broke')
    expect(ran).toEqual(['settings', 'weather', 'views'])
  })

  it('puts the other parts back when one fails, says which, and still reports the error of the take', async () => {
    const ran: string[] = []
    const said: string[] = []
    const work = async () => {
      throw new Error('take broke')
    }
    const run = withPutBack(work, () => filmRunParts(parts(ran, 'weather')), (line) => said.push(line))
    await expect(run).rejects.toThrow('take broke')
    expect(ran).toEqual(['settings', 'views'])
    expect(said).toEqual(['could not put back weather: store gone'])
  })

  it('says so when the page is gone, and still reports the error of the take', async () => {
    const said: string[] = []
    const gone = async () => {
      throw new Error('the browser went away')
    }
    const work = async () => {
      throw new Error('take broke')
    }
    await expect(withPutBack(work, gone, (line) => said.push(line))).rejects.toThrow('take broke')
    expect(said).toHaveLength(1)
    expect(said[0]).toContain('the browser went away')
  })

  it('gives up what a run waits for once it is interrupted', async () => {
    const interrupt = createInterrupt()
    expect(() => interrupt.check()).not.toThrow()
    const waiting = interrupt.race(new Promise(() => {}))
    interrupt.trip()
    await expect(waiting).rejects.toThrow('interrupted')
    expect(() => interrupt.check()).toThrow('interrupted')
    expect(interrupt.isTripped()).toBe(true)
  })
})

const REPLAY_START = Date.UTC(2026, 0, 15, 20)

/** A replay of one parked aircraft, with samples at these seconds from its start. */
function replayOf(...seconds: number[]) {
  const observations = seconds.map((at) => ({
    latitude: 37.6,
    longitude: -122.4,
    altitude: -28,
    heading: 90,
    groundspeed: 0,
    groundTrack: 90,
    onGround: true,
    observedAt: REPLAY_START + at * 1000,
    receivedAt: REPLAY_START + at * 1000 + 80,
    source: 'vnas' as const,
    displayDelay: 1500,
  }))
  const metadata = { cid: 0, transponder: '', departure: null, arrival: null, aircraftType: 'B738' }
  const timelines = [{ callsign: 'UAL1', observations, metadata, lastSource: 'vnas' as const, lastReceivedAt: REPLAY_START }]
  return { version: 2 as const, exportDate: '', appVersion: '', timelines }
}

describe('film warning of a replay in an attached app', () => {
  const bare = take({ name: 'bare' }) as unknown as TakePlan
  const replayed = take({ replay: { file: 'a.json', fromSeconds: 0 } }) as unknown as TakePlan
  const attached = { putBack: async () => [] }
  const own = { putBack: null }
  const line = 'this run loads a replay, which clears the traffic the app has recorded and any replay open in it'

  it.each([
    ['says it once for an attached app with a replay take', attached, [bare, replayed, replayed], [line]],
    ['says nothing for an attached app without one', attached, [bare], []],
    ["says nothing for the script's own server with one", own, [bare, replayed], []],
  ])('%s', (_, app, takes, expected) => {
    const said: string[] = []
    warnReplayLoss(app, takes, (text) => said.push(text))
    expect(said).toEqual(expected)
  })
})

describe('film replay file', () => {
  const withReplay = (fromSeconds: number): TakePlan =>
    ({ ...take(), replay: { file: 'a.json', fromSeconds } }) as unknown as TakePlan

  it('gives the replay of each take that has one, up to its very end', () => {
    const replay = replayOf(0, 10, 20)
    const takes = [take({ name: 'bare' }) as unknown as TakePlan, withReplay(16)]
    expect(readReplays(takes, () => JSON.stringify(replay))).toEqual({ replays: new Map([['push', replay]]) })
  })

  describe('of an aircraft with what live wrote down of it', () => {
    const at = (second: number) => REPLAY_START + second * 1000
    /** Samples from 0 to 30 s, drawn live from 5 s (lag) or 4 s (aircraft) to 20 s (lag) or 24 s (aircraft) */
    const tracks = {
      lagTrack: [{ at: at(5), lagMs: 5000 }, { at: at(20), lagMs: 5000 }],
      drawnTrack: [{ at: at(4), source: 'adsb' }, { at: at(24), source: null }],
    }
    const drawnFile = (added: object) => {
      const replay = replayOf(0, 30)
      return JSON.stringify({ ...replay, timelines: replay.timelines.map((timeline) => ({ ...timeline, ...added })) })
    }

    it.each<[string, number, object, number | null]>([
      ['is as long as live drew it', 16, tracks, null],
      ['is no longer than that', 16.1, tracks, 20],
      ['goes by its samples with one of the two alone', 26.1, { lagTrack: tracks.lagTrack }, 30],
      ['goes by its samples with a track that has a point without a time', 26.1, { ...tracks, drawnTrack: [{ at: null }] }, 30],
    ])('%s', (_, fromSeconds, added, length) => {
      const result = readReplays([withReplay(fromSeconds)], () => drawnFile(added))
      if (length === null) expect(result).toHaveProperty('replays')
      else expect(result).toEqual({ errors: [expect.stringContaining(`is ${length} s long`)] })
    })
  })

  it('reads nothing for takes without one', () => {
    const read = (): string => {
      throw new Error('read')
    }
    expect(readReplays([take() as unknown as TakePlan], read)).toEqual({ replays: new Map() })
  })

  it.each<[string, () => string, string]>([
    ['is missing', () => { throw new Error('ENOENT') }, 'cannot read replay a.json: ENOENT'],
    ['is no JSON', () => 'x', 'cannot read replay a.json'],
    ['has another version', () => JSON.stringify({ version: 1, snapshots: [] }), 'has version 1'],
    ['has no version', () => 'null', 'has version none'],
    ['has no timelines', () => JSON.stringify({ version: 2 }), 'holds no aircraft'],
    ['has no samples', () => JSON.stringify(replayOf()), 'holds no aircraft'],
    ['ends before the take does', () => JSON.stringify(replayOf(0, 19.9)), 'is 19.9 s long, but the take runs from 16 s to 20 s of it'],
  ])('refuses one that %s, naming the take', (_, read, reason) => {
    const result = readReplays([withReplay(16)], read)
    if (!('errors' in result)) throw new Error('not refused')
    expect(result.errors).toHaveLength(1)
    expect(result.errors[0]).toMatch(/^take "push": /)
    expect(result.errors[0]).toContain(reason)
  })
})

describe('film replay in the app', () => {
  /** The driver's page state, with the app's own stores behind it. */
  const replayFilm = () => {
    const stores = { replay: useReplayStore, aircraftTimeline: useAircraftTimelineStore }
    return { rt: { app: { stores } } as any, hasReplay: false, replayBefore: null, kept: {} }
  }

  afterEach(() => {
    useReplayStore.getState().goLive()
    useAircraftTimelineStore.getState().clear()
  })

  // The samples are unevenly spaced: the app's one share runs over the whole span and not from sample to sample.
  it.each([
    ['at the start of the replay', 0, 0, 0],
    ['inside a segment', 10, 2.5, 12.5],
    ['exactly on a sample', 10, 5, 15],
    ['at the end of the replay', 236, 4, 240],
  ])('shows the moment of the take %s', async (_, fromSeconds, elapsedSeconds, at) => {
    const film = replayFilm()
    await filmLoadReplay(film, replayOf(0, 10, 15, 240))
    useReplayStore.getState().play()
    filmSetReplay(film.rt, fromSeconds, elapsedSeconds)
    const { timestamp, playbackMode } = getAircraftDataSource()
    expect(playbackMode).toBe('imported')
    expect(timestamp - REPLAY_START).toBeCloseTo(at * 1000, 2)
    expect(useReplayStore.getState().isPlaying).toBe(false)
  })

  it('stays inside the replay', () => {
    const range = { start: 1000, end: 11000 }
    expect(filmReplayProgress(range, 0, 11)).toBe(1)
    expect(filmReplayProgress({ start: 5, end: 5 }, 0, 1)).toBe(0)
  })

  it('names a replay the app refuses, and one that was taken away in the take', async () => {
    const film = replayFilm()
    await expect(filmLoadReplay(film, { version: 3 })).rejects.toThrow('refused')
    await filmLoadReplay(film, replayOf(0, 10))
    useReplayStore.getState().goLive()
    expect(() => filmSetReplay(film.rt, 0, 1)).toThrow('no longer shown')
  })

  const replayParts = (film: ReturnType<typeof replayFilm>) =>
    filmParts(film).filter(({ name }) => name === 'the replay' || name === 'the replay shown before')

  const brokenTake = async (film: ReturnType<typeof replayFilm>, said: string[]): Promise<void> => {
    const work = async () => {
      await filmLoadReplay(film, replayOf(0, 10))
      throw new Error('take broke')
    }
    await expect(withPutBack(work, () => filmRunParts(replayParts(film)), (line) => said.push(line))).rejects.toThrow('take broke')
  }

  it('is taken away when the take throws, with nothing to say in a live app', async () => {
    const said: string[] = []
    await brokenTake(replayFilm(), said)
    expect(useReplayStore.getState()).toMatchObject({ playbackMode: 'live', importedTimeRange: null, isPlaying: false })
    expect(said).toEqual([])
  })

  it('names a replay imported before the run, which cannot be given back', async () => {
    const said: string[] = []
    useReplayStore.getState().importReplay(replayOf(0, 60))
    await brokenTake(replayFilm(), said)
    expect(useReplayStore.getState().playbackMode).toBe('live')
    expect(said).toEqual([
      'could not put back the replay shown before: the replay imported before the run is gone, the app is in live mode',
    ])
  })

  it('still names it after a second take with a replay', async () => {
    const said: string[] = []
    const film = replayFilm()
    useReplayStore.getState().importReplay(replayOf(0, 60))
    await brokenTake(film, [])
    await brokenTake(film, said)
    expect(said).toHaveLength(1)
  })

  it('names the replay mode of the buffer, which cannot be given back', async () => {
    const said: string[] = []
    useReplayStore.setState({ playbackMode: 'replay' })
    await brokenTake(replayFilm(), said)
    expect(said).toEqual(['could not put back the replay shown before: the replay mode is gone, the app is in live mode'])
  })

  it('leaves an open replay alone in a run without one', async () => {
    const film = replayFilm()
    useReplayStore.getState().importReplay(replayOf(0, 60))
    expect(await filmRunParts(replayParts(film))).toEqual([])
    expect(useReplayStore.getState().playbackMode).toBe('imported')
  })
})

describe('film put-back of the datablock settings', () => {
  const storeOf = <State extends object>(state: State) => ({
    getState: () => state,
    setState: (next: Partial<State> | ((now: State) => Partial<State>)) => {
      Object.assign(state, typeof next === 'function' ? next(state) : next)
    },
  })

  const keptFilm = (saved: unknown[]) => {
    const globalSettings = storeOf({
      display: { datablockMode: 'full', groundLabelMode: 'all' },
      airports: { recentAirports: ['KSFO'] },
      updateAirports: async () => {
        saved.push({ ...globalSettings.getState().display })
      },
    })
    const viewport = { ...storeOf({}), persist: { getOptions: () => ({ partialize: () => ({}) }) } }
    const rt = {
      setters: {},
      settings: storeOf({}),
      weather: storeOf({ refreshIntervalId: null }),
      state: { weatherBaseline: {} },
      viewport,
      airports: storeOf({ currentAirport: null, isAirportSelectorOpen: false }),
      app: {
        stores: { globalSettings, weatherStage: storeOf({ cameraOverride: null, testAircraft: null }) },
        wetGround: { state: () => ({ held: null }) },
        viewer: { camera: { frustum: { fov: 1 } } },
      },
    }
    return { rt, io: { read: () => ({}) }, kept: null }
  }

  it('gives them back before the airport is saved, also in a page loaded anew', async () => {
    const saved: unknown[] = []
    const film = keptFilm(saved)
    const packed = JSON.stringify(await filmKeep(film))
    const { globalSettings } = film.rt.app.stores
    globalSettings.setState((state) => ({ display: { ...state.display, groundLabelMode: 'activeOnly' } }))
    filmAccept(film, JSON.parse(packed))
    const names = ['the datablock settings', 'the airport and its views']
    expect(await filmRunParts(filmParts(film).filter(({ name }) => names.includes(name)))).toEqual([])
    const before = { datablockMode: 'full', groundLabelMode: 'all' }
    expect(globalSettings.getState().display).toEqual(before)
    expect(saved).toEqual([before])
  })
})
