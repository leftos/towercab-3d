/**
 * Reading a loaded building tile's triangles back from the GPU: WebGL2 keeps no CPU copy of its vertex and index
 * buffers. The buffers are reached through private fields of Cesium's model, all declared here.
 */
import * as Cesium from 'cesium'

/** One triangle-list primitive of a tile, read back from the GPU. */
export interface PrimitiveGeometry {
  /** xyz per vertex, in the primitive's model coordinates. */
  readonly positions: Float32Array
  /** The feature id of each vertex. */
  readonly featureIds: ArrayLike<number>
  /** Three vertex indices per triangle, counter-clockwise seen from the front. */
  readonly indices: ArrayLike<number>
  /** Model coordinates to Earth-fixed coordinates. */
  readonly modelMatrix: Cesium.Matrix4
}

interface PrivateBuffer {
  readonly _buffer: WebGLBuffer
  readonly sizeInBytes: number
}

interface PrivateAttribute {
  readonly semantic: string
  readonly setIndex?: number
  readonly buffer?: PrivateBuffer
  readonly count: number
  readonly byteOffset?: number
  readonly byteStride?: number
  readonly componentDatatype: number
  readonly quantization?: unknown
}

interface PrivatePrimitive {
  readonly attributes: readonly PrivateAttribute[]
  readonly indices?: { readonly buffer?: PrivateBuffer; readonly count: number; readonly indexDatatype: number }
  readonly primitiveType: number
}

interface PrivateRuntimeNode {
  readonly runtimePrimitives?: readonly {
    readonly primitive: PrivatePrimitive
    readonly drawCommand?: { readonly modelMatrix: Cesium.Matrix4 }
  }[]
}

export interface PrivateModel {
  readonly ready: boolean
  /** Cesium leaves a slot empty for a node it skips, so the list can be sparse. */
  readonly _sceneGraph?: { readonly _runtimeNodes?: readonly (PrivateRuntimeNode | undefined)[] }
}

function readBack(gl: WebGL2RenderingContext, buffer: PrivateBuffer): ArrayBuffer {
  const bytes = new Uint8Array(buffer.sizeInBytes)
  gl.bindBuffer(gl.COPY_READ_BUFFER, buffer._buffer)
  gl.getBufferSubData(gl.COPY_READ_BUFFER, 0, bytes)
  gl.bindBuffer(gl.COPY_READ_BUFFER, null)
  return bytes.buffer
}

/** Why an attribute cannot be read as tightly packed floats, or undefined when it can. */
function attributeProblem(
  attribute: PrivateAttribute | undefined,
  name: string,
  components: number,
): string | undefined {
  if (attribute === undefined) return `${name} missing`
  if (attribute.buffer === undefined) return `${name} has no GPU buffer`
  if (attribute.quantization !== undefined) return `${name} quantized`
  if (attribute.componentDatatype !== Cesium.ComponentDatatype.FLOAT) return `${name} not float`
  const stride = attribute.byteStride
  if (stride !== undefined && stride !== components * 4) return `${name} interleaved`
  return undefined
}

/** Bytes of one index of `datatype`. */
function indexBytes(datatype: number): number {
  if (datatype === Cesium.IndexDatatype.UNSIGNED_INT) return 4
  if (datatype === Cesium.IndexDatatype.UNSIGNED_BYTE) return 1
  return 2
}

function readIndices(gl: WebGL2RenderingContext, indices: NonNullable<PrivatePrimitive['indices']>): ArrayLike<number> {
  const bytes = readBack(gl, indices.buffer as PrivateBuffer)
  const width = indexBytes(indices.indexDatatype)
  if (width === 4) return new Uint32Array(bytes, 0, indices.count)
  if (width === 1) return new Uint8Array(bytes, 0, indices.count)
  return new Uint16Array(bytes, 0, indices.count)
}

/** The primitive's geometry, or why it cannot be read. */
function readPrimitive(
  gl: WebGL2RenderingContext,
  primitive: PrivatePrimitive,
  modelMatrix: Cesium.Matrix4,
): PrimitiveGeometry | string {
  const position = primitive.attributes.find((a) => a.semantic === 'POSITION')
  const featureId = primitive.attributes.find((a) => a.semantic === '_FEATURE_ID' && a.setIndex === 0)
  const indices = primitive.indices
  if (primitive.primitiveType !== Cesium.PrimitiveType.TRIANGLES) return 'not a triangle list'
  if (indices?.buffer === undefined) return 'no index buffer'
  const problem = attributeProblem(position, 'POSITION', 3) ?? attributeProblem(featureId, '_FEATURE_ID_0', 1)
  if (problem !== undefined) return problem
  return readVertices(gl, position as PrivateAttribute, featureId as PrivateAttribute, indices, modelMatrix)
}

/**
 * Reads the indices, then every vertex they or the attributes' counts reach. A Draco-decoded
 * attribute keeps its glTF accessor's count while its buffer holds every decoded vertex, so the
 * largest index can pass `count`; the buffer's size is not the count either, since attributes can
 * share one buffer at different offsets.
 */
function readVertices(
  gl: WebGL2RenderingContext,
  position: PrivateAttribute,
  featureId: PrivateAttribute,
  indexBuffer: NonNullable<PrivatePrimitive['indices']>,
  modelMatrix: Cesium.Matrix4,
): PrimitiveGeometry | string {
  const needed = indexBuffer.count * indexBytes(indexBuffer.indexDatatype)
  const has = (indexBuffer.buffer as PrivateBuffer).sizeInBytes
  if (needed !== has) {
    return `index count ${indexBuffer.count} does not match its buffer (needs ${needed} bytes, has ${has})`
  }
  const indices = readIndices(gl, indexBuffer)
  let largest = -1
  for (let i = 0; i < indices.length; i++) largest = Math.max(largest, indices[i])
  const vertices = Math.max(position.count, featureId.count, largest + 1)
  const overrun =
    bufferOverrun(position, 'POSITION', 3, vertices) ?? bufferOverrun(featureId, '_FEATURE_ID_0', 1, vertices)
  if (overrun !== undefined) return overrun
  return {
    positions: readFloats(gl, position, 3, vertices),
    featureIds: readFloats(gl, featureId, 1, vertices),
    indices,
    modelMatrix,
  }
}

/** Why `vertices` vertices of `name` do not fit in its buffer, or undefined when they do. */
function bufferOverrun(
  attribute: PrivateAttribute,
  name: string,
  components: number,
  vertices: number,
): string | undefined {
  const needed = (attribute.byteOffset ?? 0) + vertices * components * 4
  const has = (attribute.buffer as PrivateBuffer).sizeInBytes
  return needed > has ? `${name} past its buffer (needs ${needed} bytes, has ${has})` : undefined
}

/** `vertices` vertices of an attribute `attributeProblem` and `bufferOverrun` passed, as `components` floats each. */
function readFloats(
  gl: WebGL2RenderingContext,
  attribute: PrivateAttribute,
  components: number,
  vertices: number,
): Float32Array {
  const bytes = readBack(gl, attribute.buffer as PrivateBuffer)
  return new Float32Array(bytes, attribute.byteOffset ?? 0, vertices * components)
}

/** A model's readable triangle primitives, and why each other one could not be read. */
export interface TileGeometry {
  readonly primitives: PrimitiveGeometry[]
  readonly unreadable: string[]
}

/**
 * Reads a ready model's triangle primitives back from the GPU.
 *
 * @returns The geometry, or undefined when a private field the read relies on (`_sceneGraph`,
 *   `_runtimeNodes` or a primitive's `drawCommand`) is missing, as when a Cesium upgrade renames it
 */
export function readTileGeometry(model: PrivateModel, gl: WebGL2RenderingContext): TileGeometry | undefined {
  const nodes = model._sceneGraph?._runtimeNodes
  if (nodes === undefined) return undefined
  const geometry: TileGeometry = { primitives: [], unreadable: [] }
  for (const node of nodes) {
    if (node === undefined) continue
    if (node.runtimePrimitives === undefined) {
      geometry.unreadable.push('runtime node has no primitive list')
      continue
    }
    for (const runtime of node.runtimePrimitives) {
      if (runtime.drawCommand === undefined) return undefined
      const read = readPrimitive(gl, runtime.primitive, runtime.drawCommand.modelMatrix)
      if (typeof read === 'string') geometry.unreadable.push(read)
      else geometry.primitives.push(read)
    }
  }
  return geometry
}

/** The private field whose absence leaves `readTileGeometry` undefined. */
export function missingGeometryField(model: PrivateModel): string {
  if (model._sceneGraph === undefined) return '_sceneGraph'
  if (model._sceneGraph._runtimeNodes === undefined) return '_runtimeNodes'
  return 'drawCommand'
}
