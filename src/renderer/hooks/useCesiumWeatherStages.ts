import * as Cesium from 'cesium'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import {
  LIGHTNING_DISTANCE_MAX_M,
  WEATHER_STAGE_MAX_LAYERS,
  WEATHER_STAGE_PRESETS,
  WEATHER_STAGE_REANCHOR_CHECK_MS,
  type WeatherStageQuality,
} from '@/constants'
import { CLOUD_NOISE_RETRY_MS, CLOUD_STORM } from '@/constants/weather'
import { useGroundWetness } from '@/hooks/useGroundWetness'
import { useLightning } from '@/hooks/useLightning'
import { createBlowingSnow, useBlowingSnow, useSnowCover, useSnowOnTowers } from '@/hooks/useSnowCover'
import type { WeatherStageForm } from '@/hooks/weather/compositeStage.glsl'
import {
  createStage,
  type EnuFrame,
  type FlashClouds,
  type FormInputs,
  type StageInputs,
  type StageRefs,
  type WeatherStage,
} from '@/hooks/weather/createWeatherStage'
import {
  driftLayersOf,
  fixedToEnuAt,
  type NoiseOrigin,
  noiseOriginAt,
  noisePlacement,
  runDrift,
} from '@/hooks/weather/mainDrift'
import { registerRainShare, stageRainShare } from '@/hooks/weather/rainShare'
import { useSettingsStore } from '@/stores/settingsStore'
import { useWeatherStore } from '@/stores/weatherStore'
import type { ViewMode, WeatherQualityPreset, WindState } from '@/types'
import { createCloudDrift } from '@/utils/cloudDrift'
import { type CloudFormUniforms, type CloudLayerUniform, cloudFormUniforms } from '@/utils/cloudForm'
import { stormsWithin } from '@/utils/cloudNoise'
import {
  type CloudNoiseTextures,
  createCloudNoiseTextures,
  destroyCloudNoiseTextures,
  loadCloudNoise,
} from '@/utils/cloudNoiseTexture'
import { setDrawnFogSource } from '@/utils/drawnFog'
import { cloudForFlash, flashSetting } from '@/utils/lightning'
import { SheenCover, type SheenCoverSource } from '@/utils/sheenCover'
import { markWater } from '@/utils/waterMark'
import {
  anchorGround,
  easedFog,
  effectiveObscuration,
  effectiveSkyObscured,
  effectiveVisibilitySM,
  type FogEaseInput,
  type FrameGround,
  groundShiftStart,
  NO_FOG_EASE,
  NO_FORM_MEMORY,
  nextFogEase,
  nextWeatherAnchor,
  noiseOriginNeedsReset,
  stageDrawsFog,
  stageFogDensity,
  stageFogExtinction,
  stageFogHeightM,
  stageFogTint,
  stageHeldClouds,
  stagePresetForViewport,
  type WeatherAnchor,
  type WeatherReference,
  weatherStageQuality,
} from '@/utils/weatherStage'
import { weatherStageGates, weatherStageHasWork } from '@/utils/weatherStageGates'

const scratchFogCamera = new Cesium.Cartesian3()

const NO_FORM = cloudFormUniforms({ base: 0, thickness: 1, coverage: 0, form: 'stratus', capped: false })

/** The base fog height scale before the first input, meters */
const DEFAULT_FOG_HEIGHT_M = WEATHER_STAGE_PRESETS.high.fogHeightScale

/** Packs the forms of the drawn layers for the shader */
function formInputs(drawn: readonly CloudLayerUniform[]): FormInputs {
  const forms: CloudFormUniforms[] = NO_LAYERS.map((_, slot) =>
    drawn[slot] ? cloudFormUniforms(drawn[slot]) : NO_FORM,
  )
  const columns = (pick: (form: CloudFormUniforms) => number[]) => Cesium.Matrix4.fromArray(forms.flatMap(pick))
  return {
    formShape: columns(({ cellM, billow, gain, gloom }) => [cellM, billow, gain, gloom]),
    formCells: columns(({ fill, lumps, column, anvil }) => [fill, lumps, column, anvil]),
    uneven: Cesium.Cartesian4.fromArray(forms.map(({ uneven }) => uneven)),
    storm: Cesium.Cartesian4.fromArray(forms.map(({ storm }) => storm)),
  }
}

function flashCloudsOf(drawn: readonly CloudLayerUniform[]): FlashClouds | null {
  const slot = drawn.findLastIndex((layer) => layer.form === 'cumulonimbus')
  if (slot < 0) return null
  const { cellM, fill } = cloudFormUniforms(drawn[slot])
  return { slot, cellM, weakest: 1 - fill + CLOUD_STORM.flashStrength }
}

/** The layer slots while no layer is drawn */
const NO_LAYERS = Array.from({ length: WEATHER_STAGE_MAX_LAYERS }, () => new Cesium.Cartesian4(0, 1, 0, 0))

const NO_INPUTS: StageInputs = {
  layers: NO_LAYERS,
  ...formInputs([]),
  flashClouds: null,
  layerShade: new Cesium.Cartesian4(0, 0, 0, 0),
  staged: [],
  layerCount: 0,
  fogDensity: 0,
  fogHeightM: DEFAULT_FOG_HEIGHT_M,
  fogTint: stageFogTint(null),
  cloudCover: 0,
  fogCover: 0,
  fogExtinction: 0,
  ...flashSetting([]),
}

/** The fog inputs before the first run: no visibility yet, so the first input eases in from no fog */
const INITIAL_FOG_INPUT: FogEaseInput = {
  visibilitySM: undefined,
  skyObscured: false,
  gateOpen: true,
  targetDensity: 0,
  targetHeightM: DEFAULT_FOG_HEIGHT_M,
  targetTint: stageFogTint(null),
  targetCover: 0,
  cloudsOn: true,
}

function buildEnuFrame(
  anchor: WeatherAnchor,
  ground: FrameGround,
  previous: EnuFrame | null,
  noiseOrigin: NoiseOrigin,
): EnuFrame {
  const point = Cesium.Cartesian3.fromDegrees(anchor.lon, anchor.lat, ground.groundM)
  const fixedToEnu = fixedToEnuAt(point)
  const ecefToEnuRotation = Cesium.Matrix4.getMatrix3(fixedToEnu, new Cesium.Matrix3())
  const now = performance.now()
  return {
    anchor,
    fixedToEnu,
    ecefToEnuRotation,
    ground,
    ...noisePlacement(noiseOrigin, point, ecefToEnuRotation),
    shiftStartM: groundShiftStart(previous, ground, now),
    shiftStartMs: now,
  }
}

/**
 * Enables the stage only while it has a frame and something to draw, a fog still easing out included,
 * or while a storm can flash, the ground is wet, snow lies on it or blows over it
 */
function syncStageEnabled(refs: StageRefs): void {
  const stage = refs.stage.current
  if (!stage) return
  const { layerCount, fogDensity } = refs.inputs.current
  stage.enabled = weatherStageHasWork({
    layerCount,
    fogDensity: Math.max(fogDensity, refs.fog.current.density),
    lightning: refs.lightning.enabled,
    wetGround: refs.wetGround.enabled,
    snow: refs.snow.enabled,
    blowingSnow: Boolean(refs.blowing.kind),
    hasFrame: refs.frame.current !== null,
  })
}

/** Moves the drawn fog values along their ease for this frame */
function stepFog(refs: StageRefs): void {
  const fog = refs.fog.current
  const inputs = refs.inputs.current
  const shown = easedFog(
    fog.ease,
    { density: inputs.fogDensity, heightM: inputs.fogHeightM, tint: inputs.fogTint, cover: inputs.fogCover },
    performance.now(),
  )
  fog.density = shown.density
  fog.heightM = shown.heightM
  fog.tint = shown.tint
  fog.cover = shown.cover
  syncStageEnabled(refs)
}

/** Moves a flash's place to the middle of a drawn cumulonimbus near its bearing (`cloudForFlash`), if there is one */
function flashIntoCloud(refs: StageRefs, camera: Cesium.Camera, position: Cesium.Cartesian3): void {
  const { flashClouds } = refs.inputs.current
  const [frame, map] = [refs.frame.current, refs.stormMap.current]
  if (!flashClouds || !frame || !map) return
  const { slot, cellM, weakest } = flashClouds
  const { offsetEastM, offsetNorthM } = refs.drift.current
  // Places in the noise field of the cumulonimbus's layer, where the clouds stand on the storm map.
  const center = { eastM: frame.noisePlace.x + offsetEastM[slot], northM: frame.noisePlace.y + offsetNorthM[slot] }
  const toFrame = (point: Cesium.Cartesian3) =>
    Cesium.Matrix4.multiplyByPoint(frame.fixedToEnu, point, new Cesium.Cartesian3())
  const inField = (point: Cesium.Cartesian3) => ({
    eastM: Cesium.Cartesian3.dot(frame.noiseEast, point) + center.eastM,
    northM: Cesium.Cartesian3.dot(frame.noiseNorth, point) + center.northM,
  })
  const inFrame = toFrame(position)
  const [from, flash] = [inField(toFrame(camera.positionWC)), inField(inFrame)]
  const at = { x: from.eastM / cellM, y: from.northM / cellM }
  const clouds = stormsWithin(map, at, weakest, LIGHTNING_DISTANCE_MAX_M / cellM).map(({ x, y }) => ({
    eastM: x * cellM,
    northM: y * cellM,
  }))
  const cloud = cloudForFlash({ clouds, camera: from, flash, center, radiusM: refs.quality.current.radius })
  if (!cloud) return
  const [eastM, northM] = [cloud.eastM - flash.eastM, cloud.northM - flash.northM]
  inFrame.x += frame.noiseEast.x * eastM + frame.noiseNorth.x * northM
  inFrame.y += frame.noiseEast.y * eastM + frame.noiseNorth.y * northM
  const enuToFixed = Cesium.Matrix4.inverseTransformation(frame.fixedToEnu, new Cesium.Matrix4())
  Cesium.Matrix4.multiplyByPoint(enuToFixed, inFrame, position)
}

function setFrame(refs: StageRefs, frame: EnuFrame | null): void {
  refs.frame.current = frame
  syncStageEnabled(refs)
}

/** What the anchor follows; read every WEATHER_STAGE_REANCHOR_CHECK_MS */
interface ReferenceInputs {
  airportIcao: string | null
  refLat: number | null
  refLon: number | null
  airportElevationM: number | null
  followedCallsign: string | null
  interpolatedAircraft: ReadonlyMap<string, { interpolatedLatitude: number; interpolatedLongitude: number }>
}

function currentReference(input: ReferenceInputs): WeatherReference {
  if (!input.airportIcao && input.followedCallsign) {
    const aircraft = input.interpolatedAircraft.get(input.followedCallsign)
    if (aircraft) {
      return { airportIcao: null, lat: aircraft.interpolatedLatitude, lon: aircraft.interpolatedLongitude }
    }
  }
  return {
    airportIcao: input.airportIcao,
    lat: input.refLat,
    lon: input.refLon,
    groundHintM: input.airportIcao ? input.airportElevationM : null,
  }
}

/**
 * The stage's anchor from `nextWeatherAnchor`: re-checked when the reference
 * inputs change, and every WEATHER_STAGE_REANCHOR_CHECK_MS, since a followed
 * aircraft moves without re-rendering the viewer.
 */
function useWeatherAnchor(viewer: Cesium.Viewer | null, reference: ReferenceInputs): WeatherAnchor | null {
  const { airportIcao, refLat, refLon, airportElevationM, followedCallsign, interpolatedAircraft } = reference
  const referenceRef = useRef<ReferenceInputs>(reference)
  referenceRef.current = reference
  const [anchor, setAnchor] = useState<WeatherAnchor | null>(null)

  useEffect(() => {
    const next = currentReference({
      airportIcao,
      refLat,
      refLon,
      airportElevationM,
      followedCallsign,
      interpolatedAircraft,
    })
    setAnchor((previous) => nextWeatherAnchor(previous, next))
  }, [airportIcao, refLat, refLon, airportElevationM, followedCallsign, interpolatedAircraft])

  useEffect(() => {
    if (!viewer || viewer.isDestroyed()) return
    let lastCheckMs = 0
    return viewer.scene.preRender.addEventListener(() => {
      const now = performance.now()
      if (now - lastCheckMs < WEATHER_STAGE_REANCHOR_CHECK_MS) return
      lastCheckMs = now
      const next = currentReference(referenceRef.current)
      setAnchor((previous) => nextWeatherAnchor(previous, next))
    })
  }, [viewer])

  return anchor
}

/**
 * Keeps the stage's frame on the ground under the anchor: a placeholder ground
 * (see `anchorGround`) at once, then the terrain sample, taken again when the
 * terrain provider changes. A sample that fails or comes back without a
 * height is retried every WEATHER_STAGE_REANCHOR_CHECK_MS until one succeeds.
 * Clears the frame while the stage is off or there is no anchor.
 */
function useWeatherStageFrame(
  viewer: Cesium.Viewer | null,
  anchor: WeatherAnchor | null,
  stageOn: boolean,
  refs: StageRefs,
): void {
  const retryPendingRef = useRef(false)
  const [terrainVersion, setTerrainVersion] = useState(0)
  const [sampleAttempt, setSampleAttempt] = useState(0)

  useEffect(() => {
    if (!viewer || viewer.isDestroyed()) return
    const removeTerrainListener = viewer.scene.terrainProviderChanged.addEventListener(() =>
      setTerrainVersion((version) => version + 1),
    )
    let lastCheckMs = 0
    const removeRetry = viewer.scene.preRender.addEventListener(() => {
      const now = performance.now()
      if (!retryPendingRef.current || now - lastCheckMs < WEATHER_STAGE_REANCHOR_CHECK_MS) return
      lastCheckMs = now
      retryPendingRef.current = false
      setSampleAttempt((attempt) => attempt + 1)
    })
    return () => {
      removeTerrainListener()
      removeRetry()
    }
  }, [viewer])

  // terrainVersion re-runs the sample once the world terrain replaces the bare ellipsoid provider,
  // and sampleAttempt re-runs a sample that failed.
  // biome-ignore lint/correctness/useExhaustiveDependencies: see comment above
  useEffect(() => {
    retryPendingRef.current = false
    if (!viewer || viewer.isDestroyed() || !stageOn || !anchor) {
      setFrame(refs, null)
      return
    }
    let cancelled = false
    const { key, lat, lon, groundHintM } = anchor
    const ellipsoidProvider = viewer.terrainProvider instanceof Cesium.EllipsoidTerrainProvider
    const applyGround = (sampledM: number | undefined): FrameGround => {
      const previous = refs.frame.current
      const ground = anchorGround({
        key,
        sampledM,
        ellipsoidProvider,
        hintM: groundHintM,
        previous: previous?.ground ?? null,
        moved: previous?.anchor !== anchor,
      })
      const kept = refs.noiseOrigin.current
      const origin = kept && !noiseOriginNeedsReset(kept, anchor) ? kept : noiseOriginAt(anchor, ground.groundM)
      refs.noiseOrigin.current = origin
      setFrame(refs, buildEnuFrame(anchor, ground, previous, origin))
      return ground
    }
    if (refs.frame.current?.anchor !== anchor) {
      applyGround(undefined)
    }
    if (ellipsoidProvider) {
      return
    }
    Cesium.sampleTerrainMostDetailed(viewer.terrainProvider, [Cesium.Cartographic.fromDegrees(lon, lat)])
      .then(([sample]) => {
        if (cancelled || viewer.isDestroyed()) return
        // The sample can come back without a height; the loaded globe tile is the next best source.
        const ground = applyGround(sample.height ?? viewer.scene.globe.getHeight(sample))
        retryPendingRef.current = !ground.sampled
        const source = ground.sampled ? 'sampled' : 'placeholder, retrying'
        console.log(`[WeatherStage] Anchored on ${key} at ${lat}, ${lon}, ground ${ground.groundM} m (${source})`)
      })
      .catch((error) => {
        if (cancelled) return
        retryPendingRef.current = true
        console.warn(
          `[WeatherStage] Terrain sample at ${lat}, ${lon} failed; keeping ground ${refs.frame.current?.ground.groundM} m and retrying:`,
          error,
        )
      })
    return () => {
      cancelled = true
    }
  }, [viewer, anchor, stageOn, terrainVersion, sampleAttempt, refs])
}

/**
 * Holds the cloud noise on this viewer's graphics context for as long as the viewer is here: loaded once per
 * window, put on the context once, whatever becomes of the stage. A failed load is asked for again every
 * CLOUD_NOISE_RETRY_MS; a context that takes no 3D texture is not.
 *
 * @returns The textures, or null while there is no noise to draw clouds with
 */
function useCloudNoise(viewer: Cesium.Viewer | null, refs: StageRefs): CloudNoiseTextures | null {
  const [textures, setTextures] = useState<CloudNoiseTextures | null>(null)

  useEffect(() => {
    if (!viewer || viewer.isDestroyed()) return
    let gone = false
    let retry: ReturnType<typeof setTimeout> | undefined
    const load = () => {
      void loadCloudNoise().then((noise) => {
        if (gone || viewer.isDestroyed()) return
        if (!noise) {
          retry = setTimeout(load, CLOUD_NOISE_RETRY_MS)
          return
        }
        refs.noise.current = createCloudNoiseTextures(viewer, noise)
        refs.stormMap.current = noise.storms
        setTextures(refs.noise.current)
      })
    }
    load()
    return () => {
      gone = true
      clearTimeout(retry)
      if (refs.noise.current) destroyCloudNoiseTextures(viewer, refs.noise.current)
      refs.noise.current = null
      setTextures(null)
    }
  }, [viewer, refs])

  return textures
}

/** What the stage is built with; the rest of it is read live */
interface StageBuild extends WeatherStageForm {
  resolutionScale: number
  noise: CloudNoiseTextures | null
}

/**
 * Adds the stage to the scene while it is on, and keeps it last among the
 * scene's post-process stages: stages added later (the silhouette stage is
 * added a few frames after the viewer) would draw over the clouds and fog.
 * Removing destroys a stage, so a fresh one is added at the end. Another form
 * (clouds, lying snow or blowing snow come or go) rebuilds the stage, and so do, while it has a cloud
 * pass, another resolution, since Cesium reads it at creation, and other noise textures.
 *
 * Water is marked for the snow (`waterMark.ts`) only while the stage draws snow, lying or blowing.
 */
function useWeatherStageComposite(
  viewer: Cesium.Viewer | null,
  stageOn: boolean,
  refs: StageRefs,
  { clouds, snow, blowingSnow, resolutionScale, noise }: StageBuild,
): void {
  const cloudScale = clouds ? resolutionScale : null
  const cloudNoise = clouds ? noise : null
  // cloudScale and cloudNoise re-run the effect for a cloud pass alone, which is built with refs.noise.
  // biome-ignore lint/correctness/useExhaustiveDependencies: see comment above
  useEffect(() => {
    if (!viewer || viewer.isDestroyed() || !stageOn) return
    const { scene } = viewer
    const stages = scene.postProcessStages
    const addStage = () => {
      const form = { clouds, snow, blowingSnow }
      refs.stage.current = stages.add(createStage(viewer, refs, form, resolutionScale)) as WeatherStage
      syncStageEnabled(refs)
    }
    addStage()
    const easeFog = scene.preRender.addEventListener(() => stepFog(refs))
    const keepLast = scene.preRender.addEventListener(() => {
      const current = refs.stage.current
      if (!current || stages.get(stages.length - 1) === current) return
      stages.remove(current)
      addStage()
    })
    const mark = scene.preRender.addEventListener(() => {
      const drawsSnow = refs.snow.enabled || Boolean(refs.blowing.kind)
      markWater(scene, drawsSnow && refs.stage.current?.enabled === true)
    })
    return () => {
      easeFog()
      keepLast()
      mark()
      markWater(scene, false)
      if (refs.stage.current && !viewer.isDestroyed()) {
        stages.remove(refs.stage.current)
      }
      refs.stage.current = null
    }
  }, [viewer, stageOn, refs, clouds, snow, blowingSnow, cloudScale, cloudNoise])
}

/**
 * The quality preset this viewport's stage uses (`stagePresetForViewport`): the
 * `stageQuality` setting in the main view; in an inset, its share of the main
 * viewport, which the main window sends.
 */
function useStagePreset(isInset: boolean, insetAreaShare: number | null): WeatherQualityPreset {
  const mainPreset = useSettingsStore((state) => state.weather.stageQuality)
  return stagePresetForViewport({ stageQuality: mainPreset, isInset, insetAreaShare })
}

/** Inputs of `useCesiumWeatherStages` from the viewer component */
export interface WeatherStagesOptions extends ReferenceInputs {
  viewMode: ViewMode
  /** Whether the viewport is an inset, whose preset follows its share of the main viewport */
  isInset: boolean
  /** An inset's area as a fraction of the main viewport's; null until the main window sends it */
  insetAreaShare: number | null
  /** The part of the sky the drawn clouds cover, 0 to 1 (`greatestCover`) */
  cloudCover: number
}

/**
 * Registers this viewport's weather stage as the source of `drawnFog` while
 * `fogDrawn` holds and there is a viewer, releasing it on cleanup.
 *
 * The source reports the drawn density once the stage is enabled and draws fog
 * above zero; it reports nothing (and reads no camera) once the viewer has been
 * destroyed.
 *
 * @param viewer - Cesium viewer of this viewport (main or inset)
 * @param fogDrawn - Whether the stage actually draws the fog now
 * @param refs - Stage refs holding the fog state and the stage
 * @returns `fogDrawn`, unchanged
 */
export function useDrawnFogSource(viewer: Cesium.Viewer | null, fogDrawn: boolean, refs: StageRefs): boolean {
  useEffect(() => {
    if (!viewer || !fogDrawn) return
    return setDrawnFogSource(() => {
      const stage = refs.stage.current
      const fog = refs.fog.current
      if (viewer.isDestroyed() || !stage?.enabled || fog.density <= 0) return null
      const cameraPosition = viewer.camera.positionWC
      const frame = refs.frame.current
      return {
        densityPerMeter: fog.density,
        cameraPosition,
        heightScaleM: fog.heightM,
        extinction: refs.inputs.current.fogExtinction,
        cameraHeightM: frame ? Cesium.Matrix4.multiplyByPoint(frame.fixedToEnu, cameraPosition, scratchFogCamera).z : 0,
      }
    })
  }, [viewer, fogDrawn, refs])
  return fogDrawn
}

/** What the stage's uniform callbacks and pre-render listeners read, before any weather is written into it */
function initialStageRefs(
  parts: Pick<StageRefs, 'lightning' | 'wetGround' | 'snow' | 'isInset'>,
  wind: WindState,
  quality: WeatherStageQuality,
): StageRefs {
  const refs: StageRefs = {
    sheen: new SheenCover(() => sheenSource(refs)),
    frame: { current: null },
    inputs: { current: NO_INPUTS },
    fog: {
      current: {
        ease: NO_FOG_EASE,
        density: 0,
        heightM: DEFAULT_FOG_HEIGHT_M,
        tint: stageFogTint(null),
        cover: 0,
      },
    },
    fogInput: { current: INITIAL_FOG_INPUT },
    stage: { current: null },
    formMemory: { current: NO_FORM_MEMORY },
    drift: { current: createCloudDrift() },
    driftTimeMs: { current: null },
    noiseOrigin: { current: null },
    hasCopiedDrift: { current: false },
    wind: { current: wind },
    driftLayers: { current: driftLayersOf([]) },
    ...parts,
    blowing: createBlowingSnow(),
    noise: { current: null },
    stormMap: { current: null },
    quality: { current: quality },
  }
  return refs
}

/** What the sheen's cover is worked out from, out of the stage's refs */
function sheenSource({ fog, inputs, wetGround }: StageRefs): SheenCoverSource {
  const { airportIcao, hasWeather } = wetGround.weather
  const { density: fogDensity, cover: fogCover } = fog.current
  return { fogDensity, fogCover, targetCover: inputs.current.fogCover, airportIcao, hasWeather }
}

/**
 * Draws METAR cloud layers and visibility fog as one Cesium post-process
 * stage that stops every ray at the scene depth, so aircraft, buildings and
 * terrain in front of a cloud or fog hide it. A thunderstorm's flashes
 * (`useLightning`, gated by `showLightning`) are drawn by the same passes: they
 * light the clouds from inside, the ground and aircraft from the flash's side, and
 * the open sky low down where no layer is broken or overcast.
 *
 * Reads `weatherStore` (cloud layers; METAR visibility, sky obscuration and
 * obscuration kind, or the interpolated ones while weather interpolation is on)
 * and the weather settings: `showClouds` gates the clouds, `showFog` the
 * fog and `visibilityScale` scales the fog visibility while `fogIntensity`
 * scales its optical depth, under `showWeatherEffects`. The fog fades in between
 * 10 and 8 SM (`stageFogFade`); a change of the visibility, sky-obscuration or
 * obscuration input, or of the cover, METAR or interpolated, eases the fog's density,
 * height scale, tint and cover over WEATHER_STAGE_FOG_EASE_MS (tint and cover apply at
 * once while no density is shown), while a settings or view change applies at once
 * (`nextFogEase`, `easedFog`, stepped in `preRender`). The fog's colour by day
 * comes from the obscuration kind (`stageFogTint`); at another hour it, the clouds
 * and the wet ground follow the sky and the clouds' cover (`ViewWeatherLight`).
 * The fog's height scale is the preset's `fogHeightScale`, raised to the drawn
 * visibility in meters when the sky is obscured (`stageFogHeightM`), and follows a preset or visibility scale change
 * live. Its knobs come from the `stageQuality` preset (see `useStagePreset` for
 * insets): steps, radius and the look knobs apply live, and a new cloud pass
 * resolution rebuilds the stage. The clouds are shaped from noise loaded once per
 * window (`useCloudNoise`): until it is there, or when it cannot be had, no clouds
 * are drawn and the rest goes on. Rain wets the ground (`useGroundWetness`), drawn
 * under the flashes and the fog, lying snow covers it (`useSnowCover`), and drifting
 * or blowing snow streams over it with the wind (`useBlowingSnow`). The top-down view
 * draws both snows alone. The stage has a cloud pass only while a layer is drawn, and
 * each snow in its shader only while there is some. It is
 * disabled while there is no anchor or nothing to draw. Without a logarithmic
 * depth buffer on the scene the stage stays out (no clouds or METAR fog are
 * drawn) and one warning is logged. The stage is kept last among the scene's
 * post-process stages, so the aircraft silhouette outlines are fogged and
 * clouded too.
 *
 * The cloud drift runs on while the stage is off, and an inset starts from the main view's (`runDrift`). The stage also tells the rain
 * and snow how much of them there is at the camera's height in the clouds (`stageRainShare`).
 *
 * The east-north-up frame sits on the ground under the anchor from
 * `nextWeatherAnchor`, checked every WEATHER_STAGE_REANCHOR_CHECK_MS: keyed on
 * the airport, or following an aircraft in orbit mode without one. A
 * placeholder ground (the airport elevation) holds until the terrain is
 * sampled (a failed sample is retried), and the terrain is resampled when its provider changes; changes
 * between two sampled grounds blend over WEATHER_STAGE_GROUND_BLEND_MS, and
 * the cloud noise stays fixed horizontally in the world when the anchor moves,
 * re-centred once the anchor is WEATHER_STAGE_NOISE_ORIGIN_RESET_M from its origin.
 *
 * @param viewer - Cesium viewer of this viewport (main or inset)
 * @param options - Reference position inputs and view mode of this viewport
 * @returns Whether the stage actually draws the fog now (its fog gate on and an
 *   anchor frame to draw in), so the caller can leave Cesium's own scene fog
 *   tuned from METAR visibility while it does not
 */
export function useCesiumWeatherStages(viewer: Cesium.Viewer | null, options: WeatherStagesOptions): boolean {
  const showWeatherEffects = useSettingsStore((state) => state.weather.showWeatherEffects)
  const showClouds = useSettingsStore((state) => state.weather.showClouds)
  const showFog = useSettingsStore((state) => state.weather.showFog)
  const showLightning = useSettingsStore((state) => state.weather.showLightning ?? true)
  const showPrecipitation = useSettingsStore((state) => state.weather.showPrecipitation)
  const visibilityScale = useSettingsStore((state) => state.weather.visibilityScale)
  const fogIntensity = useSettingsStore((state) => state.weather.fogIntensity)
  const cloudLayers = useWeatherStore((state) => state.cloudLayers)
  const overridden = useWeatherStore((state) => state.isDebugOverriding)
  const metarSM = useWeatherStore((state) => state.currentMetar?.visib)
  const metarObscured = useWeatherStore((state) => state.currentMetar?.skyObscured)
  const metarObscuration = useWeatherStore((state) => state.currentMetar?.obscuration)
  const useInterpolation = useWeatherStore((state) => state.useInterpolation)
  const interpolatedSM = useWeatherStore((state) => state.interpolatedWeather?.visibility)
  const interpolatedObscured = useWeatherStore((state) => state.interpolatedWeather?.skyObscured)
  const interpolatedObscuration = useWeatherStore((state) => state.interpolatedWeather?.obscuration)
  const wind = useWeatherStore((state) => state.wind)
  const blowingSnow = useWeatherStore((state) => state.precipitation.blowingSnow)

  // The scene's flag is fixed when the viewer is created; it is false without fragmentDepth too.
  const logDepth = viewer && !viewer.isDestroyed() ? viewer.scene.logarithmicDepthBuffer : true
  const { viewMode, isInset, insetAreaShare, airportIcao, cloudCover } = options
  const { lightning, stormActive } = useLightning(viewer, options.airportIcao, isInset)
  const { wetGround, groundWet } = useGroundWetness(viewer, options.airportIcao)
  const { snow, snowDepthMm } = useSnowCover()
  const preset = useStagePreset(isInset, insetAreaShare)
  const gates = weatherStageGates({
    showWeatherEffects,
    showClouds,
    showFog,
    viewMode,
    logDepth,
    showLightning,
    stormActive,
    isInset,
    showPrecipitation,
    groundWet,
    snowLies: snowDepthMm > 0,
    blowingSnow,
    preset,
  })
  useSnowOnTowers(viewer, gates.snow ? snowDepthMm : 0)

  const quality = weatherStageQuality(preset)
  const refs = useRef<StageRefs>(initialStageRefs({ lightning, wetGround, snow, isInset }, wind, quality)).current
  useLayoutEffect(() => {
    refs.quality.current = quality
  }, [quality, refs])
  useLayoutEffect(() => {
    refs.wind.current = wind
    refs.driftLayers.current = driftLayersOf(cloudLayers)
  }, [wind, cloudLayers, refs])
  useLayoutEffect(() => {
    lightning.runs = showWeatherEffects && showLightning
    lightning.enabled = gates.lightning
    lightning.intoCloud = (position) => {
      if (viewer) flashIntoCloud(refs, viewer.camera, position)
    }
  }, [lightning, showWeatherEffects, showLightning, gates.lightning, refs, viewer])
  useLayoutEffect(() => {
    wetGround.enabled = gates.wetGround
  }, [wetGround, gates.wetGround])
  useLayoutEffect(() => {
    snow.enabled = gates.snow
  }, [snow, gates.snow])
  useEffect(() => (viewer && !viewer.isDestroyed() ? runDrift(viewer, refs) : undefined), [viewer, refs])
  useEffect(() => {
    if (!viewer || viewer.isDestroyed()) return
    return viewer.scene.preRender.addEventListener(() => refs.sheen.step(performance.now()))
  }, [viewer, refs])
  useEffect(() => (viewer ? registerRainShare(viewer, stageRainShare(viewer, refs)) : undefined), [viewer, refs])
  const warnedLogDepthRef = useRef(false)
  const anchor = useWeatherAnchor(viewer, options)
  const noise = useCloudNoise(viewer, refs)
  const cloudsOn = gates.clouds && noise !== null
  const [hasLayer, setHasLayer] = useState(false)

  useEffect(() => {
    const { staged, memory } = stageHeldClouds(refs.formMemory.current, {
      airportIcao,
      overridden,
      cloudLayers,
      cloudsOn,
    })
    refs.formMemory.current = memory
    const { drawn, shade } = staged
    const visibSM = effectiveVisibilitySM({ metarSM, useInterpolation, interpolatedSM })
    const skyObscured = effectiveSkyObscured({ metarObscured, useInterpolation, interpolatedObscured }) ?? false
    const obscuration = effectiveObscuration({ metarObscuration, useInterpolation, interpolatedObscuration }) ?? null
    const fogDensity = gates.fog ? stageFogDensity(visibSM, visibilityScale) : 0
    const fogHeightM = stageFogHeightM({
      baseM: quality.fogHeightScale,
      skyObscured,
      visibilitySM: visibSM,
      visibilityScale,
    })
    const fogTint = stageFogTint(obscuration)
    const fogCover = skyObscured ? 1 : cloudCover
    // A visibility, sky-obscuration, obscuration-kind or cover step eases over WEATHER_STAGE_FOG_EASE_MS;
    // the scale, the gate and the view apply at once.
    const fogInput: FogEaseInput = {
      visibilitySM: visibSM,
      skyObscured,
      gateOpen: gates.fog,
      targetDensity: fogDensity,
      targetHeightM: fogHeightM,
      targetTint: fogTint,
      targetCover: fogCover,
      cloudsOn,
    }
    refs.fog.current.ease = nextFogEase(refs.fog.current.ease, refs.fogInput.current, fogInput, performance.now())
    refs.fogInput.current = fogInput
    refs.inputs.current = {
      ...formInputs(drawn),
      flashClouds: flashCloudsOf(drawn),
      layers: NO_LAYERS.map((inactive, index) => {
        const layer = drawn[index]
        return layer ? new Cesium.Cartesian4(layer.base, layer.thickness, layer.coverage, 1) : inactive
      }),
      layerShade: new Cesium.Cartesian4(shade[0] ?? 0, shade[1] ?? 0, shade[2] ?? 0, shade[3] ?? 0),
      staged: staged.forms,
      layerCount: drawn.length,
      fogDensity,
      fogHeightM,
      fogTint,
      cloudCover,
      fogCover,
      fogExtinction: stageFogExtinction(quality.fogExtinction, fogIntensity),
      ...flashSetting(drawn),
    }
    setHasLayer(drawn.length > 0)
    syncStageEnabled(refs)
  }, [
    cloudsOn,
    gates.fog,
    cloudLayers,
    cloudCover,
    airportIcao,
    overridden,
    metarSM,
    metarObscured,
    metarObscuration,
    useInterpolation,
    interpolatedSM,
    interpolatedObscured,
    interpolatedObscuration,
    visibilityScale,
    fogIntensity,
    quality.fogExtinction,
    quality.fogHeightScale,
    refs,
  ])

  useEffect(() => {
    if (!gates.missingLogDepth || warnedLogDepthRef.current) return
    warnedLogDepthRef.current = true
    console.warn(
      '[WeatherStage] This view has no logarithmic depth buffer, so the Cesium stage draws no clouds or METAR fog; ' +
        "only the globe's distance fog shows.",
    )
  }, [gates.missingLogDepth])

  useBlowingSnow(viewer, refs, gates.blowingSnow)
  useWeatherStageFrame(viewer, anchor, gates.stage, refs)
  useWeatherStageComposite(viewer, gates.stage, refs, {
    clouds: cloudsOn && hasLayer,
    snow: gates.snow,
    blowingSnow: gates.blowingSnow,
    resolutionScale: quality.resolutionScale,
    noise,
  })
  return useDrawnFogSource(viewer, stageDrawsFog(gates.fog, anchor !== null), refs)
}
