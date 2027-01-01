import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { parseSceneryManifest } from '../src/renderer/utils/sceneryManifest'

function model(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return { id: 'tower', modelFile: 'tower.glb', position: { lat: 37.6, lon: -122.3 }, ...overrides }
}

function manifest(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return { type: 'scenery', name: 'KSFO', author: 'x', version: '1.0.0', airport: 'ksfo', models: [model()], ...overrides }
}

function errorsOf(raw: unknown): string[] {
  const parsed = parseSceneryManifest(raw)
  return parsed.ok ? [] : parsed.errors
}

describe('parseSceneryManifest', () => {
  it('fills in the defaults', () => {
    const parsed = parseSceneryManifest(manifest({ cameraPosition: { lat: 37.6, lon: -122.3, height: 60 } }))
    expect(parsed).toEqual({
      ok: true,
      manifest: {
        type: 'scenery',
        name: 'KSFO',
        author: 'x',
        version: '1.0.0',
        airport: 'KSFO',
        models: [
          {
            id: 'tower',
            modelFile: 'tower.glb',
            scale: 1,
            position: { lat: 37.6, lon: -122.3, height: 0, rotation: 0 },
            replaces: [],
          },
        ],
        removes: [],
        cameraPosition: { lat: 37.6, lon: -122.3, height: 60, heading: 0 },
      },
    })
  })

  it("keeps a camera's height above ground, and adds none", () => {
    const cameraPosition = { lat: 37.6, lon: -122.3, height: 60, heightAboveGround: 63, heading: 90 }
    const parsed = parseSceneryManifest(manifest({ cameraPosition }))
    expect(parsed.ok && parsed.manifest.cameraPosition).toEqual(cameraPosition)
    const { heightAboveGround: _dropped, ...byField } = cameraPosition
    const without = parseSceneryManifest(manifest({ cameraPosition: byField }))
    expect(without.ok && Object.keys(without.manifest.cameraPosition ?? {})).not.toContain('heightAboveGround')
  })

  it.each([
    [Number.NaN, 'NaN'],
    [Number.POSITIVE_INFINITY, 'Infinity'],
  ])('refuses a camera with height above ground %s', (heightAboveGround, shown) => {
    const cameraPosition = { lat: 37.6, lon: -122.3, height: 60, heightAboveGround }
    expect(errorsOf(manifest({ cameraPosition }))).toEqual([`cameraPosition.heightAboveGround: ${shown} is not a number`])
  })

  it('keeps every value given', () => {
    const entry = model({
      role: 'tower',
      modelFile: 'models/Tower.GLTF',
      scale: 0.5,
      position: { lat: 1, lon: 2, height: -3, rotation: 90 },
      replaces: ['way/123', 'relation/456'],
    })
    const parsed = parseSceneryManifest(manifest({ description: 'd', models: [entry], removes: ['way/550704745'] }))
    expect(parsed.ok && parsed.manifest.description).toBe('d')
    expect(parsed.ok && parsed.manifest.models).toEqual([entry])
    expect(parsed.ok && parsed.manifest.removes).toEqual(['way/550704745'])
  })

  it('reads a cab beside a tower, or alone', () => {
    const tower = model({ role: 'tower' })
    const cab = model({ id: 'cab', role: 'cab' })
    for (const models of [[tower, cab], [cab]]) {
      const parsed = parseSceneryManifest(manifest({ models }))
      expect(parsed.ok && parsed.manifest.models.map((entry) => entry.role)).toEqual(models.map((entry) => entry.role))
    }
  })

  it("reads a model's flashing light", () => {
    for (const flashesPerMinute of [30, 60]) {
      const flashingLight = { material: 'obstruction_light', flashesPerMinute }
      const parsed = parseSceneryManifest(manifest({ models: [model({ flashingLight })] }))
      expect(parsed.ok && parsed.manifest.models[0].flashingLight).toEqual(flashingLight)
    }
  })

  it('refuses a flashing light with no material or a rate out of range', () => {
    expect(errorsOf(manifest({ models: [model({ flashingLight: { flashesPerMinute: 30 } })] }))).toEqual([
      'models[0].flashingLight.material: missing, must be text',
    ])
    expect(errorsOf(manifest({ models: [model({ flashingLight: { material: 'lamp' } })] }))).toEqual([
      'models[0].flashingLight.flashesPerMinute: missing, must be a number above 0 and at most 60',
    ])
    for (const flashesPerMinute of [0, 61, '30']) {
      expect(
        errorsOf(manifest({ models: [model({ flashingLight: { material: 'lamp', flashesPerMinute } })] })),
      ).toEqual([
        `models[0].flashingLight.flashesPerMinute: ${JSON.stringify(flashesPerMinute)} is not a number above 0 and at most 60`,
      ])
    }
  })

  it('refuses two models that flash different materials of one file', () => {
    const sameMaterial = [
      model({ flashingLight: { material: 'lamp', flashesPerMinute: 30 } }),
      model({ id: 'b', modelFile: 'tower.glb', flashingLight: { material: 'lamp', flashesPerMinute: 60 } }),
    ]
    const oneSteady = [
      model({ flashingLight: { material: 'lamp', flashesPerMinute: 30 } }),
      model({ id: 'b', modelFile: 'tower.glb' }),
    ]
    for (const models of [sameMaterial, oneSteady]) {
      expect(parseSceneryManifest(manifest({ models })).ok).toBe(true)
    }
    const different = [
      model({ flashingLight: { material: 'lamp', flashesPerMinute: 30 } }),
      model({ id: 'b', modelFile: 'tower.glb', flashingLight: { material: 'beacon', flashesPerMinute: 30 } }),
    ]
    expect(errorsOf(manifest({ models: different }))).toEqual([
      'models[1].flashingLight.material: "beacon" differs from the one models[0] flashes in the same file',
    ])
  })

  it.each([
    ['a non-object', [], 'manifest: [] is not an object'],
    ['a missing name', manifest({ name: undefined }), 'name: missing, must be text'],
    ['a wrongly typed author', manifest({ author: 7 }), 'author: 7 is not text'],
    ['a wrongly typed version', manifest({ version: 1 }), 'version: 1 is not text'],
    ['a missing airport', manifest({ airport: undefined }), 'airport: missing, must be 3 or 4 letters or digits'],
    ['a long airport', manifest({ airport: 'KSFOX' }), 'airport: "KSFOX" is not 3 or 4 letters or digits'],
    ['missing models', manifest({ models: undefined }), 'models: missing, must be a non-empty list'],
    ['no models', manifest({ models: [] }), 'models: [] is not a non-empty list'],
    ['a model that is no object', manifest({ models: ['x'] }), 'models[0]: "x" is not an object'],
    ['removes that is no list', manifest({ removes: 'way/1' }), 'removes: "way/1" is not a list'],
    [
      'a malformed removed id',
      manifest({ removes: ['way/1', 'way-12'] }),
      'removes[1]: "way-12" is not way/<number> or relation/<number>',
    ],
    ['a camera without height', manifest({ cameraPosition: { lat: 1, lon: 2 } }), 'cameraPosition.height: missing, must be a number'],
  ])('refuses %s', (_name, raw, message) => {
    expect(errorsOf(raw)).toEqual([message])
  })

  it.each([
    [{ id: undefined }, 'id: missing, must be text'],
    [{ role: 'gate' }, 'role: "gate" is not "tower" or "cab"'],
    [{ scale: 0 }, 'scale: 0 is not a number above 0'],
    [{ scale: Number.POSITIVE_INFINITY }, 'scale: Infinity is not a number above 0'],
    [{ scale: '1' }, 'scale: "1" is not a number above 0'],
    [{ position: undefined }, 'position: missing, must be an object'],
    [{ position: { lat: 90.1, lon: 0 } }, 'position.lat: 90.1 is not a number from -90 to 90'],
    [{ position: { lat: 0, lon: -181 } }, 'position.lon: -181 is not a number from -180 to 180'],
    [{ position: { lat: Number.NaN, lon: 0 } }, 'position.lat: NaN is not a number from -90 to 90'],
    [{ replaces: 'way/1' }, 'replaces: "way/1" is not a list'],
    [{ replaces: ['way/1', 'way-12'] }, 'replaces[1]: "way-12" is not way/<number> or relation/<number>'],
    [{ replaces: ['node/12'] }, 'replaces[0]: "node/12" is not way/<number> or relation/<number>'],
  ])('refuses a model with %j', (overrides, message) => {
    expect(errorsOf(manifest({ models: [model(overrides)] }))).toEqual([`models[0].${message}`])
  })

  it.each(['tower.obj', '/tower.glb', 'C:/tower.glb', 'a\\tower.glb', '../tower.glb', 'a/../../tower.glb', ''])(
    'refuses the model file %j',
    (modelFile) => {
      expect(errorsOf(manifest({ models: [model({ modelFile })] }))).toEqual([
        `models[0].modelFile: ${JSON.stringify(modelFile)} is not a .glb or .gltf file inside the mod folder`,
      ])
    },
  )

  it('refuses a model id or the tower role used twice', () => {
    const models = [model({ role: 'tower' }), model({ role: 'tower' })]
    expect(errorsOf(manifest({ models }))).toEqual([
      'models[1].id: "tower" is already used by models[0]',
      'models[1].role: "tower" is already used by models[0]',
    ])
  })

  it('refuses a building named by two models, or by a model and removes', () => {
    const models = [model({ replaces: ['way/1', 'way/2'] }), model({ id: 'b', replaces: ['relation/1', 'way/2'] })]
    expect(errorsOf(manifest({ models, removes: ['way/3', 'relation/1'] }))).toEqual([
      'models[1].replaces[1]: "way/2" is already used by models[0]',
      'removes[1]: "relation/1" is already used by models[1]',
    ])
  })

  it('keeps the parts of buildings a model replaces, and adds none', () => {
    const part = { id: 'relation/9077350', lat: 40.645819, lon: -73.777588 }
    const partsOf = (overrides: Record<string, unknown>) => {
      const parsed = parseSceneryManifest(manifest({ models: [model(overrides)] }))
      if (!parsed.ok) throw new Error(parsed.errors.join('; '))
      return parsed.manifest.models[0]
    }
    expect(partsOf({ replacesParts: [{ ...part, note: 'x' }] }).replacesParts).toEqual([part])
    expect(Object.keys(partsOf({}))).not.toContain('replacesParts')
  })

  it('keeps whether a model takes snow, and adds nothing where the manifest is silent', () => {
    const modelOf = (overrides: Record<string, unknown>) => {
      const parsed = parseSceneryManifest(manifest({ models: [model(overrides)] }))
      if (!parsed.ok) throw new Error(parsed.errors.join('; '))
      return parsed.manifest.models[0]
    }
    expect(modelOf({ takesSnow: false }).takesSnow).toBe(false)
    expect(modelOf({ takesSnow: true }).takesSnow).toBe(true)
    expect(Object.keys(modelOf({}))).not.toContain('takesSnow')
  })

  it('lists every bad field', () => {
    expect(errorsOf(manifest({ name: 1, models: [model(), model({ id: 'b', scale: -1 })] }))).toEqual([
      'name: 1 is not text',
      'models[1].scale: -1 is not a number above 0',
    ])
  })
})

interface ManifestCase {
  name: string
  manifest: unknown
  errors: string[]
}

describe('manifest cases shared with the Python checker', () => {
  const cases = JSON.parse(
    readFileSync(resolve(__dirname, 'fixtures/scenery-manifest-cases.json'), 'utf8'),
  ) as ManifestCase[]

  it.each(cases)('$name', (entry) => {
    expect(errorsOf(entry.manifest)).toEqual(entry.errors)
  })
})

describe("a model's author", () => {
  const AUTHOR_ERROR = 'is not a text of 1 to 60 characters'
  const authorOf = (author: string) => {
    const parsed = parseSceneryManifest(manifest({ models: [model({ author })] }))
    return parsed.ok ? parsed.manifest.models[0].author : parsed.errors
  }

  it('is trimmed, and kept at 1 and 60 characters', () => {
    expect(authorOf(' DN ')).toBe('DN')
    for (const author of ['a', 'a'.repeat(60)]) expect(authorOf(author)).toBe(author)
  })

  it('may be missing', () => {
    expect(errorsOf(manifest())).toEqual([])
  })

  it('trims what JavaScript trims: the byte order mark, not the next line character', () => {
    expect(authorOf('\uFEFFDN\uFEFF')).toBe('DN')
    expect(authorOf('\u0085DN')).toBe('\u0085DN')
    expect(errorsOf(manifest({ models: [model({ author: '\uFEFF' })] }))).toHaveLength(1)
  })

  it.each(['', '   ', 'a'.repeat(61), 'a\nb', 5, null])('refuses %j', (author) => {
    expect(errorsOf(manifest({ models: [model({ author })] }))).toEqual([
      `models[0].author: ${JSON.stringify(author)} ${AUTHOR_ERROR}`,
    ])
  })
})
