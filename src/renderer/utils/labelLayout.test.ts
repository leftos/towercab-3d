import { describe, expect, it } from 'vitest'
import {
  type LabelAircraftData,
  type LabelPlacement,
  type LayoutConfig,
  layoutLabels,
  layoutLabelsSimple,
} from '@/utils/labelLayout'

const CONFIG: LayoutConfig = { labelGap: 20, labelMargin: 3, screenWidth: 1000, screenHeight: 800 }
const MODEL_RADIUS = 15
/** Aircraft point to label edge when nothing is in the way. */
const EDGE_DISTANCE = MODEL_RADIUS + CONFIG.labelGap
const SMALL = { labelWidth: 40, labelHeight: 21 }
const LARGE = { labelWidth: 200, labelHeight: 60 }

function aircraft(callsign: string, overrides: Partial<LabelAircraftData> = {}): LabelAircraftData {
  return {
    callsign,
    aircraftScreenX: 300,
    aircraftScreenY: 400,
    modelRadius: MODEL_RADIUS,
    preferredPosition: 6,
    hasCustomPosition: false,
    isFollowed: false,
    isAirborne: false,
    distanceMeters: 1000,
    labelWidth: 90,
    labelHeight: 36,
    ...overrides,
  }
}

function find(placements: LabelPlacement[], callsign: string): LabelPlacement {
  return placements.find((placement) => placement.callsign === callsign)!
}

function overlap(a: LabelPlacement, b: LabelPlacement): boolean {
  return (
    a.labelX < b.labelX + b.labelWidth &&
    b.labelX < a.labelX + a.labelWidth &&
    a.labelY < b.labelY + b.labelHeight &&
    b.labelY < a.labelY + a.labelHeight
  )
}

describe.each([
  { name: 'layoutLabels', layout: layoutLabels },
  { name: 'layoutLabelsSimple', layout: layoutLabelsSimple },
])('$name', ({ layout }) => {
  it("keeps the gap from each label's own edge", () => {
    const placements = layout(
      [
        aircraft('RIGHT1', { ...SMALL, aircraftScreenY: 200 }),
        aircraft('RIGHT2', { ...LARGE, aircraftScreenY: 600 }),
        aircraft('ABOVE1', { ...SMALL, aircraftScreenX: 700, aircraftScreenY: 200, preferredPosition: 8 }),
        aircraft('ABOVE2', { ...LARGE, aircraftScreenX: 700, aircraftScreenY: 600, preferredPosition: 8 }),
      ],
      CONFIG,
    )

    for (const callsign of ['RIGHT1', 'RIGHT2']) {
      const label = find(placements, callsign)
      expect(label.labelX - label.aircraftX).toBeCloseTo(EDGE_DISTANCE)
    }
    for (const callsign of ['ABOVE1', 'ABOVE2']) {
      const label = find(placements, callsign)
      expect(label.aircraftY - (label.labelY + label.labelHeight)).toBeCloseTo(EDGE_DISTANCE)
    }
    expect(find(placements, 'RIGHT1')).toMatchObject(SMALL)
    expect(find(placements, 'RIGHT2')).toMatchObject(LARGE)
  })
})

describe('layoutLabels', () => {
  it('does not overlap a wide label placed first', () => {
    // The wide label spans x 335 to 535. Its neighbour wants x 450 to 540, clear of a 90 px label there.
    const placements = layoutLabels(
      [
        aircraft('WIDE', { labelWidth: 200, isFollowed: true }),
        aircraft('NEXT', { aircraftScreenX: 575, preferredPosition: 4 }),
      ],
      CONFIG,
    )

    const wide = find(placements, 'WIDE')
    expect(wide.labelX).toBeCloseTo(335)
    expect(overlap(wide, find(placements, 'NEXT'))).toBe(false)
  })

  it('places the followed label first', () => {
    const placements = layoutLabels(
      [
        aircraft('OTHER', { hasCustomPosition: true, isAirborne: true }),
        aircraft('FOLLOWED', { aircraftScreenY: 401, isFollowed: true }),
      ],
      CONFIG,
    )

    expect(placements[0].callsign).toBe('FOLLOWED')
    expect(placements[0].labelX).toBeCloseTo(335)
    expect(overlap(placements[0], placements[1])).toBe(false)
  })
})
