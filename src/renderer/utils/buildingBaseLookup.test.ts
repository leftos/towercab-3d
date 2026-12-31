import * as Cesium from 'cesium'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  BUILDING_LOOKUP_BUILD_BUDGET_MS,
  FACE_BUILD_CHUNK_PLANE_TESTS,
  FACE_BUILD_CHUNK_TRIANGLES,
  FACE_LINK_CHUNK_WORK,
} from '@/constants'
import {
  attachBuildingLookup,
  BUILDING_FACES_SAMPLER,
  BUILDING_LOOKUP_DEFINE,
  BUILDING_LOOKUP_SAMPLER,
  computeFeatureStats,
  emptyFaceTexels,
  emptyLookupTexels,
  type FeatureProperties,
  featureGroundOffset,
  featureHash,
  featureKey,
  fillTwins,
  getTileFeatureStats,
  glslBuildingLookupRead,
  installBuildingLookupStage,
  LOOKUP_ROW_GROUND,
  LOOKUP_ROW_TOP,
  lookupTexels,
} from '@/utils/buildingBaseLookup'
import { FaceBuilder, type FaceStepWork } from '@/utils/buildingFaces'
import { type PrimitiveGeometry, readTileGeometry } from '@/utils/buildingGeometryRead'
import {
  BOX_TRIANGLES,
  ENU,
  type FakeContext,
  fakeContext,
  fakeModel,
  farOrigin,
  prismGeometry,
  regularPolygon,
} from '@/utils/buildingLookupFakes.test-support'
import { PACK_HASH_STATES } from '@/utils/buildingStyle'

// The module again with a per-tile face cap of 8, for the cap warning's test.
vi.doMock('@/constants', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/constants')>()),
  FACES_PER_TILE_MAX: 8,
}))
vi.resetModules()
const smallFaceCap = await import('@/utils/buildingBaseLookup')
vi.doUnmock('@/constants')

interface Box {
  id: number
  x: [number, number]
  y: [number, number]
  z: [number, number]
}

function geometry(boxes: readonly Box[]): PrimitiveGeometry {
  const positions: number[] = []
  const featureIds: number[] = []
  const indices: number[] = []
  for (const { id, x, y, z } of boxes) {
    const first = featureIds.length
    for (const zz of z) {
      positions.push(x[0], y[0], zz, x[1], y[0], zz, x[1], y[1], zz, x[0], y[1], zz)
    }
    featureIds.push(...Array<number>(8).fill(id))
    indices.push(...BOX_TRIANGLES.map((index) => index + first))
  }
  return {
    positions: new Float32Array(positions),
    featureIds: new Float32Array(featureIds),
    indices: new Uint16Array(indices),
    modelMatrix: ENU,
  }
}

const TERMINAL: Box = { id: 0, x: [0, 10], y: [0, 20], z: [5, 17] }
const TOWER: Box = { id: 1, x: [30, 40], y: [0, 5], z: [0, 30] }
const SHED: Box = { id: 2, x: [50, 60], y: [0, 10], z: [0, 10] }

function properties(values: Record<string, unknown>): FeatureProperties {
  return { getProperty: (name) => values[name] }
}

describe('computeFeatureStats', () => {
  it('takes base, roof and footprint area from a box', () => {
    const stats = computeFeatureStats([geometry([TERMINAL])], 1)

    expect(stats.base[0]).toBeCloseTo(5, 3)
    expect(stats.roof[0]).toBeCloseTo(17, 3)
    expect(stats.area[0]).toBeCloseTo(200, 2)
    expect(stats.hasGeometry[0]).toBe(1)
    expect(stats.baseMC[2]).toBeCloseTo(5, 6)
  })

  it('measures base and roof along the local up of a building about 70 km from the model origin', () => {
    const stats = computeFeatureStats([farOrigin(geometry([{ id: 0, x: [0, 10], y: [0, 20], z: [0, 30] }]))], 1)

    expect(Math.abs(stats.base[0])).toBeLessThan(0.01)
    expect(Math.abs(stats.roof[0] - 30)).toBeLessThan(0.01)
    expect(stats.area[0]).toBeCloseTo(200, 0)
  })

  it('keeps the footprint finite when one vertex is not a number', () => {
    const box = geometry([TERMINAL])
    const positions = box.positions.slice()
    // Vertex 1, a bottom corner: the feature's up comes from vertex 0, and the roof triangles skip it.
    positions[1 * 3 + 2] = Number.NaN

    const stats = computeFeatureStats([{ ...box, positions }], 1)

    expect(stats.area[0]).toBeCloseTo(200, 2)
  })

  it.each([0, 1, 2])(
    'keeps base, roof and up finite when the first vertex coordinate %i is not a number',
    (coordinate) => {
      const clean = computeFeatureStats([geometry([TERMINAL])], 1)
      const box = geometry([TERMINAL])
      const positions = box.positions.slice()
      positions[coordinate] = Number.NaN

      const stats = computeFeatureStats([{ ...box, positions }], 1)

      expect(Number.isFinite(stats.base[0])).toBe(true)
      expect(Number.isFinite(stats.roof[0])).toBe(true)
      expect(Math.abs(stats.base[0] - clean.base[0])).toBeLessThan(1e-3)
      expect(Math.abs(stats.roof[0] - clean.roof[0])).toBeLessThan(1e-3)
      for (let i = 0; i < 3; i++) {
        expect(Number.isFinite(stats.up[i])).toBe(true)
        expect(Math.abs(stats.up[i] - clean.up[i])).toBeLessThan(1e-3)
      }
    },
  )

  it('keeps two features in one buffer apart', () => {
    const stats = computeFeatureStats([geometry([TERMINAL, TOWER])], 2)

    expect([stats.base[0], stats.roof[0], stats.area[0]].map((v) => Number(v.toFixed(2)))).toEqual([5, 17, 200])
    expect([stats.base[1], stats.roof[1], stats.area[1]].map((v) => Number(v.toFixed(2)))).toEqual([0, 30, 50])
    expect(stats.baseMC[3]).toBeGreaterThanOrEqual(30)
  })

  it('leaves a feature with no vertices at zero, and skips ids past the count', () => {
    const stats = computeFeatureStats([geometry([TERMINAL, { ...TOWER, id: 7 }])], 3)

    expect(stats.hasGeometry[2]).toBe(0)
    expect([stats.base[2], stats.roof[2], stats.area[2]]).toEqual([0, 0, 0])
    expect(stats.hasGeometry[1]).toBe(0)
    expect([...lookupTexels(stats).subarray(8, 12)]).toEqual([0, 0, 0, 0])
  })

  /** Feature 0's lean and its dot with north, of a box whose first vertex is on the ellipsoid at a latitude. */
  function leanAt(latitude: number, longitude: number): { length: number; north: number } {
    const box = geometry([{ id: 0, x: [0, 10], y: [0, 20], z: [0, 30] }])
    const site = Cesium.Cartesian3.fromDegrees(longitude, latitude, 0)
    const stats = computeFeatureStats([{ ...box, modelMatrix: Cesium.Transforms.eastNorthUpToFixedFrame(site) }], 1)
    const [x, y, z] = stats.lean
    return { length: Math.hypot(x, y, z), north: x * stats.north[0] + y * stats.north[1] + z * stats.north[2] }
  }

  it('has no lean at 0°N 0°E, where the ellipsoid normal is the geocentric up', () => {
    expect(leanAt(0, 0).length).toBeLessThan(1e-9)
  })

  it('leans by the tangent of the geodetic less the geocentric latitude, away from the equator', () => {
    const { x: equatorial, z: polar } = Cesium.Ellipsoid.WGS84.radii
    const geodetic = Cesium.Math.toRadians(37.618)
    const geocentric = Math.atan((polar / equatorial) ** 2 * Math.tan(geodetic))
    const north = leanAt(37.618, -122.375)
    const south = leanAt(-37.618, -122.375)

    expect(north.length).toBeCloseTo(Math.tan(geodetic - geocentric), 9)
    expect(north.north).toBeGreaterThan(0)
    expect(south.length).toBeCloseTo(north.length, 9)
    expect(south.north).toBeLessThan(0)
  })

  it('keeps a zero lean for a feature without geometry', () => {
    const stats = computeFeatureStats([geometry([TERMINAL])], 2)

    expect([...stats.lean.subarray(3, 6)]).toEqual([0, 0, 0])
  })
})

describe('fillTwins', () => {
  it("gives a vertex-less feature its twin's values, matched by the part's own element id", () => {
    const stats = computeFeatureStats([geometry([TERMINAL])], 3)
    const keys = [
      featureKey(properties({ elementId: 'w1', 'part#elementId': 'w9' })),
      featureKey(properties({ elementId: 'w1', 'part#elementId': 'w9' })),
      featureKey(properties({ elementId: 'w1' })),
    ]

    fillTwins(stats, keys)

    expect(keys).toEqual(['w9', 'w9', 'w1'])
    expect([stats.base[1], stats.roof[1], stats.area[1]]).toEqual([stats.base[0], stats.roof[0], stats.area[0]])
    expect(stats.hasGeometry[1]).toBe(0)
    expect(stats.area[2]).toBe(0)
  })

  it("gives a vertex-less twin its owner's face range, and a keyless feature none", () => {
    const stats = computeFeatureStats([geometry([TERMINAL, TOWER])], 4)
    stats.faceFirst.set([0, 4])
    stats.faceCount.set([4, 6])

    fillTwins(stats, ['w1', 'w2', 'w2', ''])

    expect([stats.faceFirst[2], stats.faceCount[2]]).toEqual([4, 6])
    expect([stats.faceFirst[3], stats.faceCount[3]]).toEqual([0, 0])
    expect([stats.faceFirst[0], stats.faceCount[0]]).toEqual([0, 4])
  })

  it('never matches features without an element id', () => {
    const stats = computeFeatureStats([geometry([TERMINAL])], 2)

    fillTwins(stats, [featureKey(properties({})), featureKey(properties({}))])

    expect(stats.area[1]).toBe(0)
  })
})

describe('featureGroundOffset', () => {
  it("reads a raised part's own min_height, never its parent's", () => {
    expect(
      featureGroundOffset(properties({ 'part#elementId': 'w2', 'part#min_height': '6 m', min_height: '40' })),
    ).toBe(6)
    expect(featureGroundOffset(properties({ 'part#elementId': 'w2', min_height: '40' }))).toBe(0)
    expect(featureGroundOffset(properties({ elementId: 'w3', min_height: 4.5 }))).toBe(4.5)
    expect(featureGroundOffset(properties({ elementId: 'w3', min_height: '-2' }))).toBe(0)
    expect(featureGroundOffset(properties({ 'part#elementId': null, 'part#min_height': '6', min_height: '3' }))).toBe(3)
  })
})

describe('featureHash', () => {
  const at = (latitude: unknown, longitude: unknown) =>
    properties({ 'cesium#latitude': latitude, 'cesium#longitude': longitude })

  it('featureHash is a stable fraction in [0, 1)', () => {
    expect(featureHash(at(37.61568, -122.38905))).toBe(featureHash(at(37.61568, -122.38905)))
    for (let i = 0; i < 20; i++) {
      const hash = featureHash(at(37.6 + i * 1e-3, -122.4 + i * 7e-4))
      expect(hash).toBeGreaterThanOrEqual(0)
      expect(hash).toBeLessThan(1)
    }
    expect(featureHash(at(undefined, -122.38905))).toBe(0)
    expect(featureHash(properties({}))).toBe(0)
  })

  it('floors to the palette state the packed colour carried before the hash moved to the lookup', () => {
    const state = (latitude: number, longitude: number) =>
      Math.floor(featureHash(at(latitude, longitude)) * PACK_HASH_STATES)

    expect(state(37.61568, -122.38905)).toBe(3)
    expect(state(37.72118, -122.22054)).toBe(2)
    expect(state(51.4775, -0.4614)).toBe(0)
  })
})

describe('lookupTexels', () => {
  it('holds row 0 first: the base vertex and the ground offset of each feature', () => {
    const stats = computeFeatureStats([geometry([TERMINAL, TOWER])], 2)
    stats.groundOffset[1] = 6

    const texels = lookupTexels(stats)

    expect(texels).toHaveLength(2 * 8)
    expect(texels[2]).toBeCloseTo(5, 4)
    expect(texels[3]).toBe(0)
    expect(texels[4]).toBeGreaterThanOrEqual(30)
    expect(texels[7]).toBe(6)
  })

  it("holds row 1 after it: each feature's hash and face range, its first channel unused and written 0", () => {
    const stats = computeFeatureStats([geometry([TERMINAL, TOWER])], 3)
    stats.hash.set([0.25, 0.75, 0.25])
    fillTwins(stats, ['w1', 'w2', 'w1'])

    const texels = lookupTexels(stats)
    const row1 = [...texels.subarray(3 * 4)]

    expect(row1).toHaveLength(3 * 4)
    expect(row1[0]).toBe(0)
    expect(row1.slice(1, 4)).toEqual([0.25, 0, 0])
    expect(row1[4]).toBe(0)
    expect(row1.slice(5, 8)).toEqual([0.75, 0, 0])
    expect(row1[8]).toBe(0)
    expect(row1.slice(9, 12)).toEqual([0.25, 0, 0])
  })
})

describe('lookupTexels face range', () => {
  it("writes each feature's first face and face count in row 1", () => {
    const stats = computeFeatureStats([geometry([TERMINAL, TOWER])], 3)
    stats.faceFirst.set([0, 4, 4])
    stats.faceCount.set([4, 6, 0])

    const row1 = [...lookupTexels(stats).subarray(3 * 4)]

    expect([row1[2], row1[3]]).toEqual([0, 4])
    expect([row1[6], row1[7]]).toEqual([4, 6])
    expect([row1[10], row1[11]]).toEqual([4, 0])
  })
})

describe('emptyLookupTexels', () => {
  it('carries the no-lookup sentinels: ground offset -1, an unused 0, hash 0 and face range 0', () => {
    expect([...emptyLookupTexels()]).toEqual([0, 0, 0, -1, 0, 0, 0, 0])
  })
})

interface FakeStage {
  process(renderResources: object, primitive: object, frameState: object): void
}

const PRIVATE = Cesium as unknown as {
  BatchTexturePipelineStage: FakeStage
  ShaderDestination: { FRAGMENT: number }
}

function fakeRenderResources() {
  const model = {
    featureTableId: 0,
    featureTables: [
      {
        featuresLength: 2,
        batchTexture: { textureDimensions: { y: 1 }, textureStep: {}, batchTexture: {}, defaultTexture: {} },
      },
    ],
  }
  return {
    model,
    shaderBuilder: { addUniform: vi.fn(), addDefine: vi.fn() },
    uniformMap: { u_existing: () => 1 } as Record<string, () => unknown>,
  }
}

function processWith(webgl2: boolean) {
  const resources = fakeRenderResources()
  PRIVATE.BatchTexturePipelineStage.process(resources, {}, { context: { webgl2 } })
  return resources
}

describe('installBuildingLookupStage', () => {
  it('wraps BatchTexturePipelineStage.process once, even when a reloaded module installs it again', async () => {
    const original = PRIVATE.BatchTexturePipelineStage.process
    installBuildingLookupStage()
    installBuildingLookupStage()
    vi.resetModules()
    const reloaded = await import('@/utils/buildingBaseLookup')
    const reloadedCesium = (await import('cesium')) as unknown as typeof PRIVATE
    reloaded.installBuildingLookupStage()

    expect(reloadedCesium.BatchTexturePipelineStage).toBe(PRIVATE.BatchTexturePipelineStage)
    const lookupUniforms = processWith(true).shaderBuilder.addUniform.mock.calls.filter(
      (call) => call[1] === BUILDING_LOOKUP_SAMPLER,
    )
    expect(lookupUniforms).toHaveLength(1)
    expect(PRIVATE.BatchTexturePipelineStage.process).not.toBe(original)
  })

  it('binds the lookup to the fragment shader, with its define, keeping the stage’s own uniforms', () => {
    installBuildingLookupStage()
    const fragment = PRIVATE.ShaderDestination.FRAGMENT

    const { shaderBuilder, uniformMap } = processWith(true)

    expect(shaderBuilder.addUniform).toHaveBeenCalledWith('highp sampler2D', BUILDING_LOOKUP_SAMPLER, fragment)
    expect(shaderBuilder.addDefine).toHaveBeenCalledWith(BUILDING_LOOKUP_DEFINE, undefined, fragment)
    expect(Object.keys(uniformMap)).toEqual(
      expect.arrayContaining([BUILDING_LOOKUP_SAMPLER, 'u_existing', 'model_batchTexture']),
    )
  })

  it('binds the face table beside the lookup, once, and nothing on WebGL1', () => {
    installBuildingLookupStage()
    installBuildingLookupStage()
    const fragment = PRIVATE.ShaderDestination.FRAGMENT

    const webgl2 = processWith(true)
    const webgl1 = processWith(false)

    const faceUniforms = webgl2.shaderBuilder.addUniform.mock.calls.filter((call) => call[1] === BUILDING_FACES_SAMPLER)
    expect(faceUniforms).toEqual([['highp sampler2D', BUILDING_FACES_SAMPLER, fragment]])
    expect(BUILDING_FACES_SAMPLER).toBe('tc3d_buildingFaces')
    expect(Object.keys(webgl2.uniformMap)).toEqual(
      expect.arrayContaining([BUILDING_LOOKUP_SAMPLER, BUILDING_FACES_SAMPLER]),
    )
    expect(webgl1.shaderBuilder.addUniform.mock.calls.map((call) => call[1])).not.toContain(BUILDING_FACES_SAMPLER)
    expect(webgl1.uniformMap[BUILDING_FACES_SAMPLER]).toBeUndefined()
  })

  it('binds nothing on WebGL1, where the shader keeps the no-lookup sentinel', () => {
    installBuildingLookupStage()

    const { shaderBuilder, uniformMap } = processWith(false)

    expect(shaderBuilder.addUniform.mock.calls.map((call) => call[1])).not.toContain(BUILDING_LOOKUP_SAMPLER)
    expect(shaderBuilder.addDefine.mock.calls.map((call) => call[0])).not.toContain(BUILDING_LOOKUP_DEFINE)
    expect(uniformMap[BUILDING_LOOKUP_SAMPLER]).toBeUndefined()
  })
})

/** A ready model drawing the terminal box. */
function terminalModel(fake: FakeContext, nodes: 'dense' | 'sparse' = 'dense') {
  return boxesModel(fake, [TERMINAL], nodes)
}

/** A ready model drawing `boxes`. */
function boxesModel(fake: FakeContext, boxes: readonly Box[], nodes: 'dense' | 'sparse' = 'dense') {
  const { positions, featureIds, indices } = geometry(boxes)
  return fakeModel(fake, { positions, featureIds: featureIds as Float32Array, indices: indices as Uint16Array }, nodes)
}

/** A ready model drawing the terminal box in two runtime nodes, the second with `second` as its frame. */
function twoNodeModel(fake: FakeContext, second: Cesium.Matrix4, secondPrimitive?: 'lines') {
  const model = terminalModel(fake)
  const node = model._sceneGraph._runtimeNodes[0]!
  const runtime = node.runtimePrimitives[0]
  const primitive =
    secondPrimitive === 'lines'
      ? { ...runtime.primitive, primitiveType: Cesium.PrimitiveType.LINES }
      : runtime.primitive
  const other = { runtimePrimitives: [{ ...runtime, primitive, drawCommand: { modelMatrix: second } }] }
  return { ...model, _sceneGraph: { _runtimeNodes: [node, other] } }
}

/** A ready model whose one runtime node has no primitives. */
function emptyModel() {
  return { ready: true, _sceneGraph: { _runtimeNodes: [{ runtimePrimitives: [] }] } }
}

/** The terminal box's buffers, typed as a fake model uploads them. */
function terminalBuffers() {
  const { positions, featureIds, indices } = geometry([TERMINAL])
  return { positions, featureIds: featureIds as Float32Array, indices: indices as Uint16Array }
}

describe('readTileGeometry', () => {
  it('reads every vertex a decoded attribute buffer holds, past its glTF accessor count', () => {
    const fake = fakeContext()
    const { positions, featureIds, indices } = terminalBuffers()
    const model = fakeModel(fake, { positions, featureIds, indices })
    // A Draco-decoded attribute keeps its accessor's count while its buffer holds every decoded vertex.
    for (const attribute of model._sceneGraph._runtimeNodes[0]!.runtimePrimitives[0].primitive.attributes) {
      attribute.count = 6
    }
    const read = readTileGeometry(model, fake.context._gl as unknown as WebGL2RenderingContext)
    expect(read?.primitives[0].positions).toHaveLength(8 * 3)
    expect(computeFeatureStats(read?.primitives ?? [], 1).area[0]).toBeCloseTo(10 * 20)
  })

  it('reads attributes sharing one buffer, each at its own offset', () => {
    const fake = fakeContext()
    const { positions, featureIds, indices } = terminalBuffers()
    const model = fakeModel(fake, { positions, featureIds, indices })
    const shared = fake.upload(Float32Array.of(...positions, ...featureIds))
    const [position, featureId] = model._sceneGraph._runtimeNodes[0]!.runtimePrimitives[0].primitive.attributes
    Object.assign(position, { buffer: shared, byteOffset: 0, count: 8 })
    Object.assign(featureId, { buffer: shared, byteOffset: 96, count: 8 })
    const read = readTileGeometry(model, fake.context._gl as unknown as WebGL2RenderingContext)
    expect(read?.unreadable).toEqual([])
    expect(read?.primitives[0].positions).toEqual(positions)
    expect(read?.primitives[0].featureIds).toEqual(featureIds)
    expect(computeFeatureStats(read?.primitives ?? [], 1).area[0]).toBeCloseTo(10 * 20)
  })

  it('reports a runtime node without a primitive list', () => {
    const fake = fakeContext()
    const read = readTileGeometry(
      { ready: true, _sceneGraph: { _runtimeNodes: [{}] } },
      fake.context._gl as unknown as WebGL2RenderingContext,
    )
    expect(read).toEqual({ primitives: [], unreadable: ['runtime node has no primitive list'] })
  })

  it('refuses an index buffer whose count ends short of its bytes', () => {
    const fake = fakeContext()
    const model = fakeModel(fake, terminalBuffers())
    model._sceneGraph._runtimeNodes[0]!.runtimePrimitives[0].primitive.indices.count = 33
    const read = readTileGeometry(model, fake.context._gl as unknown as WebGL2RenderingContext)
    expect(read).toEqual({
      primitives: [],
      unreadable: ['index count 33 does not match its buffer (needs 66 bytes, has 72)'],
    })
  })

  it('refuses an index buffer whose count runs past its bytes', () => {
    const fake = fakeContext()
    const model = fakeModel(fake, terminalBuffers())
    model._sceneGraph._runtimeNodes[0]!.runtimePrimitives[0].primitive.indices.count = 39
    const read = readTileGeometry(model, fake.context._gl as unknown as WebGL2RenderingContext)
    expect(read).toEqual({
      primitives: [],
      unreadable: ['index count 39 does not match its buffer (needs 78 bytes, has 72)'],
    })
  })

  it('reads an index buffer of 32-bit indices whose count matches its bytes', () => {
    const fake = fakeContext()
    const { positions, featureIds, indices } = terminalBuffers()
    const model = fakeModel(fake, { positions, featureIds, indices })
    const indices32 = new Uint32Array(indices)
    const primitive = model._sceneGraph._runtimeNodes[0]!.runtimePrimitives[0].primitive
    primitive.indices = {
      buffer: fake.upload(indices32),
      count: indices32.length,
      indexDatatype: Cesium.IndexDatatype.UNSIGNED_INT,
    }
    const read = readTileGeometry(model, fake.context._gl as unknown as WebGL2RenderingContext)
    expect(read?.unreadable).toEqual([])
    expect(read?.primitives[0].indices).toBeInstanceOf(Uint32Array)
    expect(computeFeatureStats(read?.primitives ?? [], 1).area[0]).toBeCloseTo(200, 2)
  })

  it('refuses a primitive whose attribute reaches past its buffer', () => {
    const fake = fakeContext()
    const model = fakeModel(fake, terminalBuffers())
    const featureId = model._sceneGraph._runtimeNodes[0]!.runtimePrimitives[0].primitive.attributes[1]
    Object.assign(featureId, { byteOffset: 4 })
    const read = readTileGeometry(model, fake.context._gl as unknown as WebGL2RenderingContext)
    expect(read).toEqual({ primitives: [], unreadable: ['_FEATURE_ID_0 past its buffer (needs 36 bytes, has 32)'] })
  })
})

function fakeTile(model: object, url: string, getFeature = () => properties({ elementId: url })) {
  const content = { _model: model, featuresLength: 1, url, getFeature, applyStyle: vi.fn() }
  return { content } as unknown as Cesium.Cesium3DTile
}

/** The `applyStyle` spy on a fake tile's content. */
function applyStyleOf(tile: Cesium.Cesium3DTile) {
  return (tile.content as unknown as { applyStyle: ReturnType<typeof vi.fn> }).applyStyle
}

/** A clock that stands still, so a pass's budget never runs out. */
const STILL = () => 0

/** The Cesium version the lookup warnings name. */
const CESIUM_VERSION = (Cesium as unknown as { VERSION?: string }).VERSION ?? '(unknown version)'

/**
 * A clock that moves a little over half the budget at each read, so each render's pass takes one
 * build step: the pass reads it once as it starts and once before each step.
 */
function oneStepPerRender(): () => number {
  let time = 0
  return () => {
    time += (BUILDING_LOOKUP_BUILD_BUDGET_MS + 1) / 2
    return time
  }
}

/** Attaches the lookup to fakes; `restyleWhen` is the lookup's restyle predicate and `now` its clock. */
function attachFakes(restyleWhen: () => boolean, now: () => number) {
  const fake = fakeContext()
  const tileset = {
    tileLoad: new Cesium.Event(),
    tileUnload: new Cesium.Event(),
    makeStyleDirty: vi.fn(),
    style: { name: 'building style' },
  }
  const scene = { postRender: new Cesium.Event(), context: fake.context, requestRender: vi.fn() }
  const textures: { destroy: ReturnType<typeof vi.fn> }[] = []
  const createTexture = vi.fn(() => {
    const texture = { destroy: vi.fn() }
    textures.push(texture)
    return texture
  })
  const detach = attachBuildingLookup(
    tileset as unknown as Cesium.Cesium3DTileset,
    scene as unknown as Cesium.Scene,
    createTexture,
    restyleWhen,
    now,
  )
  const render = () => scene.postRender.raiseEvent()
  return { fake, tileset, scene, render, createTexture, textures, detach }
}

/** Renders until the tile's stats are published, at most `limit` times; returns the renders taken. */
function renderUntilPublished(render: () => void, tile: Cesium.Cesium3DTile, limit: number): number {
  let renders = 0
  while (renders < limit && getTileFeatureStats(tile.content) === undefined) {
    render()
    renders++
  }
  return renders
}

describe('attachBuildingLookup', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it("builds a tile's lookup and face table together and releases both when it unloads", () => {
    const { fake, tileset, render, createTexture, textures } = attachFakes(() => true, STILL)
    const tile = fakeTile(terminalModel(fake), 'a.glb')

    tileset.tileLoad.raiseEvent(tile)
    expect(getTileFeatureStats(tile.content)).toBeUndefined()
    render()

    // The terminal box: one feature, a two-row lookup, and four wall faces of three texels each.
    expect(createTexture).toHaveBeenCalledTimes(2)
    expect(createTexture).toHaveBeenCalledWith(fake.context, 1, 2, expect.any(Float32Array))
    expect((createTexture.mock.calls[0] as unknown[])[3]).toHaveLength(1 * 2 * 4)
    expect(createTexture).toHaveBeenCalledWith(fake.context, 12, 1, expect.any(Float32Array))
    expect((createTexture.mock.calls[1] as unknown[])[3]).toHaveLength(12 * 4)
    const stats = getTileFeatureStats(tile.content)
    expect(stats?.base[0]).toBeCloseTo(5, 3)
    expect([stats?.faceFirst[0], stats?.faceCount[0]]).toEqual([0, 4])

    tileset.tileUnload.raiseEvent(tile)

    expect(textures[0].destroy).toHaveBeenCalledTimes(1)
    expect(textures[1].destroy).toHaveBeenCalledTimes(1)
    expect(getTileFeatureStats(tile.content)).toBeUndefined()
  })

  it("fills each feature's hash from its position and carries it in row 1 of the texture", () => {
    const { fake, tileset, render, createTexture } = attachFakes(() => true, STILL)
    const feature = properties({ elementId: 'w1', 'cesium#latitude': 37.61568, 'cesium#longitude': -122.38905 })
    const tile = fakeTile(terminalModel(fake), 'a.glb', () => feature)

    tileset.tileLoad.raiseEvent(tile)
    render()

    const hash = featureHash(feature)
    expect(hash).toBeGreaterThan(0)
    expect(getTileFeatureStats(tile.content)?.hash[0]).toBe(hash)
    const texels = (createTexture.mock.calls[0] as unknown[])[3] as Float32Array
    expect(texels[1 * 4 + 1]).toBeCloseTo(hash, 6)
  })

  it('builds the empty texture of a tile without a lookup through the same factory, 1 wide and 2 high', () => {
    const { fake, createTexture } = attachFakes(() => true, STILL)
    installBuildingLookupStage()
    const resources = fakeRenderResources()
    PRIVATE.BatchTexturePipelineStage.process(resources, {}, { context: fake.context })

    resources.uniformMap[BUILDING_LOOKUP_SAMPLER]()

    expect(createTexture).toHaveBeenCalledTimes(1)
    expect(createTexture).toHaveBeenCalledWith(fake.context, 1, 2, emptyLookupTexels())
  })

  it('binds the empty face table to a tile without a lookup', () => {
    const { fake, createTexture } = attachFakes(() => true, STILL)
    installBuildingLookupStage()
    const resources = fakeRenderResources()
    PRIVATE.BatchTexturePipelineStage.process(resources, {}, { context: fake.context })

    const first = resources.uniformMap[BUILDING_FACES_SAMPLER]()
    const again = resources.uniformMap[BUILDING_FACES_SAMPLER]()

    expect(again).toBe(first)
    expect(createTexture).toHaveBeenCalledTimes(1)
    expect(createTexture).toHaveBeenCalledWith(fake.context, 3, 1, emptyFaceTexels())
    expect([...emptyFaceTexels()]).toEqual(Array<number>(12).fill(0))
  })

  it('releases every lookup on detach and stops listening', () => {
    const { fake, tileset, render, createTexture, textures, detach } = attachFakes(() => true, STILL)
    tileset.tileLoad.raiseEvent(fakeTile(terminalModel(fake), 'a.glb'))
    render()

    detach()
    tileset.tileLoad.raiseEvent(fakeTile(terminalModel(fake), 'b.glb'))
    render()

    expect(textures[0].destroy).toHaveBeenCalledTimes(1)
    expect(textures[1].destroy).toHaveBeenCalledTimes(1)
    expect(createTexture).toHaveBeenCalledTimes(2)
  })

  it('keeps a tile whose model is not ready queued until it is', () => {
    const { fake, tileset, render, createTexture } = attachFakes(() => true, STILL)
    const model = { ...terminalModel(fake), ready: false }
    const tile = fakeTile(model, 'a.glb')

    tileset.tileLoad.raiseEvent(tile)
    render()
    expect(createTexture).not.toHaveBeenCalled()

    model.ready = true
    render()
    expect(createTexture).toHaveBeenCalledTimes(2)
  })

  it('drops a tile whose build throws, logs it once naming the tile, and builds the rest', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    const { fake, tileset, render, createTexture } = attachFakes(() => true, STILL)
    const broken = fakeTile(terminalModel(fake), 'broken.glb', () => {
      throw new Error('no feature')
    })

    tileset.tileLoad.raiseEvent(broken)
    tileset.tileLoad.raiseEvent(fakeTile(terminalModel(fake), 'good.glb'))
    render()
    render()

    expect(error).toHaveBeenCalledTimes(1)
    expect(String(error.mock.calls[0][0])).toContain('broken.glb')
    expect(String(error.mock.calls[0][0])).toContain('its facades show no floor lines and get no shape types')
    expect(createTexture).toHaveBeenCalledTimes(2)
    expect(getTileFeatureStats(broken.content)).toBeUndefined()
  })

  it('restyles each tile a pass built, and only those', () => {
    const { fake, tileset, render, createTexture } = attachFakes(() => true, STILL)
    const a = fakeTile(terminalModel(fake), 'a.glb')
    const b = fakeTile(terminalModel(fake), 'b.glb')
    const waiting = fakeTile({ ...terminalModel(fake), ready: false }, 'waiting.glb')
    for (const tile of [a, b, waiting]) tileset.tileLoad.raiseEvent(tile)

    render()

    expect(createTexture).toHaveBeenCalledTimes(4)
    for (const built of [a, b]) {
      expect(applyStyleOf(built)).toHaveBeenCalledTimes(1)
      expect(applyStyleOf(built)).toHaveBeenCalledWith(tileset.style)
    }
    expect(applyStyleOf(waiting)).not.toHaveBeenCalled()
    expect(tileset.makeStyleDirty).not.toHaveBeenCalled()
  })

  it("keeps restyling the other built tiles when one tile's applyStyle throws", () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    const { fake, tileset, render } = attachFakes(() => true, STILL)
    const first = fakeTile(terminalModel(fake), 'a.glb')
    const second = fakeTile(terminalModel(fake), 'b.glb')
    applyStyleOf(first).mockImplementation(() => {
      throw new Error('no model')
    })
    tileset.tileLoad.raiseEvent(first)
    tileset.tileLoad.raiseEvent(second)

    expect(() => render()).not.toThrow()

    expect(applyStyleOf(second)).toHaveBeenCalledTimes(1)
    expect(error).toHaveBeenCalledTimes(1)
  })

  it('restyles nothing while the shape fallback is off', () => {
    const { fake, tileset, render, createTexture } = attachFakes(() => false, STILL)
    const tile = fakeTile(terminalModel(fake), 'a.glb')
    tileset.tileLoad.raiseEvent(tile)

    render()

    expect(createTexture).toHaveBeenCalledTimes(2)
    expect(applyStyleOf(tile)).not.toHaveBeenCalled()
    expect(tileset.makeStyleDirty).not.toHaveBeenCalled()
  })

  it('restyles the tile it built when a pass runs out of budget', () => {
    let time = 0
    const { fake, tileset, render, createTexture } = attachFakes(
      () => true,
      () => time,
    )
    // Each texture takes the whole budget, so the pass ends with the first tile's publish.
    createTexture.mockImplementation(() => {
      time += BUILDING_LOOKUP_BUILD_BUDGET_MS + 1
      return { destroy: vi.fn() }
    })
    const first = fakeTile(terminalModel(fake), 'a.glb')
    const second = fakeTile(terminalModel(fake), 'b.glb')
    tileset.tileLoad.raiseEvent(first)
    tileset.tileLoad.raiseEvent(second)

    render()

    expect(createTexture).toHaveBeenCalledTimes(2)
    expect(applyStyleOf(first)).toHaveBeenCalledTimes(1)
    expect(applyStyleOf(second)).not.toHaveBeenCalled()
  })

  it('asks for another frame while a build is unfinished and once when it publishes, then rests', () => {
    // Each unfinished pass asks for the next frame, and a publish asks for one to show what it built.
    let time = 0
    const { fake, tileset, scene, render } = attachFakes(
      () => true,
      () => {
        time += (BUILDING_LOOKUP_BUILD_BUDGET_MS + 1) / 2
        return time
      },
    )
    const tile = fakeTile(terminalModel(fake), 'a.glb')
    render()
    expect(scene.requestRender).not.toHaveBeenCalled()

    tileset.tileLoad.raiseEvent(tile)
    const renders = renderUntilPublished(render, tile, 50)

    expect(renders).toBeGreaterThan(1)
    expect(scene.requestRender).toHaveBeenCalledTimes(renders)
    render()
    expect(scene.requestRender).toHaveBeenCalledTimes(renders)
  })

  it('takes the pass budget from the clock it is given, never the wall clock', () => {
    const { fake, tileset, render, createTexture } = attachFakes(() => true, STILL)
    const tile = fakeTile(terminalModel(fake), 'a.glb')
    tileset.tileLoad.raiseEvent(tile)
    // A wall clock past the budget at every read: a pass reading it would never take a step.
    let wall = 0
    vi.spyOn(performance, 'now').mockImplementation(() => {
      wall += BUILDING_LOOKUP_BUILD_BUDGET_MS + 1
      return wall
    })

    renderUntilPublished(render, tile, 20)

    expect(createTexture).toHaveBeenCalled()
    expect(getTileFeatureStats(tile.content)).toBeDefined()
  })

  it('publishes a tile whose face build passes the budget once, on the render that finishes it', () => {
    const { fake, tileset, render, createTexture } = attachFakes(() => true, oneStepPerRender())
    const resources = fakeRenderResources()
    // The tile's model, carrying the property table Cesium's own stage reads.
    const model = Object.assign(resources.model, terminalModel(fake))
    const tile = fakeTile(model, 'a.glb')
    installBuildingLookupStage()
    PRIVATE.BatchTexturePipelineStage.process(resources, {}, { context: fake.context })
    tileset.tileLoad.raiseEvent(tile)

    // The terminal box builds in five steps: read-back, collecting its wall triangles, grouping
    // them into faces, linking its runs, publish.
    for (let pass = 0; pass < 4; pass++) {
      render()
      expect(getTileFeatureStats(tile.content)).toBeUndefined()
    }
    const emptyFaces = resources.uniformMap[BUILDING_FACES_SAMPLER]()
    const emptyLookup = resources.uniformMap[BUILDING_LOOKUP_SAMPLER]()
    expect(createTexture.mock.calls.map((call) => (call as unknown[]).slice(1, 3))).toEqual([
      [3, 1],
      [1, 2],
    ])
    render()

    expect(createTexture).toHaveBeenCalledTimes(4)
    expect(getTileFeatureStats(tile.content)?.faceCount[0]).toBe(4)
    expect(resources.uniformMap[BUILDING_FACES_SAMPLER]()).not.toBe(emptyFaces)
    expect(resources.uniformMap[BUILDING_LOOKUP_SAMPLER]()).not.toBe(emptyLookup)
    expect(applyStyleOf(tile)).toHaveBeenCalledTimes(1)
  })

  it('publishes nothing for a tile that unloads mid-build', () => {
    const { fake, tileset, render, createTexture } = attachFakes(() => true, oneStepPerRender())
    const tile = fakeTile(terminalModel(fake), 'a.glb')
    tileset.tileLoad.raiseEvent(tile)

    render()
    render()
    tileset.tileUnload.raiseEvent(tile)
    for (let pass = 0; pass < 10; pass++) render()

    expect(createTexture).not.toHaveBeenCalled()
    expect(getTileFeatureStats(tile.content)).toBeUndefined()
    expect(applyStyleOf(tile)).not.toHaveBeenCalled()
  })

  it('rebuilds a tile reloaded with new content after it unloaded mid-build', () => {
    const { fake, tileset, render } = attachFakes(() => true, oneStepPerRender())
    const tile = fakeTile(terminalModel(fake), 'a.glb')
    const before = tile.content
    tileset.tileLoad.raiseEvent(tile)
    render()
    render()
    tileset.tileUnload.raiseEvent(tile)

    const after = fakeTile(boxesModel(fake, [{ ...TOWER, id: 0 }]), 'a.glb').content
    Object.assign(tile, { content: after })
    tileset.tileLoad.raiseEvent(tile)
    renderUntilPublished(render, tile, 20)

    expect(getTileFeatureStats(after)?.base[0]).toBeCloseTo(0, 3)
    expect(getTileFeatureStats(after)?.faceCount[0]).toBe(4)
    expect(getTileFeatureStats(before)).toBeUndefined()
  })

  it('builds faces in chunks of 1,000 wall triangles', () => {
    const { fake, tileset, render, createTexture } = attachFakes(() => true, oneStepPerRender())
    const pentagon = prismGeometry([{ id: 0, outer: regularPolygon(5, 20), z: [0, 10] }], {
      walls: { cols: 25, rows: 10 },
    })
    const tile = fakeTile(fakeModel(fake, pentagon), 'pentagon.glb')
    tileset.tileLoad.raiseEvent(tile)

    // 2,500 wall triangles and a small roof: one read-back step, three steps collecting the wall
    // triangles, one sorting them, three grouping them into faces, one linking the runs, one publish step.
    for (let pass = 0; pass < 9; pass++) render()
    expect(createTexture).not.toHaveBeenCalled()
    render()

    expect(createTexture).toHaveBeenCalledTimes(2)
    expect(getTileFeatureStats(tile.content)?.faceCount[0]).toBe(5)
  })

  it('bounds the counted work of every step of a 3,000-face building, one step per render', () => {
    const step = vi.spyOn(FaceBuilder.prototype, 'step')
    const { fake, tileset, render } = attachFakes(() => true, oneStepPerRender())
    // Each 31 m facet's neighbour leans more than the plane tolerance off it, so every facet is a face.
    const round = prismGeometry([{ id: 0, outer: regularPolygon(3000, 15000), z: [0, 10] }], { roof: 'none' })
    const tile = fakeTile(fakeModel(fake, round), 'round.glb')
    tileset.tileLoad.raiseEvent(tile)

    const renders = renderUntilPublished(render, tile, 5000)

    const work = step.mock.results.map((result) => result.value as FaceStepWork)
    expect(getTileFeatureStats(tile.content)).toBeDefined()
    // One step per render: the read-back, the face builder's steps, the publish.
    expect(renders).toBe(work.length + 2)
    expect(work.length).toBeGreaterThan(10)
    for (const done of work) {
      expect(done.sourceTriangles).toBeLessThanOrEqual(FACE_BUILD_CHUNK_TRIANGLES)
      expect(done.wallTriangles).toBeLessThanOrEqual(FACE_BUILD_CHUNK_TRIANGLES)
      expect(done.planeTests).toBeLessThanOrEqual(FACE_BUILD_CHUNK_PLANE_TESTS)
      expect(done.linkWork - done.lastFeatureLinkWork).toBeLessThanOrEqual(FACE_LINK_CHUNK_WORK)
    }
    // 6,000 wall triangles and 3,000 faces, each with its one neighbour as a candidate.
    expect(work.reduce((sum, done) => sum + done.linkWork, 0)).toBe(12000)
  })

  it('destroys the lookup texture and publishes nothing when the face table texture cannot be made', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    const { fake, tileset, render, createTexture, textures } = attachFakes(() => true, STILL)
    const make = createTexture.getMockImplementation()
    if (make === undefined) throw new Error('attachFakes gives createTexture an implementation')
    createTexture.mockImplementationOnce(make).mockImplementationOnce(() => {
      throw new Error('out of texture memory')
    })
    const tile = fakeTile(terminalModel(fake), 'a.glb')
    tileset.tileLoad.raiseEvent(tile)

    render()

    expect(createTexture).toHaveBeenCalledTimes(2)
    expect(textures).toHaveLength(1)
    expect(textures[0].destroy).toHaveBeenCalledTimes(1)
    expect(getTileFeatureStats(tile.content)).toBeUndefined()
    expect(error).toHaveBeenCalledTimes(1)
  })

  it("gives a vertex-less twin its owner's face range in the published lookup", () => {
    const { fake, tileset, render, createTexture } = attachFakes(() => true, STILL)
    // Feature 1 draws nothing and shares feature 0's element id.
    const tile = fakeTile(terminalModel(fake), 'a.glb')
    Object.assign(tile.content, { featuresLength: 2 })
    tileset.tileLoad.raiseEvent(tile)

    render()

    const row1 = ((createTexture.mock.calls[0] as unknown[])[3] as Float32Array).subarray(2 * 4)
    expect([row1[2], row1[3]]).toEqual([0, 4])
    expect([row1[4 + 2], row1[4 + 3]]).toEqual([0, 4])
  })

  it('warns once per tileset when the per-tile face cap cuts features', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const fake = fakeContext()
    const tileset = { tileLoad: new Cesium.Event(), tileUnload: new Cesium.Event(), makeStyleDirty: vi.fn() }
    const scene = { postRender: new Cesium.Event(), context: fake.context, requestRender: vi.fn() }
    const detach = smallFaceCap.attachBuildingLookup(
      tileset as unknown as Cesium.Cesium3DTileset,
      scene as unknown as Cesium.Scene,
      () => ({ destroy: vi.fn() }),
      () => false,
      STILL,
    )
    // Three boxes of four wall faces each: the third passes the cap of 8.
    const tiles = ['a.glb', 'b.glb'].map((url) => fakeTile(boxesModel(fake, [TERMINAL, TOWER, SHED]), url))
    for (const tile of tiles) {
      Object.assign(tile.content, { featuresLength: 3 })
      tileset.tileLoad.raiseEvent(tile)
    }

    scene.postRender.raiseEvent()
    const shedFaces = tiles.map((tile) => smallFaceCap.getTileFeatureStats(tile.content)?.faceCount[2])
    detach()

    expect(shedFaces).toEqual([0, 0])
    expect(warn).toHaveBeenCalledTimes(1)
    expect(String(warn.mock.calls[0][0])).toContain(
      '[buildingBaseLookup] a building tile has more wall faces than the face table holds',
    )
  })

  it('skips the empty slots of a sparse runtime-node list', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    const { fake, tileset, render, createTexture } = attachFakes(() => true, STILL)

    tileset.tileLoad.raiseEvent(fakeTile(terminalModel(fake, 'sparse'), 'a.glb'))
    render()

    expect(error).not.toHaveBeenCalled()
    expect(createTexture).toHaveBeenCalledTimes(2)
  })

  it('logs nothing for a tile with no primitives', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const { tileset, render, createTexture } = attachFakes(() => true, STILL)
    const tile = fakeTile(emptyModel(), 'empty.glb')
    tileset.tileLoad.raiseEvent(tile)

    render()

    expect(createTexture).not.toHaveBeenCalled()
    expect(getTileFeatureStats(tile.content)).toBeUndefined()
    expect(warn).not.toHaveBeenCalled()
  })

  it('logs an unreadable tile that follows an empty tile', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const { fake, tileset, render } = attachFakes(() => true, STILL)
    const short = fakeModel(fake, terminalBuffers())
    short._sceneGraph._runtimeNodes[0]!.runtimePrimitives[0].primitive.indices.count = 33
    tileset.tileLoad.raiseEvent(fakeTile(emptyModel(), 'empty.glb'))
    tileset.tileLoad.raiseEvent(fakeTile(short, 'short.glb'))

    render()

    expect(warn).toHaveBeenCalledTimes(1)
    expect(String(warn.mock.calls[0][0])).toContain(
      'a building tile has unreadable primitives (index count 33 does not match its buffer (needs 66 bytes, has 72))',
    )
  })

  it('leaves tiles unbuilt and warns once when a tile’s primitives use different frames', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const { fake, tileset, render, createTexture } = attachFakes(() => true, STILL)
    const other = Cesium.Transforms.eastNorthUpToFixedFrame(Cesium.Cartesian3.fromDegrees(0.001, 0, 0))
    const tiles = ['a.glb', 'b.glb'].map((url) => fakeTile(twoNodeModel(fake, other), url))
    for (const tile of tiles) tileset.tileLoad.raiseEvent(tile)

    render()

    expect(createTexture).not.toHaveBeenCalled()
    for (const tile of tiles) expect(getTileFeatureStats(tile.content)).toBeUndefined()
    expect(warn).toHaveBeenCalledTimes(1)
    expect(String(warn.mock.calls[0][0])).toContain(
      "[buildingBaseLookup] a building tile's primitives use different frames; such tiles show no floor lines and get no shape types",
    )
  })

  it('leaves tiles unbuilt and warns once when one primitive is unreadable and another is read', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const { fake, tileset, render, createTexture } = attachFakes(() => true, STILL)
    const tiles = ['a.glb', 'b.glb'].map((url) => fakeTile(twoNodeModel(fake, ENU, 'lines'), url))
    for (const tile of tiles) tileset.tileLoad.raiseEvent(tile)

    render()

    expect(createTexture).not.toHaveBeenCalled()
    for (const tile of tiles) expect(getTileFeatureStats(tile.content)).toBeUndefined()
    expect(warn).toHaveBeenCalledTimes(1)
    expect(String(warn.mock.calls[0][0])).toContain(
      '[buildingBaseLookup] a building tile has unreadable primitives (not a triangle list); such tiles show no floor lines and get no shape types',
    )
  })

  it('warns once and drops a ready tile whose model has no scene graph, instead of waiting for it', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const { fake, tileset, scene, render, createTexture } = attachFakes(() => true, STILL)
    const tile = fakeTile({ ...terminalModel(fake), _sceneGraph: undefined }, 'a.glb')
    tileset.tileLoad.raiseEvent(tile)

    render()

    expect(warn).toHaveBeenCalledTimes(1)
    const message = String(warn.mock.calls[0][0])
    expect(message).toContain('[buildingBaseLookup] ')
    expect(message).toContain('_sceneGraph')
    expect(message).toContain('show no floor lines and get no shape types')
    expect(message).toContain(`Cesium ${CESIUM_VERSION}`)
    expect(createTexture).not.toHaveBeenCalled()
    expect(getTileFeatureStats(tile.content)).toBeUndefined()
    expect(scene.requestRender).not.toHaveBeenCalled()

    render()

    expect(scene.requestRender).not.toHaveBeenCalled()
    expect(warn).toHaveBeenCalledTimes(1)
  })

  it('warns once and drops a ready tile whose primitive has no draw command', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const { fake, tileset, scene, render, createTexture } = attachFakes(() => true, STILL)
    const model = terminalModel(fake)
    Object.assign(model._sceneGraph._runtimeNodes[0]!.runtimePrimitives[0], { drawCommand: undefined })
    const tile = fakeTile(model, 'a.glb')
    tileset.tileLoad.raiseEvent(tile)

    render()

    expect(warn).toHaveBeenCalledTimes(1)
    expect(String(warn.mock.calls[0][0])).toContain('drawCommand')
    expect(createTexture).not.toHaveBeenCalled()
    expect(getTileFeatureStats(tile.content)).toBeUndefined()
    expect(scene.requestRender).not.toHaveBeenCalled()

    render()

    expect(scene.requestRender).not.toHaveBeenCalled()
    expect(warn).toHaveBeenCalledTimes(1)
  })

  it('skips a tile with features and no model, warning once for two such tiles', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const { fake, tileset, render, createTexture } = attachFakes(() => true, STILL)
    const tiles = ['a.glb', 'b.glb'].map((url) => {
      const tile = fakeTile(terminalModel(fake), url)
      Object.assign(tile.content, { _model: undefined })
      return tile
    })
    for (const tile of tiles) tileset.tileLoad.raiseEvent(tile)

    render()

    expect(warn).toHaveBeenCalledTimes(1)
    expect(String(warn.mock.calls[0][0])).toContain('_model')
    expect(createTexture).not.toHaveBeenCalled()
    for (const tile of tiles) expect(getTileFeatureStats(tile.content)).toBeUndefined()
  })

  it('skips a tile with no features silently, with no model to read', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const { fake, tileset, render, createTexture } = attachFakes(() => true, STILL)
    const tile = fakeTile(terminalModel(fake), 'a.glb')
    Object.assign(tile.content, { featuresLength: 0, _model: undefined })
    tileset.tileLoad.raiseEvent(tile)

    render()

    expect(warn).not.toHaveBeenCalled()
    expect(createTexture).not.toHaveBeenCalled()
  })

  it('builds a tile whose primitives use the same frame', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const { fake, tileset, render, createTexture } = attachFakes(() => true, STILL)
    const tile = fakeTile(twoNodeModel(fake, Cesium.Matrix4.clone(ENU)), 'a.glb')
    tileset.tileLoad.raiseEvent(tile)

    render()

    expect(getTileFeatureStats(tile.content)).toBeDefined()
    expect(createTexture).toHaveBeenCalled()
    expect(warn).not.toHaveBeenCalled()
  })

  it('builds a lookup texture three features wide for a tile of three boxes', () => {
    const { fake, tileset, render, createTexture } = attachFakes(() => true, STILL)
    const tile = fakeTile(boxesModel(fake, [TERMINAL, TOWER, SHED]), 'a.glb')
    Object.assign(tile.content, { featuresLength: 3 })
    tileset.tileLoad.raiseEvent(tile)

    render()

    expect(createTexture).toHaveBeenCalledWith(fake.context, 3, 2, expect.any(Float32Array))
    const texels = (createTexture.mock.calls[0] as unknown[])[3] as Float32Array
    expect(texels).toHaveLength(3 * 2 * 4)
  })

  it('skips a tile past the texture limit with a warning and builds no texture', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const { fake, tileset, render, createTexture } = attachFakes(() => true, STILL)
    const tile = fakeTile(terminalModel(fake), 'big.glb')
    Object.assign(tile.content, { featuresLength: 4097 })
    tileset.tileLoad.raiseEvent(tile)

    render()

    expect(createTexture).not.toHaveBeenCalled()
    expect(getTileFeatureStats(tile.content)).toBeUndefined()
    expect(warn).toHaveBeenCalledTimes(1)
    expect(String(warn.mock.calls[0][0])).toContain(
      '[buildingBaseLookup] a tile has 4097 features, more than the texture limit; its facades show no floor lines and get no shape types',
    )
  })

  it('warns on a WebGL1 context, adds no listeners and returns a function that can be called', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const fake = fakeContext()
    const tileset = {
      tileLoad: new Cesium.Event(),
      tileUnload: new Cesium.Event(),
      style: { name: 'building style' },
    }
    const scene = {
      postRender: new Cesium.Event(),
      context: { ...fake.context, webgl2: false },
      requestRender: vi.fn(),
    }
    const createTexture = vi.fn()

    const detach = attachBuildingLookup(
      tileset as unknown as Cesium.Cesium3DTileset,
      scene as unknown as Cesium.Scene,
      createTexture,
      () => true,
      STILL,
    )

    expect(warn).toHaveBeenCalledTimes(1)
    expect(String(warn.mock.calls[0][0])).toContain('[buildingBaseLookup] WebGL1')
    expect(String(warn.mock.calls[0][0])).toContain('building facades show no floor lines and get no shape types')
    expect(tileset.tileLoad.numberOfListeners).toBe(0)
    expect(tileset.tileUnload.numberOfListeners).toBe(0)
    expect(scene.postRender.numberOfListeners).toBe(0)
    expect(createTexture).not.toHaveBeenCalled()
    expect(() => detach()).not.toThrow()
  })
})

describe('glslBuildingLookupRead', () => {
  it('reads the given row of the lookup at the clamped id', () => {
    expect(glslBuildingLookupRead('i', '0')).toBe(
      `texelFetch(${BUILDING_LOOKUP_SAMPLER}, ivec2(clamp(i, 0, textureSize(${BUILDING_LOOKUP_SAMPLER}, 0).x - 1), 0), 0)`,
    )
    expect(glslBuildingLookupRead('id', '1')).toContain(', 1), 0)')
    expect(glslBuildingLookupRead('id', '0')).toContain(', 0), 0)')
  })

  it('names row 0 the ground row and row 1 the hash and face-range row', () => {
    expect([LOOKUP_ROW_GROUND, LOOKUP_ROW_TOP]).toEqual([0, 1])
  })
})
