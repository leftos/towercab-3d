/**
 * useSceneryModels Hook
 *
 * Draws the models of the current airport's scenery mod where the viewport draws 3D buildings, and
 * hides the OSM buildings they stand in for. A replaced building is hidden only while its model can
 * draw, so a model that is loading or failed leaves no hole.
 *
 * The models are lit like the OSM buildings, and their emissive light comes on with the buildings'
 * windows. A change of sun, light or shadow settings updates the loaded models in place.
 */

import * as Cesium from 'cesium'
import { type RefObject, useCallback, useEffect, useRef } from 'react'
import { modService } from '@/services/ModService'
import type { SceneryHandle } from '@/types/harness'
import type { LoadedScenery, LoadedSceneryModel } from '@/types/mod'
import { setHiddenBuildings } from '@/utils/buildingStyle'
import { addGroundedModel, type GroundedModel } from '@/utils/groundedModel'
import { towerModelMatrix } from '@/utils/modelOrientation'
import { hiddenBuildingKeys } from '@/utils/sceneryHiding'
import { applySceneryLight, createSceneryShader, NIGHT_GLOW_UNIFORM, sceneryNightGlow } from '@/utils/sceneryLight'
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
  model: Cesium.Model | null
  ready: boolean
  failed: boolean
}

/** The scenery being drawn. */
interface DrawnScenery {
  scenery: LoadedScenery
  entries: SceneryEntry[]
}

function shadowMode(castShadows: boolean): Cesium.ShadowMode {
  return castShadows ? Cesium.ShadowMode.ENABLED : Cesium.ShadowMode.DISABLED
}

function sameKeys(a: ReadonlySet<string>, b: ReadonlySet<string>): boolean {
  return a.size === b.size && [...a].every((key) => b.has(key))
}

/** The models in the scene, those that cannot draw yet included. */
function landedModels(drawn: DrawnScenery | null): Cesium.Model[] {
  return (drawn?.entries ?? []).flatMap(({ model }) => (model ? [model] : []))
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
  const loadedIds = new Set((drawn?.entries ?? []).filter(({ ready }) => ready).map(({ id }) => id))
  const keys = hiddenBuildingKeys(drawn?.scenery ?? null, drawn !== null, loadedIds)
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

/** Starts loading one model of an airport's scenery; the callbacks are those of `addGroundedModel`. */
function loadSceneryModel(
  viewer: Cesium.Viewer,
  icao: string,
  { modelUrl, id, lat, lon, height, rotation, scale }: LoadedSceneryModel,
  options: Pick<
    Parameters<typeof addGroundedModel>[0],
    'fieldElevationFt' | 'shadows' | 'customShader' | 'onLoaded' | 'onFailed'
  >,
): GroundedModel {
  return addGroundedModel({
    ...options,
    viewer,
    url: convertToAssetUrlSync(modelUrl),
    label: { source: 'useSceneryModels', subject: `${id} at ${icao}` },
    lat,
    lon,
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
  const shaderRef = useRef<Cesium.CustomShader | null>(null)

  useEffect(() => {
    if (!viewer || viewer.isDestroyed() || !scenery || !drawn) {
      return
    }
    const { icao, modId, models } = scenery
    shaderRef.current ??= createSceneryShader(sceneryNightGlow(latestRef.current.sunElevation))
    const customShader = shaderRef.current
    const sync = () => syncHiddenBuildings(viewer, drawnRef.current, hiddenRef, latestRef.current.buildingsTileset)
    const current: DrawnScenery = { scenery, entries: [] }
    drawnRef.current = current
    const removeListeners: Cesium.Event.RemoveCallback[] = []
    const reportFailure = (entry: SceneryEntry, error: unknown) => {
      // A texture error leaves the model able to draw, so a ready model stays loaded.
      entry.failed = !entry.ready
      console.error(`[useSceneryModels] Failed to load model ${entry.id} at ${icao}:`, error)
      modService.reportSceneryModelError(modId, entry.id, error)
    }

    const handles = models.map((sceneryModel) => {
      const entry: SceneryEntry = { id: sceneryModel.id, model: null, ready: false, failed: false }
      current.entries.push(entry)
      return loadSceneryModel(viewer, icao, sceneryModel, {
        fieldElevationFt,
        shadows: shadowMode(latestRef.current.castShadows),
        customShader,
        onLoaded: (model) => {
          const latest = latestRef.current
          entry.model = model
          model.shadows = shadowMode(latest.castShadows)
          applySceneryLight(model, viewer.scene, latest.sunElevation, latest)
          const onReady = () => {
            if (drawnRef.current !== current) return
            entry.ready = true
            entry.failed = false
            sync()
            requestFrame(viewer)
          }
          const onError = (error: unknown) => {
            if (drawnRef.current === current) reportFailure(entry, error)
          }
          removeListeners.push(model.readyEvent.addEventListener(onReady), model.errorEvent.addEventListener(onError))
        },
        onFailed: (error) => reportFailure(entry, error),
      })
    })
    sync()

    return () => {
      for (const remove of removeListeners) remove()
      for (const handle of handles) handle.dispose()
      drawnRef.current = null
      sync()
      requestFrame(viewer)
    }
  }, [viewer, scenery, drawn, fieldElevationFt])

  useEffect(() => {
    shaderRef.current?.setUniform(NIGHT_GLOW_UNIFORM, sceneryNightGlow(sunElevation))
    if (!viewer || viewer.isDestroyed()) {
      return
    }
    for (const model of landedModels(drawnRef.current)) {
      const settings = { lightingEnabled, nightDarkeningEnabled, nightDarkeningIntensity }
      applySceneryLight(model, viewer.scene, sunElevation, settings)
      requestFrame(viewer)
    }
  }, [viewer, sunElevation, lightingEnabled, nightDarkeningEnabled, nightDarkeningIntensity])

  useEffect(() => {
    if (!viewer || viewer.isDestroyed()) {
      return
    }
    for (const model of landedModels(drawnRef.current)) {
      model.shadows = shadowMode(castShadows)
      requestFrame(viewer)
    }
  }, [viewer, castShadows])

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
      modelMatrix: ready && model ? Cesium.Matrix4.toArray(model.modelMatrix) : null,
    })),
    hiddenKeys: [...hidden].sort(),
    nightGlow: sceneryNightGlow(sunElevation),
  }
}
