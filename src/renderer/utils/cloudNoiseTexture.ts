/**
 * Loads the cloud noise files and puts them on the graphics card as 3D textures.
 *
 * Cesium has a `Texture3D` class that a post-process stage's uniform can bind, but keeps it private: it is
 * missing from the type declarations and may go with an upgrade, so its presence is checked.
 */

import * as Cesium from 'cesium'
import { CLOUD_DETAIL_SIZE, CLOUD_NOISE_FILES, CLOUD_SHAPE_SIZE, noiseMips } from '@/utils/cloudNoise'

/** A cube of noise on the graphics card; a stage's uniform function returns it as it is */
export interface NoiseTexture {
  destroy(): void
}

/** The bytes of both cubes, x fastest */
export interface CloudNoise {
  readonly shape: Uint8Array
  readonly detail: Uint8Array
}

/** Both cubes on one viewer's graphics context */
export interface CloudNoiseTextures {
  readonly shape: NoiseTexture
  readonly detail: NoiseTexture
}

interface CesiumPrivate {
  readonly VERSION?: string
  readonly Texture3D?: new (options: object) => NoiseTexture
  readonly Sampler?: new (options: object) => object
  readonly TextureWrap?: { readonly REPEAT: number }
}

const PRIVATE = Cesium as unknown as CesiumPrivate

let loading: Promise<CloudNoise | null> | null = null
let failureLogged = false
let loadFailed = false

/** Says once in this window that no clouds are drawn, and why */
function logFailure(error: unknown): void {
  if (failureLogged) return
  failureLogged = true
  console.error('[CloudNoise] The cloud noise is not available, so no clouds are drawn:', error)
}

async function loadCube(file: string, size: number): Promise<Uint8Array> {
  const response = await fetch(`./${file}`)
  if (!response.ok) throw new Error(`${file} answered HTTP ${response.status}`)
  const cells = new Uint8Array(await response.arrayBuffer())
  // A server that does not know the file can answer with a page.
  if (cells.length !== size ** 3) throw new Error(`${file} holds ${cells.length} bytes, not ${size ** 3}`)
  return cells
}

async function loadBoth(): Promise<CloudNoise | null> {
  try {
    const [shape, detail] = await Promise.all([
      loadCube(CLOUD_NOISE_FILES.shape, CLOUD_SHAPE_SIZE),
      loadCube(CLOUD_NOISE_FILES.detail, CLOUD_DETAIL_SIZE),
    ])
    if (loadFailed) console.log('[CloudNoise] The cloud noise is here after a retry')
    return { shape, detail }
  } catch (error) {
    loadFailed = true
    logFailure(error)
    return null
  }
}

/**
 * The cloud noise, fetched once per window: callers share a running fetch and then what it brought. Null when it
 * could not be loaded, which is logged once; the next call fetches again.
 */
export function loadCloudNoise(): Promise<CloudNoise | null> {
  loading ??= loadBoth().then((noise) => {
    if (!noise) loading = null
    return noise
  })
  return loading
}

function createCube(context: unknown, cells: Uint8Array, size: number): NoiseTexture {
  const { Texture3D, Sampler, TextureWrap } = PRIVATE
  if (!Texture3D || !Sampler || !TextureWrap) {
    throw new Error(`Cesium ${PRIVATE.VERSION} lacks Texture3D, Sampler or TextureWrap`)
  }
  return new Texture3D({
    context,
    width: size,
    height: size,
    depth: size,
    pixelFormat: Cesium.PixelFormat.RED,
    pixelDatatype: Cesium.PixelDatatype.UNSIGNED_BYTE,
    flipY: false,
    // The storage is laid out for the levels given here, so Cesium's own generateMipmap would add none.
    source: { width: size, height: size, depth: size, arrayBufferView: cells, mipLevels: noiseMips(cells, size) },
    sampler: new Sampler({
      wrapS: TextureWrap.REPEAT,
      wrapT: TextureWrap.REPEAT,
      wrapR: TextureWrap.REPEAT,
      minificationFilter: Cesium.TextureMinificationFilter.LINEAR_MIPMAP_LINEAR,
      magnificationFilter: Cesium.TextureMagnificationFilter.LINEAR,
    }),
  })
}

/**
 * Puts the noise on a viewer's graphics context. Call it outside a draw, since it binds textures.
 *
 * @returns The textures, which the caller destroys with `destroyCloudNoiseTextures`, or null when they cannot be
 *   made, which is logged once
 */
export function createCloudNoiseTextures(viewer: Cesium.Viewer, noise: CloudNoise): CloudNoiseTextures | null {
  const { context } = viewer.scene as unknown as { context: unknown }
  let shape: NoiseTexture | null = null
  try {
    shape = createCube(context, noise.shape, CLOUD_SHAPE_SIZE)
    return { shape, detail: createCube(context, noise.detail, CLOUD_DETAIL_SIZE) }
  } catch (error) {
    shape?.destroy()
    logFailure(error)
    return null
  }
}

/** Frees the textures; a destroyed viewer has already taken them with its context. */
export function destroyCloudNoiseTextures(viewer: Cesium.Viewer, textures: CloudNoiseTextures): void {
  if (viewer.isDestroyed()) return
  textures.shape.destroy()
  textures.detail.destroy()
}
