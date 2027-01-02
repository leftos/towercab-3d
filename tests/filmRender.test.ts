import { describe, expect, it } from 'vitest'
import { createStepClock } from '../scripts/dev/film/filmClock'
import type { ClockHost } from '../scripts/dev/film/filmClock'
import {
  filmAwaitAircraft,
  filmModelFault,
  filmModelsLoaded,
  filmNoteModels,
  filmTakeNotes,
} from '../scripts/dev/film/filmModelPage'
import { pathPosition } from '../scripts/dev/film/filmPath'
import type { CameraPose, DrawnPose } from '../scripts/dev/film/filmPath'
import {
  filmDriveAnimations,
  filmReleaseAnimations,
  filmRenderFrame,
  filmStartRender,
} from '../scripts/dev/film/filmRenderPage'
import { filmListen, filmStartPlay, filmState } from '../scripts/dev/film/filmTake'

class Model {}
class Cesium3DTileset {}

function createEvent() {
  const listeners = new Set<() => void>()
  return {
    addEventListener: (listener: () => void) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    raise: () => {
      for (const listener of [...listeners]) listener()
    },
  }
}

/** A clock whose browser shows a frame as soon as one is asked for. */
function heldClock() {
  let nowMs = 0
  const host: ClockHost = {
    now: () => nowMs++,
    date: () => 1_800_000_000_000,
    setTimeout: (run) => queueMicrotask(run),
    clearTimeout: () => {},
    requestFrame: (run) => queueMicrotask(() => run(nowMs)),
    cancelFrame: () => {},
    turn: () => Promise.resolve(),
    report: (error) => {
      throw error
    },
  }
  const clock = { ...createStepClock(host), host }
  clock.hold()
  return clock
}

const from = { lat: 37.6, lon: -122.4, heightM: 20, heading: 0, pitch: 0, fov: 60 }

/** A take of 1 s with a replay, a clock run and a camera that turns by 90 degrees, on a page with one scene. */
function createPage() {
  const clock = heldClock()
  const page = { loads: 0, isPoolReady: true, retries: [] as string[], insets: 0, testAircraft: null as unknown, animations: [] as unknown[] }
  const ellipsoid = { cartographicToCartesian: () => ({ x: 0, y: 0, z: 0 }) }
  const globe = { tilesLoaded: true, ellipsoid }
  const scene = { preRender: createEvent(), postRender: createEvent(), globe, primitives: { length: 0, get: () => null } }
  const shown = { replayS: -1, clockMs: -1, camera: { position: pathPosition(from), heading: 0, pitch: 0 } as CameraPose }
  const io = {
    read: () => ({ ...shown.camera }),
    write: ({ position, heading, pitch }: DrawnPose) => {
      shown.camera = { position, heading, pitch }
    },
    setClock: (epochMs: number) => {
      shown.clockMs = epochMs
    },
    setReplay: (_from: number, elapsedS: number) => {
      shown.replayS = elapsedS
    },
    clock: () => '',
    wall: () => '',
    weather: () => null,
    viewMode: () => '3d',
  }
  const render = (): void => {
    scene.preRender.raise()
    scene.postRender.raise()
  }
  const rt = {
    scene,
    win: { performance: { now: clock.now } },
    doc: { timeline: 'the page', getAnimations: () => page.animations },
    app: {
      viewer: { render },
      aircraft: {
        modelLoads: () => page.loads,
        modelPoolReady: () => page.isPoolReady,
        modelRetries: () => page.retries,
      } as Record<string, () => unknown>,
      stores: { weatherStage: { getState: () => ({ testAircraft: page.testAircraft }) } },
    },
    viewport: { getState: () => ({ viewports: Array.from({ length: 1 + page.insets }) }) },
    helpers: { Model, Cesium3DTileset },
    settings: { getState: () => ({ cesium: { buildings3D: 'off' } }) },
    terrainReady: true,
  }
  const film: any = {
    ...filmState(io),
    rt,
    off: null,
    notes: new Map(),
    waitedOut: new Set(),
    render: { clock, fps: 10, frames: 0, isDone: false, animations: new Map() },
  }
  const path = { from, to: { ...from, heading: 90 }, ease: 'linear' } as const
  film.take = { seconds: 1, path, clock: { fromHour: 12, toHour: 13 }, replay: { fromSeconds: 0 }, longitude: 0, dayMs: 0 }
  filmListen(film)
  return { film, clock, shown, render, scene, page }
}

describe('film frame', () => {
  it('has the moment of the frame in place before the frame callbacks of the page read it', async () => {
    const { film, clock, shown, render } = createPage()
    const read: { replayS: number; hour: number; heading: number }[] = []
    const drawn: typeof read = []
    const look = () => ({
      replayS: shown.replayS,
      hour: Math.round((shown.clockMs / 3_600_000) * 1000) / 1000,
      heading: Math.round(shown.camera.heading),
    })
    const loop = (): void => {
      read.push(look())
      clock.addFrame(loop)
    }
    const draw = (): void => {
      render()
      drawn.push(look())
      clock.addFrame(draw)
    }
    clock.addFrame(loop)
    clock.addFrame(draw)
    const play = filmStartPlay(film, [], false)
    for (let frame = 0; frame <= 10; frame++) await filmRenderFrame(film, 1000)
    await play.done
    const moments = Array.from({ length: 11 }, (_, frame) => ({ replayS: frame / 10, hour: 12 + frame / 10, heading: frame * 9 }))
    expect(read).toEqual(moments)
    expect(drawn).toEqual(moments)
    expect(play.frames).toBe(11)
  })

  it('draws the camera of the take when the page moves it in the frame, and counts that frame', async () => {
    const { film, clock, shown, render } = createPage()
    clock.addFrame(() => {
      shown.camera = { ...shown.camera, heading: 180 }
      render()
    })
    const play = filmStartPlay(film, [], false)
    await filmRenderFrame(film, 1000)
    expect(shown.camera.heading).toBe(0)
    expect(play.foreignFrames).toBe(1)
  })
})

describe('film frame that counts', () => {
  it('is drawn again when what it shows finished loading only at the end of its draw', async () => {
    const { film, clock, render, scene } = createPage()
    scene.globe.tilesLoaded = false
    scene.postRender.addEventListener(() => {
      scene.globe.tilesLoaded = true
    })
    clock.addFrame(render)
    expect((await filmRenderFrame(film, 1000)).redraws).toBe(1)
  })

  it('is not drawn again when all was loaded before and after the draw', async () => {
    const { film, clock, render } = createPage()
    clock.addFrame(render)
    expect((await filmRenderFrame(film, 1000)).redraws).toBe(0)
  })

  it('waits for a model the page still loads for an aircraft, and draws it', async () => {
    const { film, clock, render, scene, page } = createPage()
    page.loads = 1
    let draws = 0
    scene.postRender.addEventListener(() => {
      draws += 1
      if (draws === 3) page.loads = 0
    })
    clock.addFrame(render)
    expect((await filmRenderFrame(film, 1000)).redraws).toBe(3)
  })

  it('waits for the test aircraft that stands in the page now, and for none when it was taken away', async () => {
    const { film, clock, render, page } = createPage()
    film.render.view = { testAircraft: { lat: 1, lon: 1, heightM: 1 } }
    clock.addFrame(render)
    expect((await filmRenderFrame(film, 200)).redraws).toBe(0)
    page.testAircraft = { lat: 2, lon: 2, heightM: 2 }
    clock.addFrame(render)
    await expect(filmRenderFrame(film, 200)).rejects.toThrow(/^hung: frame 2 /)
  })

  it('may be drawn more than once in a step, but not left out', async () => {
    const { film, clock, render } = createPage()
    clock.addFrame(render)
    clock.addFrame(render)
    await filmRenderFrame(film, 1000)
    await expect(filmRenderFrame(film, 1000)).rejects.toThrow('frame 2 was not drawn')
  })

  it('is refused while the page holds an inset, before the clock is held and after a cue', async () => {
    const { film, clock, render, page } = createPage()
    page.insets = 1
    clock.addFrame(render)
    await expect(filmRenderFrame(film, 1000)).rejects.toThrow(/inset/)
    clock.release()
    film.rt.win.__filmClock = clock
    expect(() => filmStartRender(film, {}, null, 10)).toThrow(/inset/)
    expect(clock.isHeld()).toBe(false)
  })
})

describe('models of a frame', () => {
  const modelOf = (fields: object) => Object.assign(new Model(), { show: true, ready: true }, fields)

  const inParts = { incrementallyLoadTextures: true, _texturesLoaded: false }
  const atOnce = { ready: false, incrementallyLoadTextures: false }

  it('have their textures, which come in after the model is ready', () => {
    expect(filmModelsLoaded(modelOf(inParts), Model)).toBe(false)
    expect(filmModelsLoaded(modelOf({ ...inParts, _texturesLoaded: true }), Model)).toBe(true)
    expect(filmModelsLoaded(modelOf({ incrementallyLoadTextures: false, _texturesLoaded: false }), Model)).toBe(true)
    expect(filmModelsLoaded(modelOf({ ready: false }), Model)).toBe(false)
  })

  // The states of CesiumJS's glTF loader: 3 at work, 6 ready, 7 failed, 8 unloaded, which a failure ends in.
  it.each([
    ['a texture that failed', inParts, { _state: 6, _textureState: 7 }, 'textures'],
    ['textures that failed as they were made', inParts, { _state: 8, _textureState: 7 }, 'textures'],
    ['a buffer that failed', { ready: false }, { _state: 8, _textureState: 3 }, 'not drawn'],
    ['a texture that failed in a model that waits for them', atOnce, { _state: 6, _textureState: 7 }, 'not drawn'],
  ])('are final with %s, and the fault is told', (_name, fields, _loader, told) => {
    const model = modelOf({ ...fields, _loader })
    expect(filmModelsLoaded(model, Model)).toBe(true)
    expect(filmModelFault(model)).toContain(told)
  })

  it.each([
    ['textures at work', inParts, { _state: 6, _textureState: 3 }],
    ['buffers at work beside a failed texture', { ready: false, incrementallyLoadTextures: true }, { _state: 3, _textureState: 7 }],
    ['all read, and ready with the next frame', { ready: false, _resourcesLoaded: true }, { _state: 8, _textureState: 7 }],
  ])('are waited for with %s', (_name, fields, _loader) => {
    const model = modelOf({ ...fields, _loader })
    expect(filmModelsLoaded(model, Model)).toBe(false)
    expect(filmModelFault(model)).toBeNull()
  })
})

describe('notes on models that did not load', () => {
  const dead = (url: string, show = true) =>
    Object.assign(new Model(), { show, ready: false, _loader: { _state: 8 }, _resource: { url } })

  it('name each shown file once, without what follows it in its address, and are read once', () => {
    const { film, scene, page } = createPage()
    const models = [dead('https://x/a.glb?token=secret'), dead('https://x/a.glb'), dead('https://x/hidden.glb', false)]
    Object.assign(scene.primitives, { length: models.length, get: (index: number) => models[index] })
    page.retries = ['model ./b.glb', 'ground ./b.glb', 'ground ./c.glb']
    filmNoteModels(film)
    filmNoteModels(film)
    const notes = filmTakeNotes(film)
    expect(notes.map(({ file }: { file: string }) => file)).toEqual(['https://x/a.glb', './b.glb', './c.glb'])
    expect(JSON.stringify(notes)).not.toContain('secret')
    expect(filmTakeNotes(film)).toEqual([])
  })

  it('tell apart two files of one name by their folders', () => {
    const { film, scene } = createPage()
    const encoded = 'http://asset.localhost/C%3A%5Cmodels%5Cthree%5Cmodel.glb'
    const models = [dead('https://x/one/model.glb?token=secret'), dead('https://x/two/model.glb'), dead(encoded)]
    Object.assign(scene.primitives, { length: models.length, get: (index: number) => models[index] })
    filmNoteModels(film)
    const notes = filmTakeNotes(film)
    expect(new Set(notes.map(({ file }: { file: string }) => file)).size).toBe(3)
    expect(notes.map(({ text }: { text: string }) => text.split(' ')[0])).toEqual(['one/model.glb', 'two/model.glb', 'three/model.glb'])
    expect(JSON.stringify(notes)).not.toContain('secret')
  })

  it.each(['http://asset.localhost/C%3A%5Cmodels%5Cfour%5Cmodel.glb', 'http://asset.localhost/C%3A/models/four/model.glb'])(
    'name the file and folder of %s',
    (url) => {
      const { film, scene } = createPage()
      Object.assign(scene.primitives, { length: 1, get: () => dead(url) })
      filmNoteModels(film)
      expect(filmTakeNotes(film).map(({ text }: { text: string }) => text.split(' ')[0])).toEqual(['four/model.glb'])
    },
  )

  it('are none for a page with no aircraft and no models', () => {
    const { film } = createPage()
    filmNoteModels(film)
    expect(filmTakeNotes(film)).toEqual([])
  })
})

describe('aircraft models before a take', () => {
  /** A page that draws one frame each time the script pauses. */
  function createSettle() {
    const made = createPage()
    let nowMs = 0
    const pause = async (ms: number) => {
      nowMs += ms
      made.render()
    }
    Object.assign(made.film, { now: () => nowMs, render: null })
    Object.assign(made.film.rt, { pause })
    return made
  }

  it('are waited for until none loads, also one asked for by the frame after', async () => {
    const { film, page, scene } = createSettle()
    page.loads = 1
    const loads = [1, 1, 0, 1, 1, 0]
    scene.postRender.addEventListener(() => {
      page.loads = loads.shift() ?? 0
    })
    await filmAwaitAircraft(film, 60_000, 10_000)
    expect(loads).toEqual([])
    expect(page.loads).toBe(0)
  })

  it('end the wait as hung when one does not load', async () => {
    const { film, page } = createSettle()
    page.loads = 2
    await expect(filmAwaitAircraft(film, 1000, 1000)).rejects.toThrow(/^hung: .*2/)
  })

  it('are waited for until the pool they are drawn from is there', async () => {
    const { film, page, scene } = createSettle()
    page.isPoolReady = false
    let draws = 0
    scene.postRender.addEventListener(() => {
      draws += 1
      if (draws === 20) page.isPoolReady = true
    })
    await filmAwaitAircraft(film, 60_000, 10_000)
    expect(draws).toBeGreaterThanOrEqual(20)
    page.isPoolReady = false
    await expect(filmAwaitAircraft(film, 1000, 1000)).rejects.toThrow(/^hung: .*pool/)
  })

  it('that failed are waited for a while when they are asked for again, once', async () => {
    const { film, page } = createSettle()
    page.retries = ['model ./a.glb']
    const start = film.now()
    filmNoteModels(film)
    await filmAwaitAircraft(film, 60_000, 10_000)
    expect(filmTakeNotes(film)).toHaveLength(1)
    const first = film.now() - start
    expect(first).toBeGreaterThanOrEqual(10_000)
    expect(first).toBeLessThan(20_000)
    await filmAwaitAircraft(film, 60_000, 10_000)
    expect(film.now() - start - first).toBeLessThan(2000)
  })

  it('that failed and load after all are waited for no longer than that', async () => {
    const { film, page, scene } = createSettle()
    page.retries = ['model ./a.glb']
    let draws = 0
    scene.postRender.addEventListener(() => {
      draws += 1
      if (draws === 10) page.retries = []
      filmNoteModels(film)
    })
    await filmAwaitAircraft(film, 60_000, 10_000)
    expect(film.now()).toBeLessThan(5000)
    expect(filmTakeNotes(film)).toEqual([])
  })

  it('that loaded on a retry beside one that did not are noted no longer and waited for again', async () => {
    const { film, page, scene } = createSettle()
    page.retries = ['model ./a.glb', 'model ./b.glb']
    let draws = 0
    scene.postRender.addEventListener(() => {
      draws += 1
      if (draws === 10) page.retries = ['model ./b.glb']
      filmNoteModels(film)
    })
    await filmAwaitAircraft(film, 60_000, 10_000)
    expect([...film.waitedOut]).toEqual(['model ./b.glb'])
    expect(filmTakeNotes(film).map(({ file }: { file: string }) => file)).toEqual(['./b.glb'])
    page.retries = ['model ./a.glb']
    const start = film.now()
    await filmAwaitAircraft(film, 60_000, 10_000)
    expect(film.now() - start).toBeGreaterThanOrEqual(10_000)
  })

  it('pass with a note in a page whose test hook does not tell of them', async () => {
    const { film } = createSettle()
    film.rt.app.aircraft = {}
    await filmAwaitAircraft(film, 1000, 1000)
    filmNoteModels(film)
    expect(filmTakeNotes(film)).toHaveLength(1)
  })
})

/** An animation as the browser's: `endTime` in milliseconds. */
function animationOf(endTime: number, currentTime: number) {
  const animation = {
    timeline: 'the page',
    playState: 'running',
    currentTime,
    effect: { getComputedTiming: () => ({ endTime }) },
    pause: () => {
      animation.playState = 'paused'
    },
    play: () => {
      animation.playState = 'running'
    },
    finish: () => {
      animation.currentTime = endTime
      animation.playState = 'finished'
    },
  }
  return animation
}

describe('CSS animations of a render', () => {
  it('move with the held clock: a new one from its start, one from before the hold from where it stood', () => {
    const { film, clock, page } = createPage()
    const pulse = animationOf(Number.POSITIVE_INFINITY, 700)
    page.animations = [pulse]
    filmDriveAnimations(film)
    const slide = animationOf(200, 90)
    page.animations = [pulse, slide]
    film.render.frames = 1
    clock.stepTo(100)
    filmDriveAnimations(film)
    expect([pulse.currentTime, slide.currentTime]).toEqual([800, 0])
    clock.stepTo(250)
    filmDriveAnimations(film)
    expect([pulse.currentTime, slide.currentTime]).toEqual([950, 150])
    clock.stepTo(300)
    filmDriveAnimations(film)
    expect([slide.currentTime, slide.playState]).toEqual([200, 'finished'])
  })

  it('that start while the browser shows the frame stand at the held clock in the picture', async () => {
    const { film, clock, render, page } = createPage()
    const late = animationOf(200, 30)
    const { requestFrame } = clock.host
    let asked = 0
    clock.host.requestFrame = (run) => {
      asked += 1
      if (asked === 1) page.animations = [late]
      return requestFrame(run)
    }
    clock.addFrame(render)
    await filmRenderFrame(film, 1000)
    expect([late.playState, late.currentTime]).toEqual(['paused', 0])
  })

  it('leaves alone what the page holds itself or has ended, and lets the others run on at the end', () => {
    const { film, clock, page } = createPage()
    const own = Object.assign(animationOf(200, 40), { playState: 'paused' })
    const gone = animationOf(200, 40)
    const pulse = animationOf(1000, 0)
    page.animations = [own, gone, pulse]
    filmDriveAnimations(film)
    gone.playState = 'idle'
    clock.stepTo(100)
    filmDriveAnimations(film)
    expect([own.currentTime, gone.currentTime, pulse.currentTime]).toEqual([40, 40, 100])
    filmReleaseAnimations(film.render)
    expect([own.playState, gone.playState, pulse.playState]).toEqual(['paused', 'idle', 'running'])
  })
})
