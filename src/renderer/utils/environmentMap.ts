/**
 * Environment-map options for Cesium primitives.
 *
 * Cesium's dynamic environment map tints image-based lighting with the colour of the
 * ground below it, and its default ground colour (`#717145`) is an olive that casts a
 * green tint over OSM buildings and aircraft models. A neutral grey of the same
 * luminance removes the tint without changing how bright the scene is lit.
 *
 * The sky light of a tileset is also held at one place here (`holdSkyAt`), since CesiumJS would
 * generate it at the tileset's centre and look it up in the frame of the Earth's axes.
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
  const accessor = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(manager), 'position')
  const framed = tileset as unknown as OriginMatrixTileset
  const { get, set } = accessor ?? {}
  if (!get || !set || !framed._initialClippingPlanesOriginMatrix) {
    throw new Error(
      `Cannot hold a tileset's sky light: CesiumJS ${VERSION ?? '(unknown version)'} lacks DynamicEnvironmentMapManager's ` +
        "position accessor or Cesium3DTileset's _initialClippingPlanesOriginMatrix",
    )
  }
  Object.defineProperty(manager, 'position', {
    configurable: true,
    get: () => get.call(manager),
    set: () => {
      // CesiumJS writes the tileset's centre here before every render
    },
  })
  set.call(manager, position)
  framed._initialClippingPlanesOriginMatrix = Cesium.Transforms.eastNorthUpToFixedFrame(position)
}
