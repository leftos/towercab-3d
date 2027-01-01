import { describe, expect, it } from 'vitest'
import { resolveScenery } from '@/services/sceneryResolution'
import type { SceneryModelEntry, SceneryModManifest } from '@/types/mod'

function manifestWith(changes: Partial<SceneryModelEntry>): SceneryModManifest {
  const position = { lat: 39.86, lon: -104.67, height: 0, rotation: 0 }
  const model = { id: 'tug', modelFile: 'tug.glb', scale: 1, position, replaces: [], ...changes }
  return { type: 'scenery', name: 'KDEN', author: 'x', version: '1', airport: 'KDEN', models: [model], removes: [] }
}

describe('resolveScenery', () => {
  it.each([
    ['is silent', {}, undefined],
    ['says true', { takesSnow: true }, true],
    ['says false', { takesSnow: false }, false],
  ])('passes on whether a model takes snow where the manifest %s', (_what, changes, expected) => {
    const [model] = resolveScenery(manifestWith(changes), { id: 'm', path: 'mods/m' }).models
    expect(model.takesSnow).toBe(expected)
    expect('takesSnow' in model).toBe(expected !== undefined)
  })
})
