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
 * The cab holds its placement from the moment its load starts: it begins at the manifest or at a
 * wizard already open for that mod, every wizard edit writes it, and both a terrain re-placement and
 * the wizard build the matrix from it. Terrain changes move the cab without reloading the glTF or
 * calling `onLoaded` again.
 */

import * as Cesium from 'cesium'
import { useCallback, useEffect, useMemo, useRef, useSyncExternalStore } from 'react'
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

/** Where the cab's base stands: the manifest placement, updated by every wizard edit. */
interface CabPlacement {
  lat: number
  lon: number
  height: number
  rotation: number
}

function normalizePath(path: string): string {
  return path.replaceAll('\\', '/')
}

function manifestPathOf(basePath: string): string {
  return `${normalizePath(basePath).replace(/\/+$/, '')}/manifest.json`
}

/**
 * The positioning wizard's placement of an airport's cab, or null when the wizard is not editing
 * that cab (another airport, or another mod of the same airport).
 */
function wizardPlacement(state: PositioningState, icao: string | null, manifestPath: string): CabPlacement | null {
  if (!state.isActive || state.targetIcao?.toUpperCase() !== icao) {
    return null
  }
  if (normalizePath(state.manifestPath ?? '') !== manifestPath) {
    return null
  }
  return state.getAbsoluteModelPosition()
}

function samePlacement(a: CabPlacement, b: CabPlacement): boolean {
  return a.lat === b.lat && a.lon === b.lon && a.height === b.height && a.rotation === b.rotation
}

function setPlacement(target: CabPlacement, source: CabPlacement): void {
  target.lat = source.lat
  target.lon = source.lon
  target.height = source.height
  target.rotation = source.rotation
}

/** The cab in the scene. */
interface LoadedCab {
  model: Cesium.Model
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
  const towerPlacement = modService.getTowerPlacement(icao)
  if (!towerPlacement) {
    console.warn(`[useTowerModel] No position available for tower mod at ${icao}`)
    return null
  }

  const modelUrl = convertToAssetUrlSync(towerMod.modelUrl)
  const scale = towerMod.manifest.scale ?? 1.0
  const { lat, lon, height, rotation, source } = towerPlacement
  const manifestPath = manifestPathOf(towerMod.basePath)
  const placement: CabPlacement = { lat, lon, height, rotation }
  const openWizard = wizardPlacement(useTowerPositioningStore.getState(), icao, manifestPath)
  if (openWizard) {
    setPlacement(placement, openWizard)
  }
  console.log(`[useTowerModel] Loading tower model for ${icao}:`, {
    modelUrl,
    position: { lat, lon },
    height,
    rotation,
    source,
    scale,
  })

  let model: Cesium.Model | null = null
  const grounded = addGroundedModel({
    viewer,
    url: modelUrl,
    label: { source: 'useTowerModel', subject: icao },
    position: () => ({ lat: placement.lat, lon: placement.lon }),
    fieldElevationFt,
    matrixAt: (ground) =>
      towerModelMatrix(placement.lon, placement.lat, ground + placement.height, placement.rotation, scale),
    shadows: Cesium.ShadowMode.ENABLED,
    customShader: undefined,
    onGltf: undefined,
    onLoaded: (loaded, ground) => {
      model = loaded
      onLoaded({ model: loaded })
      console.log(`[useTowerModel] Tower model loaded for ${icao} at ground ${ground.toFixed(1)} m`)
    },
    onFailed: (error) => {
      console.error(`[useTowerModel] Failed to load tower model for ${icao}:`, error)
    },
  })

  const removeEditListener = useTowerPositioningStore.subscribe((state) => {
    const edit = wizardPlacement(state, icao, manifestPath)
    if (!edit || samePlacement(edit, placement)) {
      return
    }
    setPlacement(placement, edit)
    if (model) {
      model.modelMatrix = towerModelMatrix(
        edit.lon,
        edit.lat,
        grounded.groundHeight() + edit.height,
        edit.rotation,
        scale,
      )
    }
  })

  return {
    groundHeight: grounded.groundHeight,
    dispose: () => {
      removeEditListener()
      grounded.dispose()
    },
  }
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

  return useCallback(() => {
    const model = cabRef.current?.model
    return {
      loaded: model !== undefined,
      modelMatrix: model ? Cesium.Matrix4.toArray(model.modelMatrix) : null,
      nightFactor: nightFactorRef.current,
    }
  }, [])
}
