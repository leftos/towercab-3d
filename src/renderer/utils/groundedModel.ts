/**
 * Loads a glTF model and keeps it standing on the ground.
 *
 * The model's ground is what `resolveGroundHeight` picks: the terrain sample, the loaded globe tile,
 * or the field elevation. When the terrain provider is not ready at load, the model is placed on the
 * field elevation and re-placed once terrain arrives.
 */

import * as Cesium from 'cesium'
import { geoidService } from '@/services/GeoidService'
import { neutralEnvironmentMapOptions } from '@/utils/environmentMap'
import { feetToMeters, resolveGroundHeight } from '@/utils/towerHeight'

/** What to load, where it stands and who hears about it. */
export interface GroundedModelOptions {
  viewer: Cesium.Viewer
  /** URL the glTF is fetched from */
  url: string
  /** Names the model in log lines: `[source] ... subject` */
  label: { source: string; subject: string }
  lat: number
  lon: number
  /** Airport field elevation in feet above sea level, the ground until terrain is known */
  fieldElevationFt: number
  /** The model's matrix for a ground height in meters above the ellipsoid, read at every placement */
  matrixAt: (ground: number) => Cesium.Matrix4
  shadows: Cesium.ShadowMode
  /** Shader the model is drawn with, or undefined for the glTF's own look; the caller destroys it */
  customShader: Cesium.CustomShader | undefined
  /** Called with the parsed glTF JSON before its materials are read; undefined leaves it alone */
  onGltf: ((gltf: object) => void) | undefined
  /** Called once the model is in the scene, with the ground height it stands on; never after dispose */
  onLoaded: (model: Cesium.Model, ground: number) => void
  /** Called when the load fails, also when it fails after dispose */
  onFailed: (error: unknown) => void
}

/** Handle on a model being loaded or drawn. */
export interface GroundedModel {
  /** Ground height under the model, in meters above the ellipsoid */
  groundHeight: () => number
  /** Cancels a load in flight, stops listening for terrain, and removes and destroys the model */
  dispose: () => void
}

/** A terrain provider that can give real heights: the bare ellipsoid stands in until world terrain loads. */
function terrainReady(provider: Cesium.TerrainProvider | undefined): provider is Cesium.TerrainProvider {
  return provider !== undefined && !(provider instanceof Cesium.EllipsoidTerrainProvider)
}

function removeModel(viewer: Cesium.Viewer, model: Cesium.Model): void {
  viewer.scene.primitives.remove(model)
  if (!model.isDestroyed()) {
    model.destroy()
  }
}

/**
 * Loads a model, adds it to the scene and places it on the ground.
 *
 * @param options - The model, its place and its callbacks
 * @returns Handle that reports the ground height and disposes of the model
 */
export function addGroundedModel(options: GroundedModelOptions): GroundedModel {
  const { viewer, label, lat, lon, matrixAt } = options
  const fieldEllipsoidal = geoidService.mslToEllipsoidal(lat, lon, feetToMeters(options.fieldElevationFt))
  const cartographic = Cesium.Cartographic.fromDegrees(lon, lat)

  let ground = fieldEllipsoidal
  let model: Cesium.Model | null = null
  let disposed = false
  let loadStarted = false
  let removeTerrainListener: Cesium.Event.RemoveCallback | null = null
  const isCurrent = () => !disposed && !viewer.isDestroyed()
  const groundFrom = (sampled: number | undefined) =>
    resolveGroundHeight(sampled, viewer.scene.globe.getHeight(cartographic), fieldEllipsoidal)

  const land = (loaded: Cesium.Model): void => {
    if (!isCurrent()) {
      loaded.destroy()
      return
    }
    loaded.modelMatrix = matrixAt(ground)
    viewer.scene.primitives.add(loaded)
    model = loaded
    options.onLoaded(loaded, ground)
  }

  const placeAt = (height: number): void => {
    ground = height
    if (model) {
      model.modelMatrix = matrixAt(ground)
      return
    }
    if (loadStarted) {
      // The load in flight reads the latest ground when it lands.
      return
    }
    loadStarted = true
    Cesium.Model.fromGltfAsync({
      url: options.url,
      modelMatrix: matrixAt(ground),
      show: true,
      shadows: options.shadows,
      customShader: options.customShader,
      gltfCallback: options.onGltf,
      environmentMapOptions: neutralEnvironmentMapOptions(),
    })
      .then(land)
      .catch(options.onFailed)
  }

  const sampleAndPlace = (provider: Cesium.TerrainProvider): void => {
    Cesium.sampleTerrainMostDetailed(provider, [cartographic.clone()])
      .then((samples) => {
        if (isCurrent()) {
          placeAt(groundFrom(samples[0]?.height))
        }
      })
      .catch((error) => {
        const failure = `Failed to sample terrain for ${label.subject}; placing on the field elevation:`
        console.warn(`[${label.source}] ${failure}`, error)
        if (isCurrent()) {
          placeAt(groundFrom(undefined))
        }
      })
  }

  const onTerrainChanged = (): void => {
    const next = viewer.terrainProvider as Cesium.TerrainProvider | undefined
    if (!isCurrent() || !terrainReady(next)) {
      return
    }
    removeTerrainListener?.()
    removeTerrainListener = null
    sampleAndPlace(next)
  }

  const provider = viewer.terrainProvider as Cesium.TerrainProvider | undefined
  if (terrainReady(provider)) {
    sampleAndPlace(provider)
  } else {
    placeAt(groundFrom(undefined))
    removeTerrainListener = viewer.scene.globe.terrainProviderChanged.addEventListener(onTerrainChanged)
  }

  return {
    groundHeight: () => ground,
    dispose: () => {
      disposed = true
      removeTerrainListener?.()
      removeTerrainListener = null
      if (model && !viewer.isDestroyed()) {
        removeModel(viewer, model)
      }
      model = null
    },
  }
}
