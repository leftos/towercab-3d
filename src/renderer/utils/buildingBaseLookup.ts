/**
 * Each OSM building's ground, measured from its own geometry, for the facade shader's floor lines.
 *
 * The OSM Buildings tileset carries no base height per building, and one tile's model origin sits
 * on the ellipsoid up to about 70 km away, so a height taken from that origin puts each building's
 * floor lines at a random offset. When a tile loads, its vertex and index buffers are read back
 * once (WebGL2 keeps no CPU copy of them), and each feature's lowest vertex, roof height and
 * footprint area are computed. A per-tile lookup texture keyed by feature id carries them to the
 * shader; a custom shader has no per-tile uniform, so the texture is bound by a patch on Cesium's
 * private `BatchTexturePipelineStage.process` (`Source/Scene/Model/BatchTexturePipelineStage.js`).
 *
 * The lookup texture is two rows of `featuresLength` RGBA float texels. Row 0 holds each
 * feature's lowest vertex in the tile's model coordinates and the metres from the building's
 * ground to that vertex (a raised part's `min_height`). Row 1 holds an unused first channel
 * (written 0), the feature's hash (`featureHash`), which picks its wall colour variant, and the
 * feature's first face and face count in the tile's face table. A tile without a lookup (not built
 * yet, or skipped) binds a single column whose ground offset is -1, the sentinel on which the
 * shader draws no floor lines, whose hash is 0 and whose face range is 0. The base and roof
 * heights and the footprint area stay on the CPU (`getTileFeatureStats`).
 *
 * Beside the lookup each tile binds its face table (`buildingFaces.ts`): every wall face of every
 * feature, three RGBA float texels per face. Both are built over several frames, a step at a time
 * within the frame budget, and are bound, recorded and released together; a tile without them
 * binds a shared empty face table.
 */
import * as Cesium from 'cesium'
import { BUILDING_LOOKUP_BUILD_BUDGET_MS, FACE_BUILD_CHUNK_PLANE_TESTS, FACE_BUILD_CHUNK_TRIANGLES } from '@/constants'
import { capTileRuns, FACE_TEXELS, FaceBuilder, faceTexels, type Run } from '@/utils/buildingFaces'
import {
  missingGeometryField,
  type PrimitiveGeometry,
  type PrivateModel,
  readTileGeometry,
} from '@/utils/buildingGeometryRead'
import {
  arePartsWanted,
  forgetHiddenParts,
  resolveHiddenParts,
  wantedPartsVersion,
  warnMissedParts,
} from '@/utils/buildingPartHiding'
import { isBuildingPart, tagValueNumber } from '@/utils/buildingTags'

/** The sampler the patched stage declares and the facade shader reads. */
export const BUILDING_LOOKUP_SAMPLER = 'tc3d_buildingLookup'

/** The face-table sampler the patched stage declares beside the lookup's. */
export const BUILDING_FACES_SAMPLER = 'tc3d_buildingFaces'

/** The define the patched stage adds to the fragment shader where it binds the lookup (WebGL2 only). */
export const BUILDING_LOOKUP_DEFINE = 'TC3D_BUILDING_LOOKUP'

/** The lookup row holding each feature's lowest vertex and ground offset. */
export const LOOKUP_ROW_GROUND = 0

/** The lookup row holding each feature's hash and face range; its first channel is unused. */
export const LOOKUP_ROW_TOP = 1

/** Rows of the lookup texture. */
const LOOKUP_ROWS = 2

/**
 * GLSL reading one feature's lookup texel in a row, the id clamped into the texture on both sides.
 *
 * @param id - A GLSL `int` expression holding the feature id
 * @param row - The row, a GLSL `int` literal (`LOOKUP_ROW_GROUND` or `LOOKUP_ROW_TOP`)
 * @returns The `vec4` expression
 */
export function glslBuildingLookupRead(id: string, row: string): string {
  const size = `textureSize(${BUILDING_LOOKUP_SAMPLER}, 0).x`
  return `texelFetch(${BUILDING_LOOKUP_SAMPLER}, ivec2(clamp(${id}, 0, ${size} - 1), ${row}), 0)`
}

/**
 * The texels bound where a tile has no lookup, one per row: ground offset -1, the shader's
 * sentinel for no floor lines, then an unused 0, hash 0 (colour variant 0) and face range 0.
 */
export function emptyLookupTexels(): Float32Array {
  return Float32Array.of(0, 0, 0, -1, 0, 0, 0, 0)
}

/** The face table bound where a tile has none: one face of zeros, which no feature's range reaches. */
export function emptyFaceTexels(): Float32Array {
  return new Float32Array(FACE_TEXELS * 4)
}

/** Per-feature geometry of one tile, indexed by feature id. */
export interface TileFeatureStats {
  readonly count: number
  /** The lowest vertex in the tile's model coordinates, xyz per feature. */
  readonly baseMC: Float64Array
  /** The lowest vertex's height along the feature's up, in model coordinates (metres). */
  readonly base: Float64Array
  /** The highest vertex's height along the feature's up, in model coordinates (metres). */
  readonly roof: Float64Array
  /** Footprint area in m²: the upward faces projected on the horizontal. */
  readonly area: Float64Array
  /** Metres from the building's ground to the feature's base: a raised part's `min_height`. */
  readonly groundOffset: Float64Array
  /** 1 where the feature owns vertices in the tile; a vertex-less twin keeps 0. */
  readonly hasGeometry: Uint8Array
  /** The feature's `featureHash`, in [0, 1). */
  readonly hash: Float64Array
  /** The feature's up: the geocentric up at its first vertex, a unit vector in model coordinates, xyz per feature. */
  readonly up: Float64Array
  /** The feature's north: the Earth's axis made level at its first vertex, a unit vector in model coordinates, xyz per feature. */
  readonly north: Float64Array
  /**
   * The level offset of the feature's vertical edges per metre of height along its up, xyz per feature in model
   * coordinates: the tiles extrude along the ellipsoid normal N, so it is N / (N · up) - up at its first vertex.
   */
  readonly lean: Float64Array
  /** The feature's first face in the tile's face table; a twin's is its owner's. */
  readonly faceFirst: Uint32Array
  /** The feature's faces in the table; 0 without faces, and for a vertex-less feature without a twin. */
  readonly faceCount: Uint32Array
}

/** The property reader a tile feature offers. */
export interface FeatureProperties {
  getProperty(name: string): unknown
}

function emptyStats(count: number): TileFeatureStats {
  return {
    count,
    baseMC: new Float64Array(count * 3),
    base: new Float64Array(count),
    roof: new Float64Array(count),
    area: new Float64Array(count),
    groundOffset: new Float64Array(count),
    hasGeometry: new Uint8Array(count),
    hash: new Float64Array(count),
    up: new Float64Array(count * 3),
    north: new Float64Array(count * 3),
    lean: new Float64Array(count * 3),
    faceFirst: new Uint32Array(count),
    faceCount: new Uint32Array(count),
  }
}

/** The Earth's axis at a model-space point with up `up`, made level and unit, in model coordinates. */
function northAt(inverse: Cesium.Matrix4, up: Cesium.Cartesian3): Cesium.Cartesian3 {
  const axis = Cesium.Matrix4.multiplyByPointAsVector(inverse, Cesium.Cartesian3.UNIT_Z, new Cesium.Cartesian3())
  const level = Cesium.Cartesian3.subtract(
    axis,
    Cesium.Cartesian3.multiplyByScalar(up, Cesium.Cartesian3.dot(axis, up), new Cesium.Cartesian3()),
    axis,
  )
  return Cesium.Cartesian3.normalize(level, level)
}

/** The geocentric up at a model-space point, as a unit vector in model coordinates. */
function upAt(primitive: PrimitiveGeometry, inverse: Cesium.Matrix4, point: Cesium.Cartesian3): Cesium.Cartesian3 {
  const world = Cesium.Matrix4.multiplyByPoint(primitive.modelMatrix, point, new Cesium.Cartesian3())
  Cesium.Cartesian3.normalize(world, world)
  const up = Cesium.Matrix4.multiplyByPointAsVector(inverse, world, world)
  return Cesium.Cartesian3.normalize(up, up)
}

/** The ellipsoid normal's level offset per metre along `up` at a model-space point, in model coordinates. */
function leanAt(
  primitive: PrimitiveGeometry,
  inverse: Cesium.Matrix4,
  point: Cesium.Cartesian3,
  up: Cesium.Cartesian3,
): Cesium.Cartesian3 {
  const world = Cesium.Matrix4.multiplyByPoint(primitive.modelMatrix, point, new Cesium.Cartesian3())
  const normal = Cesium.Ellipsoid.WGS84.geodeticSurfaceNormal(world, world)
  const along = Cesium.Matrix4.multiplyByPointAsVector(inverse, normal, normal)
  Cesium.Cartesian3.divideByScalar(along, Cesium.Cartesian3.dot(along, up), along)
  return Cesium.Cartesian3.subtract(along, up, along)
}

/** Whether every coordinate of `point` is finite. */
function isFinitePoint(point: Cesium.Cartesian3): boolean {
  return Number.isFinite(point.x) && Number.isFinite(point.y) && Number.isFinite(point.z)
}

function scanVertices(primitive: PrimitiveGeometry, stats: TileFeatureStats): void {
  const inverse = Cesium.Matrix4.inverse(primitive.modelMatrix, new Cesium.Matrix4())
  const { positions, featureIds } = primitive
  const { up } = stats
  const point = new Cesium.Cartesian3()
  for (let v = 0; v < featureIds.length; v++) {
    const f = featureIds[v]
    if (!(f >= 0 && f < stats.count)) continue
    point.x = positions[v * 3]
    point.y = positions[v * 3 + 1]
    point.z = positions[v * 3 + 2]
    if (!isFinitePoint(point)) continue
    if (stats.hasGeometry[f] === 0) {
      const u = upAt(primitive, inverse, point)
      up.set([u.x, u.y, u.z], f * 3)
      const north = northAt(inverse, u)
      stats.north.set([north.x, north.y, north.z], f * 3)
      const lean = leanAt(primitive, inverse, point, u)
      stats.lean.set([lean.x, lean.y, lean.z], f * 3)
      stats.base[f] = Number.POSITIVE_INFINITY
      stats.roof[f] = Number.NEGATIVE_INFINITY
      stats.hasGeometry[f] = 1
    }
    const h = point.x * up[f * 3] + point.y * up[f * 3 + 1] + point.z * up[f * 3 + 2]
    if (h < stats.base[f]) {
      stats.base[f] = h
      stats.baseMC.set([point.x, point.y, point.z], f * 3)
    }
    stats.roof[f] = Math.max(stats.roof[f], h)
  }
}

/** Twice the triangle's area projected on the plane normal to `up`, signed by its facing. */
function projectedDoubleArea(
  positions: Float32Array,
  a: number,
  b: number,
  c: number,
  up: Float64Array,
  f: number,
): number {
  const ax = positions[a * 3]
  const ay = positions[a * 3 + 1]
  const az = positions[a * 3 + 2]
  const e1x = positions[b * 3] - ax
  const e1y = positions[b * 3 + 1] - ay
  const e1z = positions[b * 3 + 2] - az
  const e2x = positions[c * 3] - ax
  const e2y = positions[c * 3 + 1] - ay
  const e2z = positions[c * 3 + 2] - az
  const nx = e1y * e2z - e1z * e2y
  const ny = e1z * e2x - e1x * e2z
  const nz = e1x * e2y - e1y * e2x
  return nx * up[f * 3] + ny * up[f * 3 + 1] + nz * up[f * 3 + 2]
}

function sumFootprints(primitive: PrimitiveGeometry, stats: TileFeatureStats, up: Float64Array): void {
  const { positions, featureIds, indices } = primitive
  for (let t = 0; t + 2 < indices.length; t += 3) {
    const a = indices[t]
    const f = featureIds[a]
    if (!(f >= 0 && f < stats.count)) continue
    const b = indices[t + 1]
    const c = indices[t + 2]
    const doubled = projectedDoubleArea(positions, a, b, c, up, f)
    if (!(doubled > 0) || !Number.isFinite(doubled)) continue
    stats.area[f] += doubled / 2
  }
}

/**
 * Base, roof and footprint area of every feature in a tile's primitives.
 *
 * A feature's up is the geocentric up at its first vertex, as the shader's is at each fragment.
 * The footprint is the sum of its upward faces projected on the horizontal, which covers the
 * outline once for a flat, pitched or stepped roof.
 *
 * @param primitives - The tile's triangle-list primitives
 * @param count - The tile's feature count; vertices with ids outside 0..count-1 are skipped
 * @returns Per-feature stats; a feature without vertices keeps zeros and `hasGeometry` 0
 */
export function computeFeatureStats(primitives: readonly PrimitiveGeometry[], count: number): TileFeatureStats {
  const stats = emptyStats(count)
  for (const primitive of primitives) scanVertices(primitive, stats)
  for (const primitive of primitives) sumFootprints(primitive, stats, stats.up)
  return stats
}

/** The OSM element a feature draws: a part's own `part#elementId`, else `elementId`; '' when neither. */
export function featureKey(feature: FeatureProperties): string {
  const part = feature.getProperty('part#elementId')
  if (part !== undefined && part !== null) return String(part)
  const element = feature.getProperty('elementId')
  return element === undefined || element === null ? '' : String(element)
}

/**
 * Metres from the building's ground to a feature's base: `part#min_height` for a part (a part's
 * unprefixed tags are its parent's), `min_height` for a whole building, 0 when absent or negative.
 */
export function featureGroundOffset(feature: FeatureProperties): number {
  const offset = tagValueNumber(feature.getProperty(isBuildingPart(feature) ? 'part#min_height' : 'min_height'))
  return Number.isNaN(offset) ? 0 : Math.max(offset, 0)
}

/**
 * A stable hash of a feature's position, which picks its wall colour variant. Every part of one
 * building carries the building's own `cesium#latitude` and `cesium#longitude`, so they share it.
 *
 * @param feature - The tile feature
 * @returns A fraction in [0, 1); 0 when the latitude or longitude is absent
 */
export function featureHash(feature: FeatureProperties): number {
  const latitude = tagValueNumber(feature.getProperty('cesium#latitude'))
  const longitude = tagValueNumber(feature.getProperty('cesium#longitude'))
  const sine = Math.abs(Math.sin(latitude * 12.9898 + longitude * 78.233)) * 43758.5453
  const fraction = sine - Math.floor(sine)
  return Number.isNaN(fraction) ? 0 : fraction
}

/**
 * Gives each vertex-less feature its twin's base, roof and footprint. Every element appears twice
 * in a tile, with identical properties, and one of the two owns no vertices.
 *
 * @param stats - The tile's stats, filled in place
 * @param keys - `featureKey` of each feature; '' never matches
 */
export function fillTwins(stats: TileFeatureStats, keys: readonly string[]): void {
  const owner = new Map<string, number>()
  for (let f = 0; f < stats.count; f++) {
    if (stats.hasGeometry[f] === 1 && keys[f] !== '' && !owner.has(keys[f])) owner.set(keys[f], f)
  }
  for (let f = 0; f < stats.count; f++) {
    const twin = stats.hasGeometry[f] === 0 ? owner.get(keys[f]) : undefined
    if (twin === undefined) continue
    stats.base[f] = stats.base[twin]
    stats.roof[f] = stats.roof[twin]
    stats.area[f] = stats.area[twin]
    stats.faceFirst[f] = stats.faceFirst[twin]
    stats.faceCount[f] = stats.faceCount[twin]
    stats.baseMC.set(stats.baseMC.subarray(twin * 3, twin * 3 + 3), f * 3)
  }
}

/**
 * The lookup texture's texels, two rows of `count` RGBA floats (see the module comment). Row 1's
 * first channel is unused and written 0.
 */
export function lookupTexels(stats: TileFeatureStats): Float32Array {
  const { count } = stats
  const texels = new Float32Array(count * 4 * LOOKUP_ROWS)
  const ground = LOOKUP_ROW_GROUND * count * 4
  const top = LOOKUP_ROW_TOP * count * 4
  for (let f = 0; f < count; f++) {
    const offset = stats.groundOffset[f]
    texels.set([stats.baseMC[f * 3], stats.baseMC[f * 3 + 1], stats.baseMC[f * 3 + 2], offset], ground + f * 4)
    texels.set([0, stats.hash[f], stats.faceFirst[f], stats.faceCount[f]], top + f * 4)
  }
  return texels
}

// ---- Cesium private surface -------------------------------------------------------------------

/** A Cesium texture, as far as the lookup uses it. */
export interface LookupTexture {
  destroy(): void
}

/** The scene's private rendering context, as far as the lookup uses it. */
export interface LookupContext {
  readonly _gl: WebGL2RenderingContext
  readonly webgl2: boolean
}

/** Creates a lookup texture of `width` x `height` RGBA float texels. */
export type LookupTextureFactory = (
  context: LookupContext,
  width: number,
  height: number,
  texels: Float32Array,
) => LookupTexture

interface RenderResources {
  readonly model: object
  readonly shaderBuilder: {
    addUniform(type: string, name: string, destination: number): void
    addDefine(name: string, value: undefined, destination: number): void
  }
  uniformMap: Record<string, () => unknown>
}

type StageProcess = (
  this: unknown,
  renderResources: RenderResources,
  primitive: unknown,
  frameState: { context: LookupContext },
) => void

/** Marks the wrapper on `BatchTexturePipelineStage.process` and holds the function it wraps. */
const WRAPPED = Symbol.for('tc3d.buildingLookup')

type MarkedProcess = StageProcess & { [WRAPPED]?: StageProcess }

interface CesiumPrivate {
  readonly VERSION?: string
  readonly BatchTexturePipelineStage?: { process: MarkedProcess }
  readonly ShaderDestination?: { readonly FRAGMENT: number }
  readonly Texture?: new (options: object) => LookupTexture
  readonly Sampler?: new (options: object) => object
}

const PRIVATE = Cesium as unknown as CesiumPrivate

/**
 * Each built lookup and face table, by model: other code reads the stats through
 * `getTileFeatureStats`. A tile with no faces has no face table of its own.
 */
const lookups = new WeakMap<object, { stats: TileFeatureStats; texture: LookupTexture; faces?: LookupTexture }>()
const emptyTextures = new WeakMap<LookupContext, LookupTexture>()
const emptyFaceTextures = new WeakMap<LookupContext, LookupTexture>()
/**
 * The texture factory `attachBuildingLookup` was given, by context, so the empty texture is made
 * the same way as each tile's. A model of a tileset without an attached lookup (any other tileset
 * with feature ids) binds an empty texture made by `createLookupTexture`.
 */
const factories = new WeakMap<LookupContext, LookupTextureFactory>()

/**
 * Restyles one tile through `Cesium3DTileContent.applyStyle`, which Cesium marks `@private`
 * (Cesium3DTileContent.js:268-270); a model's content sets its model's style, restyled on its next update.
 * A throw is logged and the tile keeps its old style, so the pass goes on to the other tiles.
 */
function restyleTile(tile: Cesium.Cesium3DTile, style: Cesium.Cesium3DTileStyle): void {
  try {
    ;(tile.content as unknown as { applyStyle(style: Cesium.Cesium3DTileStyle): void }).applyStyle(style)
  } catch (error) {
    console.error(
      '[buildingBaseLookup] restyling a built building tile failed; its shape types wait for the next restyle',
      error,
    )
  }
}

/** Restyles the tiles, or none while the tileset has no style. */
function restyleTiles(tiles: Iterable<Cesium.Cesium3DTile>, style: Cesium.Cesium3DTileStyle | undefined): void {
  if (style === undefined) return
  for (const tile of tiles) restyleTile(tile, style)
}

function modelOf(content: Cesium.Cesium3DTileContent | undefined): (PrivateModel & object) | undefined {
  return (content as unknown as { _model?: PrivateModel } | undefined)?._model
}

/**
 * The per-feature base, roof and footprint area of a loaded tile, once its lookup is built.
 *
 * @param content - A tile's content
 * @returns The stats, or undefined before the tile's lookup is built or for a tile without one
 */
export function getTileFeatureStats(content: Cesium.Cesium3DTileContent): TileFeatureStats | undefined {
  const model = modelOf(content)
  return model === undefined ? undefined : lookups.get(model)?.stats
}

/** Creates a NEAREST-sampled RGBA float lookup texture through Cesium's private `Texture`. */
export const createLookupTexture: LookupTextureFactory = (context, width, height, texels) => {
  const { Texture, Sampler } = PRIVATE as Required<CesiumPrivate>
  return new Texture({
    context,
    width,
    height,
    pixelFormat: Cesium.PixelFormat.RGBA,
    pixelDatatype: Cesium.PixelDatatype.FLOAT,
    flipY: false,
    source: { width, height, arrayBufferView: texels },
    sampler: new Sampler({
      minificationFilter: Cesium.TextureMinificationFilter.NEAREST,
      magnificationFilter: Cesium.TextureMagnificationFilter.NEAREST,
    }),
  })
}

function emptyTexture(context: LookupContext, createTexture: LookupTextureFactory): LookupTexture {
  let texture = emptyTextures.get(context)
  if (texture === undefined) {
    texture = createTexture(context, 1, LOOKUP_ROWS, emptyLookupTexels())
    emptyTextures.set(context, texture)
  }
  return texture
}

function emptyFaceTexture(context: LookupContext, createTexture: LookupTextureFactory): LookupTexture {
  let texture = emptyFaceTextures.get(context)
  if (texture === undefined) {
    texture = createTexture(context, FACE_TEXELS, 1, emptyFaceTexels())
    emptyFaceTextures.set(context, texture)
  }
  return texture
}

/**
 * Binds each tile's lookup texture to the facade shader by wrapping Cesium's private
 * `BatchTexturePipelineStage.process` (`Source/Scene/Model/BatchTexturePipelineStage.js`), which
 * runs for every model primitive with a property table, the case `HAS_SELECTED_FEATURE_ID` marks.
 * On WebGL2 the wrapper adds the fragment sampler and `TC3D_BUILDING_LOOKUP`; on WebGL1 it adds
 * nothing, and the shader keeps the no-lookup sentinel. Installing again (a reloaded module)
 * replaces the wrapper rather than wrapping it, since the wrapper carries the original.
 *
 * @throws Error naming the Cesium version when a private name the lookup uses is missing
 */
export function installBuildingLookupStage(): void {
  const missing = (['BatchTexturePipelineStage', 'ShaderDestination', 'Texture', 'Sampler'] as const).filter(
    (name) => PRIVATE[name] === undefined,
  )
  if (typeof PRIVATE.BatchTexturePipelineStage?.process !== 'function') missing.push('BatchTexturePipelineStage')
  if (missing.length > 0) {
    throw new Error(
      `Cesium ${PRIVATE.VERSION ?? '(unknown version)'} lacks ${[...new Set(missing)].join(', ')}, which the building ` +
        'floor-line lookup patches (Source/Scene/Model/BatchTexturePipelineStage.js, process). ' +
        'Update src/renderer/utils/buildingBaseLookup.ts for this Cesium version.',
    )
  }
  const stage = PRIVATE.BatchTexturePipelineStage as { process: MarkedProcess }
  const fragment = (PRIVATE.ShaderDestination as { FRAGMENT: number }).FRAGMENT
  const original = stage.process[WRAPPED] ?? stage.process
  const wrapper: MarkedProcess = function (renderResources, primitive, frameState) {
    original.call(this, renderResources, primitive, frameState)
    const { model, shaderBuilder } = renderResources
    const { context } = frameState
    if (!context.webgl2) return
    shaderBuilder.addDefine(BUILDING_LOOKUP_DEFINE, undefined, fragment)
    shaderBuilder.addUniform('highp sampler2D', BUILDING_LOOKUP_SAMPLER, fragment)
    shaderBuilder.addUniform('highp sampler2D', BUILDING_FACES_SAMPLER, fragment)
    const factory = () => factories.get(context) ?? createLookupTexture
    renderResources.uniformMap = {
      ...renderResources.uniformMap,
      [BUILDING_LOOKUP_SAMPLER]: () => lookups.get(model)?.texture ?? emptyTexture(context, factory()),
      [BUILDING_FACES_SAMPLER]: () => lookups.get(model)?.faces ?? emptyFaceTexture(context, factory()),
    }
  }
  wrapper[WRAPPED] = original
  stage.process = wrapper
}

/** The stats of a tile's features, their properties and twins included, and each feature's `featureKey`. */
export function tileFeatureStats(
  content: Cesium.Cesium3DTileContent,
  primitives: readonly PrimitiveGeometry[],
): { stats: TileFeatureStats; keys: string[] } {
  const count = content.featuresLength
  const stats = computeFeatureStats(primitives, count)
  const keys: string[] = new Array<string>(count)
  for (let f = 0; f < count; f++) {
    const feature = content.getFeature(f)
    keys[f] = featureKey(feature)
    stats.groundOffset[f] = featureGroundOffset(feature)
    stats.hash[f] = featureHash(feature)
  }
  fillTwins(stats, keys)
  return { stats, keys }
}

/** What one build step did: started or advanced a tile's build, finished it, gave up on it, or found it not ready. */
type StepOutcome = 'progress' | 'built' | 'skipped' | 'waiting'

/** A tile's lookup and face table in the making, kept across frames until its last step publishes both. */
interface BuildJob {
  readonly model: object
  readonly stats: TileFeatureStats
  readonly keys: readonly string[]
  readonly faces: FaceBuilder
}

interface Attachment {
  readonly context: LookupContext
  readonly maxTextureSize: number
  readonly built: Set<object>
  /** Each tile whose build has started and not yet published. */
  readonly jobs: Map<Cesium.Cesium3DTile, BuildJob>
  /** Each loaded tile whose geometry was read. */
  readonly readTiles: Set<Cesium.Cesium3DTile>
  /** The `wantedPartsVersion` that `readTiles` were last queued for. */
  partsVersion: number
  /** The read tiles in which the wanted building parts are still to be looked for. */
  partsDue: Set<Cesium.Cesium3DTile>
  /** The tiles in which this pass found a building part to hide, whether or not their build succeeds. */
  readonly partsFound: Set<Cesium.Cesium3DTile>
  readonly createTexture: LookupTextureFactory
  /** The clock each frame's build budget is measured on. */
  readonly now: () => number
  /** Set once a tile of this tileset had unreadable primitives, so that is logged once. */
  unreadableLogged: boolean
  /** Set once a tile of this tileset drew its primitives in different frames, so that is logged once. */
  framesLogged: boolean
  /** Set once a tile of this tileset passed the per-tile face cap, so that is logged once. */
  faceCapLogged: boolean
  /** Set once a tile of this tileset lacked a private Cesium model field, so that is logged once. */
  missingFieldLogged: boolean
}

/** Logs once per tileset that a private Cesium model field the lookup reads is missing. */
function warnMissingField(field: string, attachment: Attachment): void {
  if (attachment.missingFieldLogged) return
  attachment.missingFieldLogged = true
  console.warn(
    `[buildingBaseLookup] a building tile's Cesium model is missing private field ${field} ` +
      `(Cesium ${PRIVATE.VERSION ?? '(unknown version)'}); such tiles show no floor lines and get no shape types`,
  )
}

/** Logs once per tileset that a tile's primitives could not all be read. */
function warnUnreadable(unreadable: readonly string[], attachment: Attachment): void {
  if (attachment.unreadableLogged) return
  attachment.unreadableLogged = true
  console.warn(
    `[buildingBaseLookup] a building tile has unreadable primitives (${unreadable.join('; ')}); such tiles show no floor lines and get no shape types`,
  )
}

/** Whether the readable primitives are not all drawn in the first's model frame. */
function haveDifferentFrames(primitives: readonly PrimitiveGeometry[]): boolean {
  const first = primitives[0]
  if (first === undefined) return false
  return primitives.some((primitive) => !Cesium.Matrix4.equalsEpsilon(first.modelMatrix, primitive.modelMatrix, 1e-6))
}

/** Logs once per tileset that a tile's primitives use different model frames. */
function warnDifferentFrames(attachment: Attachment): void {
  if (attachment.framesLogged) return
  attachment.framesLogged = true
  console.warn(
    "[buildingBaseLookup] a building tile's primitives use different frames; such tiles show no floor lines and get no shape types",
  )
}

/** The model's readable primitives; undefined while it is not ready, empty when the tile must be left unbuilt. */
function readableGeometry(model: PrivateModel, attachment: Attachment): PrimitiveGeometry[] | undefined {
  if (!model.ready) return undefined
  const geometry = readTileGeometry(model, attachment.context._gl)
  if (geometry === undefined) {
    warnMissingField(missingGeometryField(model), attachment)
    return []
  }
  if (geometry.unreadable.length > 0) {
    warnUnreadable(geometry.unreadable, attachment)
    return []
  }
  if (geometry.primitives.length === 0) return []
  if (haveDifferentFrames(geometry.primitives)) {
    warnDifferentFrames(attachment)
    return []
  }
  return geometry.primitives
}

/** Logs, once per tileset, that a tile's features past the per-tile face cap draw walls without openings. */
function warnFaceCap(cut: number, attachment: Attachment): void {
  if (cut === 0 || attachment.faceCapLogged) return
  attachment.faceCapLogged = true
  console.warn(
    `[buildingBaseLookup] a building tile has more wall faces than the face table holds; ${cut} of its ` +
      'features keep none, and their walls show no windows',
  )
}

/**
 * Lays the tile's capped runs into its face table, gives each feature (and each twin) its face
 * range, and creates the lookup and the face table together.
 */
function publishTables(
  model: object,
  stats: TileFeatureStats,
  keys: readonly string[],
  runs: readonly (readonly Run[])[],
  attachment: Attachment,
): void {
  const capped = capTileRuns(runs)
  warnFaceCap(capped.cut, attachment)
  const table = faceTexels(capped.runs, attachment.maxTextureSize)
  stats.faceFirst.set(table.first)
  stats.faceCount.set(table.count)
  fillTwins(stats, keys)
  const { context, createTexture } = attachment
  const texture = createTexture(context, stats.count, LOOKUP_ROWS, lookupTexels(stats))
  let faces: LookupTexture | undefined
  try {
    faces = table.count.some((count) => count > 0)
      ? createTexture(context, table.width, table.height, table.texels)
      : undefined
  } catch (error) {
    texture.destroy()
    throw error
  }
  lookups.set(model, { stats, texture, faces })
  attachment.built.add(model)
}

/**
 * Looks for the wanted building parts in a tile and queues the tile for a restyle where it finds one. A throw is
 * logged naming the tile, which then shows them.
 */
function findParts(
  tile: Cesium.Cesium3DTile,
  attachment: Attachment,
  readPrimitives: () => readonly PrimitiveGeometry[] | undefined,
): void {
  try {
    if (resolveHiddenParts(tile.content, readPrimitives)) attachment.partsFound.add(tile)
  } catch (error) {
    console.error(
      `[buildingBaseLookup] looking for building parts to hide failed for tile ${tile.content?.url ?? '(no content)'}; ` +
        'it shows them',
      error,
    )
  }
}

/** The first step of a tile's build: read-back, stats, tags, twins, and the face builder that steps through the rest. */
function startBuild(tile: Cesium.Cesium3DTile, attachment: Attachment): BuildJob | 'skipped' | 'waiting' {
  const model = modelOf(tile.content)
  const count = tile.content?.featuresLength ?? 0
  if (count === 0) return 'skipped'
  if (model === undefined) {
    warnMissingField('_model', attachment)
    return 'skipped'
  }
  if (lookups.has(model)) return 'skipped'
  if (count > attachment.maxTextureSize) {
    console.warn(
      `[buildingBaseLookup] a tile has ${count} features, more than the texture limit; its facades show no floor lines and get no shape types`,
    )
    return 'skipped'
  }
  const primitives = readableGeometry(model, attachment)
  if (primitives === undefined) return 'waiting'
  if (primitives.length === 0) return 'skipped'
  const { stats, keys } = tileFeatureStats(tile.content, primitives)
  findParts(tile, attachment, () => primitives)
  attachment.readTiles.add(tile)
  return { model, stats, keys, faces: new FaceBuilder(primitives, stats) }
}

/**
 * One step of a tile's build: the start (`startBuild`), then the face builder's steps over chunks
 * of `FACE_BUILD_CHUNK_TRIANGLES` triangles (`FaceBuilder.step`) until its runs are done, then the
 * publish, which lays the face table and creates, records and binds both textures together.
 */
function buildStep(tile: Cesium.Cesium3DTile, attachment: Attachment): StepOutcome {
  const job = attachment.jobs.get(tile)
  if (job === undefined) {
    const started = startBuild(tile, attachment)
    if (typeof started === 'string') return started
    attachment.jobs.set(tile, started)
    return 'progress'
  }
  if (!job.faces.done) {
    job.faces.step({ triangles: FACE_BUILD_CHUNK_TRIANGLES, planeTests: FACE_BUILD_CHUNK_PLANE_TESTS })
    return 'progress'
  }
  attachment.jobs.delete(tile)
  publishTables(job.model, job.stats, job.keys, job.faces.runs, attachment)
  return 'built'
}

/** One step of the tile's build; a throw is logged naming the tile, which then stays without a lookup. */
function tryBuildStep(tile: Cesium.Cesium3DTile, attachment: Attachment): StepOutcome {
  try {
    return buildStep(tile, attachment)
  } catch (error) {
    attachment.jobs.delete(tile)
    console.error(
      `[buildingBaseLookup] the building lookup or face table build failed for tile ${tile.content?.url ?? '(no content)'}; ` +
        'its facades show no floor lines and get no shape types',
      error,
    )
    return 'skipped'
  }
}

function release(model: object, attachment: Attachment): void {
  const built = lookups.get(model)
  built?.texture.destroy()
  built?.faces?.destroy()
  lookups.delete(model)
  attachment.built.delete(model)
}

/**
 * Steps a tile's build until it ends or the pass's budget, counted from `start` on the attachment's
 * clock, runs out first.
 *
 * @returns The last step's outcome, or 'out of budget' with the build still pending
 */
function buildWithin(tile: Cesium.Cesium3DTile, attachment: Attachment, start: number): StepOutcome | 'out of budget' {
  for (;;) {
    if (attachment.now() - start > BUILDING_LOOKUP_BUILD_BUDGET_MS) return 'out of budget'
    const outcome = tryBuildStep(tile, attachment)
    if (outcome !== 'progress') return outcome
  }
}

/** Steps the pending tiles' builds within the pass's budget; returns the tiles whose build it finished. */
function buildPending(pending: Set<Cesium.Cesium3DTile>, attachment: Attachment, start: number): Cesium.Cesium3DTile[] {
  const built: Cesium.Cesium3DTile[] = []
  for (const tile of pending) {
    const outcome = buildWithin(tile, attachment, start)
    if (outcome === 'out of budget') break
    if (outcome !== 'waiting') pending.delete(tile)
    if (outcome === 'built') built.push(tile)
  }
  return built
}

/** Looks for the wanted building parts in a tile read before, reading its geometry again if it holds their buildings. */
function findPartsAgain(tile: Cesium.Cesium3DTile, attachment: Attachment): void {
  findParts(tile, attachment, () => {
    const model = modelOf(tile.content)
    const primitives = model && readableGeometry(model, attachment)
    return primitives && primitives.length > 0 ? primitives : undefined
  })
}

/** Looks for the wanted building parts in the tiles read before the list of them changed, within the pass's budget. */
function findDueParts(attachment: Attachment, start: number): void {
  const version = wantedPartsVersion()
  if (attachment.partsVersion !== version) {
    attachment.partsVersion = version
    attachment.partsDue = new Set(arePartsWanted() ? attachment.readTiles : [])
  }
  for (const tile of attachment.partsDue) {
    if (attachment.now() - start > BUILDING_LOOKUP_BUILD_BUDGET_MS) break
    attachment.partsDue.delete(tile)
    findPartsAgain(tile, attachment)
  }
}

/** Drops what the attachment holds of a tile that unloads, or of any tile once it detaches. */
function forgetTile(tile: Cesium.Cesium3DTile, attachment: Attachment): void {
  attachment.jobs.delete(tile)
  attachment.readTiles.delete(tile)
  attachment.partsDue.delete(tile)
  attachment.partsFound.delete(tile)
  forgetHiddenParts(tile.content)
}

/**
 * Builds a lookup and a face table for each tile of the tileset as it loads, a step at a time
 * within each frame's budget, and releases both as the tile unloads. `installBuildingLookupStage`
 * must have run for the facade shader to see them. A tile shows no floor lines until both are
 * built, and none at all on WebGL1.
 *
 * It also finds the building parts to hide (`buildingPartHiding.ts`) in each tile it reads, and looks again in the
 * tiles already read when the list of parts changes.
 *
 * @param tileset - The OSM Buildings tileset
 * @param scene - The scene drawing it
 * @param createTexture - Makes each tile's lookup texture (`createLookupTexture`)
 * @param restyleWhen - Whether new stats can change the style (`isShapeFallbackOn`); when it
 *   holds, or while building parts are to be hidden, each tile whose lookup a render pass built is restyled
 * @param now - The clock, in milliseconds, each frame's build budget is measured on
 *   (`performance.now`); the build reads no other
 * @returns A function that stops listening and releases every lookup it built
 */
export function attachBuildingLookup(
  tileset: Cesium.Cesium3DTileset,
  scene: Cesium.Scene,
  createTexture: LookupTextureFactory,
  restyleWhen: () => boolean,
  now: () => number,
): () => void {
  const context = (scene as unknown as { context: LookupContext }).context
  if (!context.webgl2) {
    console.warn(
      '[buildingBaseLookup] WebGL1 cannot read buffers back; building facades show no floor lines and get no shape types',
    )
    return () => {}
  }
  const attachment: Attachment = {
    context,
    maxTextureSize: context._gl.getParameter(context._gl.MAX_TEXTURE_SIZE),
    built: new Set(),
    jobs: new Map(),
    readTiles: new Set(),
    partsVersion: wantedPartsVersion(),
    partsDue: new Set(),
    partsFound: new Set(),
    createTexture,
    now,
    unreadableLogged: false,
    framesLogged: false,
    faceCapLogged: false,
    missingFieldLogged: false,
  }
  factories.set(context, createTexture)
  const pending = new Set<Cesium.Cesium3DTile>()
  // Restyles only the tiles a pass built or found a part to hide in, so the style sees their new stats and hidden
  // features without re-evaluating every visible feature.
  const drain = () => {
    const start = now()
    findDueParts(attachment, start)
    const built = buildPending(pending, attachment, start)
    const left = pending.size + attachment.partsDue.size
    if (left === 0) warnMissedParts()
    const stale = new Set(attachment.partsFound)
    attachment.partsFound.clear()
    // Request a frame for the next pass, or to show what this one built or found.
    if (left + built.length + stale.size > 0) scene.requestRender()
    if (built.length > 0 && (arePartsWanted() || restyleWhen())) for (const tile of built) stale.add(tile)
    restyleTiles(stale, tileset.style)
  }
  const removers = [
    tileset.tileLoad.addEventListener((tile: Cesium.Cesium3DTile) => pending.add(tile)),
    tileset.tileUnload.addEventListener((tile: Cesium.Cesium3DTile) => {
      pending.delete(tile)
      forgetTile(tile, attachment)
      const model = modelOf(tile.content)
      if (model !== undefined) release(model, attachment)
    }),
    scene.postRender.addEventListener(drain),
  ]
  return () => {
    for (const remove of removers) remove()
    for (const model of [...attachment.built]) release(model, attachment)
    for (const tile of [...attachment.readTiles]) forgetTile(tile, attachment)
    pending.clear()
    attachment.jobs.clear()
    if (factories.get(context) === createTexture) factories.delete(context)
  }
}
