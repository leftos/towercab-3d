import { describe, expect, it } from 'vitest'
import { filmIsLit, filmLightMaps, filmRelight, filmRenewMap } from '../scripts/dev/film/filmLightPage'

class Sampler {
  constructor(readonly filter = 'full picture') {}
}
class Model {
  constructor(
    readonly environmentMapManager: any,
    readonly ready: boolean,
  ) {}
}
class Cesium3DTileset {
  constructor(
    readonly environmentMapManager: any,
    readonly root: object | undefined,
  ) {}
}
const kinds = { Model, Cesium3DTileset }

/** An environment map at rest, with the smaller copies in use as CesiumJS leaves it. */
const mapAtRest = (): any => ({
  enabled: true,
  _shouldReset: false,
  _radianceMapDirty: false,
  _convolutionsCommandsDirty: false,
  _irradianceCommandDirty: false,
  _irradianceTextureDirty: false,
  _sphericalHarmonicCoefficientsDirty: false,
  _radianceMapComputeCommands: [undefined, undefined],
  _convolutionComputeCommands: [undefined],
  radianceCubeMap: { sampler: new Sampler('smaller copies') },
})

const collection = (items: any[], show = true): any => ({ length: items.length, get: (index: number) => items[index], show })

describe('light of a take', () => {
  it('counts an environment map at rest as worked out, and one CesiumJS leaves alone', () => {
    expect(filmIsLit(mapAtRest())).toBe(true)
    expect(filmIsLit({ ...mapAtRest(), enabled: false, _shouldReset: true })).toBe(true)
  })

  it.each([
    { _shouldReset: true },
    { _radianceMapDirty: true },
    { _radianceMapComputeCommands: [undefined, {}] },
    { _convolutionsCommandsDirty: true },
    { _convolutionComputeCommands: [{}] },
    { _irradianceCommandDirty: true },
    { _irradianceTextureDirty: true },
    { _sphericalHarmonicCoefficientsDirty: true },
  ])('does not count a map as worked out with %o', (step) => {
    expect(filmIsLit({ ...mapAtRest(), ...step })).toBe(false)
  })

  it('finds the maps of what is loaded, in collections too, and none that CesiumJS does not update', () => {
    const [inside, tiles, loading, hidden, rootless] = Array.from({ length: 5 }, mapAtRest)
    const scene = collection([
      collection([new Model(inside, true), new Model(loading, false)]),
      new Cesium3DTileset(tiles, {}),
      new Cesium3DTileset(rootless, undefined),
      collection([new Model(hidden, true)], false),
      { show: true },
      undefined,
    ])
    expect(filmLightMaps(scene, kinds)).toEqual([inside, tiles])
    expect(filmLightMaps(scene, kinds)[0]).toBe(inside)
  })

  it('has a map worked out anew from the full picture of the sky, also one that has no picture yet', () => {
    const map = mapAtRest()
    filmRenewMap(map)
    expect(map.radianceCubeMap.sampler.filter).toBe('full picture')
    expect(filmIsLit(map)).toBe(false)
    const fresh = { ...mapAtRest(), radianceCubeMap: undefined }
    filmRenewMap(fresh)
    expect(fresh._shouldReset).toBe(true)
  })

  it('refuses a map whose fields are not those it knows', () => {
    expect(() => filmRenewMap({ enabled: true })).toThrow('not as expected')
  })

  it('fails as hung, with the number of models, when the light is never worked out', async () => {
    let nowMs = 0
    const rt = {
      scene: { primitives: collection([new Model(mapAtRest(), true)]) },
      helpers: kinds,
      pause: async (ms: number) => {
        nowMs += ms
      },
    }
    await expect(filmRelight({ rt, now: () => nowMs }, 2000)).rejects.toThrow('hung: the light of 1 model(s)')
  })
})
