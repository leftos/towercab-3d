import { describe, expect, it } from 'vitest'
import type { LoadedScenery, LoadedSceneryModel } from '@/types/mod'
import { hiddenBuildingKeys } from '@/utils/sceneryHiding'

function model(id: string, replacesKeys: string[]): LoadedSceneryModel {
  return { id, isTower: false, modelUrl: `${id}.glb`, lat: 0, lon: 0, height: 0, rotation: 0, scale: 1, replacesKeys }
}

const SCENERY: LoadedScenery = {
  icao: 'KSFO',
  modId: 'mods/scenery/ksfo',
  official: false,
  models: [model('a', ['w1', 'w2']), model('b', ['w2', 'r3'])],
  cameraPosition: null,
  removesKeys: ['w90'],
  replacedByTowerMod: ['w80'],
}

function hidden(scenery: LoadedScenery | null, drawn: boolean, loaded: string[]): string[] {
  return [...hiddenBuildingKeys(scenery, drawn, new Set(loaded))].sort()
}

describe('hiddenBuildingKeys', () => {
  it('hides nothing without scenery, or where no 3D buildings are drawn', () => {
    expect(hidden(null, true, [])).toEqual([])
    expect(hidden(SCENERY, false, ['a'])).toEqual([])
  })

  it('hides the removed buildings and those a tower mod stands in for before any model loads', () => {
    expect(hidden(SCENERY, true, [])).toEqual(['w80', 'w90'])
  })

  it('also hides what a loaded model replaces, and leaves what an unloaded or failed one does', () => {
    expect(hidden(SCENERY, true, ['b'])).toEqual(['r3', 'w2', 'w80', 'w90'])
  })

  it('brings the keys of a removed model back', () => {
    expect(hidden(SCENERY, true, ['a', 'b'])).toEqual(['r3', 'w1', 'w2', 'w80', 'w90'])
    expect(hidden(SCENERY, true, ['b'])).not.toContain('w1')
  })

  it('hides a building two models name once either has loaded', () => {
    expect(hidden(SCENERY, true, ['a'])).toContain('w2')
    expect(hidden(SCENERY, true, ['b'])).toContain('w2')
  })

  it('hides the removed buildings of scenery with no models', () => {
    expect(hidden({ ...SCENERY, models: [], replacedByTowerMod: [] }, true, [])).toEqual(['w90'])
  })
})
