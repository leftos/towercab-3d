import { describe, expect, it } from 'vitest'
import type { StationGroundState } from '@/stores/weather/groundState'
import type { CloudLayer, PrecipitationState, WindState } from '@/types'
import { serializedWeather } from '@/utils/serializedWeather'

const WIND: WindState = { direction: 270, speed: 25, gustSpeed: null, isVariable: false }

const DRY: PrecipitationState = { active: false, types: [], hasThunderstorm: false, blowingSnow: null }

const HEAVY_RAIN_WITH_STORM: PrecipitationState = {
  active: true,
  types: [{ type: 'rain', intensity: 'heavy', code: '+RA' }],
  hasThunderstorm: true,
  blowingSnow: null,
}

const CLOUD_LAYERS: CloudLayer[] = [
  { altitude: 1000, coverage: 0.6875, type: 'BKN', convective: 'CB' },
  { altitude: 4500, coverage: 1, type: 'OVC', convective: null },
]

const NO_GROUND_STATE = { groundState: null, heldGroundState: null }

const SNOW: StationGroundState = {
  stationIcao: 'KJFK',
  waterMm: 4.8,
  depthMm: 45.7,
  isLoose: true,
  wetness: 0,
  standingMm: 0,
}

describe('serializedWeather', () => {
  it('carries heavy rain with a storm unchanged', () => {
    const payload = serializedWeather({
      fogDensity: 0.002,
      currentMetar: null,
      cloudLayers: CLOUD_LAYERS,
      wind: WIND,
      precipitation: HEAVY_RAIN_WITH_STORM,
      ...NO_GROUND_STATE,
    })

    expect(payload.precipitation).toEqual(HEAVY_RAIN_WITH_STORM)
  })

  it('gives visibility 10, skyObscured false and obscuration null when no METAR is loaded', () => {
    const payload = serializedWeather({
      fogDensity: 0,
      currentMetar: null,
      cloudLayers: [],
      wind: WIND,
      precipitation: DRY,
      ...NO_GROUND_STATE,
    })

    expect(payload.visibility).toBe(10)
    expect(payload.skyObscured).toBe(false)
    expect(payload.obscuration).toBeNull()
  })

  it('keeps each cloud layer altitude, coverage, type and convective suffix', () => {
    const payload = serializedWeather({
      fogDensity: 0.001,
      currentMetar: null,
      cloudLayers: CLOUD_LAYERS,
      wind: WIND,
      precipitation: DRY,
      ...NO_GROUND_STATE,
    })

    expect(payload.cloudLayers).toEqual(CLOUD_LAYERS)
  })

  it('carries the ground state in force: the held one, else the one worked out, else null', () => {
    const weather = { fogDensity: 0, currentMetar: null, cloudLayers: [], wind: WIND, precipitation: DRY }
    const held = { ...SNOW, stationIcao: 'KDEN', depthMm: 200 }

    expect(serializedWeather({ ...weather, groundState: SNOW, heldGroundState: null }).groundState).toEqual(SNOW)
    expect(serializedWeather({ ...weather, groundState: SNOW, heldGroundState: held }).groundState).toEqual(held)
    expect(serializedWeather({ ...weather, ...NO_GROUND_STATE }).groundState).toBeNull()
  })
})
