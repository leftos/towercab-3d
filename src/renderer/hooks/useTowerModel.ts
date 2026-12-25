/**
 * useTowerModel Hook
 *
 * Loads the modded tower cab glTF for the current airport as a Cesium model, so it writes the
 * scene's depth (clouds and fog of the weather stage stop at it, terrain and aircraft hide it
 * normally), casts and receives Cesium shadows, and is lit by the Cesium sun.
 *
 * One cab per airport, swapped on airport change. The position comes from
 * `modService.getTowerPlacement` (manifest `modelPosition`, then tower-positions, else no cab).
 * The cab's base sits on the ground `addGroundedModel` finds plus the placement height.
 *
 * At night the cab darkens with the scene: its light colour and image-based lighting follow the
 * same sun-elevation curve and the same settings as the imagery darkening.
 *
 * While the positioning wizard edits the model step for the current airport, every offset or
 * rotation change rewrites the model matrix without reloading the glTF.
 */

import * as Cesium from 'cesium'
import { type RefObject, useCallback, useEffect, useMemo, useRef, useSyncExternalStore } from 'react'
import { modService } from '@/services/ModService'
import { useAirportStore } from '@/stores/airportStore'
import { useTowerPositioningStore } from '@/stores/towerPositioningStore'
import type { TowerModelHandle } from '@/types'
import { addGroundedModel, type GroundedModel } from '@/utils/groundedModel'
import { towerModelMatrix } from '@/utils/modelOrientation'
import { cabNightFactor } from '@/utils/nightBrightness'
import { convertToAssetUrlSync } from '@/utils/tauriApi'

export interface UseTowerModelOptions {
  /** Sun elevation in degrees at the camera, or null before it is known */
  sunElevation: number | null
  /** Whether night darkening applies (the setting is on and lighting is on) */
  nightDarkeningEnabled: boolean
  /** Night darkening intensity setting (0.0-1.0) */
  nightDarkeningIntensity: number
}

/**
 * Lights the cab at a fraction of the scene's light. At full light the model uses the scene light
 * itself, so with night darkening off it is exactly as bright as everything else.
 */
function applyNightFactor(model: Cesium.Model, scene: Cesium.Scene, factor: number): void {
  if (factor >= 1) {
    // Cesium's declarations omit that undefined restores the scene light.
    model.lightColor = undefined as unknown as Cesium.Cartesian3
  } else {
    const { color, intensity } = scene.light
    model.lightColor = new Cesium.Cartesian3(
      color.red * intensity * factor,
      color.green * intensity * factor,
      color.blue * intensity * factor,
    )
  }
  model.imageBasedLighting.imageBasedLightingFactor = new Cesium.Cartesian2(factor, factor)
}

type PositioningState = ReturnType<typeof useTowerPositioningStore.getState>

/**
 * The positioning wizard's live placement of an airport's cab, or null when the wizard is not
 * editing that cab's model step.
 */
function wizardMatrix(
  state: PositioningState,
  icao: string | null,
  ground: number,
  scale: number,
): Cesium.Matrix4 | null {
  if (!state.isActive || state.step !== 'model' || state.targetIcao?.toUpperCase() !== icao) {
    return null
  }
  const position = state.getAbsoluteModelPosition()
  if (!position) {
    return null
  }
  return towerModelMatrix(position.lon, position.lat, ground + position.height, position.rotation, scale)
}

/** The cab in the scene, with what the wizard's live edits need to place it. */
interface LoadedCab {
  icao: string
  scale: number
  model: Cesium.Model
  groundHeight: () => number
}

/**
 * Starts loading an airport's cab.
 *
 * @returns Handle on the cab, or null when the airport has no tower mod or no position for it
 */
function loadCab(
  viewer: Cesium.Viewer,
  icao: string,
  fieldElevationFt: number,
  onLoaded: (cab: LoadedCab) => void,
): GroundedModel | null {
  const towerMod = modService.getTowerModel(icao)
  if (!towerMod) {
    return null
  }
  const placement = modService.getTowerPlacement(icao)
  if (!placement) {
    console.warn(`[useTowerModel] No position available for tower mod at ${icao}`)
    return null
  }

  const modelUrl = convertToAssetUrlSync(towerMod.modelUrl)
  const scale = towerMod.manifest.scale ?? 1.0
  const { lat, lon, height, rotation, source } = placement
  console.log(`[useTowerModel] Loading tower model for ${icao}:`, {
    modelUrl,
    position: { lat, lon },
    height,
    rotation,
    source,
    scale,
  })

  const grounded = addGroundedModel({
    viewer,
    url: modelUrl,
    label: { source: 'useTowerModel', subject: icao },
    lat,
    lon,
    fieldElevationFt,
    // A wizard edit in progress wins over the manifest placement, so late terrain keeps it.
    matrixAt: (ground) =>
      wizardMatrix(useTowerPositioningStore.getState(), icao, ground, scale) ??
      towerModelMatrix(lon, lat, ground + height, rotation, scale),
    shadows: Cesium.ShadowMode.ENABLED,
    customShader: undefined,
    onGltf: undefined,
    onLoaded: (model, ground) => {
      onLoaded({ icao, scale, model, groundHeight: grounded.groundHeight })
      console.log(`[useTowerModel] Tower model loaded for ${icao} at ground ${ground.toFixed(1)} m`)
    },
    onFailed: (error) => {
      console.error(`[useTowerModel] Failed to load tower model for ${icao}:`, error)
    },
  })
  return grounded
}

/** Moves the cab with every offset or rotation change of the positioning wizard. */
function useWizardEdits(viewer: Cesium.Viewer | null, cabRef: RefObject<LoadedCab | null>): void {
  useEffect(() => {
    if (!viewer || viewer.isDestroyed()) {
      return
    }

    let prevOffset = { north: 0, east: 0, up: 0 }
    let prevRotation = 0

    return useTowerPositioningStore.subscribe((state) => {
      const cab = cabRef.current
      if (!cab) {
        return
      }
      if (
        state.modelOffset.north === prevOffset.north &&
        state.modelOffset.east === prevOffset.east &&
        state.modelOffset.up === prevOffset.up &&
        state.modelRotation === prevRotation
      ) {
        return
      }
      const matrix = wizardMatrix(state, cab.icao, cab.groundHeight(), cab.scale)
      if (!matrix) {
        return
      }
      prevOffset = { ...state.modelOffset }
      prevRotation = state.modelRotation
      cab.model.modelMatrix = matrix
    })
  }, [viewer, cabRef])
}

/**
 * Loads and places the current airport's tower cab model in the Cesium scene.
 *
 * @param viewer - Cesium viewer (null during initialization)
 * @param options - Night lighting inputs
 * @returns Getter for the cab's state, for the dev harness
 */
export function useTowerModel(viewer: Cesium.Viewer | null, options: UseTowerModelOptions): () => TowerModelHandle {
  const { sunElevation, nightDarkeningEnabled, nightDarkeningIntensity } = options

  const currentAirport = useAirportStore((state) => state.currentAirport)
  const icao = currentAirport?.icao?.toUpperCase() ?? null
  const fieldElevationFt = currentAirport?.elevation ?? 0

  const registryVersion = useSyncExternalStore(modService.subscribe, modService.getRegistryVersion)
  // biome-ignore lint/correctness/useExhaustiveDependencies: the registry is read outside React; version marks its changes
  const towerMod = useMemo(() => (icao ? modService.getTowerModel(icao) : undefined), [icao, registryVersion])

  const cabRef = useRef<LoadedCab | null>(null)

  const nightFactor = cabNightFactor(sunElevation, nightDarkeningIntensity, nightDarkeningEnabled)
  const nightFactorRef = useRef<number>(nightFactor)
  nightFactorRef.current = nightFactor

  useEffect(() => {
    if (!viewer || viewer.isDestroyed() || !icao || !towerMod) {
      return
    }
    const grounded = loadCab(viewer, icao, fieldElevationFt, (cab) => {
      cabRef.current = cab
      applyNightFactor(cab.model, viewer.scene, nightFactorRef.current)
    })
    return () => {
      grounded?.dispose()
      cabRef.current = null
    }
  }, [viewer, icao, fieldElevationFt, towerMod])

  useEffect(() => {
    const cab = cabRef.current
    if (!viewer || viewer.isDestroyed() || !cab) {
      return
    }
    applyNightFactor(cab.model, viewer.scene, nightFactor)
  }, [viewer, nightFactor])

  useWizardEdits(viewer, cabRef)

  return useCallback(() => {
    const model = cabRef.current?.model
    return {
      loaded: model !== undefined,
      modelMatrix: model ? Cesium.Matrix4.toArray(model.modelMatrix) : null,
      nightFactor: nightFactorRef.current,
    }
  }, [])
}
