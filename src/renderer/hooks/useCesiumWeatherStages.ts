import * as Cesium from 'cesium'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import {
  LIGHTNING_DISTANCE_MAX_M,
  WEATHER_STAGE_MAX_LAYERS,
  WEATHER_STAGE_PRESETS,
  WEATHER_STAGE_REANCHOR_CHECK_MS,
  type WeatherStageQuality,
} from '@/constants'
import { CLOUD_NOISE, CLOUD_NOISE_RETRY_MS, CLOUD_STORM, WET_GROUND_SPLASHES } from '@/constants/weather'
import { DropAxes, placeCab } from '@/hooks/useCesiumPrecipitation'
import { drawnSplashRate, drawnWetness, useGroundWetness, type WetGround } from '@/hooks/useGroundWetness'
import { type Lightning, lightningNow, useLightning } from '@/hooks/useLightning'
import {
  CLOUD_STAGE_FS,
  CLOUD_STAGE_MAX_STEPS,
  NO_CLOUDS_FS,
  WEATHER_COMPOSITE_FS,
} from '@/hooks/weather/cloudStage.glsl'
import { useSettingsStore } from '@/stores/settingsStore'
import { useWeatherStageStore } from '@/stores/weatherStageStore'
import { useWeatherStore } from '@/stores/weatherStore'
import type { ViewMode, WeatherQualityPreset, WindState } from '@/types'
import { type CloudDriftState, createCloudDrift, stepCloudDrift } from '@/utils/cloudDrift'
import { type CloudFormUniforms, type CloudLayerUniform, cloudFormUniforms, isStormForm } from '@/utils/cloudForm'
import { cloudLightAt } from '@/utils/cloudLight'
import { stormsWithin } from '@/utils/cloudNoise'
import {
  type CloudNoiseTextures,
  createCloudNoiseTextures,
  destroyCloudNoiseTextures,
  loadCloudNoise,
} from '@/utils/cloudNoiseTexture'
import { setDrawnFogSource } from '@/utils/drawnFog'
import { cloudForFlash, type FlashSetting, flashSetting } from '@/utils/lightning'
import { aircraftModelHeading } from '@/utils/modelOrientation'
import {
  anchorGround,
  type EnuVector,
  easedFog,
  effectiveObscuration,
  effectiveSkyObscured,
  effectiveVisibilitySM,
  type FogEase,
  type FogEaseInput,
  type FogTint,
  type FormMemory,
  type FrameGround,
  groundBlendShift,
  groundShiftStart,
  horizontalNoiseOffset,
  NO_FOG_EASE,
  NO_FORM_MEMORY,
  type NoiseOriginAnchor,
  nextFogEase,
  nextWeatherAnchor,
  noiseOriginNeedsReset,
  stageDrawsFog,
  stageFogDensity,
  stageFogExtinction,
  stageFogGlow,
  stageFogHeightM,
  stageFogTint,
  stageHeldClouds,
  stagePresetForViewport,
  type WeatherAnchor,
  type WeatherReference,
  weatherStageGates,
  weatherStageHasWork,
  weatherStageQuality,
} from '@/utils/weatherStage'

/** Name of the composite the hook adds to `scene.postProcessStages` */
export const WEATHER_STAGE_NAME = 'tc3dWeatherStage'
const CLOUD_PASS_NAME = 'tc3dWeatherClouds'
const COMPOSITE_PASS_NAME = 'tc3dWeatherComposite'

/** The stage's east-north-up frame on the ground under its anchor */
interface EnuFrame {
  anchor: WeatherAnchor
  fixedToEnu: Cesium.Matrix4
  ecefToEnuRotation: Cesium.Matrix3
  /** The ground the frame sits on (ellipsoid height) and whether it was sampled */
  ground: FrameGround
  /** This frame's origin from the noise origin, horizontal only, in this frame's axes; for the puddles and splashes */
  noiseOffset: Cesium.Cartesian3
  /** From this frame to the cloud noise field: its east and north in this frame's axes, and this frame's origin in it */
  noiseEast: Cesium.Cartesian3
  noiseNorth: Cesium.Cartesian3
  noisePlace: Cesium.Cartesian2
  /** Vertical shift of the deck when the frame arrived, blending to 0 (see groundBlendShift) */
  shiftStartM: number
  shiftStartMs: number
}

/** How the shader shapes each layer (`cloudFormUniforms`), a column or component a layer */
interface FormInputs {
  /** Distance between clouds, billow size, gain and gloom */
  formShape: Cesium.Matrix4
  /** Fill, lumps, column and anvil */
  formCells: Cesium.Matrix4
  uneven: Cesium.Cartesian4
  /** 1 where the layer is cumulonimbus */
  storm: Cesium.Cartesian4
}

const NO_FORM = cloudFormUniforms({ base: 0, thickness: 1, coverage: 0, form: 'stratus', capped: false })

/** The clouds of the highest cumulonimbus layer, for a flash to start in */
interface FlashClouds {
  slot: number
  cellM: number
  /** How strong the weakest storm with room for a flash is, by the storm map */
  weakest: number
}

/** Uniform values derived from the weather store and settings, refreshed when they change */
interface StageInputs extends FlashSetting, FormInputs {
  flashClouds: FlashClouds | null
  /** Always WEATHER_STAGE_MAX_LAYERS entries; unused slots are inactive (w = 0) */
  layers: Cesium.Cartesian4[]
  /** Per layer (x..w = layer 0..3), 1 when a higher layer shades it from direct sun (`layerSunShade`) */
  layerShade: Cesium.Cartesian4
  /** Per layer slot, whether it holds a CB or TCU */
  layerStorm: readonly boolean[]
  layerCount: number
  /** Fog density per meter the fog eases to (`stageFogDensity`), 0 for no fog */
  fogDensity: number
  /** Height scale the fog falls off over, meters (`stageFogHeightM`) */
  fogHeightM: number
  /** Daylight fog colour the fog eases to (`stageFogTint`) */
  fogTint: FogTint
  /** Low-sun glow strength the fog eases to (`stageFogGlow`) */
  fogGlow: number
  /** Optical depth multiplier of the fog, from the quality knob and `fogIntensity` */
  fogExtinction: number
}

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
  layerStorm: NO_LAYERS.map(() => false),
  layerCount: 0,
  fogDensity: 0,
  fogHeightM: DEFAULT_FOG_HEIGHT_M,
  fogTint: stageFogTint(null),
  fogGlow: 0,
  fogExtinction: 0,
  ...flashSetting([]),
}

/** The fog values drawn: the ease in flight (`nextFogEase`) and their values at the last frame */
interface FogState {
  ease: FogEase
  /** Density per meter drawn this frame, stepped in `preRender` */
  density: number
  /** Height scale in meters drawn this frame, stepped in `preRender` */
  heightM: number
  /** Daylight colour drawn this frame, stepped in `preRender` */
  tint: FogTint
  /** Low-sun glow strength drawn this frame, stepped in `preRender` */
  glow: number
}

/** The fog inputs before the first run: no visibility yet, so the first input eases in from no fog */
const INITIAL_FOG_INPUT: FogEaseInput = {
  visibilitySM: undefined,
  skyObscured: false,
  gateOpen: true,
  targetDensity: 0,
  targetHeightM: DEFAULT_FOG_HEIGHT_M,
  targetTint: stageFogTint(null),
  targetGlow: 0,
  cloudsOn: true,
}

/** Mutable state shared by the stage's hooks and its uniform callbacks */
interface StageRefs {
  frame: { current: EnuFrame | null }
  inputs: { current: StageInputs }
  fog: { current: FogState }
  /** Inputs of the last effect run, which decide the next ease (`nextFogEase`) */
  fogInput: { current: FogEaseInput }
  stage: { current: Cesium.PostProcessStageComposite | null }
  /** The forms the layers were last drawn as (`stageHeldClouds`) */
  formMemory: { current: FormMemory }
  /** Cloud drift: eased wind and per-layer offsets, stepped in `preRender` (`stepCloudDrift`) */
  drift: { current: CloudDriftState }
  /** `lightningNow` of the last drift step, or null before the first */
  driftTimeMs: { current: number | null }
  /** The weather store's wind, read when stepping the drift */
  wind: { current: WindState }
  /** Stepped by `useLightning`; only read here */
  lightning: Lightning
  /** Stepped by `useGroundWetness`; only read here */
  wetGround: WetGround
  /** The noise the clouds are shaped from, on this viewer's context; null while there is none to draw clouds with */
  noise: { current: CloudNoiseTextures | null }
  /** The storm map's bytes, for finding a storm on the CPU; null while there is none */
  stormMap: { current: Uint8Array | null }
  /** Knobs of this viewport's preset; the uniform callbacks read them live */
  quality: { current: WeatherStageQuality }
}

/** Where the noise field is fixed in the world; moved per `noiseOriginNeedsReset` */
interface NoiseOrigin extends NoiseOriginAnchor {
  point: Cesium.Cartesian3
  /** ECEF to east-north-up at the point: the axes the noise is fixed in */
  rotation: Cesium.Matrix3
}

function fixedToEnuAt(point: Cesium.Cartesian3): Cesium.Matrix4 {
  return Cesium.Matrix4.inverseTransformation(Cesium.Transforms.eastNorthUpToFixedFrame(point), new Cesium.Matrix4())
}

function noiseOriginAt({ key, lat, lon }: WeatherAnchor, groundM: number): NoiseOrigin {
  const point = Cesium.Cartesian3.fromDegrees(lon, lat, groundM)
  return { key, lat, lon, point, rotation: Cesium.Matrix4.getMatrix3(fixedToEnuAt(point), new Cesium.Matrix3()) }
}

/** The cloud pass's way from a frame, given by its origin and ECEF rotation, to the noise field */
function frameNoiseAxes(origin: NoiseOrigin, point: Cesium.Cartesian3, ecefToEnuRotation: Cesium.Matrix3) {
  const enuToEcef = Cesium.Matrix3.transpose(ecefToEnuRotation, new Cesium.Matrix3())
  const turn = Cesium.Matrix3.multiply(origin.rotation, enuToEcef, new Cesium.Matrix3())
  const fromOrigin = Cesium.Cartesian3.subtract(point, origin.point, new Cesium.Cartesian3())
  const place = Cesium.Matrix3.multiplyByVector(origin.rotation, fromOrigin, fromOrigin)
  return {
    noiseEast: Cesium.Matrix3.getRow(turn, 0, new Cesium.Cartesian3()),
    noiseNorth: Cesium.Matrix3.getRow(turn, 1, new Cesium.Cartesian3()),
    noisePlace: new Cesium.Cartesian2(place.x, place.y),
  }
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
  const fromOrigin = Cesium.Cartesian3.subtract(point, noiseOrigin.point, new Cesium.Cartesian3())
  const offset = horizontalNoiseOffset(
    Cesium.Matrix3.multiplyByVector(ecefToEnuRotation, fromOrigin, new Cesium.Cartesian3()),
  )
  const now = performance.now()
  return {
    anchor,
    fixedToEnu,
    ecefToEnuRotation,
    ground,
    noiseOffset: new Cesium.Cartesian3(offset.x, offset.y, offset.z),
    ...frameNoiseAxes(noiseOrigin, point, ecefToEnuRotation),
    shiftStartM: groundShiftStart(previous, ground, now),
    shiftStartMs: now,
  }
}

function currentShift(frame: EnuFrame): number {
  return groundBlendShift(frame.shiftStartM, performance.now() - frame.shiftStartMs)
}

/**
 * Enables the stage only while it has a frame and something to draw, a fog still easing out included,
 * or while a storm can flash or the ground is wet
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
    hasFrame: refs.frame.current !== null,
  })
}

/** Moves the drawn fog values along their ease for this frame */
function stepFog(refs: StageRefs): void {
  const fog = refs.fog.current
  const inputs = refs.inputs.current
  const shown = easedFog(
    fog.ease,
    { density: inputs.fogDensity, heightM: inputs.fogHeightM, tint: inputs.fogTint, glow: inputs.fogGlow },
    performance.now(),
  )
  fog.density = shown.density
  fog.heightM = shown.heightM
  fog.tint = shown.tint
  fog.glow = shown.glow
  syncStageEnabled(refs)
}

/** Advances the cloud drift by the seconds since the last frame, on the flash clock */
function stepDrift(refs: StageRefs): void {
  const nowMs = lightningNow(refs.lightning)
  const lastMs = refs.driftTimeMs.current
  refs.driftTimeMs.current = nowMs
  const dtS = lastMs === null ? 0 : Math.max(0, (nowMs - lastMs) / 1000)
  const { layers: slots, layerStorm } = refs.inputs.current
  const layers = slots.map((layer, slot) => ({ baseM: layer.x, active: layer.w > 0, isStorm: layerStorm[slot] }))
  stepCloudDrift(refs.drift.current, refs.wind.current, layers, dtS)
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

/** Seconds after which the splashes repeat: a whole number of their periods, so that the wrap does not show */
const SPLASH_WRAP_S = WET_GROUND_SPLASHES.periodS * WET_GROUND_SPLASHES.wrapPeriods

/** The splash clock: the flash clock in seconds, wrapped here to keep the shader's float exact */
function splashTimeS(lightning: Lightning): number {
  const seconds = lightningNow(lightning) / 1000
  return ((seconds % SPLASH_WRAP_S) + SPLASH_WRAP_S) % SPLASH_WRAP_S
}

/** One cell wrap on the ground: cells after which the splash pattern repeats, meters */
const SPLASH_WRAP_M = WET_GROUND_SPLASHES.cellM * WET_GROUND_SPLASHES.cellWrap

function wrapSplashM(value: number): number {
  return ((value % SPLASH_WRAP_M) + SPLASH_WRAP_M) % SPLASH_WRAP_M
}

/**
 * Wraps a splash ground offset to whole cell wraps, meters, in [0, one wrap), giving the shader's uniform.
 *
 * @param offset - Horizontal position of the camera's ground point from the noise origin, in the frame's axes, meters
 * @param target - Vector written with the wrapped offset
 * @returns `target`
 */
export function splashCellOffset(offset: EnuVector, target: Cesium.Cartesian2): Cesium.Cartesian2 {
  target.x = wrapSplashM(offset.x)
  target.y = wrapSplashM(offset.y)
  return target
}

/** Distance along the view line at which the splash ground is sampled, meters: the ground in view lies here */
const SPLASH_GROUND_SAMPLE_M = 12

/**
 * The composite's splash ground uniform: the height of the terrain where the view line meets the ground,
 * in the frame's axes and carrying the frame's ground shift, meters, and 1 when it is known, else 0. The
 * terrain is sampled SPLASH_GROUND_SAMPLE_M along the view line, where the ground in view lies, so the
 * sample stays in the tiles the camera looks at. A frame allocates nothing.
 */
function splashGroundUniform(viewer: Cesium.Viewer, wetGround: WetGround, frame: { current: EnuFrame | null }) {
  const point = new Cesium.Cartesian3()
  const cartographic = new Cesium.Cartographic()
  const inFrame = new Cesium.Cartesian3()
  const ground = new Cesium.Cartesian2()
  return (): Cesium.Cartesian2 => {
    ground.x = 0
    ground.y = 0
    if (drawnSplashRate(wetGround) <= 0) return ground
    const current = frame.current
    if (!current) return ground
    const camera = viewer.camera
    Cesium.Cartesian3.multiplyByScalar(camera.directionWC, SPLASH_GROUND_SAMPLE_M, point)
    Cesium.Cartesian3.add(camera.positionWC, point, point)
    if (!Cesium.Cartographic.fromCartesian(point, Cesium.Ellipsoid.WGS84, cartographic)) return ground
    const height = viewer.scene.globe.getHeight(cartographic)
    if (height === undefined || !Number.isFinite(height)) return ground
    Cesium.Matrix4.multiplyByPoint(current.fixedToEnu, point, inFrame)
    ground.x = inFrame.z - (cartographic.height - height) + currentShift(current)
    ground.y = 1
    return ground
  }
}

/** The composite pass's own uniforms: the clouds, the glow of a flash on the sky, and the wet ground */
function compositeUniforms(viewer: Cesium.Viewer, { inputs, wetGround, lightning, frame: frameRef }: StageRefs) {
  const scratchLook = new Cesium.Cartesian4()
  const cabAxes = new DropAxes()
  const camFromTower = new Cesium.Cartesian3()
  const cab = new Cesium.Cartesian4()
  const updateCab = () => placeCab(cabAxes, viewer.camera.positionWC, camFromTower, cab)
  return {
    cloudTexture: CLOUD_PASS_NAME,
    u_skyGlowPeak: () => inputs.current.skyGlowPeak,
    u_wetness: () => drawnWetness(wetGround),
    u_wetLook: () => {
      const { darken, sheen, mirror, puddles } = wetGround.look
      return Cesium.Cartesian4.fromElements(darken, sheen, mirror, puddles, scratchLook)
    },
    u_splashRate: () => drawnSplashRate(wetGround),
    u_splashTime: () => splashTimeS(lightning),
    u_splashGround: splashGroundUniform(viewer, wetGround, frameRef),
    u_cab: () => {
      updateCab()
      return cab
    },
    u_camFromTower: () => {
      updateCab()
      return camFromTower
    },
  }
}

/** The cloud pass's layers, and how far the wind has moved the noise in each */
function cloudLayerUniforms({ inputs, drift }: StageRefs) {
  const layerUniform = (index: number) => () => inputs.current.layers[index]
  const driftUniform = (offsets: readonly number[]) => {
    const scratch = new Cesium.Cartesian4()
    return () => Cesium.Cartesian4.fromElements(offsets[0], offsets[1], offsets[2], offsets[3], scratch)
  }
  return {
    u_layer0: layerUniform(0),
    u_layer1: layerUniform(1),
    u_layer2: layerUniform(2),
    u_layer3: layerUniform(3),
    u_layerShade: () => inputs.current.layerShade,
    u_formShape: () => inputs.current.formShape,
    u_formCells: () => inputs.current.formCells,
    u_formUneven: () => inputs.current.uneven,
    u_formStorm: () => inputs.current.storm,
    u_layerCount: () => inputs.current.layerCount,
    u_layerDriftX: driftUniform(drift.current.offsetEastM),
    u_layerDriftY: driftUniform(drift.current.offsetNorthM),
  }
}

/** The cloud pass's noise: its textures, and how strongly the detail tears the edges; Low leaves them smooth */
function cloudNoiseUniforms(noise: CloudNoiseTextures, quality: { current: WeatherStageQuality }) {
  return {
    u_shapeNoise: () => noise.shape,
    u_detailNoise: () => noise.detail,
    u_cellMap: () => noise.cells,
    u_stormMap: () => noise.storms,
    u_erosion: () => (quality.current === WEATHER_STAGE_PRESETS.low ? 0 : CLOUD_NOISE.erosion),
  }
}

/** The colours the sun and the sky give the clouds, from the sun's height over the frame */
function cloudLightUniforms(viewer: Cesium.Viewer, frame: () => EnuFrame) {
  const { context } = viewer.scene as unknown as {
    context: { uniformState: { sunDirectionWC: Cesium.Cartesian3 } }
  }
  const sunEnu = new Cesium.Cartesian3()
  const light = { sun: new Cesium.Cartesian3(), sky: new Cesium.Cartesian3() }
  const current = () => {
    Cesium.Matrix3.multiplyByVector(frame().ecefToEnuRotation, context.uniformState.sunDirectionWC, sunEnu)
    return cloudLightAt(Cesium.Math.toDegrees(Math.asin(Cesium.Math.clamp(sunEnu.z, -1, 1))), light)
  }
  return {
    u_sunColor: () => current().sun,
    u_skyColor: () => current().sky,
  }
}

/**
 * Builds the cloud and composite passes. Without noise textures the cloud pass is
 * an empty one, since a 3D sampler cannot be left unbound. Cesium reads uniforms only while the
 * stage is enabled, and `syncStageEnabled` enables it only with a frame, so
 * the uniform callbacks can count on one.
 *
 * The cloud pass resolution is fixed here; the other knobs are read live from `refs.quality`.
 *
 * @param startMs - Time the march jitter counts from; kept for the viewer's lifetime so the jitter does not snap back
 * @param resolutionScale - Cloud pass resolution relative to the canvas, the preset's `resolutionScale`
 */
function createStage(
  viewer: Cesium.Viewer,
  refs: StageRefs,
  startMs: number,
  resolutionScale: number,
): Cesium.PostProcessStageComposite {
  const { frame: frameRef, inputs: inputsRef, fog: fogRef, quality: qualityRef, lightning } = refs
  const scratchCam = new Cesium.Cartesian3()
  const scratchSplashCam = new Cesium.Cartesian3()
  const scratchSplashOffset = new Cesium.Cartesian2()
  const scratchFlash = new Cesium.Cartesian3()
  const scratchTint = new Cesium.Cartesian3()
  const frame = (): EnuFrame => {
    if (!frameRef.current) {
      throw new Error('[WeatherStage] Stage drawn without a frame; syncStageEnabled should have disabled it')
    }
    return frameRef.current
  }

  const shared = {
    // The deck shift is added to the camera, which moves the whole field (noise included) relative to it.
    u_camPosEnu: () => {
      const current = frame()
      Cesium.Matrix4.multiplyByPoint(current.fixedToEnu, viewer.camera.positionWC, scratchCam)
      scratchCam.z += currentShift(current)
      return scratchCam
    },
    u_ecefToEnu: () => frame().ecefToEnuRotation,
    // The shader takes the fog as a visibility (density = 1 / visibility); 0 draws no fog.
    u_visibility: () => (fogRef.current.density > 0 ? 1 / fogRef.current.density : 0),
    u_fogExtinction: () => inputsRef.current.fogExtinction,
    u_fogHeightScale: () => fogRef.current.heightM,
    u_fogTint: () => {
      const tint = fogRef.current.tint
      scratchTint.x = tint[0]
      scratchTint.y = tint[1]
      scratchTint.z = tint[2]
      return scratchTint
    },
    u_fogGlow: () => fogRef.current.glow,
    u_flash: () => lightning.strength,
    u_flashPos: () => {
      Cesium.Matrix4.multiplyByPoint(frame().fixedToEnu, lightning.position, scratchFlash)
      scratchFlash.z = inputsRef.current.flashHeightM
      return scratchFlash
    },
  }

  const noise = refs.noise.current
  const clouds = new Cesium.PostProcessStage({
    name: CLOUD_PASS_NAME,
    fragmentShader: noise ? CLOUD_STAGE_FS : NO_CLOUDS_FS,
    textureScale: Cesium.Math.clamp(resolutionScale, 0.25, 1),
    uniforms: {
      ...shared,
      ...(noise ? cloudNoiseUniforms(noise, qualityRef) : {}),
      ...cloudLayerUniforms(refs),
      ...cloudLightUniforms(viewer, frame),
      u_steps: () => Cesium.Math.clamp(Math.round(qualityRef.current.steps), 4, CLOUD_STAGE_MAX_STEPS),
      u_densityScale: () => qualityRef.current.densityScale,
      u_radius: () => qualityRef.current.radius,
      u_time: () => (lightningNow(lightning) - startMs) / 1000,
      u_noiseEast: () => frame().noiseEast,
      u_noiseNorth: () => frame().noiseNorth,
      u_noisePlace: () => frame().noisePlace,
    },
  })

  const composite = new Cesium.PostProcessStage({
    name: COMPOSITE_PASS_NAME,
    fragmentShader: WEATHER_COMPOSITE_FS,
    uniforms: {
      ...shared,
      ...compositeUniforms(viewer, refs),
      u_noiseOffset: () => frame().noiseOffset,
      u_splashOffset: () => {
        const current = frame()
        Cesium.Matrix4.multiplyByPoint(current.fixedToEnu, viewer.camera.positionWC, scratchSplashCam)
        return splashCellOffset(
          {
            x: scratchSplashCam.x + current.noiseOffset.x,
            y: scratchSplashCam.y + current.noiseOffset.y,
            z: 0,
          },
          scratchSplashOffset,
        )
      },
    },
  })

  return new Cesium.PostProcessStageComposite({
    name: WEATHER_STAGE_NAME,
    stages: [clouds, composite],
    inputPreviousStageTexture: false,
  })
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
  const noiseOriginRef = useRef<NoiseOrigin | null>(null)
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
      const kept = noiseOriginRef.current
      const origin = kept && !noiseOriginNeedsReset(kept, anchor) ? kept : noiseOriginAt(anchor, ground.groundM)
      noiseOriginRef.current = origin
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

/**
 * Adds the stage to the scene while it is on, and keeps it last among the
 * scene's post-process stages: stages added later (the silhouette stage is
 * added a few frames after the viewer) would draw over the clouds and fog.
 * Removing destroys a stage, so a fresh one is added at the end. A new cloud
 * pass resolution rebuilds the stage, since Cesium reads it at creation, and so
 * does the arrival of the cloud noise, which brings the cloud shader. The march jitter's start time is held for the viewer's lifetime, so neither
 * re-creation nor the stage going off and on snaps its phase.
 */
function useWeatherStageComposite(
  viewer: Cesium.Viewer | null,
  stageOn: boolean,
  refs: StageRefs,
  resolutionScale: number,
  noise: CloudNoiseTextures | null,
): void {
  const startMsRef = useRef<{ viewer: Cesium.Viewer; startMs: number } | null>(null)

  // noise re-runs the effect whenever refs.noise holds other textures for the cloud pass to be built with.
  // biome-ignore lint/correctness/useExhaustiveDependencies: see comment above
  useEffect(() => {
    if (!viewer || viewer.isDestroyed() || !stageOn) return
    if (startMsRef.current?.viewer !== viewer) {
      startMsRef.current = { viewer, startMs: performance.now() }
    }
    const { startMs } = startMsRef.current
    const stages = viewer.scene.postProcessStages
    const addStage = () => {
      refs.stage.current = stages.add(
        createStage(viewer, refs, startMs, resolutionScale),
      ) as Cesium.PostProcessStageComposite
      syncStageEnabled(refs)
    }
    addStage()
    const easeFog = viewer.scene.preRender.addEventListener(() => {
      stepFog(refs)
      stepDrift(refs)
    })
    const keepLast = viewer.scene.preRender.addEventListener(() => {
      const current = refs.stage.current
      if (!current || stages.get(stages.length - 1) === current) return
      stages.remove(current)
      addStage()
    })
    return () => {
      easeFog()
      keepLast()
      if (refs.stage.current && !viewer.isDestroyed()) {
        stages.remove(refs.stage.current)
      }
      refs.stage.current = null
    }
  }, [viewer, stageOn, refs, resolutionScale, noise])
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
      return { densityPerMeter: fog.density, cameraPosition: viewer.camera.positionWC }
    })
  }, [viewer, fogDrawn, refs])
  return fogDrawn
}

/** What the stage's uniform callbacks and pre-render listeners read, before any weather is written into it */
function initialStageRefs(
  lightning: Lightning,
  wetGround: WetGround,
  wind: StageRefs['wind']['current'],
  quality: WeatherStageQuality,
): StageRefs {
  return {
    frame: { current: null },
    inputs: { current: NO_INPUTS },
    fog: {
      current: {
        ease: NO_FOG_EASE,
        density: 0,
        heightM: DEFAULT_FOG_HEIGHT_M,
        tint: stageFogTint(null),
        glow: 0,
      },
    },
    fogInput: { current: INITIAL_FOG_INPUT },
    stage: { current: null },
    formMemory: { current: NO_FORM_MEMORY },
    drift: { current: createCloudDrift() },
    driftTimeMs: { current: null },
    wind: { current: wind },
    lightning,
    wetGround,
    noise: { current: null },
    stormMap: { current: null },
    quality: { current: quality },
  }
}

/**
 * Draws METAR cloud layers and visibility fog as one Cesium post-process
 * composite that stops every ray at the scene depth, so aircraft, buildings and
 * terrain in front of a cloud or fog hide it. A thunderstorm's flashes
 * (`useLightning`, gated by `showLightning`) are drawn by the same passes: they
 * light the clouds from inside, the ground and aircraft from the flash's side, and
 * the open sky low down where no layer is broken or overcast.
 *
 * Reads `weatherStore` (cloud layers; METAR visibility, sky obscuration and
 * obscuration kind, or the interpolated ones while weather interpolation is on)
 * and the weather settings: `showClouds` gates the clouds, `showBabylonFog` the
 * fog and `visibilityScale` scales the fog visibility while `fogIntensity`
 * scales its optical depth, under `showWeatherEffects`. The fog fades in between
 * 10 and 8 SM (`stageFogFade`); a change of the visibility, sky-obscuration or
 * obscuration input, or of the glow, METAR or interpolated, eases the fog's
 * density, height scale, tint and glow over WEATHER_STAGE_FOG_EASE_MS (the tint
 * and glow apply at once while no density is shown), while a settings or view
 * change applies at once (`nextFogEase`, `easedFog`, stepped in `preRender`).
 * The fog colour comes from the obscuration kind (`stageFogTint`), and its
 * low-sun glow (`stageFogGlow`) shows unless the sky is obscured or a drawn
 * cloud layer is BKN or OVC. The fog's height scale is the preset's
 * `fogHeightScale`, raised to the drawn visibility in meters when the sky is
 * obscured (`stageFogHeightM`), and follows a preset or visibility scale change
 * live. Its knobs come from the `stageQuality` preset (see `useStagePreset` for
 * insets): steps, radius and the look knobs apply live, and a new cloud pass
 * resolution rebuilds the stage. The clouds are shaped from noise loaded once per
 * window (`useCloudNoise`): until it is there, or when it cannot be had, no clouds
 * are drawn and the rest goes on. Rain wets the ground (`useGroundWetness`), drawn
 * under the flashes and the fog. Draws nothing in the top-down view, and is
 * disabled while there is no anchor or nothing to draw. Without a logarithmic
 * depth buffer on the scene the stage stays out (no clouds or METAR fog are
 * drawn) and one warning is logged. The stage is kept last among the scene's
 * post-process stages, so the aircraft silhouette outlines are fogged and
 * clouded too.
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
  const showBabylonFog = useSettingsStore((state) => state.weather.showBabylonFog)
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

  // The scene's flag is fixed when the viewer is created; it is false without fragmentDepth too.
  const logDepth = viewer && !viewer.isDestroyed() ? viewer.scene.logarithmicDepthBuffer : true
  const { viewMode, isInset, insetAreaShare, airportIcao } = options
  const { lightning, stormActive } = useLightning(viewer, options.airportIcao, isInset)
  const { wetGround, groundWet } = useGroundWetness(viewer, options.airportIcao)
  const preset = useStagePreset(isInset, insetAreaShare)
  const gates = weatherStageGates({
    showWeatherEffects,
    showClouds,
    showBabylonFog,
    viewMode,
    logDepth,
    showLightning,
    stormActive,
    isInset,
    showPrecipitation,
    groundWet,
    preset,
  })

  const quality = weatherStageQuality(preset)
  const refs = useRef<StageRefs>(initialStageRefs(lightning, wetGround, wind, quality)).current
  useLayoutEffect(() => {
    refs.quality.current = quality
  }, [quality, refs])
  useLayoutEffect(() => {
    refs.wind.current = wind
  }, [wind, refs])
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
  const warnedLogDepthRef = useRef(false)
  const anchor = useWeatherAnchor(viewer, options)
  const noise = useCloudNoise(viewer, refs)
  const cloudsOn = gates.clouds && noise !== null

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
    const fogGlow = stageFogGlow({ cloudLayers, cloudsOn, skyObscured })
    // A visibility, sky-obscuration, obscuration-kind or glow step eases over WEATHER_STAGE_FOG_EASE_MS;
    // the scale, the gate and the view apply at once.
    const fogInput: FogEaseInput = {
      visibilitySM: visibSM,
      skyObscured,
      gateOpen: gates.fog,
      targetDensity: fogDensity,
      targetHeightM: fogHeightM,
      targetTint: fogTint,
      targetGlow: fogGlow,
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
      layerStorm: NO_LAYERS.map((_, index) => drawn[index] !== undefined && isStormForm(drawn[index].form)),
      layerCount: drawn.length,
      fogDensity,
      fogHeightM,
      fogTint,
      fogGlow,
      fogExtinction: stageFogExtinction(quality.fogExtinction, fogIntensity),
      ...flashSetting(drawn),
    }
    syncStageEnabled(refs)
  }, [
    cloudsOn,
    gates.fog,
    cloudLayers,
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

  useWeatherStageFrame(viewer, anchor, gates.stage, refs)
  useWeatherStageComposite(viewer, gates.stage, refs, quality.resolutionScale, noise)
  return useDrawnFogSource(viewer, stageDrawsFog(gates.fog, anchor !== null), refs)
}

/**
 * Dev-only drive aids for the stage: a fixed camera pose and a fixed test
 * aircraft from `weatherStageStore`, so occlusion cases can be framed without
 * live traffic or the app's camera modes. Set from `window.__tc3d.weatherStage`.
 *
 * Mount after `useCesiumCamera`, so the override's `preRender` listener runs
 * after the app's and its pose wins each frame.
 *
 * @param viewer - Main viewport's Cesium viewer, or null to do nothing
 */
export function useWeatherStageDriveAids(viewer: Cesium.Viewer | null): void {
  const cameraOverride = useWeatherStageStore((state) => state.cameraOverride)
  const testAircraft = useWeatherStageStore((state) => state.testAircraft)

  useEffect(() => {
    if (!import.meta.env.DEV || !viewer || viewer.isDestroyed() || !cameraOverride) return
    const { lat, lon, heightM, heading, pitch } = cameraOverride
    const destination = Cesium.Cartesian3.fromDegrees(lon, lat, heightM)
    const orientation = { heading: Cesium.Math.toRadians(heading), pitch: Cesium.Math.toRadians(pitch), roll: 0 }
    return viewer.scene.preRender.addEventListener(() => {
      viewer.camera.setView({ destination, orientation })
    })
  }, [viewer, cameraOverride])

  useEffect(() => {
    if (!import.meta.env.DEV || !viewer || viewer.isDestroyed() || !testAircraft) return
    let model: Cesium.Model | null = null
    let cancelled = false
    const position = Cesium.Cartesian3.fromDegrees(testAircraft.lon, testAircraft.lat, testAircraft.heightM)
    const hpr = new Cesium.HeadingPitchRoll(aircraftModelHeading(testAircraft.heading, 0), 0, 0)
    Cesium.Model.fromGltfAsync({
      url: './b738.glb',
      modelMatrix: Cesium.Transforms.headingPitchRollToFixedFrame(position, hpr),
    })
      .then((loaded) => {
        if (cancelled || viewer.isDestroyed()) {
          loaded.destroy()
          return
        }
        model = viewer.scene.primitives.add(loaded) as Cesium.Model
      })
      .catch((error) => console.error('[WeatherStage] Test aircraft failed to load:', error))
    return () => {
      cancelled = true
      if (model && !viewer.isDestroyed()) {
        viewer.scene.primitives.remove(model)
      }
    }
  }, [viewer, testAircraft])
}
