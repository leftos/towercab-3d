import { Cartesian3 } from 'cesium'
import { describe, expect, it } from 'vitest'
import type { DrawnFog } from '@/types'
import { drawnFog, setDrawnFogSource } from '@/utils/drawnFog'

function fogAt(densityPerMeter: number): DrawnFog {
  return {
    densityPerMeter,
    cameraPosition: new Cartesian3(0, 0, 0),
    heightScaleM: 300,
    extinction: 3,
    cameraHeightM: 0,
  }
}

describe('drawnFog', () => {
  it('returns null when no source is registered', () => {
    expect(drawnFog()).toBeNull()
  })

  it('clears only the source a release belongs to', () => {
    const fogA = fogAt(0.001)
    const fogB = fogAt(0.002)
    const releaseA = setDrawnFogSource(() => fogA)
    const releaseB = setDrawnFogSource(() => fogB)
    expect(drawnFog()).toEqual(fogB)

    releaseA()
    expect(drawnFog()).toEqual(fogB)

    releaseB()
    expect(drawnFog()).toBeNull()
  })
})
