import * as Cesium from 'cesium'
import { useEffect, useState } from 'react'
import { SNOW_MAX_RUNWAYS } from '@/hooks/weather/snowCover.glsl'
import { airportSurfacesService } from '@/services/AirportSurfacesService'
import { geoidService } from '@/services/GeoidService'
import { runwayService } from '@/services/RunwayService'
import { useAirportStore } from '@/stores/airportStore'
import { useWeatherStore } from '@/stores/weatherStore'
import type { Runway } from '@/types'
import type { SnowCoverHandle, SnowCoverLook } from '@/types/harness'
import { cloudLightAt } from '@/utils/cloudLight'
import { buildPavementMask, type MaskPavement, type MaskRunway, type PavementMask } from '@/utils/pavementMask'
import { setRoofSnow } from '@/utils/roofSnow'

const FEET_M = 0.3048

const SNOW_LOOK: SnowCoverLook = {
  dust: 0,
  traces: 0.4,
  banks: 0.3,
  keep: 0.22,
  water: 0,
  white: 1,
  debug: 0,
}

interface MaskTexture {
  destroy(): void
}

interface PavementOnCard {
  mask: PavementMask
  texture: MaskTexture
  runways: readonly MaskRunway[]
  /** ECEF to the mask's east-north-up frame */
  fixedToMask: Cesium.Matrix4
  buildMs: number
}

/** The snow of one viewer, read by the weather stage's uniform callbacks */
export interface SnowCover {
  depthMm: number
  look: SnowCoverLook
  pavement: PavementOnCard | null
}

const snowByViewer = new WeakMap<Cesium.Viewer, SnowCover>()

/** The dev harness's handle on a viewer's snow cover */
export function snowCoverHandle(viewer: Cesium.Viewer): SnowCoverHandle {
  const snow = snowByViewer.get(viewer)
  if (!snow) throw new Error('TowerCab agent harness: no snow cover runs for this viewer')
  return {
    hold: (depthMm) => {
      snow.depthMm = depthMm ?? 0
    },
    setLook: (look) => {
      snow.look = { ...SNOW_LOOK, ...look }
    },
    state: () => ({
      depthMm: snow.depthMm,
      look: snow.look,
      mask: snow.pavement
        ? { cells: snow.pavement.mask.cells, sizeM: snow.pavement.mask.sizeM, buildMs: snow.pavement.buildMs }
        : null,
    }),
  }
}

type ToMeters = (lon: number, lat: number) => [number, number]

/** Spread of the runway ends' heights, feet, up to which the app levels the whole field to their mean */
const FLAT_FIELD_FT = 33

/** Heights of each runway's ends over a height, metres, as the app's levelled ground has them */
function endHeights(runways: readonly Runway[], originFt: number): [number, number][] {
  const ends = runways.map(({ lowEnd, highEnd }): [number, number] => {
    const low = lowEnd.elevationFt ?? highEnd.elevationFt ?? originFt
    return [(low - originFt) * FEET_M, ((highEnd.elevationFt ?? low) - originFt) * FEET_M]
  })
  const all = ends.flat()
  if (Math.max(...all) - Math.min(...all) > FLAT_FIELD_FT * FEET_M) return ends
  const mean = all.reduce((sum, height) => sum + height, 0) / all.length
  return ends.map(() => [mean, mean])
}

function maskRunway({ lowEnd, highEnd, widthFt }: Runway, heightsM: [number, number], toMeters: ToMeters): MaskRunway {
  const [x0, y0] = toMeters(lowEnd.lon, lowEnd.lat)
  const [x1, y1] = toMeters(highEnd.lon, highEnd.lat)
  const length = Math.hypot(x1 - x0, y1 - y0)
  return {
    x: (x0 + x1) / 2,
    y: (y0 + y1) / 2,
    alongX: (x1 - x0) / length,
    alongY: (y1 - y0) / length,
    halfLengthM: length / 2,
    halfWidthM: (widthFt * FEET_M) / 2,
    heightsM,
  }
}

function maskPavements(icao: string, toMeters: ToMeters): MaskPavement[] {
  const pavements = airportSurfacesService.getAirportData(icao)?.p ?? []
  return pavements
    .filter(({ s, v }) => (s === 'a' || s === 'c') && v.length >= 3)
    .map(({ v, h }) => ({ rings: [v, ...(h ?? [])].map((ring) => ring.map(([lon, lat]) => toMeters(lon, lat))) }))
}

function createTexture(viewer: Cesium.Viewer, { cells, texels }: PavementMask): MaskTexture {
  const { Texture, Sampler } = Cesium as unknown as {
    Texture: new (options: object) => MaskTexture
    Sampler: new (options: object) => object
  }
  const { context } = viewer.scene as unknown as { context: unknown }
  return new Texture({
    context,
    width: cells,
    height: cells,
    pixelFormat: Cesium.PixelFormat.RG,
    pixelDatatype: (Cesium.PixelDatatype as unknown as { HALF_FLOAT: number }).HALF_FLOAT,
    flipY: false,
    source: { width: cells, height: cells, arrayBufferView: texels },
    sampler: new Sampler({
      minificationFilter: Cesium.TextureMinificationFilter.LINEAR,
      magnificationFilter: Cesium.TextureMagnificationFilter.LINEAR,
    }),
  })
}

async function loadPavement(viewer: Cesium.Viewer, icao: string, elevationFt: number): Promise<PavementOnCard | null> {
  await Promise.all([runwayService.loadRunways(), airportSurfacesService.load()])
  const runways = runwayService.getRunwaysWithCoordinates(icao).filter(({ closed }) => !closed)
  if (viewer.isDestroyed() || runways.length === 0) return null
  const start = performance.now()
  const { lat, lon } = runways[0].lowEnd
  const heightM = geoidService.mslToEllipsoidal(lat, lon, elevationFt * FEET_M)
  const origin = Cesium.Cartesian3.fromDegrees(lon, lat, heightM)
  const fixedToMask = Cesium.Matrix4.inverseTransformation(
    Cesium.Transforms.eastNorthUpToFixedFrame(origin),
    new Cesium.Matrix4(),
  )
  const point = new Cesium.Cartesian3()
  const toMeters: ToMeters = (atLon, atLat) => {
    Cesium.Cartesian3.fromDegrees(atLon, atLat, heightM, undefined, point)
    Cesium.Matrix4.multiplyByPoint(fixedToMask, point, point)
    return [point.x, point.y]
  }
  const heights = endHeights(runways, elevationFt)
  const ways = runways.map((runway, i) => maskRunway(runway, heights[i], toMeters)).slice(0, SNOW_MAX_RUNWAYS)
  const mask = buildPavementMask(ways, maskPavements(icao, toMeters))
  if (!mask) return null
  const texture = createTexture(viewer, mask)
  return { mask, texture, runways: ways, fixedToMask, buildMs: performance.now() - start }
}

/** How bright level snow is at noon under a clear sky, against the app's full white */
const SNOW_WHITE = 0.87

/**
 * Light on level white ground: the hour's colour from the sky and the sun as the clouds take it, and a brightness that
 * follows the imagery's own night darkening, so that snow stays brighter than the pavement beside it at any hour.
 */
function snowLight(sunSine: number, imageryBrightness: number, target: Cesium.Cartesian3): Cesium.Cartesian3 {
  const { sun, sky } = cloudLightAt(Cesium.Math.toDegrees(Math.asin(Cesium.Math.clamp(sunSine, -1, 1))), {
    sun: new Cesium.Cartesian3(),
    sky: new Cesium.Cartesian3(),
  })
  const covered = Math.max(0, ...useWeatherStore.getState().cloudLayers.map(({ coverage }) => coverage))
  const height = Cesium.Math.clamp(sunSine / 0.25, 0, 1)
  const sunPart = (0.25 + 0.4 * height) * (1 - covered) * Cesium.Math.clamp(sunSine / 0.02, 0, 1)
  const mixed = [sky.x + sunPart * sun.x, sky.y + sunPart * sun.y, sky.z + sunPart * sun.z]
  const luminance = 0.299 * mixed[0] + 0.587 * mixed[1] + 0.114 * mixed[2]
  // Snow gathers what little light a night has, so it stands out from dark ground by more than it does by day.
  const night = Cesium.Math.clamp((1 - imageryBrightness) / 0.6, 0, 1)
  const level = SNOW_WHITE * imageryBrightness * (0.84 + 0.16 * height + 0.35 * night) * (1 - 0.12 * covered)
  const tint = 0.6 - 0.35 * covered
  const tinted = mixed.map((channel) => Math.min(0.92, level * (1 + tint * (channel / luminance - 1))))
  return Cesium.Cartesian3.fromElements(tinted[0], tinted[1], tinted[2], target)
}

/** What the uniforms need of the weather stage's frame */
interface StageFrame {
  fixedToEnu: Cesium.Matrix4
  ecefToEnuRotation: Cesium.Matrix3
}

/** The composite pass's uniforms for the snow */
export function snowUniforms(viewer: Cesium.Viewer, snow: SnowCover, frame: () => StageFrame) {
  const { context } = viewer.scene as unknown as {
    context: {
      defaultTexture: object
      uniformState: { sunDirectionWC: Cesium.Cartesian3; globeDepthTexture?: object }
    }
  }
  const [amounts, look, box] = [new Cesium.Cartesian4(), new Cesium.Cartesian4(), new Cesium.Cartesian4()]
  const [light, sun] = [new Cesium.Cartesian3(), new Cesium.Cartesian3()]
  const toMask = new Cesium.Matrix4()
  const places = Array.from({ length: SNOW_MAX_RUNWAYS }, () => new Cesium.Cartesian4())
  const sizes = Array.from({ length: SNOW_MAX_RUNWAYS }, () => new Cesium.Cartesian4())
  return {
    u_snow: () => {
      const { dust, traces, banks } = snow.look
      return Cesium.Cartesian4.fromElements(snow.look.debug === 9 ? 0 : snow.depthMm, dust, traces, banks, amounts)
    },
    u_snowLook: () => {
      const { keep, water, white, debug } = snow.look
      return Cesium.Cartesian4.fromElements(keep, water, white, debug, look)
    },
    u_snowLight: () => {
      Cesium.Matrix3.multiplyByVector(frame().ecefToEnuRotation, context.uniformState.sunDirectionWC, sun)
      const imagery = viewer.imageryLayers.length > 0 ? viewer.imageryLayers.get(0) : null
      return snowLight(sun.z, imagery?.brightness ?? 1, light)
    },
    // White stands for no ground at all.
    u_groundDepth: () => context.uniformState.globeDepthTexture ?? context.defaultTexture,
    u_snowMask: () => snow.pavement?.texture ?? context.defaultTexture,
    u_snowToMask: () => {
      if (!snow.pavement) return Cesium.Matrix4.IDENTITY
      Cesium.Matrix4.inverseTransformation(frame().fixedToEnu, toMask)
      return Cesium.Matrix4.multiplyTransformation(snow.pavement.fixedToMask, toMask, toMask)
    },
    u_snowMaskBox: () => {
      if (!snow.pavement) return Cesium.Cartesian4.ZERO
      const { minX, minY, sizeM } = snow.pavement.mask
      return Cesium.Cartesian4.fromElements(minX, minY, sizeM, 1, box)
    },
    u_snowRunway: () => {
      snow.pavement?.runways.forEach((r, i) => {
        Cesium.Cartesian4.fromElements(r.x, r.y, r.alongX, r.alongY, places[i])
      })
      return places
    },
    u_snowRunwaySize: () => {
      sizes.forEach((size, i) => {
        const runway = snow.pavement?.runways[i]
        const [low, high] = runway?.heightsM ?? [0, 0]
        Cesium.Cartesian4.fromElements(runway?.halfLengthM ?? 0, runway?.halfWidthM ?? 0, low, high, size)
      })
      return sizes
    },
  }
}

/**
 * Holds the snow of one viewer and the pavement mask of its airport.
 *
 * @returns The snow, the same object for the hook's lifetime, and whether any lies, which changes only when it does
 */
export function useSnowCover(
  viewer: Cesium.Viewer | null,
  airportIcao: string | null,
): { snow: SnowCover; snowLies: boolean } {
  const [snow] = useState<SnowCover>(() => ({ depthMm: 0, look: SNOW_LOOK, pavement: null }))
  const [snowLies, setSnowLies] = useState(false)

  useEffect(() => {
    if (!viewer || viewer.isDestroyed()) return
    snowByViewer.set(viewer, snow)
    const removeStep = viewer.scene.preRender.addEventListener(() => {
      setRoofSnow(Math.tanh(snow.depthMm / 14))
      setSnowLies(snow.depthMm > 0)
    })
    return () => {
      removeStep()
      snowByViewer.delete(viewer)
    }
  }, [viewer, snow])

  useEffect(() => {
    if (!viewer || !airportIcao || !snowLies) return
    let cancelled = false
    const elevationFt = useAirportStore.getState().currentAirport?.elevation ?? 0
    loadPavement(viewer, airportIcao, elevationFt)
      .then((pavement) => {
        if (cancelled) pavement?.texture.destroy()
        else snow.pavement = pavement
      })
      .catch((error) => console.error(`[SnowCover] No pavement mask for ${airportIcao}:`, error))
    return () => {
      cancelled = true
      if (!viewer.isDestroyed()) snow.pavement?.texture.destroy()
      snow.pavement = null
    }
  }, [viewer, airportIcao, snowLies, snow])

  return { snow, snowLies }
}
