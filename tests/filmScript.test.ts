import { describe, expect, it } from 'vitest'
import examplePlan from '../scripts/dev/film/plans/example.json'
import { createInterrupt, sizeProblem, withPutBack } from '../scripts/dev/film/filmApp'
import { filmPack, filmRunParts, filmUnpack } from '../scripts/dev/film/filmPage'
import { filmHoldProblem, filmStartPlay, filmState, filmStep, filmTakeProblems } from '../scripts/dev/film/filmTake'
import type { PageCue, PageTake } from '../scripts/dev/film/filmTake'
import { pathAim, pathEase, pathGap, pathHourAt, pathInstant, pathPoseAt, pathPosition } from '../scripts/dev/film/filmPath'
import type { CameraPose, DrawnPose, FilmPath } from '../scripts/dev/film/filmPath'
import { parseFilmCli, selectTakes, validateFilmPlan } from '../scripts/dev/film/filmPlan'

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

describe('film plan validation', () => {
  it('accepts the example plan and a take with every field', () => {
    expect(errorsOf(examplePlan)).toEqual([])
    const full = take({
      path: pathOf({ from: place({ fov: 60 }), to: place({ fov: 30 }), ease: 'smooth', aim: place({ heightM: 5 }) }),
      clock: { fromHour: 17, toHour: 27 },
      cues: [{ at: 0, run: 'a()' }, { at: 4, run: 'b()' }, { at: 4, run: 'c()' }],
      rehearse: true,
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
  })

  it.each([
    [[]],
    [['p.json', 'q.json']],
    [['p.json', '--port', 'x']],
    [['p.json', '--port', '70000']],
    [['p.json', '--only']],
    [['p.json', '--out', '--pictures']],
    [['p.json', '--cost']],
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
