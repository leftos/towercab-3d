import { describe, expect, it } from 'vitest'
import { debugCloudLayers } from '@/components/UI/WeatherDebugPanel'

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
