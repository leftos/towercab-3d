/**
 * Environment-map options for Cesium primitives.
 *
 * Cesium's dynamic environment map tints image-based lighting with the colour of the
 * ground below it, and its default ground colour (`#717145`) is an olive that casts a
 * green tint over OSM buildings and aircraft models. A neutral grey of the same
 * luminance removes the tint without changing how bright the scene is lit.
 *
 * The sky light of a tileset is also held at one place here (`holdSkyAt`), since CesiumJS would
 * generate it at the tileset's centre and look it up in the frame of the Earth's axes. That of a model
 * follows the model, but never below the ellipsoid (`keepSkyAboveEllipsoid`).
 */

import * as Cesium from 'cesium'
import { ENVIRONMENT_MAP_GROUND_COLOR } from '@/constants'

/**
 * Environment-map options with a neutral grey ground colour.
 *
 * `groundColor` is required here because this helper always sets it, which spares callers
 * and tests a check Cesium's own option type asks for.
 */
export interface NeutralEnvironmentMapOptions extends Cesium.DynamicEnvironmentMapManager.ConstructorOptions {
  groundColor: Cesium.Color
}

/**
 * Options that give a Cesium tileset or model an untinted environment map.
 *
 * Every call returns a new object holding a new colour, since Cesium keeps the colour on
 * the primitive's own environment map manager.
 *
 * @returns The `environmentMapOptions` creation option for a tileset or model
 */
export function neutralEnvironmentMapOptions(): NeutralEnvironmentMapOptions {
  return {
    groundColor: Cesium.Color.fromCssColorString(ENVIRONMENT_MAP_GROUND_COLOR),
  }
}

/** CesiumJS's version, which its type file leaves out. */
const { VERSION } = Cesium as unknown as { readonly VERSION?: string }

/** The private part of a tileset that turns its normals into the frame of the sky lookup. */
interface OriginMatrixTileset {
  _initialClippingPlanesOriginMatrix?: Cesium.Matrix4
}

/** The private parts of an environment map manager's `position`, taken from its prototype. */
interface PositionAccessor {
  get: () => Cesium.Cartesian3 | undefined
  set: (value: Cesium.Cartesian3) => void
}

/** The `position` accessor of CesiumJS's environment map manager, or undefined when this CesiumJS has none. */
function positionAccessor(manager: object): PositionAccessor | undefined {
  const { get, set } = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(manager), 'position') ?? {}
  return get && set ? { get, set } : undefined
}

/**
 * Holds a tileset's environment-map sky light at one place: the map is generated there, and normals
 * are looked up in that place's east-north-up frame.
 *
 * CesiumJS writes the tileset's centre into its environment map manager before every render, which
 * for a worldwide tileset is near the Earth's centre, so the manager is given a `position` of its own
 * that ignores writes. The frame is the tileset's clipping plane origin matrix, which CesiumJS leaves
 * at the Earth's axes for such a tileset; the app uses no clipping planes or polygons. Calling again
 * moves both.
 *
 * @param tileset - Tileset whose sky light to hold
 * @param position - Place on or above the ground, in fixed-frame coordinates
 * @throws When CesiumJS no longer has the private parts this changes
 */
export function holdSkyAt(tileset: Cesium.Cesium3DTileset, position: Cesium.Cartesian3): void {
  const manager = tileset.environmentMapManager
  const accessor = positionAccessor(manager)
  const framed = tileset as unknown as OriginMatrixTileset
  if (!accessor || !framed._initialClippingPlanesOriginMatrix) {
    throw new Error(
      `Cannot hold a tileset's sky light: CesiumJS ${VERSION ?? '(unknown version)'} lacks DynamicEnvironmentMapManager's ` +
        "position accessor or Cesium3DTileset's _initialClippingPlanesOriginMatrix",
    )
  }
  Object.defineProperty(manager, 'position', {
    configurable: true,
    get: () => accessor.get.call(manager),
    set: () => {
      // CesiumJS writes the tileset's centre here before every render
    },
  })
  accessor.set.call(manager, position)
  framed._initialClippingPlanesOriginMatrix = Cesium.Transforms.eastNorthUpToFixedFrame(position)
}

/**
 * Lowest height in meters above the ellipsoid a model's sky light is generated at: CesiumJS's radiance shader puts a
 * point below the ellipsoid on it, where rays to the sky count as hitting the ground.
 */
const LOWEST_SKY_HEIGHT_M = 5

const scratchCartographic = new Cesium.Cartographic()
const scratchLifted = new Cesium.Cartesian3()

/** The place itself, or the one straight above it at the lowest sky height when it lies lower. */
function liftedAboveEllipsoid(place: Cesium.Cartesian3): Cesium.Cartesian3 {
  const at = Cesium.Cartographic.fromCartesian(place, Cesium.Ellipsoid.WGS84, scratchCartographic)
  // Exactly at the Earth's centre there is no height, and the place is passed on
  if (!at || at.height >= LOWEST_SKY_HEIGHT_M) return place
  return Cesium.Cartesian3.fromRadians(
    at.longitude,
    at.latitude,
    LOWEST_SKY_HEIGHT_M,
    Cesium.Ellipsoid.WGS84,
    scratchLifted,
  )
}

let warnedNoPositionAccessor = false

function warnNoPositionAccessor(): void {
  if (warnedNoPositionAccessor) return
  warnedNoPositionAccessor = true
  console.warn(
    `Cannot keep a model's sky light above the ellipsoid: CesiumJS ${VERSION ?? '(unknown version)'} lacks ` +
      "DynamicEnvironmentMapManager's position accessor",
  )
}

/**
 * Keeps a model's environment-map sky light above the ellipsoid, where the ground at an airport may lie below it.
 *
 * CesiumJS writes the model's centre into its environment map manager before every update, so the manager is given a
 * `position` of its own that lifts a low place straight up. Call it once for a loaded model.
 *
 * @param model - Model whose sky light to keep above the ellipsoid
 */
export function keepSkyAboveEllipsoid(model: Pick<Cesium.Model, 'environmentMapManager'>): void {
  const manager = model.environmentMapManager
  const accessor = positionAccessor(manager)
  if (!accessor) {
    warnNoPositionAccessor()
    return
  }
  Object.defineProperty(manager, 'position', {
    configurable: true,
    get: () => accessor.get.call(manager),
    set: (value: Cesium.Cartesian3) => accessor.set.call(manager, liftedAboveEllipsoid(value)),
  })
}
