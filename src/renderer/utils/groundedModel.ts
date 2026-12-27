/**
 * Loads a glTF model and keeps it standing on the ground.
 *
 * The model's ground is what `resolveGroundHeight` picks: the terrain sample, the loaded globe tile,
 * or the field elevation. Without real terrain at load the model goes straight onto the field
 * elevation and is re-placed once terrain arrives; only a failed or empty first sample of real
 * terrain falls back to the globe height and then the field elevation. The model listens to
 * `globe.terrainProviderChanged` for as long as it lives and samples again at the model's current
 * position on every change to a real provider: the newest sample wins, the model stays where it is
 * while a sample is pending, and a re-sample that fails or has no height keeps the ground the model
 * already stands on.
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
  /** Where the model stands now, in degrees, read at the start of every terrain sample */
  position: () => { lat: number; lon: number }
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
  /** Ground height the model currently stands on, in meters above the ellipsoid */
  groundHeight: () => number
  /** Cancels a load in flight, stops listening for terrain changes, and removes and destroys the model */
  dispose: () => void
}

/** A terrain provider that can give real heights: the bare ellipsoid stands in until world terrain loads. */
export function terrainReady(provider: Cesium.TerrainProvider | undefined): provider is Cesium.TerrainProvider {
  return provider !== undefined && !(provider instanceof Cesium.EllipsoidTerrainProvider)
}

/** Cesium's draw lists, private to it: per frustum and pass, the commands and how many the last frame wrote. */
interface PrivateScene {
  _defaultView?: { frustumCommandsList?: Array<{ commands: unknown[][]; indices: number[] }> }
}

let loggedMissingDrawLists = false

function logMissingDrawLists(): void {
  if (loggedMissingDrawLists) return
  loggedMissingDrawLists = true
  console.error(
    "[GroundedModel] Cesium's private field _defaultView.frustumCommandsList is missing, " +
      'so removed models stay in memory until their draw slots are reused',
  )
}

// Cesium restarts each pass's command count every frame but never shortens the array, so the commands past the
// count keep a removed model and its memory alive. After the next frame, everything past the count is old.
function dropStaleDrawCommands(scene: Cesium.Scene): void {
  const dropAfterFrame = (): void => {
    scene.postRender.removeEventListener(dropAfterFrame)
    const frustums = (scene as unknown as PrivateScene)._defaultView?.frustumCommandsList
    if (!frustums) {
      logMissingDrawLists()
      return
    }
    for (const { commands, indices } of frustums) {
      commands.forEach((passCommands, pass) => {
        passCommands.length = Math.min(passCommands.length, indices[pass])
      })
    }
  }
  scene.postRender.addEventListener(dropAfterFrame)
}

function removeModel(viewer: Cesium.Viewer, model: Cesium.Model): void {
  viewer.scene.primitives.remove(model)
  if (!model.isDestroyed()) {
    model.destroy()
  }
  dropStaleDrawCommands(viewer.scene)
  viewer.scene.requestRender()
}

function cartographicOf(point: { lat: number; lon: number }): Cesium.Cartographic {
  return Cesium.Cartographic.fromDegrees(point.lon, point.lat)
}

/** Current ground placement, shared by the model's terrain sampling callbacks. */
interface Grounding {
  /** Whether the model has a ground to stand on yet */
  placed: boolean
  groundFrom: (sampled: number | undefined, at: Cesium.Cartographic) => number
  placeAt: (height: number) => void
}

function applySample(samples: Cesium.Cartographic[], at: Cesium.Cartographic, grounding: Grounding): void {
  const sampled = samples[0]?.height
  if (!grounding.placed) {
    grounding.placeAt(grounding.groundFrom(sampled, at))
    return
  }
  if (sampled !== undefined && Number.isFinite(sampled)) {
    grounding.placeAt(sampled)
  }
}

function applySampleFailure(
  error: unknown,
  at: Cesium.Cartographic,
  label: GroundedModelOptions['label'],
  grounding: Grounding,
): void {
  const failure = grounding.placed ? 'keeping the ground it stands on' : 'placing on the field elevation'
  console.warn(`[${label.source}] Failed to sample terrain for ${label.subject}; ${failure}:`, error)
  if (!grounding.placed) {
    grounding.placeAt(grounding.groundFrom(undefined, at))
  }
}

/**
 * Loads a model, adds it to the scene and places it on the ground.
 *
 * @param options - The model, its place and its callbacks
 * @returns Handle that reports the ground height and disposes of the model
 */
export function addGroundedModel(options: GroundedModelOptions): GroundedModel {
  const { viewer, label, position, matrixAt, fieldElevationFt } = options
  const initial = position()
  const elevation = feetToMeters(fieldElevationFt)
  const fieldEllipsoidal = geoidService.mslToEllipsoidal(initial.lat, initial.lon, elevation)

  let ground = fieldEllipsoidal
  let sampleSeq = 0
  let model: Cesium.Model | null = null
  let disposed = false
  let loadStarted = false
  let removeTerrainListener: Cesium.Event.RemoveCallback | null = null
  const isCurrent = () => !disposed && !viewer.isDestroyed()
  const groundFrom = (sampled: number | undefined, at: Cesium.Cartographic) =>
    resolveGroundHeight(sampled, viewer.scene.globe.getHeight(at), fieldEllipsoidal)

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
    grounding.placed = true
    if (model) {
      model.modelMatrix = matrixAt(ground)
      viewer.scene.requestRender()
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

  const grounding: Grounding = { placed: false, groundFrom, placeAt }

  const sampleAndPlace = (provider: Cesium.TerrainProvider): void => {
    const seq = ++sampleSeq
    const at = cartographicOf(position())
    const isLatest = () => isCurrent() && seq === sampleSeq
    Cesium.sampleTerrainMostDetailed(provider, [at])
      .then((samples) => {
        if (isLatest()) applySample(samples, at, grounding)
      })
      .catch((error) => {
        if (isLatest()) applySampleFailure(error, at, label, grounding)
      })
  }

  const onTerrainChanged = (): void => {
    if (!isCurrent()) {
      return
    }
    const next = viewer.terrainProvider as Cesium.TerrainProvider | undefined
    if (!terrainReady(next)) {
      return
    }
    sampleAndPlace(next)
  }

  removeTerrainListener = viewer.scene.globe.terrainProviderChanged.addEventListener(onTerrainChanged)
  const provider = viewer.terrainProvider as Cesium.TerrainProvider | undefined
  if (terrainReady(provider)) {
    sampleAndPlace(provider)
  } else {
    placeAt(fieldEllipsoidal)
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
