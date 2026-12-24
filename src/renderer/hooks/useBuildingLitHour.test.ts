import * as Cesium from 'cesium'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * Drives `useBuildingLitHour` without a DOM: react's hooks are replaced by a minimal renderer
 * that keeps effect deps by call order and runs the queued effects after each render.
 */
const hookState = vi.hoisted(() => {
  interface Slot {
    deps?: unknown[]
    cleanup?: (() => void) | undefined
  }
  const slots: Slot[] = []
  let effects: Array<() => void> = []
  let index = 0
  const depsChanged = (a: unknown[] | undefined, b: unknown[] | undefined) =>
    !a || !b || a.length !== b.length || a.some((value, i) => !Object.is(value, b[i]))
  const slot = (): Slot => {
    if (!slots[index]) slots[index] = {}
    return slots[index++]
  }
  return {
    begin() {
      index = 0
      effects = []
    },
    runEffects() {
      const queued = effects.splice(0)
      for (const run of queued) run()
    },
    reset() {
      slots.length = 0
      index = 0
      effects = []
    },
    unmount() {
      for (const target of slots) {
        target.cleanup?.()
        target.cleanup = undefined
      }
    },
    useEffect(fn: () => (() => void) | undefined, deps?: unknown[]) {
      const target = slot()
      if (!depsChanged(target.deps, deps)) return
      target.deps = deps
      effects.push(() => {
        target.cleanup?.()
        target.cleanup = fn() ?? undefined
      })
    },
  }
})

vi.mock('react', () => {
  const api = {
    useEffect: (fn: () => (() => void) | undefined, deps?: unknown[]) => hookState.useEffect(fn, deps),
  }
  return { ...api, default: api }
})

import { type BuildingLitHourClock, useBuildingLitHour } from '@/hooks/useBuildingLitHour'

interface FakeViewer {
  isDestroyed: () => boolean
  scene: { postRender: Cesium.Event }
  camera: { positionCartographic: Cesium.Cartographic }
  clock: { currentTime: Cesium.JulianDate }
}

function fakeViewer(start: string, lon = 0): FakeViewer {
  return {
    isDestroyed: () => false,
    scene: { postRender: new Cesium.Event() },
    camera: { positionCartographic: Cesium.Cartographic.fromDegrees(lon, 0) },
    clock: { currentTime: Cesium.JulianDate.fromDate(new Date(start)) },
  }
}

function fakeTileset() {
  const setUniform = vi.fn()
  const tileset = {
    isDestroyed: () => false,
    customShader: { setUniform },
  } as unknown as Cesium.Cesium3DTileset
  return { tileset, setUniform }
}

const UTC = { tz: 'UTC', lon: 0 }
const KSFO = { tz: 'America/Los_Angeles', lon: -122.375 }

function render(viewer: FakeViewer, tileset: Cesium.Cesium3DTileset | null, clock: BuildingLitHourClock): void {
  hookState.begin()
  // biome-ignore lint/correctness/useHookAtTopLevel: driven by the minimal renderer above, one render per call
  useBuildingLitHour(viewer as unknown as Cesium.Viewer, tileset, clock)
  hookState.runEffects()
}

function lastHour(setUniform: ReturnType<typeof vi.fn>): number | undefined {
  const call = setUniform.mock.calls.at(-1)
  return call?.[1] as number | undefined
}

let now = 1_000_000

beforeEach(() => {
  hookState.unmount()
  hookState.reset()
  now = 1_000_000
  vi.spyOn(Date, 'now').mockImplementation(() => now)
})

afterEach(() => {
  hookState.unmount()
  vi.restoreAllMocks()
})

describe('useBuildingLitHour', () => {
  it('sets the hour on a tileset that arrives after the airport', () => {
    const viewer = fakeViewer('2026-06-15T19:00:00Z')
    const { tileset, setUniform } = fakeTileset()

    render(viewer, null, { airport: KSFO, fixedHour: null })
    expect(setUniform).not.toHaveBeenCalled()

    render(viewer, tileset, { airport: KSFO, fixedHour: null })

    expect(setUniform).toHaveBeenCalledTimes(1)
    expect(setUniform).toHaveBeenCalledWith('u_localHour', 12)
  })

  it("uses the slider's hour in fixed time", () => {
    const viewer = fakeViewer('2026-06-15T19:00:00Z')
    const { tileset, setUniform } = fakeTileset()

    render(viewer, tileset, { airport: KSFO, fixedHour: 22 })

    expect(setUniform).toHaveBeenCalledWith('u_localHour', 22)
  })

  it('updates after a clock jump', () => {
    const viewer = fakeViewer('2026-06-15T12:00:00Z')
    const { tileset, setUniform } = fakeTileset()
    render(viewer, tileset, { airport: UTC, fixedHour: null })
    expect(lastHour(setUniform)).toBe(12)

    viewer.clock.currentTime = Cesium.JulianDate.fromDate(new Date('2026-06-15T15:00:00Z'))
    viewer.scene.postRender.raiseEvent()

    expect(lastHour(setUniform)).toBe(15)
  })

  it('updates once the interval has passed, and not before', () => {
    const viewer = fakeViewer('2026-06-15T12:00:00Z')
    const { tileset, setUniform } = fakeTileset()
    const start = now
    render(viewer, tileset, { airport: UTC, fixedHour: null })
    expect(setUniform).toHaveBeenCalledTimes(1)

    // 60 s on the clock: a minute boundary crossed, but not a jump over the 60 s threshold.
    viewer.clock.currentTime = Cesium.JulianDate.fromDate(new Date('2026-06-15T12:01:00Z'))
    now = start + 29_999
    viewer.scene.postRender.raiseEvent()
    expect(setUniform).toHaveBeenCalledTimes(1)

    now = start + 30_000
    viewer.scene.postRender.raiseEvent()
    expect(setUniform).toHaveBeenCalledTimes(2)
    expect(lastHour(setUniform)).toBeCloseTo(12 + 1 / 60, 10)
  })

  it("uses the camera's longitude with no airport", () => {
    const viewer = fakeViewer('2026-06-15T12:00:00Z', -120)
    const { tileset, setUniform } = fakeTileset()

    render(viewer, tileset, { airport: null, fixedHour: null })

    expect(lastHour(setUniform)).toBe(4)
  })

  it('stops listening on unmount', () => {
    const viewer = fakeViewer('2026-06-15T12:00:00Z')
    const { tileset, setUniform } = fakeTileset()
    render(viewer, tileset, { airport: UTC, fixedHour: null })

    render(viewer, tileset, { airport: UTC, fixedHour: 5 })
    expect(viewer.scene.postRender.numberOfListeners).toBe(1)

    hookState.unmount()
    expect(viewer.scene.postRender.numberOfListeners).toBe(0)

    viewer.clock.currentTime = Cesium.JulianDate.fromDate(new Date('2026-06-15T18:00:00Z'))
    viewer.scene.postRender.raiseEvent()
    expect(setUniform).toHaveBeenCalledTimes(2)
  })
})
