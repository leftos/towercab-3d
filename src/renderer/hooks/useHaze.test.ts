import * as Cesium from 'cesium'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

/** Keeps refs and effects by call order, since the repo has no React renderer for tests */
const hooks = vi.hoisted(() => {
  interface Slot {
    ref?: { current: unknown }
    deps?: unknown[]
    cleanup?: (() => void) | undefined
  }
  let slots: Slot[] = []
  let index = 0
  const slot = (): Slot => {
    slots[index] ??= {}
    return slots[index++]
  }
  return {
    begin: () => {
      index = 0
    },
    useRef: (initial: unknown) => {
      const target = slot()
      target.ref ??= { current: initial }
      return target.ref
    },
    useEffect: (effect: () => (() => void) | undefined, deps: unknown[]) => {
      const target = slot()
      if (target.deps?.every((value, i) => Object.is(value, deps[i]))) return
      target.cleanup?.()
      target.deps = deps
      target.cleanup = effect() ?? undefined
    },
    unmount: () => {
      for (const { cleanup } of slots) cleanup?.()
      slots = []
    },
  }
})
vi.mock('react', () => ({ useRef: hooks.useRef, useEffect: hooks.useEffect }))

import { type HazeOptions, useHaze } from '@/hooks/useHaze'
import { MAX_CAMERA_HEIGHT_M } from '@/utils/naturalSky'

const { _shadersGlobeFS: GLOBE_FS } = Cesium as unknown as { _shadersGlobeFS: string }

const OPTIONS: HazeOptions = {
  sunElevation: 0,
  cloudCover: 0,
  airportElevationM: null,
  viewMode: '3d',
  isFogTuned: false,
}

function fakeViewer() {
  const state = { destroyed: false }
  const stages: Cesium.PostProcessStage[] = []
  const counts = { added: 0 }
  const tiles: { materialUniformMap: Record<string, () => unknown> | undefined } = { materialUniformMap: undefined }
  const scene = {
    context: { uniformState: { sunDirectionWC: new Cesium.Cartesian3(0, -1, 0) } },
    frameState: { frameNumber: 0 },
    globe: {
      enableLighting: true,
      showWaterEffect: false,
      _surfaceShaderSet: { baseFragmentShaderSource: { sources: [GLOBE_FS] } },
      _surface: { _tileProvider: tiles },
    },
    mode: Cesium.SceneMode.SCENE3D,
    logarithmicDepthBuffer: true,
    camera: {
      positionWC: Cesium.Cartesian3.fromDegrees(0, 0, 60),
      positionCartographic: { height: 60 },
    },
    fog: { renderable: true },
    preRender: new Cesium.Event(),
    postProcessStages: {
      add: (stage: Cesium.PostProcessStage) => {
        counts.added++
        stages.push(stage)
        return stage
      },
      remove: (stage: Cesium.PostProcessStage) => {
        if (state.destroyed) throw new Error('This object was destroyed')
        stages.splice(stages.indexOf(stage), 1)
      },
    },
  }
  return { counts, scene, stages, state, tiles, viewer: { isDestroyed: () => state.destroyed, scene } }
}

type FakeViewer = ReturnType<typeof fakeViewer>

function render(viewer: object | null, change: Partial<HazeOptions> = {}): void {
  hooks.begin()
  // biome-ignore lint/correctness/useHookAtTopLevel: driven by the minimal renderer above, one render per call
  useHaze(viewer as Cesium.Viewer | null, { ...OPTIONS, ...change })
}

function drawFrame({ scene }: FakeViewer): void {
  scene.frameState.frameNumber++
  scene.preRender.raiseEvent()
}

beforeEach(() => {
  hooks.unmount()
})

describe('useHaze', () => {
  it("draws in the 3D view and takes the place of CesiumJS's fog", () => {
    const fake = fakeViewer()
    render(fake.viewer)
    drawFrame(fake)
    expect(fake.stages[0].enabled).toBe(true)
    expect(fake.scene.fog.renderable).toBe(false)
  })

  it.each<[string, boolean, Partial<HazeOptions>, Partial<FakeViewer['scene']>]>([
    ["the sun's height is unknown", false, { sunElevation: null }, {}],
    ['the view is top-down', false, { viewMode: 'topdown' }, {}],
    ['there is no logarithmic depth buffer', true, {}, { logarithmicDepthBuffer: false }],
    ['the scene is not the 3D globe', true, {}, { mode: Cesium.SceneMode.SCENE2D }],
    [
      "the camera is above our own sky's limit",
      false,
      {},
      { camera: { positionWC: new Cesium.Cartesian3(), positionCartographic: { height: MAX_CAMERA_HEIGHT_M + 1 } } },
    ],
  ])("is off while %s, and CesiumJS's fog is drawn: %s", (_reason, isFogDrawn, change, scene) => {
    const fake = fakeViewer()
    render(fake.viewer)
    drawFrame(fake)
    render(fake.viewer, change)
    Object.assign(fake.scene, scene)
    drawFrame(fake)
    expect(fake.stages[0].enabled).toBe(false)
    expect(fake.scene.fog.renderable).toBe(isFogDrawn)
  })

  it("writes CesiumJS's fog off once, however often the view is switched", () => {
    const fake = fakeViewer()
    const written: boolean[] = []
    let value = true
    Object.defineProperty(fake.scene.fog, 'renderable', {
      get: () => value,
      set: (next: boolean) => {
        value = next
        written.push(next)
      },
    })
    for (const viewMode of ['3d', 'topdown', '3d'] as const) {
      render(fake.viewer, { viewMode })
      drawFrame(fake)
      drawFrame(fake)
    }
    expect(written).toEqual([false])
  })

  it('draws the fog only while METAR visibility tunes it', () => {
    const fake = fakeViewer()
    for (const isFogTuned of [false, true, false]) {
      render(fake.viewer, { isFogTuned })
      drawFrame(fake)
      expect(fake.scene.fog.renderable).toBe(isFogTuned)
    }
  })

  it('leaves the fog that METAR visibility tunes drawn', () => {
    const fake = fakeViewer()
    render(fake.viewer, { isFogTuned: true })
    drawFrame(fake)
    expect(fake.stages[0].enabled).toBe(true)
    expect(fake.scene.fog.renderable).toBe(true)
  })

  it('adds its stage once, however often it is switched', () => {
    const fake = fakeViewer()
    for (const viewMode of ['3d', 'topdown', '3d'] as const) {
      render(fake.viewer, { viewMode })
      drawFrame(fake)
    }
    expect(fake.counts.added).toBe(1)
    expect(fake.stages[0].enabled).toBe(true)
  })

  it("removes its stage and gives CesiumJS's fog back when it ends", () => {
    const fake = fakeViewer()
    render(fake.viewer)
    drawFrame(fake)
    hooks.unmount()
    expect(fake.stages).toHaveLength(0)
    expect(fake.scene.fog.renderable).toBe(true)
    drawFrame(fake)
    expect(fake.scene.fog.renderable).toBe(true)
  })

  it('ends in a destroyed viewer without a throw', () => {
    const fake = fakeViewer()
    render(fake.viewer)
    fake.state.destroyed = true
    expect(() => hooks.unmount()).not.toThrow()
  })

  it('does nothing without a viewer', () => {
    expect(() => render(null)).not.toThrow()
  })
})

describe('the mirror in the water', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('is switched on once and follows the inputs of a later render', () => {
    const fake = fakeViewer()
    render(fake.viewer)
    drawFrame(fake)
    const uniforms = fake.tiles.materialUniformMap
    expect(fake.scene.globe.showWaterEffect).toBe(true)
    expect(uniforms?.u_seaMirror()).toBe(1)

    render(fake.viewer, { viewMode: 'topdown', cloudCover: 0.5 })
    drawFrame(fake)
    expect(fake.scene.globe.showWaterEffect).toBe(true)
    expect(fake.tiles.materialUniformMap).toBe(uniforms)
    expect(uniforms?.u_seaMirror()).toBe(0)
  })

  it("leaves CesiumJS's water off when its shader cannot be changed", () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    const fake = fakeViewer()
    fake.scene.globe._surfaceShaderSet.baseFragmentShaderSource.sources = ['void main() {}']
    render(fake.viewer)
    expect(error).toHaveBeenCalledTimes(1)
    expect(fake.scene.globe.showWaterEffect).toBe(false)
    expect(fake.tiles.materialUniformMap).toBeUndefined()
  })

  it('is switched off when it ends', () => {
    const fake = fakeViewer()
    render(fake.viewer)
    hooks.unmount()
    expect(fake.scene.globe.showWaterEffect).toBe(false)
  })
})
