import { describe, expect, it } from 'vitest'
import { formatCloudLayers } from '@/components/UI/MetarOverlay'
import type { CloudLayer } from '@/types'

function layer(type: string, feet: number, convective: CloudLayer['convective']): CloudLayer {
  return { altitude: feet * 0.3048, coverage: 0.4375, type, convective }
}

describe('formatCloudLayers', () => {
  it("writes each cloud layer's convective suffix after its height", () => {
    expect(formatCloudLayers([layer('SCT', 4500, 'CB')])).toBe('SCT045CB')
    expect(formatCloudLayers([layer('FEW', 2000, 'CB'), layer('BKN', 8000, 'TCU')])).toBe('FEW020CB BKN080TCU')
  })

  it('keeps every CB and TCU, and the lowest others up to three layers, lowest first', () => {
    const plain = [
      layer('OVC', 8000, null),
      layer('FEW', 1000, null),
      layer('SCT', 2000, null),
      layer('BKN', 3500, null),
    ]
    expect(formatCloudLayers(plain)).toBe('FEW010 SCT020 BKN035')
    expect(formatCloudLayers([...plain, layer('BKN', 5000, 'CB')])).toBe('FEW010 SCT020 BKN050CB')
    const storm = [
      layer('FEW', 1500, 'TCU'),
      layer('SCT', 2500, 'CB'),
      layer('BKN', 6000, 'CB'),
      layer('SCT', 9000, 'TCU'),
    ]
    expect(formatCloudLayers([...plain, ...storm])).toBe('FEW015TCU SCT025CB BKN060CB SCT090TCU')
  })
})
