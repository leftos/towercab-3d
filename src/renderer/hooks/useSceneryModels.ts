/**
 * useSceneryModels Hook
 *
 * Draws the models of the current airport's scenery mod where the viewport draws 3D buildings, and
 * hides the OSM buildings they stand in for. A replaced building is hidden only while its model can
 * draw, so a model that is loading or failed leaves no hole.
 *
 * The models are lit like the OSM buildings, and their emissive light comes on with the buildings'
 * windows. A change of sun, light or shadow settings updates the loaded models in place.
 *
 * A tower cab among them is drawn only while the camera is inside it, keeps its own emissive light,
 * is lit as `applyCabLight` says and always casts and receives shadows.
 */

import * as Cesium from 'cesium'
import { type RefObject, useCallback, useEffect, useRef } from 'react'
import { useLampFlash } from '@/hooks/useLampFlash'
import { modService } from '@/services/ModService'
import type { SceneryHandle } from '@/types/harness'
import type { LoadedScenery, LoadedSceneryModel } from '@/types/mod'
import { setHiddenBuildings } from '@/utils/buildingStyle'
import { isInsideCab } from '@/utils/cabView'
import { addGroundedModel, type GroundedModel } from '@/utils/groundedModel'
import { markFlashingMaterial } from '@/utils/lampFlash'
import { towerModelMatrix } from '@/utils/modelOrientation'
import { hiddenBuildingKeys } from '@/utils/sceneryHiding'
import { applyCabLight, applySceneryLight, SceneryShaders, sceneryNightGlow } from '@/utils/sceneryLight'
import { convertToAssetUrlSync } from '@/utils/tauriApi'

export interface UseSceneryModelsOptions {
  /** The current airport's scenery, or null without any */
  scenery: LoadedScenery | null
  /** Whether this viewport draws 3D buildings, and so scenery */
  drawn: boolean
  /** Airport field elevation in feet, the ground until terrain is known */
  fieldElevationFt: number
  /** OSM buildings tileset, or null while it loads or with 3D buildings off */
  buildingsTileset: Cesium.Cesium3DTileset | null
  /** Sun elevation in degrees at the camera, or null before it is known */
  sunElevation: number | null
  /** Whether Cesium sun lighting is on */
  lightingEnabled: boolean
  /** Whether night darkening applies (the setting is on) */
  nightDarkeningEnabled: boolean
  /** Night darkening intensity setting (0.0-1.0) */
  nightDarkeningIntensity: number
  /** Whether the models cast and receive shadows, as the OSM buildings do */
  castShadows: boolean
}

/**
 * One model of the scenery being drawn. `model` is null until it lands in the scene, where it loads its
 * buffers and textures over the next frames; `ready` is set once it can draw. `failed` never holds with it.
 */
interface SceneryEntry {
  id: string
  modId: string
  key: string
  isCab: boolean
  model: Cesium.Model | null
  ready: boolean
  failed: boolean
}

/** The scenery being drawn. */
interface DrawnScenery {
  scenery: LoadedScenery
  entries: SceneryEntry[]
}

/** What one model's load and callbacks share with the hook. */
interface ModelLoadContext {
  viewer: Cesium.Viewer
  scenery: LoadedScenery
  fieldElevationFt: number
  shaders: SceneryShaders
  current: DrawnScenery
  drawnRef: RefObject<DrawnScenery | null>
  latestRef: RefObject<UseSceneryModelsOptions>
  sync: () => void
  removeListeners: Cesium.Event.RemoveCallback[]
}

/** The load options `loadSceneryModel` takes from `addGroundedModel`. */
type SceneryModelOptions = Pick<
  Parameters<typeof addGroundedModel>[0],
  'fieldElevationFt' | 'shadows' | 'customShader' | 'onGltf' | 'onLoaded' | 'onFailed'
>

/** A cab always casts and receives shadows; the other models follow the setting. */
function shadowMode(isCab: boolean, castShadows: boolean): Cesium.ShadowMode {
  return isCab || castShadows ? Cesium.ShadowMode.ENABLED : Cesium.ShadowMode.DISABLED
}

/** Lights a landed model by the rule of its kind. */
function lightModel(
  { model, isCab }: LandedModel,
  scene: Cesium.Scene,
  sunElevation: number | null,
  settings: Parameters<typeof applySceneryLight>[3],
): void {
  const apply = isCab ? applyCabLight : applySceneryLight
  apply(model, scene, sunElevation, settings)
}

function sameKeys(a: ReadonlySet<string>, b: ReadonlySet<string>): boolean {
  return a.size === b.size && [...a].every((key) => b.has(key))
}

/** A model in the scene, and whether it is a cab. */
interface LandedModel {
  model: Cesium.Model
  isCab: boolean
}

/** The models in the scene, those that cannot draw yet included. */
function landedModels(drawn: DrawnScenery | null): LandedModel[] {
  return (drawn?.entries ?? []).flatMap(({ model, isCab }) => (model ? [{ model, isCab }] : []))
}

/** Asks for a frame: an inset draws one only on request, and no change to a model or a style makes one. */
function requestFrame(viewer: Cesium.Viewer): void {
  if (!viewer.isDestroyed()) {
    viewer.scene.requestRender()
  }
}

/**
 * Hides the OSM buildings the scenery stands in for as it is now, and restyles the tileset when that
 * changed anything.
 */
function syncHiddenBuildings(
  viewer: Cesium.Viewer,
  drawn: DrawnScenery | null,
  hiddenRef: RefObject<ReadonlySet<string>>,
  tileset: Cesium.Cesium3DTileset | null,
): void {
  const loadedKeys = new Set((drawn?.entries ?? []).filter(({ ready }) => ready).map(({ key }) => key))
  const keys = hiddenBuildingKeys(drawn?.scenery ?? null, drawn !== null, loadedKeys)
  if (sameKeys(keys, hiddenRef.current)) {
    return
  }
  hiddenRef.current = keys
  setHiddenBuildings(keys)
  if (tileset && !tileset.isDestroyed()) {
    tileset.makeStyleDirty()
    requestFrame(viewer)
  }
}

/** Whether the context's scenery is the one drawn: a model can still fail after its scenery was replaced or removed. */
function isDrawn(context: ModelLoadContext): boolean {
  return context.drawnRef.current === context.current
}

/** Logs a model's failure and lists it under Errors, unless its scenery is no longer the one drawn. */
function reportModelError(context: ModelLoadContext, entry: SceneryEntry, error: unknown): void {
  // A texture error leaves the model able to draw, so a ready model stays loaded.
  entry.failed = !entry.ready
  console.error(`[useSceneryModels] Failed to load model ${entry.id} at ${context.scenery.icao}:`, error)
  if (isDrawn(context)) modService.reportSceneryModelError(entry.modId, entry.id, error)
}

/** A model's environment-map harmonics, which Cesium leaves out of its type file. */
type EnvironmentMapManager = {
  sphericalHarmonicCoefficients?: Cesium.Cartesian3[]
}

/** The first coefficient of a model's environment-map sky, or undefined before the map exists. */
function firstHarmonic(model: Cesium.Model): Cesium.Cartesian3 | undefined {
  const manager = (model as unknown as { environmentMapManager?: EnvironmentMapManager }).environmentMapManager
  return manager?.sphericalHarmonicCoefficients?.[0]
}

/**
 * Reapplies a landed model's light whenever CesiumJS builds its environment map: after the model
 * lands and again when the sky box, the hour or the place changes. The light copies the map, so it
 * is applied again each time.
 */
function watchHarmonics(context: ModelLoadContext, landed: LandedModel): void {
  const { viewer } = context
  const { model } = landed
  let seen = firstHarmonic(model)
  const remove = viewer.scene.postRender.addEventListener(() => {
    const current = firstHarmonic(model)
    if (current === seen) return
    seen = current
    const latest = context.latestRef.current
    lightModel(landed, viewer.scene, latest.sunElevation, latest)
    requestFrame(viewer)
  })
  context.removeListeners.push(remove)
}

/**
 * Shows each ready cab in the frames with the camera inside it. It runs before a frame renders, after
 * the camera listeners added before it, so the frame in which the camera enters already draws the cab.
 * A camera listener added again later runs after this one, and then the cab follows one frame late.
 */
function watchCabView(context: ModelLoadContext): void {
  const cabs = context.current.entries.filter(({ isCab }) => isCab)
  if (cabs.length === 0) return
  const { scene, camera } = context.viewer
  const remove = scene.preRender.addEventListener(() => {
    for (const { model, ready } of cabs) {
      // Cesium throws on the bounding sphere of a model that is not ready.
      if (!model || !ready) continue
      const show = isInsideCab(camera.positionWC, model.boundingSphere)
      if (model.show !== show) model.show = show
    }
  })
  context.removeListeners.push(remove)
}

/** Lights a landed model with what holds now and follows its ready and error events. */
function onModelLoaded(context: ModelLoadContext, entry: SceneryEntry, model: Cesium.Model): void {
  const latest = context.latestRef.current
  entry.model = model
  const landed: LandedModel = { model, isCab: entry.isCab }
  if (entry.isCab) model.show = false
  model.shadows = shadowMode(entry.isCab, latest.castShadows)
  lightModel(landed, context.viewer.scene, latest.sunElevation, latest)
  const onReady = () => {
    if (!isDrawn(context)) return
    entry.ready = true
    entry.failed = false
    context.sync()
    requestFrame(context.viewer)
  }
  const onError = (error: unknown) => {
    if (isDrawn(context)) reportModelError(context, entry, error)
  }
  context.removeListeners.push(model.readyEvent.addEventListener(onReady), model.errorEvent.addEventListener(onError))
  watchHarmonics(context, landed)
}

/** Marks a model's flashing material in its glTF, listing it under Errors when the model has no such light. */
function onModelGltf(context: ModelLoadContext, model: LoadedSceneryModel, gltf: object): void {
  const flashingLight = model.flashingLight
  if (!flashingLight || markFlashingMaterial(gltf, flashingLight.material) || !isDrawn(context)) return
  modService.reportSceneryFlashingLightMissing(model.modId, model.id, flashingLight.material)
}

/**
 * The load options of one scenery model: its shader, glTF marking and load callbacks.
 * A cab without a flashing light takes no shader, so its emissive light shows by day and by night.
 */
function modelLoadOptions(context: ModelLoadContext, model: LoadedSceneryModel): SceneryModelOptions {
  const { id, modId, key, isCab } = model
  const entry: SceneryEntry = { id, modId, key, isCab, model: null, ready: false, failed: false }
  context.current.entries.push(entry)
  const flashingLight = model.flashingLight
  return {
    fieldElevationFt: context.fieldElevationFt,
    shadows: shadowMode(isCab, context.latestRef.current.castShadows),
    customShader:
      isCab && !flashingLight ? undefined : context.shaders.shaderFor(flashingLight?.flashesPerMinute ?? null),
    onGltf: flashingLight ? (gltf) => onModelGltf(context, model, gltf) : undefined,
    onLoaded: (sceneModel) => onModelLoaded(context, entry, sceneModel),
    onFailed: (error) => reportModelError(context, entry, error),
  }
}

/** Starts loading one model of an airport's scenery; the callbacks are those of `addGroundedModel`. */
function loadSceneryModel(
  viewer: Cesium.Viewer,
  icao: string,
  { modelUrl, id, lat, lon, height, rotation, scale }: LoadedSceneryModel,
  options: SceneryModelOptions,
): GroundedModel {
  return addGroundedModel({
    ...options,
    viewer,
    url: convertToAssetUrlSync(modelUrl),
    label: { source: 'useSceneryModels', subject: `${id} at ${icao}` },
    position: () => ({ lat, lon }),
    matrixAt: (ground) => towerModelMatrix(lon, lat, ground + height, rotation, scale),
  })
}

/**
 * Loads the current scenery's models into the Cesium scene and hides the buildings they replace.
 *
 * @param viewer - Cesium viewer (null during initialization)
 * @param options - The scenery, whether to draw it, and the light on it
 * @returns Getter for the scenery's state, for the dev harness
 */
export function useSceneryModels(viewer: Cesium.Viewer | null, options: UseSceneryModelsOptions): () => SceneryHandle {
  const { scenery, drawn, fieldElevationFt, sunElevation, castShadows } = options
  const { lightingEnabled, nightDarkeningEnabled, nightDarkeningIntensity } = options

  // Loads land long after the render that started them, so they read the inputs that hold by then.
  const latestRef = useRef(options)
  latestRef.current = options
  const drawnRef = useRef<DrawnScenery | null>(null)
  const hiddenRef = useRef<ReadonlySet<string>>(new Set())
  const shaderRef = useRef<SceneryShaders | null>(null)

  useEffect(() => {
    if (!viewer || viewer.isDestroyed() || !scenery || !drawn) {
      return
    }
    const { icao, models } = scenery
    if (!shaderRef.current) shaderRef.current = new SceneryShaders(sceneryNightGlow(latestRef.current.sunElevation))
    const sync = () => syncHiddenBuildings(viewer, drawnRef.current, hiddenRef, latestRef.current.buildingsTileset)
    const current: DrawnScenery = { scenery, entries: [] }
    drawnRef.current = current
    const context: ModelLoadContext = {
      viewer,
      scenery,
      fieldElevationFt,
      shaders: shaderRef.current,
      current,
      drawnRef,
      latestRef,
      sync,
      removeListeners: [],
    }
    const handles = models.map((model) => loadSceneryModel(viewer, icao, model, modelLoadOptions(context, model)))
    watchCabView(context)
    sync()

    return () => {
      for (const remove of context.removeListeners) remove()
      for (const handle of handles) handle.dispose()
      drawnRef.current = null
      sync()
      requestFrame(viewer)
    }
  }, [viewer, scenery, drawn, fieldElevationFt])

  useEffect(() => {
    shaderRef.current?.setNightGlow(sceneryNightGlow(sunElevation))
    if (!viewer || viewer.isDestroyed()) {
      return
    }
    for (const landed of landedModels(drawnRef.current)) {
      const settings = { lightingEnabled, nightDarkeningEnabled, nightDarkeningIntensity }
      lightModel(landed, viewer.scene, sunElevation, settings)
      requestFrame(viewer)
    }
  }, [viewer, sunElevation, lightingEnabled, nightDarkeningEnabled, nightDarkeningIntensity])

  useEffect(() => {
    if (!viewer || viewer.isDestroyed()) {
      return
    }
    for (const { model, isCab } of landedModels(drawnRef.current)) {
      model.shadows = shadowMode(isCab, castShadows)
      requestFrame(viewer)
    }
  }, [viewer, castShadows])

  const flashing = drawn && (scenery?.models.some((model) => model.flashingLight !== undefined) ?? false)
  useLampFlash(viewer, shaderRef, flashing)

  // Declared after the models' effect, so on unmount the shader goes after the models that draw with it.
  useEffect(() => {
    return () => {
      shaderRef.current?.destroy()
      shaderRef.current = null
    }
  }, [])

  return useCallback(() => sceneryState(drawnRef.current, hiddenRef.current, latestRef.current.sunElevation), [])
}

/** The scenery's state as the dev harness shows it. */
function sceneryState(
  drawn: DrawnScenery | null,
  hidden: ReadonlySet<string>,
  sunElevation: number | null,
): SceneryHandle {
  return {
    icao: drawn?.scenery.icao ?? null,
    models: (drawn?.entries ?? []).map(({ id, model, ready, failed }) => ({
      id,
      loaded: ready,
      failed,
      shown: model?.show ?? false,
      modelMatrix: ready && model ? Cesium.Matrix4.toArray(model.modelMatrix) : null,
    })),
    hiddenKeys: [...hidden].sort(),
    nightGlow: sceneryNightGlow(sunElevation),
  }
}
