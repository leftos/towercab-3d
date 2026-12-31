import { describe, expect, it } from 'vitest'
import { WEATHER_STAGE_FOG_EASE_MS } from '@/constants'
import { SheenCover, type SheenCoverSource } from '@/utils/sheenCover'

const FEW = 0.1875
const BROKEN = 0.6875
const HALF = WEATHER_STAGE_FOG_EASE_MS / 2

/** A sheen cover that has had its first weather, few clouds at KOAK with no fog drawn */
function settled() {
  const source: SheenCoverSource = {
    fogDensity: 0,
    fogCover: FEW,
    targetCover: FEW,
    airportIcao: 'KOAK',
    hasWeather: true,
  }
  const sheen = new SheenCover(() => source)
  sheen.step(0)
  return { source, sheen }
}

/** Steps at `nowMs` and reads the cover there */
function frame(sheen: SheenCover, nowMs: number): number {
  sheen.step(nowMs)
  return sheen.at(nowMs)
}

describe('SheenCover', () => {
  it('eases to a new cover without fog, although the fog cover is there at once', () => {
    const { source, sheen } = settled()
    Object.assign(source, { targetCover: BROKEN, fogCover: BROKEN })
    expect(sheen.at(1000)).toBe(FEW)
    expect(frame(sheen, 1000)).toBe(FEW)
    expect(frame(sheen, 1000 + HALF)).toBeCloseTo((FEW + BROKEN) / 2, 9)
    expect(frame(sheen, 1000 + 2 * HALF)).toBe(BROKEN)
  })

  it('is the number the fog draws in every frame while fog is drawn', () => {
    const { source, sheen } = settled()
    Object.assign(source, { fogDensity: 0.001, targetCover: BROKEN })
    for (const fogCover of [FEW, 0.3, 0.5, BROKEN]) {
      source.fogCover = fogCover
      expect(sheen.at(1000)).toBe(fogCover)
      expect(frame(sheen, 1000)).toBe(fogCover)
    }
  })

  it('goes on from what the fog drew when the fog goes', () => {
    const { source, sheen } = settled()
    Object.assign(source, { fogDensity: 0.001, targetCover: BROKEN, fogCover: 0.4 })
    sheen.step(1000)
    source.fogDensity = 0
    expect(sheen.at(1000)).toBeCloseTo(0.4, 9)
    expect(frame(sheen, 1000 + 2 * HALF)).toBe(BROKEN)
  })

  it.each([
    ['another airport', { airportIcao: 'KSFO' }],
    ['the first weather after none', {}],
  ])('takes the cover at once at %s', (kind, change) => {
    const { source, sheen } = settled()
    if (kind !== 'another airport') {
      source.hasWeather = false
      sheen.step(500)
      source.hasWeather = true
    }
    Object.assign(source, { ...change, targetCover: BROKEN })
    expect(frame(sheen, 1000)).toBe(BROKEN)
  })
})
