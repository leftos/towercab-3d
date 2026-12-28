import { describe, expect, it } from 'vitest'
import { withCabPlacement } from '@/utils/cabPlacementEdit'

const CAB = { lat: 37.62, lon: -122.32, height: 12, rotation: 45 }
const CAMERA = { lat: 37.621, lon: -122.321, height: 60, heading: 270, heightAboveGround: 55 }

function model(id: string, role: string) {
  return { id, role, modelFile: `${id}.glb`, position: { lat: 37.6, lon: -122.3, height: 1, rotation: 2 } }
}

/** A package with a tower, a terminal and a cab, and keys the edit knows nothing about */
function fullManifest() {
  return {
    type: 'scenery',
    version: '1.0.0',
    description: 'A tower and its cab',
    models: [model('tower', 'tower'), { id: 'terminal', modelFile: 'terminal.glb' }, model('cab', 'cab')],
    cameraPosition: { lat: 37.6, lon: -122.3, height: 20, heading: 90, heightAboveGround: 15, pitch: -3 },
    removes: ['way/1'],
    custom: { kept: true },
  }
}

describe('withCabPlacement', () => {
  it('moves only the cab and keeps everything else', () => {
    const manifest = fullManifest()

    const moved = withCabPlacement(manifest, 'cab', CAB, CAMERA)

    const models = moved.models as unknown[]
    expect(models).toHaveLength(3)
    for (const index of [0, 1]) expect(models[index]).toBe(manifest.models[index])
    expect(models[2]).toEqual({ ...manifest.models[2], position: CAB })
    expect(moved.cameraPosition).toEqual({ ...CAMERA, pitch: -3 })
    expect(moved).toMatchObject({
      version: '1.0.0',
      description: 'A tower and its cab',
      removes: ['way/1'],
      custom: { kept: true },
    })
    expect(Object.keys(moved)).toEqual(Object.keys(manifest))
  })

  it('gives a cab-only package without a camera one as its last key', () => {
    const manifest = { type: 'scenery', models: [model('cab', 'cab')], version: '2' }

    const moved = withCabPlacement(manifest, 'cab', CAB, CAMERA)

    expect(moved.cameraPosition).toEqual(CAMERA)
    expect(Object.keys(moved)).toEqual(['type', 'models', 'version', 'cameraPosition'])
  })

  it('drops an old height above ground when the new camera has none', () => {
    const moved = withCabPlacement(fullManifest(), 'cab', CAB, { ...CAMERA, heightAboveGround: null })

    expect(moved.cameraPosition).not.toHaveProperty('heightAboveGround')
  })

  it("keeps a position's unknown key", () => {
    const cab = model('cab', 'cab')
    const manifest = { models: [{ ...cab, position: { ...cab.position, note: 'roof' } }] }

    const moved = withCabPlacement(manifest, 'cab', CAB, CAMERA)

    expect((moved.models as { position: unknown }[])[0].position).toEqual({ ...CAB, note: 'roof' })
  })

  it('leaves its input as it was', () => {
    const manifest = fullManifest()
    const before = structuredClone(manifest)

    withCabPlacement(manifest, 'cab', CAB, { ...CAMERA, heightAboveGround: null })

    expect(manifest).toEqual(before)
  })

  it.each([null, 'text', 3, []])('refuses %j as a manifest', (manifest) => {
    expect(() => withCabPlacement(manifest, 'cab', CAB, CAMERA)).toThrow('manifest.json is not an object')
  })

  it.each([{}, { models: 'cab' }, { models: [model('cab', 'tower')] }])(
    'refuses %j, which has no such cab',
    (manifest) => {
      expect(() => withCabPlacement(manifest, 'cab', CAB, CAMERA)).toThrow('manifest.json has no cab named "cab"')
    },
  )
})
