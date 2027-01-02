import * as Cesium from 'cesium'
import { WEATHER_STAGE_PRESETS, type WeatherStageQuality } from '@/constants'
import { type BlowingSnowKind, CLOUD_NOISE, WET_GROUND_SPLASHES } from '@/constants/weather'
import { DropAxes, placeCab } from '@/hooks/useCesiumPrecipitation'
import { drawnPools, drawnShine, drawnSplashRate, drawnWetness, type WetGround } from '@/hooks/useGroundWetness'
import { type Lightning, lightningNow } from '@/hooks/useLightning'
import type { PavementMaskHolder } from '@/hooks/usePavementMask'
import {
  type BlowingSnow,
  blowingSnowUniforms,
  type SnowCover,
  snowLightUniforms,
  snowUniforms,
} from '@/hooks/useSnowCover'
import { CLOUD_STAGE_MAX_STEPS, cloudStageFs } from '@/hooks/weather/cloudStage.glsl'
import { type WeatherStageForm, weatherCompositeFs } from '@/hooks/weather/compositeStage.glsl'
import { hasPaleLowSky } from '@/hooks/weather/lowSky.glsl'
import type { DriftRefs, NoiseFrame } from '@/hooks/weather/mainDrift'
import { type CloudFrame, cameraInFrame, currentShift } from '@/hooks/weather/rainShare'
import type { CloudLayerUniform } from '@/utils/cloudForm'
import type { CloudNoiseTextures } from '@/utils/cloudNoiseTexture'
import type { FlashSetting } from '@/utils/lightning'
import type { SheenCover } from '@/utils/sheenCover'
import { ViewWeatherLight } from '@/utils/weatherLight'
import type {
  EnuVector,
  FogEase,
  FogEaseInput,
  FogTint,
  FormMemory,
  FrameGround,
  WeatherAnchor,
} from '@/utils/weatherStage'

/** Name of the stage the hook adds to `scene.postProcessStages`, whether it has one pass or two */
export const WEATHER_STAGE_NAME = 'tc3dWeatherStage'
const CLOUD_PASS_NAME = 'tc3dWeatherClouds'
const COMPOSITE_PASS_NAME = 'tc3dWeatherComposite'

/** The composite pass alone, or the cloud pass and the composite */
export type WeatherStage = Cesium.PostProcessStage | Cesium.PostProcessStageComposite

/** The stage's east-north-up frame on the ground under its anchor */
export interface EnuFrame extends CloudFrame, NoiseFrame {
  anchor: WeatherAnchor
  /** The ground the frame sits on (ellipsoid height) and whether it was sampled */
  ground: FrameGround
}

/** How the shader shapes each layer (`cloudFormUniforms`), a column or component a layer */
export interface FormInputs {
  /** Distance between clouds, billow size, gain and gloom */
  formShape: Cesium.Matrix4
  /** Fill, lumps, column and anvil */
  formCells: Cesium.Matrix4
  uneven: Cesium.Cartesian4
  /** 1 where the layer is cumulonimbus */
  storm: Cesium.Cartesian4
}

/** The clouds of the highest cumulonimbus layer, for a flash to start in */
export interface FlashClouds {
  slot: number
  cellM: number
  /** How strong the weakest storm with room for a flash is, by the storm map */
  weakest: number
}

/** Uniform values derived from the weather store and settings, refreshed when they change */
export interface StageInputs extends FlashSetting, FormInputs {
  flashClouds: FlashClouds | null
  /** Always WEATHER_STAGE_MAX_LAYERS entries; unused slots are inactive (w = 0) */
  layers: Cesium.Cartesian4[]
  /** Per layer (x..w = layer 0..3), 1 when a higher layer shades it from direct sun (`layerSunShade`) */
  layerShade: Cesium.Cartesian4
  /** Every reported layer as it is staged, those above the drawn ones too */
  staged: readonly CloudLayerUniform[]
  layerCount: number
  /** Fog density per meter the fog eases to (`stageFogDensity`), 0 for no fog */
  fogDensity: number
  /** Height scale the fog falls off over, meters (`stageFogHeightM`) */
  fogHeightM: number
  /** Daylight fog colour the fog eases to (`stageFogTint`) */
  fogTint: FogTint
  /** The part of the sky the clouds cover, 0 to 1 */
  cloudCover: number
  /** The cover the fog eases to: 1 with the sky obscured, else `cloudCover` */
  fogCover: number
  /** Optical depth multiplier of the fog, from the quality knob and `fogIntensity` */
  fogExtinction: number
}

/** The fog values drawn: the ease in flight (`nextFogEase`) and their values at the last frame */
export interface FogState {
  ease: FogEase
  /** Density per meter drawn this frame, stepped in `preRender` */
  density: number
  /** Height scale in meters drawn this frame, stepped in `preRender` */
  heightM: number
  /** Daylight colour drawn this frame, stepped in `preRender` */
  tint: FogTint
  /** Cover drawn this frame, stepped in `preRender` */
  cover: number
}

/** Mutable state shared by the stage's hooks and its uniform callbacks */
export interface StageRefs extends DriftRefs {
  frame: { current: EnuFrame | null }
  inputs: { current: StageInputs }
  fog: { current: FogState }
  /** Inputs of the last effect run, which decide the next ease (`nextFogEase`) */
  fogInput: { current: FogEaseInput }
  stage: { current: WeatherStage | null }
  /** The forms the layers were last drawn as (`stageHeldClouds`) */
  formMemory: { current: FormMemory }
  /** Stepped by `useGroundWetness`; only read here */
  wetGround: WetGround
  /** The snow lying on the ground */
  snow: SnowCover
  /** The mask of the pavement the snow is cleared off (`usePavementMask`) */
  pavement: PavementMaskHolder
  /** The snow the wind carries over it; stepped by `useBlowingSnow`, only read here */
  blowing: BlowingSnow
  /** The cover the wet ground's sheen goes by */
  sheen: SheenCover
  /** The noise the clouds are shaped from, on this viewer's context; null while there is none to draw clouds with */
  noise: { current: CloudNoiseTextures | null }
  /** The storm map's bytes, for finding a storm on the CPU; null while there is none */
  stormMap: { current: Uint8Array | null }
  /** Knobs of this viewport's preset; the uniform callbacks read them live */
  quality: { current: WeatherStageQuality }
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

/** The composite pass's uniforms in every form: the glow of a flash on the sky, and the wet ground */
function compositeUniforms(
  viewer: Cesium.Viewer,
  { inputs, wetGround, lightning, frame: frameRef }: StageRefs,
  light: ViewWeatherLight,
) {
  const frame = frameReader(frameRef)
  const scratchSplashCam = new Cesium.Cartesian3()
  const scratchSplashOffset = new Cesium.Cartesian2()
  const scratchLook = new Cesium.Cartesian4()
  const scratchPools = new Cesium.Cartesian3()
  const cabAxes = new DropAxes()
  const camFromTower = new Cesium.Cartesian3()
  const cab = new Cesium.Cartesian4()
  const updateCab = () => placeCab(cabAxes, viewer, camFromTower, cab)
  return {
    u_skyGlowPeak: () => inputs.current.skyGlowPeak,
    u_wetness: () => drawnWetness(wetGround),
    u_pools: () => {
      const { share, noiseFrom, noiseTo } = drawnPools(wetGround)
      return Cesium.Cartesian3.fromElements(share, noiseFrom, noiseTo, scratchPools)
    },
    u_wetLook: () => {
      const { darken, sheen, mirror } = wetGround.look
      return Cesium.Cartesian4.fromElements(darken, sheen, mirror, drawnShine(wetGround), scratchLook)
    },
    u_sheenToward: () => light.current().sheenToward,
    u_sheenAway: () => light.current().sheenAway,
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
    u_noiseOffset: () => frame().noiseOffset,
    u_splashOffset: () => {
      const { fixedToEnu, noiseOffset } = frame()
      Cesium.Matrix4.multiplyByPoint(fixedToEnu, viewer.camera.positionWC, scratchSplashCam)
      return splashCellOffset(
        { x: scratchSplashCam.x + noiseOffset.x, y: scratchSplashCam.y + noiseOffset.y, z: 0 },
        scratchSplashOffset,
      )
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

/** Reads the stage's frame, which every enabled stage has */
function frameReader(frame: StageRefs['frame']): () => EnuFrame {
  return () => {
    if (!frame.current) {
      throw new Error('[WeatherStage] Stage drawn without a frame; syncStageEnabled should have disabled it')
    }
    return frame.current
  }
}

/** The uniforms both passes start with (`COMMON`) */
function sharedUniforms(viewer: Cesium.Viewer, refs: StageRefs, light: ViewWeatherLight) {
  const { inputs, fog, lightning } = refs
  const frame = frameReader(refs.frame)
  const scratchCam = new Cesium.Cartesian3()
  const scratchFlash = new Cesium.Cartesian3()
  return {
    u_camPosEnu: () => cameraInFrame(frame(), viewer.camera, scratchCam),
    u_ecefToEnu: () => frame().ecefToEnuRotation,
    // The shader takes the fog as a visibility (density = 1 / visibility); 0 draws no fog.
    u_visibility: () => (fog.current.density > 0 ? 1 / fog.current.density : 0),
    u_fogExtinction: () => inputs.current.fogExtinction,
    u_fogHeightScale: () => fog.current.heightM,
    u_fogToward: () => light.current().fogToward,
    u_fogAway: () => light.current().fogAway,
    u_sunAround: () => light.current().sunAround,
    u_glowPower: () => light.current().glowPower,
    u_lightLevel: () => light.current().level,
    u_flash: () => lightning.strength,
    u_flashPos: () => {
      Cesium.Matrix4.multiplyByPoint(frame().fixedToEnu, lightning.position, scratchFlash)
      scratchFlash.z = inputs.current.flashHeightM
      return scratchFlash
    },
  }
}

/** The cloud pass's own uniforms */
function cloudUniforms(refs: StageRefs, noise: CloudNoiseTextures, light: ViewWeatherLight) {
  const { quality: qualityRef } = refs
  const frame = frameReader(refs.frame)
  const scratchStepCap = new Cesium.Cartesian2()
  return {
    ...cloudNoiseUniforms(noise, qualityRef),
    ...cloudLayerUniforms(refs),
    u_cloudLitToward: () => light.current().clouds.litToward,
    u_cloudLitAway: () => light.current().clouds.litAway,
    u_cloudShade: () => light.current().clouds.shade,
    u_fogGreyToward: () => light.current().fogGreyToward,
    u_fogGreyAway: () => light.current().fogGreyAway,
    u_sunDirection: () => light.current().sunDirection,
    u_steps: () => Cesium.Math.clamp(Math.round(qualityRef.current.steps), 4, CLOUD_STAGE_MAX_STEPS),
    u_densityScale: () => qualityRef.current.densityScale,
    // 0 and 0 turn the cap off in the shader.
    u_stepCap: () => {
      const { stepCap } = qualityRef.current
      return Cesium.Cartesian2.fromElements(stepCap ? stepCap.leastM : 0, stepCap ? stepCap.perM : 0, scratchStepCap)
    },
    u_radius: () => qualityRef.current.radius,
    u_noiseEast: () => frame().noiseEast,
    u_noiseNorth: () => frame().noiseNorth,
    u_noisePlace: () => frame().noisePlace,
  }
}

/** The uniforms of the snow a form has, lying and carried by the wind, and the light they share */
function snowFormUniforms(viewer: Cesium.Viewer, refs: StageRefs, { snow, blowingSnow }: WeatherStageForm) {
  const frame = frameReader(refs.frame)
  return {
    ...(snow || blowingSnow ? snowLightUniforms(viewer.scene) : {}),
    ...(snow ? snowUniforms(viewer.scene, refs.snow, refs.pavement, frame) : {}),
    ...(blowingSnow ? blowingSnowUniforms(viewer, refs.blowing, frame) : {}),
  }
}

/** What the cloud pass reads of the snow's light: nothing but under the pale low sky of blowing snow */
function lowSkyUniforms(viewer: Cesium.Viewer, blowingSnow: BlowingSnowKind | null) {
  if (!hasPaleLowSky(blowingSnow)) return {}
  const { u_snowLight } = snowLightUniforms(viewer.scene)
  return { u_snowLight }
}

/**
 * Builds the stage: the composite pass, after a cloud pass where the form has clouds. Without
 * clouds it is a single stage, since a composite's `enabled` is its first pass's. While there are
 * no noise textures it has no clouds, since a 3D sampler cannot be left unbound, and without its pictures no
 * blowing snow. Cesium reads
 * uniforms only while the stage is enabled, and `syncStageEnabled` enables it only with a frame,
 * so the uniform callbacks can count on one.
 *
 * The form and the cloud pass resolution are fixed here; the other knobs are read live from `refs.quality`.
 *
 * @param form - What the stage draws
 * @param resolutionScale - Cloud pass resolution relative to the canvas, the preset's `resolutionScale`
 */
export function createStage(
  viewer: Cesium.Viewer,
  refs: StageRefs,
  form: WeatherStageForm,
  resolutionScale: number,
): WeatherStage {
  const blowingSnow = refs.blowing.pictures ? form.blowingSnow : null
  const frame = frameReader(refs.frame)
  const light = new ViewWeatherLight(viewer.scene, () => ({
    rotation: frame().ecefToEnuRotation,
    fog: refs.fog.current,
    cloudCover: refs.inputs.current.cloudCover,
    sheenCover: refs.sheen.at(performance.now()),
    rainMmH: refs.wetGround.rainRamp.rateMmH,
  }))
  const shared = sharedUniforms(viewer, refs, light)
  const overScene = {
    ...shared,
    ...compositeUniforms(viewer, refs, light),
    ...snowFormUniforms(viewer, refs, { ...form, blowingSnow }),
  }
  const noise = form.clouds ? refs.noise.current : null
  if (!noise) {
    const fragmentShader = weatherCompositeFs({ clouds: false, snow: form.snow, blowingSnow })
    return new Cesium.PostProcessStage({ name: WEATHER_STAGE_NAME, fragmentShader, uniforms: overScene })
  }
  const clouds = new Cesium.PostProcessStage({
    name: CLOUD_PASS_NAME,
    fragmentShader: cloudStageFs(blowingSnow),
    textureScale: Cesium.Math.clamp(resolutionScale, 0.25, 1),
    uniforms: { ...shared, ...cloudUniforms(refs, noise, light), ...lowSkyUniforms(viewer, blowingSnow) },
  })
  const composite = new Cesium.PostProcessStage({
    name: COMPOSITE_PASS_NAME,
    fragmentShader: weatherCompositeFs({ clouds: true, snow: form.snow, blowingSnow }),
    uniforms: {
      ...overScene,
      cloudTexture: CLOUD_PASS_NAME,
      u_depthAwareUpsample: () => (refs.quality.current.depthAwareUpsample ? 1 : 0),
    },
  })
  return new Cesium.PostProcessStageComposite({
    name: WEATHER_STAGE_NAME,
    stages: [clouds, composite],
    inputPreviousStageTexture: false,
  })
}
