/**
 * Types for the dev-only agent test harness exposed on `window.__tc3d`.
 *
 * The harness gives agent-driven tests a handle on the running app's Cesium
 * viewer and a few Zustand stores, so a test can read camera
 * state, aim the camera, read the drawn aircraft, project a coordinate to a screen point,
 * read frame timings, drive the Cesium cloud and fog stage
 * (camera override, test aircraft), its lightning and its wet ground, and read the airport scenery's
 * state. It is installed by `useAgentHarness` on a development server and in a build made with `TC3D_DEV_TOOLS=1`; a release drops it.
 *
 * @see useAgentHarness - Hook that installs the global
 */

import type * as Cesium from 'cesium'
import type { WetGroundLook } from '@/constants'
import type { useAircraftTimelineStore } from '@/stores/aircraftTimelineStore'
import type { useAirportStore } from '@/stores/airportStore'
import type { useGlobalSettingsStore } from '@/stores/globalSettingsStore'
import type { useReplayStore } from '@/stores/replayStore'
import type { useSettingsStore } from '@/stores/settingsStore'
import type { useViewportStore } from '@/stores/viewportStore'
import type { StationGroundState } from '@/stores/weather/groundState'
import type { useWeatherStageStore } from '@/stores/weatherStageStore'
import type { useWeatherStore } from '@/stores/weatherStore'
import type { FlightPhase } from '@/utils/aircraft/types'
import type { groundRainRate, steadyWetness } from '@/utils/groundWetness'
import type { InsetTurnsState } from '@/utils/insetTurns'
import type { cloudCoverage, visibilityToFogDensity } from '@/utils/metarDerived'
import type { getTowerPosition } from '@/utils/towerHeight'
import type { TugReport, WhyNoTug } from '@/utils/tugReport'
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
  /** The pushback tugs' own work, 0 in a frame that runs none of them */
  tugUpdate: number
}

/** Median and p95 of the CPU-side series of the frames held. */
export interface FrameTimingSummary {
  frameInterval: PercentileStat | null
  totalFrame: PercentileStat | null
  cesiumUpdate: PercentileStat | null
  cesiumDraw: PercentileStat | null
  tugUpdate: PercentileStat | null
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

/** Dev handle on the pushback tugs of the main viewport */
export interface TugsHandle {
  /** The tugs tracked in the last frame, those past the number a window draws among them; none while the setting is off */
  state: () => TugReport[]
  /**
   * Whether an aircraft has a tug, and when it has none the first of these that holds:
   * - settingOff: the pushback tugs are switched off
   * - unknownCallsign: no feed has the callsign
   * - notDrawnInView: the view does not show the aircraft
   * - noPushFeed: neither vNAS nor RealTraffic has a sample of it up to the drawn instant and its lookahead
   * - dimensionsLoading: the aircraft dimensions are not loaded yet
   * - unknownType: it has no type, or no length is known for its type
   * - noTugForType: it is a rotorcraft or a tailwheel type
   * - tooShort: it is shorter than the shortest aircraft that gets a tug
   * - notMovingBack: no feed shows it moving backward up to the drawn instant and its lookahead
   * - headingNotTrue: a push would be found if its headings counted as true ones
   * - notOnGround: a push would be found if no sample's ground flag said it was airborne
   * - onRunway: a push would be found if it were not on a runway
   * - runwaysLoading: a push would be found, but the runways are not loaded yet
   * - movedTooLittle: it has moved backward too little for a push. A step too fast or a gap too long in the feed breaks
   *   the run of steps and reads so too; where no other backward step is left, it reads notMovingBack
   * - notNow: a push is found, but its tug is not there at the drawn instant
   * - modelLoading: the model shown stands in for the aircraft's own
   * - noseUnknown: the nose wheel of the model shown has not been read
   */
  why: (callsign: string) => WhyNoTug
}

/**
 * Dev-only handle on the running app, assigned to `window.__tc3d` where the dev tools are in (`HAS_DEV_TOOLS`).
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

  /** The Zustand store hooks themselves, for `.getState()` / `.setState()` */
  stores: {
    viewport: typeof useViewportStore
    weather: typeof useWeatherStore
    settings: typeof useSettingsStore
    airport: typeof useAirportStore
    replay: typeof useReplayStore
    aircraftTimeline: typeof useAircraftTimelineStore
    weatherStage: typeof useWeatherStageStore
    globalSettings: typeof useGlobalSettingsStore
  }

  /** The app's own rules and Cesium's classes that page scripts need; a build has no module paths to import them by */
  helpers: {
    cloudCoverage: typeof cloudCoverage
    visibilityToFogDensity: typeof visibilityToFogDensity
    steadyWetness: typeof steadyWetness
    groundRainRate: typeof groundRainRate
    getTowerPosition: typeof getTowerPosition
    /** Height of the camera over the globe with no airport picked, in meters */
    globeViewHeight: number
    EllipsoidTerrainProvider: typeof Cesium.EllipsoidTerrainProvider
    Cesium3DTileset: typeof Cesium.Cesium3DTileset
    Model: typeof Cesium.Model
  }

  /** How the page was made: Vite's NODE_ENV, and whether a development server serves its modules */
  build: { nodeEnv: 'production' | 'development'; hasDevServer: boolean }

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
    /**
     * How many loads of an aircraft's model or of its ground data are under way in this window, without those in
     * `modelRetries`. Until one ends, the aircraft shows the model its pool slot held before, or stands at a guessed height.
     */
    modelLoads: () => number
    /** Whether the pool of models aircraft are drawn from was there at the last frame; no aircraft is drawn before */
    modelPoolReady: () => boolean
    /** What failed to load and is loading again, which the app tries on every frame: `model <url>` or `ground <url>` */
    modelRetries: () => string[]
  }

  /** The Cesium cloud and fog stage: drive aids and state */
  weatherStage: WeatherStageHandle

  /** The main viewport's lightning, read live on each access */
  readonly lightning: LightningHandle

  /** The main viewport's wet ground, read live on each access */
  readonly wetGround: WetGroundHandle

  /** The snow and water on the ground of the airport */
  groundSnow: GroundSnowHandle

  /** The rain droplets on the main viewport's tower cab glass, read live on each access */
  readonly cabGlass: CabGlassHandle

  /** The scenery models of the main viewport, read live on each access */
  readonly scenery: SceneryHandle

  /** The main viewport's pushback tugs, read live on each access */
  readonly tugs: TugsHandle

  /**
   * Puts lamps on the stage of the main viewport in place of those there were; null takes them away.
   *
   * @param lamps - The lamps, later ones drawn over earlier ones, and those of aircraft over those of the airport
   * @param groupGains - How many times their light the lamps of runways, of taxiways and of aircraft have, in this order;
   *   1 each where it is left out
   * @returns Done once the terrain under them is known and they are drawn from the next frame on
   */
  stageLamps: (lamps: readonly StagedLamp[] | null, groupGains?: readonly number[]) => Promise<void>
}

/** The lamps of airports and of aircraft that can be staged */
export type StagedLampKind =
  | 'runwayEdge'
  | 'runwayThreshold'
  | 'runwayCentre'
  | 'taxiwayCentre'
  | 'navRed'
  | 'navGreen'
  | 'navWhite'
  | 'beacon'
  | 'strobe'
  | 'taxi'
  | 'landing'

/** A lamp on the stage */
export interface StagedLamp {
  lat: number
  lon: number
  /** Height above the ground in meters */
  heightM: number
  kind: StagedLampKind
  /** Where its beam points, degrees clockwise from true north */
  heading: number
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

/** Dev handle on the wet ground of the main viewport */
export interface WetGroundHandle {
  /**
   * Holds the wetness at a value from 0 to 1 and the standing water at millimetres; null returns either to the
   * weather's, which went on meanwhile, and so does leaving the water out
   */
  hold: (wetness: number | null, standingMm?: number | null) => void
  /** Replaces the look; null returns to `WET_GROUND_LOOK`, whose puddle shine rises with the standing water */
  setLook: (look: WetGroundLook | null) => void
  /** Turns the rain splashes on wet ground on or off; on by default */
  setSplashes: (on: boolean) => void
  /**
   * The wetness drawn this frame (0 while wet ground is gated off), the weather's own, the one held, the look,
   * whether the splashes are turned on, and the standing water in millimetres (the weather's null where no report
   * tells it)
   */
  state: () => {
    drawn: number
    weather: number
    held: number | null
    look: WetGroundLook
    splashes: boolean
    standingMm: { drawn: number; weather: number | null; held: number | null }
  }
}

/** Dev handle on the snow and water on the ground, which the insets share */
export interface GroundSnowHandle {
  /** The state in force: the held one, else the one worked out from the station's reports; null without one */
  state: () => StationGroundState | null
  /** Holds a state; null returns to the reports', which went on meanwhile */
  hold: (state: StationGroundState | null) => void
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
    /** Dev-only agent test harness, never in a release */
    __tc3d?: AgentHarness
  }
}
