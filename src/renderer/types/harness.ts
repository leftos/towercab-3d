/**
 * Types for the dev-only agent test harness exposed on `window.__tc3d`.
 *
 * The harness gives agent-driven tests a handle on the running app's Cesium
 * viewer, Babylon overlay and a few Zustand stores, so a test can read camera
 * state, aim the camera, read the drawn aircraft, project a coordinate to a screen point, read back
 * rendered pixels, read frame timings, drive the Cesium cloud and fog stage
 * (camera override, test aircraft), its lightning and its wet ground, and read the airport scenery's
 * state. It is installed by `useAgentHarness` and only exists in dev builds; production bundles drop it.
 *
 * @see useAgentHarness - Hook that installs the global
 */

import type * as BABYLON from '@babylonjs/core'
import type * as Cesium from 'cesium'
import type { WetGroundLook } from '@/constants'
import type { PlumeOptions } from '@/utils/groundPlumes/puffs'
import type { RunKind, RunStep } from '@/utils/groundPlumes/run'
import type { InsetTurnsState } from '@/utils/insetTurns'
import type { useSettingsStore } from '../stores/settingsStore'
import type { useViewportStore } from '../stores/viewportStore'
import type { useWeatherStore } from '../stores/weatherStore'
import type { FlightPhase } from '../utils/aircraft/types'
import type { FollowMode } from './camera'
import type { PerformanceMetrics } from './performance'
import type { AxisInvertSettings } from './settings'

/** Median and p95 of one per-frame series, in milliseconds. */
export interface PercentileStat {
  median: number
  p95: number
}

/** One frame's CPU-side timing sample, as held by the frame window. */
export interface FrameSample {
  /** Start-to-start interval of this frame (true frame period) */
  frameInterval: number
  /** Time the monitor's work took inside this frame */
  totalFrame: number
  /** Cesium scene update phase */
  cesiumUpdate: number
  /** Cesium render phase */
  cesiumDraw: number
  /** Babylon overlay render */
  babylonRender: number
}

/** Median and p95 of the CPU-side series of the frames held. */
export interface FrameTimingSummary {
  frameInterval: PercentileStat | null
  totalFrame: PercentileStat | null
  cesiumUpdate: PercentileStat | null
  cesiumDraw: PercentileStat | null
  babylonRender: PercentileStat | null
}

/** The frame window's summary: every CPU-side series, plus how many rows it holds. */
export interface FrameRowSummary extends FrameTimingSummary {
  /** Rows held, at most the window's capacity */
  frames: number
}

/**
 * Everything `perf().window` reports: the frame rows plus the GPU series.
 *
 * A series with no samples is null. The GPU series hold one sample per GPU timer
 * result, so they are null until the first result arrives, and never carry a
 * sentinel for an unsupported or broken timer.
 */
export interface FrameWindowSummary extends FrameRowSummary {
  gpuCesiumMs: PercentileStat | null
  gpuBabylonMs: PercentileStat | null
}

/** Which half of a Main/Insets pair a setting value belongs to */
export type SettingView = 'main' | 'inset'

/** One registry setting as the agent handle reports it */
export interface SettingEntry {
  id: string
  label: string
  scope: 'device' | 'shared'
  /** What the value may be: 'toggle', 'slider', 'select', 'segmented', 'text' or 'axes' */
  kind: string
  value: string | number | boolean | AxisInvertSettings | null
  /** The inset views' value of a Main/Insets pair; null for any other setting */
  insetValue: string | number | boolean | AxisInvertSettings | null
  changed: boolean
  /** Why the setting does nothing at the moment; null when it works */
  blockedReason: string | null
  /** A secret: its values are always null here */
  secret: boolean
}

/** Dev handle on the settings registry: list, read, validated set and reset */
export interface SettingsHandle {
  list(): SettingEntry[]
  get(id: string): SettingEntry
  set(id: string, value: unknown, view?: SettingView): Promise<SettingEntry>
  reset(id: string): Promise<SettingEntry>
}

/** One aircraft as drawn on the last interpolated frame: a copy, so changing it changes nothing. */
export interface HarnessAircraft {
  callsign: string
  /** ICAO type, or null when the source gives none */
  type: string | null
  /** Degrees */
  latitude: number
  longitude: number
  /** Drawn height above the ellipsoid in meters */
  altitudeM: number
  /** Height before the resting-height correction, above the ellipsoid in meters: what datablocks show */
  reportedAltitudeM: number
  /** Height above ground the source reports in meters, or null for a source without it */
  heightAboveGroundM: number | null
  /** Ground contact decided for the frame; null before the first drawn frame */
  inContact: boolean | null
  groundspeedKts: number
  /** Degrees clockwise from true north */
  headingDeg: number
  /** Phase last given to the aircraft by the aircraft list's sort, or null when the list has not sorted it */
  phase: FlightPhase | null
  /** The instant drawn, in epoch milliseconds */
  displayTime: number
}

/**
 * Dev-only handle on the running app, assigned to `window.__tc3d` in dev builds.
 *
 * @example
 * // Read the current camera, then aim it from the DevTools console
 * const tc3d = window.__tc3d
 * console.log(tc3d.camera.get())
 * tc3d.camera.set({ heading: 90, fov: 45 })
 */
export interface AgentHarness {
  /** Cesium viewer of the main viewport */
  viewer: Cesium.Viewer

  /** Babylon overlay engine and scene (either may be null before the scene exists) */
  babylon: {
    engine: BABYLON.Engine | null
    scene: BABYLON.Scene | null
  }

  /** The Zustand store hooks themselves, for `.getState()` / `.setState()` */
  stores: {
    viewport: typeof useViewportStore
    weather: typeof useWeatherStore
    settings: typeof useSettingsStore
  }

  /** The settings registry: list, read, validated set and reset */
  settings: SettingsHandle

  /** Camera control for the active viewport */
  camera: {
    /** Camera fields of the active viewport */
    get: () => {
      heading: number
      pitch: number
      fov: number
      followMode: FollowMode
      followingCallsign: string | null
    }
    /** Sets the given camera fields on the active viewport; omitted fields are left alone */
    set: (update: { heading?: number; pitch?: number; fov?: number }) => void
  }

  /** Aims the active viewport's camera at a geographic position */
  lookAt: (lat: number, lon: number, altitudeFt: number) => void

  /**
   * Projects a geographic position to a page CSS-pixel point.
   *
   * @returns The point, or null when the position is not visible (near the
   * ellipsoid center)
   */
  project: (lat: number, lon: number, heightM: number) => { x: number; y: number } | null

  /**
   * Reads back RGBA pixels from the Babylon canvas.
   *
   * @param x - Left edge of the page CSS-pixel rectangle
   * @param y - Top edge of the page CSS-pixel rectangle
   * @param width - Rectangle width in CSS pixels
   * @param height - Rectangle height in CSS pixels
   * @returns RGBA bytes in Babylon's bottom-left origin order
   */
  readPixels: (x: number, y: number, width: number, height: number) => Promise<Uint8Array>

  /**
   * Frame timings of the main viewport's Cesium loop.
   *
   * @returns `current`, the last completed frame's metrics, and `window`, the
   * median and p95 of the last 300 frames' timing series
   */
  perf: () => { current: PerformanceMetrics; window: FrameWindowSummary }

  /**
   * Whether the insets take turns drawing, and the load that decides it.
   *
   * @returns The state now, or null while the main window has no arbiter
   */
  insetTurns: () => InsetTurnsState | null

  /** The interpolated aircraft as drawn, read live on each call */
  aircraft: {
    /** Every aircraft, in callsign order */
    list: () => HarnessAircraft[]
    /** One aircraft, or null when it is not drawn */
    get: (callsign: string) => HarnessAircraft | null
  }

  /** The Cesium cloud and fog stage: drive aids and state */
  weatherStage: WeatherStageHandle

  /** The main viewport's lightning, read live on each access */
  readonly lightning: LightningHandle

  /** The main viewport's wet ground, read live on each access */
  readonly wetGround: WetGroundHandle

  /** The snow lying on the ground of the main viewport, read live on each access */
  readonly snowCover: SnowCoverHandle

  /** SCRATCH: one staged aircraft and the clouds it throws up */
  readonly groundPlumes: GroundPlumesHandle

  /** The rain droplets on the main viewport's tower cab glass, read live on each access */
  readonly cabGlass: CabGlassHandle

  /** The scenery models of the main viewport, read live on each access */
  readonly scenery: SceneryHandle
}

/** State of the airport scenery drawn by `useSceneryModels` */
export interface SceneryHandle {
  /** Airport of the scenery being drawn, or null when none is */
  icao: string | null
  models: Array<{
    /** The model's id in the scenery manifest */
    id: string
    /** Whether the model can draw */
    loaded: boolean
    /** Whether its load failed */
    failed: boolean
    /** Column-major model matrix (`Cesium.Matrix4.toArray`), or null until it has loaded */
    modelMatrix: number[] | null
    /** The model's `show`, false until it has landed; a cab's follows the camera */
    shown: boolean
  }>
  /** Keys of the hidden OSM buildings (`w123`, `r456`), sorted */
  hiddenKeys: string[]
  /** Share of the models' emissive light that shows: 0 by day, 1 at full night */
  nightGlow: number
}

/** A camera pose that replaces the app's camera every frame while set */
export interface WeatherStageCameraOverride {
  lat: number
  lon: number
  /** Height above the ellipsoid in meters */
  heightM: number
  /** Degrees clockwise from north */
  heading: number
  /** Degrees, negative looks down */
  pitch: number
}

/** The built-in B738 model placed at a fixed position, for occlusion tests */
export interface WeatherStageTestAircraft {
  lat: number
  lon: number
  /** Height above the ellipsoid in meters */
  heightM: number
  /** Degrees clockwise from north */
  heading: number
}

/** Drive aids accepted by `weatherStage.set`; an omitted field is left alone, null clears it */
export interface WeatherStageSetParams {
  camera?: WeatherStageCameraOverride | null
  testAircraft?: WeatherStageTestAircraft | null
}

/** Dev handle on the cloud and fog stage */
export interface WeatherStageHandle {
  /** Sets or clears the camera override and the test aircraft */
  set: (params: WeatherStageSetParams) => void
  /**
   * Whether the stage is in the scene and enabled (disabled with nothing to draw), the scene's
   * post-process stage names in draw order, and the depth facts its occlusion relies on
   */
  info: () => {
    stageInScene: boolean
    stageEnabled: boolean
    stageNames: string[]
    numberOfFrustums: number
    logDepth: boolean
  }
}

/** Dev handle on the lightning of a viewport */
export interface LightningHandle {
  /**
   * Starts a flash on the next frame, in place of one in progress.
   *
   * @param bearingDeg - Degrees clockwise from north seen from the camera, or null to draw one
   * @throws Error in an inset, and in the main window while no storm is active or flashes are not made (settings)
   */
  trigger: (bearingDeg: number | null) => void
  /**
   * The storm, the flash's strength and bearing this frame, and the time to the next; null for none.
   * An inset gives the main window's storm and the strength it draws, with a null bearing and time.
   */
  state: () => {
    stormActive: boolean
    strength: number
    bearingDeg: number | null
    nextInMs: number | null
  }
  /**
   * Holds the time the flashes and the cloud drift run on, so a flash can be looked at at its peak.
   * In an inset it holds the drift alone, since its flashes run on the main window's clock;
   * null returns it to `performance.now()`, the timeline the held time is on too.
   */
  setClock: (ms: number | null) => void
}

/** A staged run along a runway, and what lies on it */
export interface GroundPlumeRun extends PlumeOptions {
  run: RunKind
  /** The threshold the run starts from, and the other end of the runway */
  from: { lat: number; lon: number }
  to: { lat: number; lon: number }
  /** Where the run starts, metres from the threshold */
  startM: number
  windFromDeg: number
  windKt: number
}

/** SCRATCH: dev handle on the staged clouds behind an aircraft */
export interface GroundPlumesHandle {
  /** Stages a run with the test aircraft, whose ground has to be loaded, and gives its first and last second */
  play: (options: GroundPlumeRun) => { from: number; to: number; puffs: number }
  /** Holds the run at a second; null lets it run from where it was staged */
  hold: (seconds: number | null) => void
  show: (isShown: boolean) => void
  aircraftAt: (seconds: number) => { x: number; y: number; z: number; step: RunStep }
  state: () => { timeS: number; failed: boolean; hasModel: boolean }
}

/** Dev handle on the wet ground of the main viewport */
export interface WetGroundHandle {
  /** Holds the wetness at a value from 0 to 1; null returns it to the weather's, which went on meanwhile */
  hold: (wetness: number | null) => void
  /** Replaces the look; null returns to `WET_GROUND_LOOK` */
  setLook: (look: WetGroundLook | null) => void
  /** Turns the rain splashes on wet ground on or off; on by default */
  setSplashes: (on: boolean) => void
  /**
   * The wetness drawn this frame (0 while wet ground is gated off), the weather's own, the one held, the look,
   * and whether the splashes are turned on
   */
  state: () => {
    drawn: number
    weather: number
    held: number | null
    look: WetGroundLook
    splashes: boolean
  }
}

/** How the snow cover looks */
export interface SnowCoverLook {
  /** White over cleared pavement while heavy snow falls, 0 to 1 */
  dust: number
  /** Strength of the traces on cleared pavement, 0 to 1 */
  traces: number
  /** Strength of the light and shade on the banks beside cleared pavement */
  banks: number
  /** Share of the imagery's light and dark that shows through deep snow */
  keep: number
  /** 1 leaves out what the imagery's colour shows as water */
  water: number
  /** Factor on the white */
  white: number
  /** Draws a working value: 1 models, 2 depth gap, 3 pavement mask; 9 skips the drawing, for timing; 0 for the picture */
  debug: number
}

/** Dev handle on the snow lying on the ground of the main viewport */
export interface SnowCoverHandle {
  /** Holds the depth of snow, millimetres; null for none */
  hold: (depthMm: number | null) => void
  /** Sets parts of the look, the rest at their defaults; null for the defaults */
  setLook: (look: Partial<SnowCoverLook> | null) => void
  state: () => {
    depthMm: number
    look: SnowCoverLook
    /** The pavement mask of the airport, or null before it is built */
    mask: { cells: number; sizeM: number; buildMs: number } | null
  }
}

/** Dev handle on the rain droplets on the tower cab glass of the main viewport */
export interface CabGlassHandle {
  /** Holds the wetness at a value from 0 to 1; null returns it to the weather's, which went on meanwhile */
  hold: (wetness: number | null) => void
  /**
   * The wetness drawn this frame (0 while gated off or outside the cab), the weather's own, the one held, and
   * whether the camera is in the tower cab
   */
  state: () => {
    drawn: number
    weather: number
    held: number | null
    inCab: boolean
  }
}

declare global {
  interface Window {
    /** Dev-only agent test harness, present only in dev builds */
    __tc3d?: AgentHarness
  }
}
