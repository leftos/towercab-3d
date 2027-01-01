/**
 * The two tiling pictures of snow that the wind carries over the ground, painted once in a window by seeded functions and
 * put on the graphics card for each viewer that draws it. x runs along the wind, y across it.
 *
 * Both are square and have two channels: CesiumJS loads a narrow mip level, or the rows of a small one with a single
 * channel, without the padding WebGL expects, which leaves the picture unusable.
 */

import * as Cesium from 'cesium'
import { BLOWING_SNOW } from '@/constants/weather'
import { type RandomSource, seededRandom } from '@/utils/lightning'

/** A painted picture: bytes of two channels, a row at a time */
export interface SnowPicture {
  /** Texels along each side, a power of two */
  size: number
  texels: Uint8Array
}

/** A picture on the graphics card; a stage's uniform function returns it as it is */
export interface SnowTexture {
  destroy(): void
}

/** Both pictures on one viewer's graphics context */
export interface SnowPictures {
  readonly gusts: SnowTexture
  readonly groups: SnowTexture
}

interface Canvas {
  size: number
  tileM: readonly [number, number]
  /** How much snow there is, 0 to 1 */
  snow: Float32Array
}

const GUST_SIZE = 256
const GROUP_SIZE = 512
/** Steps the snow is counted in to find its mean */
const TONES = 1024

const between = (random: RandomSource, low: number, high: number) => low + (high - low) * random()

function ramp(from: number, to: number, value: number): number {
  const t = Math.min(Math.max((value - from) / (to - from), 0), 1)
  return t * t * (3 - 2 * t)
}

const canvas = (size: number, tileM: readonly [number, number]): Canvas => ({
  size,
  tileM,
  snow: new Float32Array(size * size),
})

/**
 * Smooth noise that tiles with a picture, 0 to 1, a value for each texel
 *
 * @param cells - Cells of the noise to the tile, along the wind and across it
 */
function tilingNoise(random: RandomSource, size: number, [along, across]: readonly [number, number]): Float32Array {
  const knots = Float32Array.from({ length: along * across }, () => random())
  const values = new Float32Array(size * size)
  for (let y = 0; y < size; y++) {
    const v = (y / size) * across
    const row = Math.floor(v) * along
    const next = ((Math.floor(v) + 1) % across) * along
    const t = ramp(0, 1, v % 1)
    for (let x = 0; x < size; x++) {
      const u = (x / size) * along
      const [left, right] = [Math.floor(u), (Math.floor(u) + 1) % along]
      const s = ramp(0, 1, u % 1)
      const low = knots[row + left] * (1 - s) + knots[row + right] * s
      const high = knots[next + left] * (1 - s) + knots[next + right] * s
      values[y * size + x] = low * (1 - t) + high * t
    }
  }
  return values
}

interface Patch {
  /** Upwind end, and middle across the wind, meters */
  atM: [number, number]
  lengthM: number
  widthM: number
  strength: number
  /** Meters that the middle line swings to either side, and where in its swing it starts */
  bendM: number
  phase: number
}

interface PatchEdges {
  /** Shares of the length over which the upwind end and the downwind one fade */
  tail: number
  front: number
  /** How far the noise moves the edges, as a share of half the width */
  ragged: number
  /** How much the inside dims where the noise is high */
  uneven: number
}

/** A soft patch with ragged edges and an uneven inside. What one patch leaves open, the next fills by its share. */
function paintPatch({ size, tileM, snow }: Canvas, patch: Patch, edges: PatchEdges, noise: Float32Array): void {
  const { atM, lengthM, widthM, strength, bendM, phase } = patch
  const { tail, front, ragged, uneven } = edges
  const [alongM, acrossM] = [tileM[0] / size, tileM[1] / size]
  const reachM = (widthM / 2) * (1 + ragged / 2)
  const end = Math.floor((atM[0] + lengthM) / alongM)
  for (let x = Math.ceil(atM[0] / alongM); x <= end; x++) {
    const into = (x * alongM - atM[0]) / lengthM
    const middleM = atM[1] + bendM * Math.sin(phase + 4 * into)
    const last = Math.floor((middleM + reachM) / acrossM)
    for (let y = Math.ceil((middleM - reachM) / acrossM); y <= last; y++) {
      const off = Math.abs((2 * (y * acrossM - middleM)) / widthM)
      const at = (y & (size - 1)) * size + (x & (size - 1))
      const rough = noise[at]
      const tip = 1 - 0.3 * rough - 0.15 * off
      const lit = ramp(0, tail, into - tail * (0.5 * rough + 0.35 * off)) * ramp(tip, tip - front, into)
      const value = strength * lit * ramp(1, 0.25, off + ragged * (rough - 0.5)) * (1 - uneven * rough)
      snow[at] = 1 - (1 - snow[at]) * (1 - value)
    }
  }
}

/** Brings the picture's mean to a value, its clear ground and its fullest snow staying as they are */
function toMean({ snow }: Canvas, mean: number): Float32Array {
  const counts = new Uint32Array(TONES)
  for (const value of snow) counts[Math.round(value * (TONES - 1))]++
  const meanAt = (power: number) =>
    counts.reduce((sum, count, tone) => sum + count * (tone / (TONES - 1)) ** power, 0) / snow.length
  let [low, high] = [0.1, 10]
  for (let i = 0; i < 24; i++) {
    const middle = (low + high) / 2
    if (meanAt(middle) > mean) low = middle
    else high = middle
  }
  const tones = Float32Array.from(counts, (_, tone) => (tone / (TONES - 1)) ** low)
  return snow.map((value) => tones[Math.round(value * (TONES - 1))])
}

/** The bytes of a picture from its snow and what its second channel holds */
function picture(size: number, snow: Float32Array, second: (x: number, y: number) => number): SnowPicture {
  const texels = new Uint8Array(size * size * 2)
  for (let i = 0; i < snow.length; i++) {
    texels[2 * i] = Math.round(255 * snow[i])
    texels[2 * i + 1] = Math.round(255 * second(i % size, Math.floor(i / size)))
  }
  return { size, texels }
}

/** Shortest way from one place to another on a tile that repeats, meters */
function apartM(a: number, b: number, tileM: number): number {
  const way = Math.abs(a - b) % tileM
  return Math.min(way, tileM - way)
}

/** Whether two gust patches leave clear ground between them along the wind, or pass side by side */
function keepApart(a: Patch, b: Patch): boolean {
  const [tileAlong, tileAcross] = BLOWING_SNOW.gustTileM
  const along = apartM(a.atM[0] + a.lengthM / 2, b.atM[0] + b.lengthM / 2, tileAlong)
  const across = apartM(a.atM[1], b.atM[1], tileAcross)
  const isClear = along > (a.lengthM + b.lengthM) / 2 + 0.25 * Math.min(a.lengthM, b.lengthM)
  return isClear || across > 0.4 * (a.widthM + b.widthM)
}

/**
 * Gust patches thrown on the tile wherever there is room, so that they stand in no rows. About a fifth of a length is the
 * faint ends, so they are seen 40 to 120 m long, half a length or more apart.
 */
function gustPatches(random: RandomSource): Patch[] {
  const [tileAlong, tileAcross] = BLOWING_SNOW.gustTileM
  const placed: Patch[] = []
  for (let i = 0; i < 900; i++) {
    const lengthM = between(random, 50, 150)
    const patch: Patch = {
      atM: [between(random, 0, tileAlong), between(random, 0, tileAcross)],
      lengthM,
      widthM: lengthM * between(random, 0.35, 0.55),
      strength: between(random, 0.75, 1),
      bendM: between(random, 2, 6),
      phase: between(random, 0, 2 * Math.PI),
    }
    if (placed.every((other) => keepApart(patch, other))) placed.push(patch)
  }
  return placed
}

/** Sideways waver, 0.5 in the mean, whose slope stays so low that nothing it moves folds */
function waver(random: RandomSource): (x: number, y: number) => number {
  const waves = [
    [7, 3],
    [9, -4],
    [11, 2],
    [13, -5],
  ].map(([along, across]) => ({ along, across, phase: between(random, 0, 2 * Math.PI) }))
  const turn = (2 * Math.PI) / GUST_SIZE
  return (x, y) =>
    0.5 + 0.125 * waves.reduce((sum, wave) => sum + Math.sin(turn * (wave.along * x + wave.across * y) + wave.phase), 0)
}

/**
 * Paints the gusts: how far a place lies in one, and in the second channel the sideways waver of the groups
 *
 * @returns The picture, the same each time
 */
export function paintGusts(): SnowPicture {
  const random = seededRandom(7)
  const on = canvas(GUST_SIZE, BLOWING_SNOW.gustTileM)
  const coarse = tilingNoise(random, GUST_SIZE, [32, 32])
  const fine = tilingNoise(random, GUST_SIZE, [64, 64])
  const rough = coarse.map((value, i) => 0.65 * value + 0.35 * fine[i])
  for (const patch of gustPatches(random)) {
    paintPatch(on, patch, { tail: 0.35, front: 0.3, ragged: 1, uneven: 0.2 }, rough)
  }
  return picture(GUST_SIZE, toMean(on, BLOWING_SNOW.gustMean), waver(random))
}

/**
 * Paints the groups in which snow streams over the ground: soft, 3 to 8 m wide and 20 to 50 m long
 *
 * @returns The picture, the same each time; its second channel is empty
 */
export function paintGroups(): SnowPicture {
  const random = seededRandom(11)
  const on = canvas(GROUP_SIZE, BLOWING_SNOW.groupTileM)
  const rough = tilingNoise(random, GROUP_SIZE, [32, 64])
  const [columns, rows] = [10, 26]
  for (let i = 0; i < columns * rows; i++) {
    const patch: Patch = {
      atM: [
        ((i % columns) + random()) * (on.tileM[0] / columns),
        (Math.floor(i / columns) + random()) * (on.tileM[1] / rows),
      ],
      // The soft ends and sides are wider than what is seen of a group.
      lengthM: between(random, 28, 56),
      widthM: between(random, 6, 12),
      strength: between(random, 0.75, 1),
      bendM: between(random, 0, 1),
      phase: between(random, 0, 2 * Math.PI),
    }
    paintPatch(on, patch, { tail: 0.4, front: 0.45, ragged: 0.4, uneven: 0.35 }, rough)
  }
  return picture(GROUP_SIZE, toMean(on, BLOWING_SNOW.groupMean), () => 0)
}

/** The mip levels of a picture under its own, each the mean of four texels of the one over it */
function mipLevels({ size, texels }: SnowPicture): Uint8Array[] {
  const levels: Uint8Array[] = []
  let above = texels
  for (let side = size >> 1; side >= 1; side >>= 1) {
    const level = new Uint8Array(side * side * 2)
    const row = side * 4
    for (let i = 0; i < level.length; i++) {
      const at = Math.floor((i >> 1) / side) * 2 * row + ((i >> 1) % side) * 4 + (i & 1)
      level[i] = (above[at] + above[at + 2] + above[at + row] + above[at + row + 2] + 2) >> 2
    }
    levels.push(level)
    above = level
  }
  return levels
}

/** CesiumJS's own classes for a texture, which its type declarations leave out */
const PRIVATE = Cesium as unknown as {
  readonly Texture: new (options: object) => SnowTexture
  readonly Sampler: new (options: object) => object
  readonly TextureWrap: { readonly REPEAT: number }
}

interface Painted {
  picture: SnowPicture
  mips: Uint8Array[]
}

let painted: { gusts: Painted; groups: Painted } | null = null

/** Both pictures with their mip levels, painted at the first call in this window */
function paintedOnce(): { gusts: Painted; groups: Painted } {
  if (!painted) {
    const withMips = (paint: () => SnowPicture): Painted => {
      const made = paint()
      return { picture: made, mips: mipLevels(made) }
    }
    const startMs = performance.now()
    painted = { gusts: withMips(paintGusts), groups: withMips(paintGroups) }
    console.log(`[BlowingSnow] Painted the pictures of blowing snow in ${Math.round(performance.now() - startMs)} ms`)
  }
  return painted
}

function toCard(context: unknown, { picture: { size, texels }, mips }: Painted): SnowTexture {
  const { Texture, Sampler, TextureWrap } = PRIVATE
  return new Texture({
    context,
    width: size,
    height: size,
    pixelFormat: Cesium.PixelFormat.RG,
    pixelDatatype: Cesium.PixelDatatype.UNSIGNED_BYTE,
    flipY: false,
    source: { width: size, height: size, arrayBufferView: texels, mipLevels: mips },
    sampler: new Sampler({
      wrapS: TextureWrap.REPEAT,
      wrapT: TextureWrap.REPEAT,
      minificationFilter: Cesium.TextureMinificationFilter.LINEAR_MIPMAP_LINEAR,
      magnificationFilter: Cesium.TextureMagnificationFilter.LINEAR,
      maximumAnisotropy: 16,
    }),
  })
}

/**
 * Puts the pictures on a viewer's graphics context. Call it outside a draw, since it binds textures.
 *
 * @returns The pictures, which the caller destroys with `destroySnowPictures`, or null when they cannot be made, which is
 *   logged; no blowing snow is drawn then
 */
export function createSnowPictures(viewer: Cesium.Viewer): SnowPictures | null {
  const { context } = viewer.scene as unknown as { context: unknown }
  let gusts: SnowTexture | null = null
  try {
    const pictures = paintedOnce()
    gusts = toCard(context, pictures.gusts)
    return { gusts, groups: toCard(context, pictures.groups) }
  } catch (error) {
    gusts?.destroy()
    console.error('[BlowingSnow] The pictures of blowing snow cannot be made, so none is drawn:', error)
    return null
  }
}

/** Frees the pictures; a destroyed viewer has already taken them with its context. */
export function destroySnowPictures(viewer: Cesium.Viewer, pictures: SnowPictures): void {
  if (viewer.isDestroyed()) return
  pictures.gusts.destroy()
  pictures.groups.destroy()
}
