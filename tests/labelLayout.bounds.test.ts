import { describe, expect, it } from 'vitest'
import type { LabelAircraftData, LayoutConfig } from '@/utils/labelLayout'
import { layoutLabels } from '@/utils/labelLayout'

const baseConfig: Omit<LayoutConfig, 'screenHeight'> = {
  labelGap: 20,
  labelMargin: 3,
  screenWidth: 1000,
}

const nearBottomLabel: LabelAircraftData = {
  callsign: 'TEST1',
  aircraftScreenX: 500,
  aircraftScreenY: 698,
  modelRadius: 15,
  preferredPosition: 2,
  hasCustomPosition: false,
  isFollowed: false,
  isAirborne: true,
  distanceMeters: 5000,
  labelWidth: 90,
  labelHeight: 36,
}

// Preferred place below the aircraft: modelRadius 15 + labelGap 20 + half the
// label height 18 puts the label center at aircraftY + 53, so its top-left
// corner sits at aircraftY + 35 = 733.
const preferredLabelY = 733

describe('layoutLabels bounds (characterization)', () => {
  it('does not pick a preferred placement wholly past the bottom edge', () => {
    const [placement] = layoutLabels([nearBottomLabel], { ...baseConfig, screenHeight: 700 })
    expect(placement.labelY).toBeLessThanOrEqual(690)
  })

  it('keeps the preferred placement when it fits inside the view height', () => {
    const [placement] = layoutLabels([nearBottomLabel], { ...baseConfig, screenHeight: 800 })
    expect(placement.labelY).toBe(preferredLabelY)
    expect(placement.labelY).toBeLessThanOrEqual(790)
  })
})
