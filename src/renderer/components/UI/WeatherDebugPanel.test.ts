import { describe, expect, it } from 'vitest'
import { groundStateText } from '@/components/UI/GroundStateLine'
import { debugCloudLayers } from '@/components/UI/WeatherDebugPanel'

describe('groundStateText', () => {
  const snow = { stationIcao: 'KJFK', waterMm: 4.8, depthMm: 45.7, isLoose: true, wetness: 0.256, standingMm: 1.04 }

  it('gives the station and every value, rounded', () => {
    expect(groundStateText(snow, false).match(/KJFK|loose|held|[\d.]+/g)).toEqual([
      'KJFK',
      '46',
      '4.8',
      'loose',
      '0.26',
      '1.0',
    ])
  })

  it('names loose snow only when it is, and a held state', () => {
    expect(groundStateText({ ...snow, isLoose: false }, false)).not.toContain('loose')
    expect(groundStateText(snow, true)).toBe(`${groundStateText(snow, false)} (held)`)
  })

  it('has another text for no state, without values', () => {
    expect(groundStateText(null, false)).not.toMatch(/\d|null|undefined|NaN/)
  })
})

describe('debugCloudLayers', () => {
  it('carries the chosen CB or TCU onto the layer, lowest first, and drops clear ones', () => {
    const layers = debugCloudLayers([
      { coverage: 'BKN', altitudeHundreds: 80, convective: null },
      { coverage: 'FEW', altitudeHundreds: 25, convective: 'CB' },
      { coverage: 'CLR', altitudeHundreds: 10, convective: 'TCU' },
      { coverage: 'SCT', altitudeHundreds: 40, convective: 'TCU' },
    ])
    expect(layers.map(({ type, convective }) => [type, convective])).toEqual([
      ['FEW', 'CB'],
      ['SCT', 'TCU'],
      ['BKN', null],
    ])
    expect(layers[0].altitude).toBeCloseTo(762, 6)
    expect(layers[0].coverage).toBe(0.1875)
  })
})
