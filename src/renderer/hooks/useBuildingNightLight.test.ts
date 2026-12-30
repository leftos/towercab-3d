import * as Cesium from 'cesium'
import { describe, expect, it, vi } from 'vitest'
import { SCENERY_NIGHT_REFLECTION, SCENERY_NIGHT_SKY_ABOVE, SCENERY_NIGHT_SKY_SIDE } from '@/constants'
import { useBuildingNightLight } from '@/hooks/useBuildingNightLight'
import { cabNightFactor } from '@/utils/nightBrightness'
import { applySceneryLight } from '@/utils/sceneryLight'

// Run the hook's effect at once: the repo has no React renderer for tests, and the effect is the behaviour under test.
vi.mock('react', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react')>()),
  useEffect: (effect: () => void) => effect(),
}))

const LIGHT = { color: new Cesium.Color(0.9, 0.8, 0.7, 1), intensity: 2 }
const NIGHT = { sunElevation: -20, lightingEnabled: true, nightDarkeningEnabled: false, nightDarkeningIntensity: 0.7 }
const DAY = { sunElevation: 20, lightingEnabled: true, nightDarkeningEnabled: false, nightDarkeningIntensity: 0.7 }

function fakeViewer(): Cesium.Viewer {
  const scene = { light: LIGHT, postRender: new Cesium.Event(), requestRender: () => {} }
  return { isDestroyed: () => false, scene } as unknown as Cesium.Viewer
}

/** A sky as CesiumJS's map gives it: blue above, grey below. */
const blueSky = () =>
  Array.from({ length: 9 }, (_, i) => new Cesium.Cartesian3(0.01 * (i + 1), 0.012 * (i + 1), 0.016 * (i + 1)))

/** A tileset with its own environment map, and the harmonics written on it. */
function skyTileset(own: Cesium.Cartesian3[] = blueSky()) {
  const tileset = {
    lightColor: undefined,
    environmentMapManager: { sphericalHarmonicCoefficients: own },
    imageBasedLighting: {
      imageBasedLightingFactor: new Cesium.Cartesian2(1, 1),
      sphericalHarmonicCoefficients: undefined as Cesium.Cartesian3[] | undefined,
    },
    isDestroyed: () => false,
  }
  return {
    tileset: tileset as unknown as Cesium.Cesium3DTileset,
    manager: tileset.environmentMapManager,
    sky: () => tileset.imageBasedLighting.sphericalHarmonicCoefficients,
  }
}

/** The harmonics a scenery model under the same sky is given. */
function modelSky(sunElevation: number): Cesium.Cartesian3[] | undefined {
  const { tileset, sky } = skyTileset()
  applySceneryLight(tileset, fakeViewer().scene, sunElevation, NIGHT)
  return sky()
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
    expect(tileset.imageBasedLighting.imageBasedLightingFactor.y).toBeCloseTo(SCENERY_NIGHT_REFLECTION, 12)
  })

  it('dims ambient light by the night darkening factor when night darkening is on', () => {
    const viewer = fakeViewer()
    const tileset = fakeTileset()

    useBuildingNightLight(viewer, tileset, { ...NIGHT, nightDarkeningEnabled: true })

    const factor = cabNightFactor(-20, 0.7, true)
    expect(tileset.imageBasedLighting.imageBasedLightingFactor.x).toBe(factor)
    expect(tileset.imageBasedLighting.imageBasedLightingFactor.y).toBeCloseTo(factor * SCENERY_NIGHT_REFLECTION, 12)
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
    expect(tileset.imageBasedLighting.imageBasedLightingFactor.y).toBeCloseTo(SCENERY_NIGHT_REFLECTION, 12)
  })

  it('gives the tileset the greyed sky of a scenery model by day', () => {
    const { tileset, sky } = skyTileset()

    useBuildingNightLight(fakeViewer(), tileset, DAY)

    expect(sky()).toEqual(modelSky(DAY.sunElevation))
    const blueness = (c: Cesium.Cartesian3) => c.z - c.x
    expect(blueness(sky()![0])).toBeCloseTo(blueness(blueSky()[0]) / 2, 12)
  })

  it('gives the tileset the grey night sky at night', () => {
    const { tileset, sky } = skyTileset()

    useBuildingNightLight(fakeViewer(), tileset, NIGHT)

    const side = SCENERY_NIGHT_SKY_SIDE
    const above = SCENERY_NIGHT_SKY_ABOVE - SCENERY_NIGHT_SKY_SIDE
    expect(sky()?.[0]).toEqual(new Cesium.Cartesian3(side, side, side))
    expect(sky()?.[1].x).toBeCloseTo(above, 12)
    expect(sky()?.[1].z).toBeCloseTo(above, 12)
  })

  it('writes the sky again after the tileset’s map is rebuilt', () => {
    const viewer = fakeViewer()
    const { tileset, manager, sky } = skyTileset()
    useBuildingNightLight(viewer, tileset, DAY)
    const before = sky()![0].x

    manager.sphericalHarmonicCoefficients = blueSky().map((c) => Cesium.Cartesian3.multiplyByScalar(c, 2, c))
    viewer.scene.postRender.raiseEvent()

    expect(sky()![0].x).toBeGreaterThan(before)
  })

  it('writes the defaults by day while the map is not built, and the map into the same array once it is', () => {
    const viewer = fakeViewer()
    const defaults = Cesium.DynamicEnvironmentMapManager.DEFAULT_SPHERICAL_HARMONIC_COEFFICIENTS
    const { tileset, manager, sky } = skyTileset(defaults.slice())
    useBuildingNightLight(viewer, tileset, DAY)
    const array = sky()
    expect(array).toEqual(defaults)

    manager.sphericalHarmonicCoefficients = blueSky()
    viewer.scene.postRender.raiseEvent()

    expect(sky()).toBe(array)
    expect(array).toEqual(modelSky(DAY.sunElevation))
  })

  it('cuts the tileset’s reflections at night and not by day', () => {
    const { tileset } = skyTileset()
    const { imageBasedLighting } = tileset

    useBuildingNightLight(fakeViewer(), tileset, DAY)
    expect(tileset.imageBasedLighting.imageBasedLightingFactor.y).toBe(1)

    useBuildingNightLight(fakeViewer(), tileset, NIGHT)
    expect(imageBasedLighting.imageBasedLightingFactor.y).toBeCloseTo(SCENERY_NIGHT_REFLECTION, 12)
  })
})
