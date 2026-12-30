import type * as Cesium from 'cesium'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { SkySource } from '@/utils/naturalSky'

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

const skies = vi.hoisted(() => [] as { original: unknown; source: SkySource; released: number }[])
vi.mock('@/utils/naturalSky', () => ({
  NaturalSky: class {
    released = 0
    constructor(
      readonly original: unknown,
      readonly source: SkySource,
    ) {
      skies.push(this)
    }
    release(): void {
      this.released++
    }
  },
}))

import { useNaturalSky } from '@/hooks/useNaturalSky'

function fakeViewer() {
  const original = { name: "CesiumJS's sky" }
  const state = { destroyed: false }
  const sun = { show: true }
  const viewer = { isDestroyed: () => state.destroyed, scene: { skyAtmosphere: original as unknown, sun } }
  return { original, state, sun, viewer }
}

function render(
  viewer: object | null,
  sunElevation: number | null,
  isOvercast = false,
  elevationM: number | null = null,
): void {
  hooks.begin()
  // biome-ignore lint/correctness/useHookAtTopLevel: driven by the minimal renderer above, one render per call
  useNaturalSky(viewer as Cesium.Viewer | null, sunElevation, isOvercast, elevationM)
}

beforeEach(() => {
  hooks.unmount()
  skies.length = 0
})

describe('useNaturalSky', () => {
  it("puts one sky in the place of CesiumJS's and keeps it as the sun moves", () => {
    const { original, viewer } = fakeViewer()
    render(viewer, null)
    render(viewer, 12)
    render(viewer, 11)
    expect(skies).toHaveLength(1)
    expect(viewer.scene.skyAtmosphere).toBe(skies[0])
    expect(skies[0].original).toBe(original)
  })

  it("tells the sky whether the sun's height is known", () => {
    const { viewer } = fakeViewer()
    render(viewer, null)
    expect(skies[0].source.isSunKnown()).toBe(false)
    render(viewer, 0)
    expect(skies[0].source.isSunKnown()).toBe(true)
  })

  it('hides the sun under an overcast that comes and goes', () => {
    const { viewer } = fakeViewer()
    render(viewer, 12)
    const { source } = skies[0]
    expect(source.isSunShown()).toBe(true)
    render(viewer, 12, true)
    expect(source.isSunShown()).toBe(false)
    render(viewer, 12, false)
    expect(source.isSunShown()).toBe(true)
  })

  it("shows and hides CesiumJS's sun as the sky asks", () => {
    const { sun, viewer } = fakeViewer()
    render(viewer, 12)
    const { source } = skies[0]
    source.showEngineSun(false)
    expect(sun.show).toBe(false)
    source.showEngineSun(true)
    expect(sun.show).toBe(true)
  })

  it.each([
    ['shown with a clear sky', false, true],
    ['hidden under an overcast', true, false],
  ])("leaves CesiumJS's sun %s when it ends", (_name, isOvercast, shown) => {
    const { sun, viewer } = fakeViewer()
    render(viewer, 12, isOvercast)
    skies[0].source.showEngineSun(!shown)
    hooks.unmount()
    expect(sun.show).toBe(shown)
  })

  it("tells the sky the airport's elevation as the airport is switched", () => {
    const { viewer } = fakeViewer()
    render(viewer, 12, false, 1640)
    const { source } = skies[0]
    expect(source.airportElevationM()).toBe(1640)
    render(viewer, 12, false, 4)
    expect(source.airportElevationM()).toBe(4)
    expect(skies).toHaveLength(1)
  })

  it('follows high dynamic range as it is switched in a running view', () => {
    const { viewer } = fakeViewer()
    const scene: { skyAtmosphere: unknown; highDynamicRange?: boolean } = viewer.scene
    render(viewer, 12)
    const { source } = skies[0]
    expect(source.isHdr()).toBe(false)
    scene.highDynamicRange = true
    expect(source.isHdr()).toBe(true)
    scene.highDynamicRange = false
    expect(source.isHdr()).toBe(false)
  })

  it('puts the original back when it ends with a live viewer', () => {
    const { original, viewer } = fakeViewer()
    render(viewer, 12)
    hooks.unmount()
    expect(viewer.scene.skyAtmosphere).toBe(original)
    expect(skies[0].released).toBe(1)
  })

  it('leaves a destroyed viewer alone, whose scene has destroyed both skies', () => {
    const { state, viewer } = fakeViewer()
    render(viewer, 12)
    state.destroyed = true
    hooks.unmount()
    expect(viewer.scene.skyAtmosphere).toBe(skies[0])
    expect(skies[0].released).toBe(0)
  })

  it('stands in for the original again on a second mount', () => {
    const { original, viewer } = fakeViewer()
    render(viewer, 12)
    hooks.unmount()
    render(viewer, 12)
    expect(skies).toHaveLength(2)
    expect(skies[1].original).toBe(original)
    expect(viewer.scene.skyAtmosphere).toBe(skies[1])
  })

  it('does nothing without a viewer or without a sky to stand in for', () => {
    render(null, 12)
    render({ isDestroyed: () => false, scene: { skyAtmosphere: undefined } }, 12)
    expect(skies).toHaveLength(0)
  })
})
