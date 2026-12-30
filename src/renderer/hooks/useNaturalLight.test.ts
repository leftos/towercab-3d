import * as Cesium from 'cesium'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

/** Drives the hook without a DOM: effects keep their deps and cleanup by call order and run after each render. */
const hookState = vi.hoisted(() => {
  type Effect = () => (() => void) | undefined
  const slots: { deps: unknown[]; cleanup: (() => void) | undefined }[] = []
  const state = {
    index: 0,
    useEffect(effect: Effect, deps: unknown[]) {
      const at = state.index++
      const before = slots[at]
      if (before?.deps.every((value, i) => Object.is(value, deps[i]))) return
      before?.cleanup?.()
      slots[at] = { deps, cleanup: effect() }
    },
    unmount() {
      for (const { cleanup } of slots.splice(0)) cleanup?.()
    },
  }
  return state
})

vi.mock('react', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react')>()),
  useEffect: hookState.useEffect,
}))

import { useNaturalLight } from '@/hooks/useNaturalLight'
import { groundTint, type OutsideLight } from '@/utils/naturalLight'

const DAY: OutsideLight = { sunHeight: null, cloudCover: 1, nightFloor: 0.16 }
const DUSK: OutsideLight = { sunHeight: -6, cloudCover: 0, nightFloor: 0.16 }
const NIGHT: OutsideLight = { sunHeight: -18, cloudCover: 0, nightFloor: 0.16 }

/** The ground's share of its linear light at DUSK. */
const DUSK_SHARE = 0.263164

/** What CesiumJS's neutral tone mapping makes of a grey. */
const toneMapped = (grey: number) => grey - (grey < 0.08 ? grey - 6.25 * grey * grey : 0.04)

/** The shares of its linear light a middle tone is drawn at in HDR, channel by channel. */
const drawnInHdr = (light: Cesium.Light) => colorOf(light).map((factor) => toneMapped(0.17 * factor) / toneMapped(0.17))

/** The colour a light holds, channel by channel. */
const colorOf = (light: Cesium.Light) => [light.color.red, light.color.green, light.color.blue]

const luminance = ([red, green, blue]: number[]) => 0.2126 * red + 0.7152 * green + 0.0722 * blue

function fakeViewer(isHdrSupported: boolean) {
  let isDestroyed = false
  const light = new Cesium.SunLight()
  const requestRender = vi.fn()
  const moon = new Cesium.Moon({ textureUrl: 'moon.jpg' })
  const scene = { light, highDynamicRange: isHdrSupported, requestRender, moon }
  const viewer = { isDestroyed: () => isDestroyed, scene }
  const destroy = () => {
    isDestroyed = true
  }
  return { viewer: viewer as unknown as Cesium.Viewer, light, moon, requestRender, destroy }
}

/** The colour of the moon's own material in CesiumJS, by which it multiplies the picture of the moon. */
function moonColor(moon: Cesium.Moon): number[] {
  const { _ellipsoidPrimitive } = moon as unknown as { _ellipsoidPrimitive: { material: Cesium.Material } }
  const { red, green, blue, alpha } = _ellipsoidPrimitive.material.uniforms.color
  return [red, green, blue, alpha]
}

/** What the moon's shader makes of a white spot in full sun, channel by channel: its material by the scene's light. */
const drawnMoon = ({ moon, light }: ReturnType<typeof fakeViewer>) =>
  colorOf(light).map((channel, i) => channel * light.intensity * moonColor(moon)[i])

/** One render of a component that calls the hook. */
function useRendered(viewer: Cesium.Viewer | null, light: OutsideLight, hdr: boolean) {
  hookState.index = 0
  useNaturalLight(viewer, light, hdr)
}

let fake: ReturnType<typeof fakeViewer>

beforeAll(() => {
  const { setBaseUrl } = Cesium.buildModuleUrl as unknown as { setBaseUrl: (url: string) => void }
  setBaseUrl('http://localhost/')
  // The browser classes CesiumJS tells a material's values from, which Node lacks.
  for (const name of ['HTMLCanvasElement', 'HTMLImageElement', 'ImageBitmap', 'OffscreenCanvas']) {
    vi.stubGlobal(name, class {})
  }
})

afterAll(() => vi.unstubAllGlobals())

beforeEach(() => {
  fake = fakeViewer(true)
})

afterEach(() => hookState.unmount())

describe('useNaturalLight', () => {
  it.each([true, false])('draws the ground as it is in the light of day, HDR %s', (hdr) => {
    useRendered(fake.viewer, DAY, hdr)
    for (const channel of colorOf(fake.light)) expect(channel).toBeCloseTo(1, 12)
    expect(fake.light.intensity).toBe(1)
  })

  it('draws the ground at its tinted share of linear light in HDR, after the tone mapping', () => {
    useRendered(fake.viewer, DUSK, true)
    const drawn = drawnInHdr(fake.light)
    expect(luminance(drawn)).toBeCloseTo(DUSK_SHARE, 5)
    groundTint(-6).forEach((channel, i) => {
      expect(drawn[i]).toBeCloseTo(channel * DUSK_SHARE, 5)
    })
  })

  it('gives display codes the factor that brings a middle tone to the share without HDR', () => {
    useRendered(fake.viewer, DUSK, false)
    const linear = (code: number) => ((code + 0.055) / 1.055) ** 2.4
    const middle = 1.055 * 0.17 ** (1 / 2.4) - 0.055
    const drawn = colorOf(fake.light).map((factor) => linear(factor * middle) / 0.17)
    expect(luminance(drawn)).toBeCloseTo(DUSK_SHARE, 5)
  })

  it('takes a graphics card without HDR as drawing without it', () => {
    useRendered(fake.viewer, DUSK, false)
    const without = colorOf(fake.light)
    hookState.unmount()
    const unsupported = fakeViewer(false)
    useRendered(unsupported.viewer, DUSK, true)
    expect(colorOf(unsupported.light)).toEqual(without)
  })

  it('writes the light again when HDR is switched, and not without a change', () => {
    useRendered(fake.viewer, DUSK, false)
    const [before] = colorOf(fake.light)
    fake.requestRender.mockClear()
    useRendered(fake.viewer, DUSK, false)
    expect(fake.requestRender).not.toHaveBeenCalled()

    useRendered(fake.viewer, DUSK, true)
    expect(fake.light.color.red).toBeLessThan(before)
    expect(fake.requestRender).toHaveBeenCalledTimes(1)
    useRendered(fake.viewer, DUSK, false)
    expect(fake.light.color.red).toBe(before)
  })

  it('darkens as clouds come', () => {
    useRendered(fake.viewer, DUSK, true)
    useRendered(fake.viewer, { ...DUSK, cloudCover: 1 }, true)
    expect(luminance(drawnInHdr(fake.light))).toBeCloseTo(0.23635, 5)
  })

  it('puts back white at the strength it found when it unmounts', () => {
    fake.light.intensity = 1.7
    useRendered(fake.viewer, DUSK, false)
    useRendered(fake.viewer, DAY, true)
    useRendered(fake.viewer, DUSK, true)
    hookState.unmount()
    expect(colorOf(fake.light)).toEqual([1, 1, 1])
    expect(fake.light.intensity).toBe(1.7)
  })

  it('leaves a destroyed viewer alone', () => {
    useRendered(null, DUSK, false)
    useRendered(fake.viewer, DUSK, false)
    const before = colorOf(fake.light)
    fake.destroy()
    hookState.unmount()
    expect(colorOf(fake.light)).toEqual(before)
  })
})

describe('the moon under the dimmed light', () => {
  it.each([true, false])('is drawn as in white light at night, HDR %s', (hdr) => {
    useRendered(fake.viewer, NIGHT, hdr)
    expect(Math.max(...colorOf(fake.light))).toBeLessThan(0.6)
    for (const channel of drawnMoon(fake)) expect(channel).toBeCloseTo(1, 12)
    expect(moonColor(fake.moon)[3]).toBe(1)
  })

  it('stays so when HDR is switched and as the sun moves', () => {
    useRendered(fake.viewer, NIGHT, false)
    useRendered(fake.viewer, NIGHT, true)
    for (const channel of drawnMoon(fake)) expect(channel).toBeCloseTo(1, 12)
    useRendered(fake.viewer, DUSK, true)
    for (const channel of drawnMoon(fake)) expect(channel).toBeCloseTo(1, 12)
  })

  it.each([true, false])('keeps its own colour in the light of day, HDR %s', (hdr) => {
    useRendered(fake.viewer, DAY, hdr)
    for (const channel of moonColor(fake.moon)) expect(channel).toBeCloseTo(1, 12)
  })

  it('gets its own colour back when the hook unmounts', () => {
    useRendered(fake.viewer, NIGHT, false)
    expect(moonColor(fake.moon)[0]).toBeGreaterThan(1)
    hookState.unmount()
    expect(moonColor(fake.moon)).toEqual([1, 1, 1, 1])
  })

  it('is drawn as in white light by a viewer made anew', () => {
    useRendered(fake.viewer, NIGHT, false)
    fake.destroy()
    const next = fakeViewer(true)
    useRendered(next.viewer, NIGHT, false)
    for (const channel of drawnMoon(next)) expect(channel).toBeCloseTo(1, 12)
  })

  it('logs one error when CesiumJS keeps the material elsewhere, and still dims the ground', () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {})
    Object.assign(fake.moon, { _ellipsoidPrimitive: undefined })
    useRendered(fake.viewer, NIGHT, false)
    useRendered(fake.viewer, DUSK, false)
    expect(logged).toHaveBeenCalledTimes(1)
    expect(fake.light.color.red).toBeLessThan(1)
    logged.mockRestore()
  })

  it('may be missing from the scene', () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {})
    Object.assign(fake.viewer.scene, { moon: undefined })
    useRendered(fake.viewer, NIGHT, false)
    hookState.unmount()
    expect(logged).not.toHaveBeenCalled()
    logged.mockRestore()
  })
})
