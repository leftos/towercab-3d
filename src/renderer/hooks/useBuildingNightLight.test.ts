import * as Cesium from 'cesium'
import { describe, expect, it, vi } from 'vitest'
import { useBuildingNightLight } from '@/hooks/useBuildingNightLight'
import { cabNightFactor } from '@/utils/nightBrightness'

// Run the hook's effect at once: the repo has no React renderer for tests, and the effect is the behaviour under test.
vi.mock('react', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react')>()),
  useEffect: (effect: () => void) => effect(),
}))

const LIGHT = { color: new Cesium.Color(0.9, 0.8, 0.7, 1), intensity: 2 }
const NIGHT = { sunElevation: -20, lightingEnabled: true, nightDarkeningEnabled: false, nightDarkeningIntensity: 0.7 }
const DAY = { sunElevation: 20, lightingEnabled: true, nightDarkeningEnabled: false, nightDarkeningIntensity: 0.7 }

function fakeViewer(): Cesium.Viewer {
  return { isDestroyed: () => false, scene: { light: LIGHT } } as unknown as Cesium.Viewer
}

function fakeTileset(): Cesium.Cesium3DTileset {
  return {
    lightColor: undefined,
    imageBasedLighting: { imageBasedLightingFactor: new Cesium.Cartesian2(1, 1) },
    isDestroyed: () => false,
  } as unknown as Cesium.Cesium3DTileset
}

describe('useBuildingNightLight', () => {
  it('cuts direct light and keeps ambient light at night with night darkening off', () => {
    const viewer = fakeViewer()
    const tileset = fakeTileset()

    useBuildingNightLight(viewer, tileset, NIGHT)

    expect(tileset.lightColor?.x).toBe(0)
    expect(tileset.lightColor?.y).toBe(0)
    expect(tileset.lightColor?.z).toBe(0)
    expect(tileset.imageBasedLighting.imageBasedLightingFactor.x).toBe(1)
    expect(tileset.imageBasedLighting.imageBasedLightingFactor.y).toBe(1)
  })

  it('dims ambient light by the night darkening factor when night darkening is on', () => {
    const viewer = fakeViewer()
    const tileset = fakeTileset()

    useBuildingNightLight(viewer, tileset, { ...NIGHT, nightDarkeningEnabled: true })

    const factor = cabNightFactor(-20, 0.7, true)
    expect(tileset.imageBasedLighting.imageBasedLightingFactor.x).toBe(factor)
    expect(tileset.imageBasedLighting.imageBasedLightingFactor.y).toBe(factor)
  })

  it('keeps full scene light and ambient light by day', () => {
    const viewer = fakeViewer()
    const tileset = fakeTileset()
    useBuildingNightLight(viewer, tileset, NIGHT)

    useBuildingNightLight(viewer, tileset, DAY)

    expect(tileset.lightColor?.x).toBeCloseTo(1.8, 12)
    expect(tileset.lightColor?.y).toBeCloseTo(1.6, 12)
    expect(tileset.lightColor?.z).toBeCloseTo(1.4, 12)
    expect(tileset.imageBasedLighting.imageBasedLightingFactor.x).toBe(1)
    expect(tileset.imageBasedLighting.imageBasedLightingFactor.y).toBe(1)
  })

  it('applies the factors to a tileset that arrives after the sun elevation', () => {
    const viewer = fakeViewer()
    useBuildingNightLight(viewer, null, NIGHT)

    const tileset = fakeTileset()
    useBuildingNightLight(viewer, tileset, NIGHT)

    expect(tileset.lightColor?.x).toBe(0)
    expect(tileset.lightColor?.y).toBe(0)
    expect(tileset.lightColor?.z).toBe(0)
    expect(tileset.imageBasedLighting.imageBasedLightingFactor.x).toBe(1)
    expect(tileset.imageBasedLighting.imageBasedLightingFactor.y).toBe(1)
  })
})
