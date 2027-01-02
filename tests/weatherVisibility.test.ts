import { Cartesian3 } from 'cesium'
import { describe, expect, it } from 'vitest'
import type { DrawnFog, WeatherVisibilityConditions, WeatherVisibilityParams } from '@/types'
import { isVisibleThroughWeather } from '@/utils/weatherVisibility'
import { stageFogDensity } from '@/utils/weatherStage'

const CEILING_METERS = 300

const ovcCeiling = { altitude: CEILING_METERS, coverage: 1.0, type: 'OVC', convective: null }

const CAMERA_POSITION = new Cartesian3(0, 0, 0)

function aircraftAt(distanceMeters: number): Cartesian3 {
  return new Cartesian3(distanceMeters, 0, 0)
}

function fogAt(densityPerMeter: number): DrawnFog {
  return { densityPerMeter, cameraPosition: CAMERA_POSITION, heightScaleM: 300, extinction: 3, cameraHeightM: 0 }
}

/** The fog the stage draws for a visibility report, or null when it draws none. */
function fogForReport(visibSM: number): DrawnFog | null {
  const density = stageFogDensity(visibSM, 1)
  return density > 0 ? fogAt(density) : null
}

function conditions(overrides: Partial<WeatherVisibilityConditions> = {}): WeatherVisibilityConditions {
  return {
    showWeatherEffects: true,
    showClouds: true,
    isTopDownView: false,
    fog: null,
    cloudLayers: [ovcCeiling],
    ...overrides,
  }
}

function geometry(overrides: Partial<WeatherVisibilityParams> = {}): WeatherVisibilityParams {
  return {
    cameraAltitudeMeters: 50,
    aircraftAltitudeMeters: 100,
    aircraftPosition: aircraftAt(1000),
    ...overrides,
  }
}

describe('isVisibleThroughWeather', () => {
  it('shows an aircraft in clear weather far away and above any altitude', () => {
    const clear = conditions({ fog: null, cloudLayers: [] })
    expect(
      isVisibleThroughWeather(clear, geometry({ aircraftPosition: aircraftAt(15000), aircraftAltitudeMeters: 9000 })),
    ).toBe(true)
  })

  it('shows everything when weather effects are off', () => {
    const off = conditions({ showWeatherEffects: false, fog: fogForReport(2), cloudLayers: [ovcCeiling] })
    expect(
      isVisibleThroughWeather(off, geometry({ aircraftPosition: aircraftAt(50000), aircraftAltitudeMeters: 3000 })),
    ).toBe(true)
  })

  describe('drawn fog', () => {
    it('shows an aircraft when no fog is drawn', () => {
      const clear = conditions({ fog: null, cloudLayers: [] })
      expect(isVisibleThroughWeather(clear, geometry({ aircraftPosition: aircraftAt(1e7) }))).toBe(true)
    })

    it('shows an aircraft at 10 SM, where the stage draws no fog', () => {
      expect(stageFogDensity(10, 1)).toBe(0)
      const clear = conditions({ fog: fogForReport(10), cloudLayers: [] })
      expect(isVisibleThroughWeather(clear, geometry({ aircraftPosition: aircraftAt(30000) }))).toBe(true)
    })

    it('shows an aircraft at 9 SM within the distance the drawn fog hides', () => {
      const fog = fogForReport(9)
      expect(fog).not.toBeNull()
      const hazy = conditions({ fog, cloudLayers: [] })
      expect(isVisibleThroughWeather(hazy, geometry({ aircraftPosition: aircraftAt(20000) }))).toBe(true)
    })

    it('hides an aircraft at 9 SM beyond the distance the drawn fog hides', () => {
      const fog = fogForReport(9)!
      const hazy = conditions({ fog, cloudLayers: [] })
      const beyond = 1 / fog.densityPerMeter + 1
      expect(isVisibleThroughWeather(hazy, geometry({ aircraftPosition: aircraftAt(beyond) }))).toBe(false)
    })

    it('shows an aircraft at 2 SM exactly at the distance the drawn fog hides', () => {
      const fog = fogForReport(2)!
      const hazy = conditions({ fog, cloudLayers: [] })
      const limit = 1 / fog.densityPerMeter
      expect(isVisibleThroughWeather(hazy, geometry({ aircraftPosition: aircraftAt(limit) }))).toBe(true)
    })

    it('hides an aircraft at 2 SM beyond the distance the drawn fog hides', () => {
      const fog = fogForReport(2)!
      const hazy = conditions({ fog, cloudLayers: [] })
      const beyond = 1 / fog.densityPerMeter + 1
      expect(isVisibleThroughWeather(hazy, geometry({ aircraftPosition: aircraftAt(beyond) }))).toBe(false)
    })

    it('hides an aircraft behind a cloud ceiling when no fog is drawn', () => {
      const clear = conditions({ fog: null, cloudLayers: [ovcCeiling] })
      expect(
        isVisibleThroughWeather(clear, geometry({ aircraftPosition: aircraftAt(30000), aircraftAltitudeMeters: 600 })),
      ).toBe(false)
    })

    it('shows an aircraft far away in top-down view when no fog is drawn', () => {
      const topDown = conditions({ isTopDownView: true, fog: null, cloudLayers: [] })
      expect(isVisibleThroughWeather(topDown, geometry({ aircraftPosition: aircraftAt(1e6) }))).toBe(true)
    })
  })

  describe('cloud ceiling', () => {
    it('hides an aircraft above the ceiling from a camera below it', () => {
      expect(isVisibleThroughWeather(conditions(), geometry({ cameraAltitudeMeters: 50, aircraftAltitudeMeters: 600 }))).toBe(
        false,
      )
    })

    it('hides an aircraft below the ceiling from a camera above it', () => {
      expect(isVisibleThroughWeather(conditions(), geometry({ cameraAltitudeMeters: 600, aircraftAltitudeMeters: 50 }))).toBe(
        false,
      )
    })

    it('shows an aircraft on the same side of the ceiling as the camera', () => {
      expect(isVisibleThroughWeather(conditions(), geometry({ cameraAltitudeMeters: 50, aircraftAltitudeMeters: 250 }))).toBe(
        true,
      )
      expect(isVisibleThroughWeather(conditions(), geometry({ cameraAltitudeMeters: 400, aircraftAltitudeMeters: 900 }))).toBe(
        true,
      )
    })

    it('shows an aircraft exactly at the ceiling altitude', () => {
      const atCeiling = geometry({ cameraAltitudeMeters: 50, aircraftAltitudeMeters: CEILING_METERS })
      expect(isVisibleThroughWeather(conditions(), atCeiling)).toBe(true)
    })

    it('shows an aircraft when the camera is exactly at the ceiling altitude', () => {
      const cameraAtCeiling = geometry({ cameraAltitudeMeters: CEILING_METERS, aircraftAltitudeMeters: 600 })
      expect(isVisibleThroughWeather(conditions(), cameraAtCeiling)).toBe(true)
    })

    it('treats BKN (coverage 0.6875) as a ceiling and SCT below it as not', () => {
      const across = geometry({ cameraAltitudeMeters: 50, aircraftAltitudeMeters: 600 })
      const layerAt = (coverage: number, type: string) =>
        conditions({ cloudLayers: [{ altitude: CEILING_METERS, coverage, type, convective: null }] })
      expect(isVisibleThroughWeather(layerAt(0.6875, 'BKN'), across)).toBe(false)
      expect(isVisibleThroughWeather(layerAt(0.625, 'BKN'), across)).toBe(false)
      expect(isVisibleThroughWeather(layerAt(0.4375, 'SCT'), across)).toBe(true)
      expect(isVisibleThroughWeather(layerAt(0.624, 'SCT'), across)).toBe(true)
    })

    it('shows an aircraft through a FEW layer at coverage 0.1875 between them', () => {
      const few = conditions({
        cloudLayers: [{ altitude: CEILING_METERS, coverage: 0.1875, type: 'FEW', convective: null }],
      })
      expect(isVisibleThroughWeather(few, geometry({ cameraAltitudeMeters: 50, aircraftAltitudeMeters: 600 }))).toBe(
        true,
      )
    })

    it('hides an aircraft when any of several layers is a ceiling between them', () => {
      const layers = conditions({
        cloudLayers: [
          { altitude: 200, coverage: 0.5, type: 'SCT', convective: null },
          { altitude: 800, coverage: 1.0, type: 'OVC', convective: null },
        ],
      })
      expect(isVisibleThroughWeather(layers, geometry({ cameraAltitudeMeters: 50, aircraftAltitudeMeters: 600 }))).toBe(
        true,
      )
      expect(isVisibleThroughWeather(layers, geometry({ cameraAltitudeMeters: 50, aircraftAltitudeMeters: 900 }))).toBe(
        false,
      )
    })

    it('does not cull by clouds when clouds are off', () => {
      const cloudsOff = conditions({ showClouds: false })
      expect(isVisibleThroughWeather(cloudsOff, geometry({ cameraAltitudeMeters: 50, aircraftAltitudeMeters: 600 }))).toBe(
        true,
      )
    })

    it('does not cull by clouds in top-down view', () => {
      const topDown = conditions({ isTopDownView: true })
      expect(isVisibleThroughWeather(topDown, geometry({ cameraAltitudeMeters: 50, aircraftAltitudeMeters: 600 }))).toBe(
        true,
      )
    })
  })
})
