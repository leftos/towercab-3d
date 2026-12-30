import * as Cesium from 'cesium'
import { describe, expect, it, vi } from 'vitest'
import { SCENERY_NIGHT_REFLECTION, SCENERY_NIGHT_SKY_ABOVE, SCENERY_NIGHT_SKY_SIDE } from '@/constants'
import { useBuildingNightLight } from '@/hooks/useBuildingNightLight'
import { groundShareIn, groundTint, type OutsideLight } from '@/utils/naturalLight'
import { applySceneryLight } from '@/utils/sceneryLight'

// Run the hook's effect at once: the repo has no React renderer for tests, and the effect is the behaviour under test.
vi.mock('react', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react')>()),
  useEffect: (effect: () => void) => effect(),
}))

const NIGHT: OutsideLight = { sunHeight: -20, cloudCover: 0, nightFloor: 0.16 }
const DAY: OutsideLight = { sunHeight: 30, cloudCover: 0, nightFloor: 0.16 }

/** The part of its ambient light by day a building keeps at NIGHT. */
const NIGHT_AMBIENT = 0.562515

function fakeViewer(): Cesium.Viewer {
  // The light the ground takes at night, which no building may read.
  const light = { color: new Cesium.Color(0.4, 0.4, 0.5, 1), intensity: 1 }
  const scene = { light, postRender: new Cesium.Event(), requestRender: () => {} }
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
function modelSky(light: OutsideLight): Cesium.Cartesian3[] | undefined {
  const { tileset, sky } = skyTileset()
  applySceneryLight(tileset, light)
  return sky()
}

function fakeTileset(): Cesium.Cesium3DTileset {
  return {
    lightColor: undefined,
    imageBasedLighting: { imageBasedLightingFactor: new Cesium.Cartesian2(1, 1) },
    isDestroyed: () => false,
  } as unknown as Cesium.Cesium3DTileset
}

/** A tileset with a facade shader, and the uniforms written on it. */
function facadeTileset() {
  const set = new Map<string, unknown>()
  const customShader = { setUniform: (name: string, value: unknown) => set.set(name, value) }
  return {
    tileset: Object.assign(fakeTileset(), { customShader: customShader as unknown as Cesium.CustomShader }),
    set,
  }
}

describe('useBuildingNightLight', () => {
  it('cuts direct light and darkens ambient light at night', () => {
    const tileset = fakeTileset()

    useBuildingNightLight(fakeViewer(), tileset, NIGHT)

    expect(tileset.lightColor).toEqual(new Cesium.Cartesian3(0, 0, 0))
    const { x, y } = tileset.imageBasedLighting.imageBasedLightingFactor
    expect(x).toBeCloseTo(NIGHT_AMBIENT, 5)
    expect(y).toBeCloseTo(NIGHT_AMBIENT * SCENERY_NIGHT_REFLECTION, 5)
  })

  it('darkens under clouds', () => {
    const tileset = fakeTileset()

    useBuildingNightLight(fakeViewer(), tileset, { sunHeight: 0, cloudCover: 1, nightFloor: 0.16 })

    expect(tileset.imageBasedLighting.imageBasedLightingFactor.x).toBeCloseTo(1.079195, 5)
  })

  it('gives the full light of day by day, whatever light the scene holds', () => {
    const viewer = fakeViewer()
    const tileset = fakeTileset()
    useBuildingNightLight(viewer, tileset, NIGHT)

    useBuildingNightLight(viewer, tileset, DAY)

    expect(tileset.lightColor).toEqual(new Cesium.Cartesian3(2, 2, 2))
    expect(tileset.imageBasedLighting.imageBasedLightingFactor.x).toBe(1)
    expect(tileset.imageBasedLighting.imageBasedLightingFactor.y).toBe(1)
  })

  it('applies the factors to a tileset that arrives after the light outside', () => {
    const viewer = fakeViewer()
    useBuildingNightLight(viewer, null, NIGHT)

    const tileset = fakeTileset()
    useBuildingNightLight(viewer, tileset, NIGHT)

    expect(tileset.lightColor).toEqual(new Cesium.Cartesian3(0, 0, 0))
    expect(tileset.imageBasedLighting.imageBasedLightingFactor.x).toBeCloseTo(NIGHT_AMBIENT, 5)
  })

  it('gives the tileset the greyed sky of a scenery model by day', () => {
    const { tileset, sky } = skyTileset()

    useBuildingNightLight(fakeViewer(), tileset, DAY)

    expect(sky()).toEqual(modelSky(DAY))
    const blueness = (c: Cesium.Cartesian3) => c.z - c.x
    expect(blueness(sky()![0])).toBeCloseTo(blueness(blueSky()[0]) / 2, 12)
  })

  it('gives the night sky the colour of the ground’s light at dusk', () => {
    // Before its map is built the tileset has the grey night sky alone.
    const { tileset, sky } = skyTileset(
      Cesium.DynamicEnvironmentMapManager.DEFAULT_SPHERICAL_HARMONIC_COEFFICIENTS.slice(),
    )

    useBuildingNightLight(fakeViewer(), tileset, { sunHeight: -6, cloudCover: 0, nightFloor: 0.16 })

    const [red, green, blue] = groundTint(-6)
    const first = sky()?.[0]
    expect(first?.x).toBeCloseTo(SCENERY_NIGHT_SKY_SIDE * red, 9)
    expect(first?.y).toBeCloseTo(SCENERY_NIGHT_SKY_SIDE * green, 9)
    expect(first?.z).toBeCloseTo(SCENERY_NIGHT_SKY_SIDE * blue, 9)
  })

  it('gives the tileset the night sky at night, in the colour of the ground’s light', () => {
    const { tileset, sky } = skyTileset()

    useBuildingNightLight(fakeViewer(), tileset, NIGHT)

    const side = SCENERY_NIGHT_SKY_SIDE
    const above = SCENERY_NIGHT_SKY_ABOVE - SCENERY_NIGHT_SKY_SIDE
    const [red, , blue] = groundTint(-20)
    expect(sky()?.[0].x).toBeCloseTo(side * red, 12)
    expect(sky()?.[0].z).toBeCloseTo(side * blue, 12)
    expect(sky()?.[1].x).toBeCloseTo(above * red, 12)
    expect(sky()?.[1].z).toBeCloseTo(above * blue, 12)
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
    expect(array).toEqual(modelSky(DAY))
  })

  it.each<[OutsideLight, number]>([
    [{ sunHeight: 10, cloudCover: 1, nightFloor: 0.16 }, 1],
    [{ sunHeight: null, cloudCover: 0, nightFloor: 0.16 }, 0],
  ])('tells the facade shader the light of %o', (light, nightOn) => {
    const { tileset, set } = facadeTileset()

    useBuildingNightLight(fakeViewer(), tileset, light)

    expect(set.get('u_dayShare')).toBe(groundShareIn(light))
    expect(set.get('u_nightOn')).toBe(nightOn)
  })

  it('gives the facade shader the full light of day while the sun is unknown', () => {
    const { tileset, set } = facadeTileset()

    useBuildingNightLight(fakeViewer(), tileset, { sunHeight: null, cloudCover: 0, nightFloor: 0.16 })

    expect(set.get('u_dayShare')).toBe(1)
  })

  it('writes the facade shader’s light again when the light changes', () => {
    const viewer = fakeViewer()
    const { tileset, set } = facadeTileset()
    useBuildingNightLight(viewer, tileset, { sunHeight: null, cloudCover: 0, nightFloor: 0.16 })

    useBuildingNightLight(viewer, tileset, NIGHT)

    expect(set.get('u_dayShare')).toBe(groundShareIn(NIGHT))
    expect(set.get('u_nightOn')).toBe(1)
  })

  it('lights a tileset that has no facade shader', () => {
    expect(() => useBuildingNightLight(fakeViewer(), fakeTileset(), DAY)).not.toThrow()
  })

  it('cuts the tileset’s reflections at night and not by day', () => {
    const { tileset } = skyTileset()
    const { imageBasedLighting } = tileset

    useBuildingNightLight(fakeViewer(), tileset, DAY)
    expect(tileset.imageBasedLighting.imageBasedLightingFactor.y).toBe(1)

    useBuildingNightLight(fakeViewer(), tileset, NIGHT)
    expect(imageBasedLighting.imageBasedLightingFactor.y).toBeCloseTo(NIGHT_AMBIENT * SCENERY_NIGHT_REFLECTION, 5)
  })
})
