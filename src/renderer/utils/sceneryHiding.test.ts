import { describe, expect, it } from 'vitest'
import type { LoadedScenery, LoadedSceneryModel } from '@/types/mod'
import { hiddenBuildingKeys, hiddenBuildingParts } from '@/utils/sceneryHiding'

const MOD = 'mods/scenery/ksfo'

function model(id: string, replacesKeys: string[], modId = MOD): LoadedSceneryModel {
  const place = { lat: 0, lon: 0, height: 0, rotation: 0, scale: 1 }
  const names = { id, modId, key: `${modId}/${id}`, isTower: false, isCab: false }
  return { ...names, ...place, modelUrl: `${id}.glb`, replacesKeys }
}

const SCENERY: LoadedScenery = {
  icao: 'KSFO',
  modId: MOD,
  official: false,
  models: [model('a', ['w1', 'w2']), model('b', ['w2', 'r3'])],
  cameraPosition: null,
  groundPlace: null,
  removesKeys: ['w90'],
}

function hidden(scenery: LoadedScenery | null, drawn: boolean, loaded: string[]): string[] {
  return [...hiddenBuildingKeys(scenery, drawn, new Set(loaded.map((id) => `${MOD}/${id}`)))].sort()
}

describe('hiddenBuildingKeys', () => {
  it('hides nothing without scenery, or where no 3D buildings are drawn', () => {
    expect(hidden(null, true, [])).toEqual([])
    expect(hidden(SCENERY, false, ['a'])).toEqual([])
  })

  it('hides the removed buildings before any model loads', () => {
    expect(hidden(SCENERY, true, [])).toEqual(['w90'])
  })

  it('also hides what a loaded model replaces, and leaves what an unloaded or failed one does', () => {
    expect(hidden(SCENERY, true, ['b'])).toEqual(['r3', 'w2', 'w90'])
  })

  it('brings the keys of a removed model back', () => {
    expect(hidden(SCENERY, true, ['a', 'b'])).toEqual(['r3', 'w1', 'w2', 'w90'])
    expect(hidden(SCENERY, true, ['b'])).not.toContain('w1')
  })

  it('hides a building two models name once either has loaded', () => {
    expect(hidden(SCENERY, true, ['a'])).toContain('w2')
    expect(hidden(SCENERY, true, ['b'])).toContain('w2')
  })

  it('hides the removed buildings of scenery with no models', () => {
    expect(hidden({ ...SCENERY, models: [] }, true, [])).toEqual(['w90'])
  })

  it('tells apart two models of one id from two packages', () => {
    const models = [model('tower', ['w1'], 'mods/a'), model('tower', ['w2'], 'mods/b')]
    expect(models[0].key).not.toBe(models[1].key)
    const both = { ...SCENERY, models, removesKeys: [] }
    expect([...hiddenBuildingKeys(both, true, new Set([models[0].key]))]).toEqual(['w1'])
  })
})

describe('hiddenBuildingParts', () => {
  const [ONE, OTHER] = [40.1, 40.2].map((lat) => ({ key: 'r9', lat, lon: -73 }))
  const models = [
    { ...model('a', ['w1']), replacesParts: [ONE] },
    { ...model('b', []), replacesParts: [OTHER] },
  ]
  const WITH_PARTS = { ...SCENERY, models: [...models, model('c', ['w3'])] }
  const partsOf = (scenery: LoadedScenery | null, drawn: boolean, loaded: string[]) =>
    hiddenBuildingParts(scenery, drawn, new Set(loaded.map((id) => `${MOD}/${id}`)))

  it('hides no part without scenery, or where no 3D buildings are drawn', () => {
    expect(partsOf(null, true, ['a'])).toEqual([])
    expect(partsOf(WITH_PARTS, false, ['a'])).toEqual([])
  })

  it('hides the parts of the models that can draw alone, never the whole building', () => {
    expect(partsOf(WITH_PARTS, true, [])).toEqual([])
    expect(partsOf(WITH_PARTS, true, ['b', 'c'])).toEqual([OTHER])
    expect(partsOf(WITH_PARTS, true, ['a', 'b'])).toEqual([ONE, OTHER])
    expect(hidden(WITH_PARTS, true, ['a', 'b'])).toEqual(['w1', 'w90'])
  })
})
