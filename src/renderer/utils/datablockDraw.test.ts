import { describe, expect, it } from 'vitest'
import { LEADER_LINE_END_GAP_2D_PX, LEADER_LINE_END_GAP_3D_PX } from '@/constants/rendering'
import { labelSize, leaderLine, placeLabel, snap } from '@/utils/datablockDraw'

const VIEW = { width: 800, height: 600 }
const LABEL = { aircraftX: 400, aircraftY: 300, labelX: 420, labelY: 250, width: 100, height: 40 }
const BOX = { x: 0, y: 0, width: 100, height: 40 }
const CENTRE = { x: 50, y: 20 }
const START_GAP = 3

describe('labelSize', () => {
  it.each([
    { fontSize: 12, lines: 1, height: 21 },
    { fontSize: 12, lines: 2, height: 38 },
    { fontSize: 8, lines: 1, height: 15 },
    { fontSize: 8, lines: 2, height: 26 },
    { fontSize: 20, lines: 1, height: 32 },
    { fontSize: 20, lines: 2, height: 60 },
  ])('is $height px high for $lines line(s) at $fontSize px', ({ fontSize, lines, height }) => {
    expect(labelSize(new Array(lines).fill(50), fontSize).height).toBe(height)
  })

  it('takes the widest line, rounded up, plus the padding', () => {
    expect(labelSize([43.2], 12).width).toBe(52)
    expect(labelSize([43.2, 57.6], 12).width).toBe(66)
  })
})

describe('placeLabel', () => {
  it('leaves a label inside the view where the layout put it', () => {
    expect(placeLabel(LABEL, VIEW)).toEqual({ x: 420, y: 250, width: 100, height: 40 })
  })

  it.each([
    { edge: 'left', at: { aircraftX: -50 }, past: { aircraftX: -50.5 } },
    { edge: 'right', at: { aircraftX: 850 }, past: { aircraftX: 850.5 } },
    { edge: 'top', at: { aircraftY: -50 }, past: { aircraftY: -50.5 } },
    { edge: 'bottom', at: { aircraftY: 650 }, past: { aircraftY: 650.5 } },
  ])('shows an aircraft 50 px outside the $edge edge and hides one further out', ({ at, past }) => {
    expect(placeLabel({ ...LABEL, ...at }, VIEW)).not.toBeNull()
    expect(placeLabel({ ...LABEL, ...past }, VIEW)).toBeNull()
  })

  it.each([
    { edge: 'left', moved: { labelX: -30 }, expected: { x: 5 } },
    { edge: 'right', moved: { labelX: 790 }, expected: { x: 695 } },
    { edge: 'top', moved: { labelY: -30 }, expected: { y: 5 } },
    { edge: 'bottom', moved: { labelY: 590 }, expected: { y: 555 } },
  ])('keeps the box 5 px inside the $edge edge', ({ moved, expected }) => {
    expect(placeLabel({ ...LABEL, ...moved }, VIEW)).toMatchObject(expected)
  })
})

describe('leaderLine', () => {
  it.each([
    { side: 'right', aircraft: { x: 250, y: 20 }, edge: { x: 100, y: 20 } },
    { side: 'left', aircraft: { x: -150, y: 20 }, edge: { x: 0, y: 20 } },
    { side: 'bottom', aircraft: { x: 50, y: 220 }, edge: { x: 50, y: 40 } },
    { side: 'top', aircraft: { x: 50, y: -180 }, edge: { x: 50, y: 0 } },
    { side: 'corner', aircraft: { x: 250, y: 100 }, edge: { x: 100, y: 40 } },
  ])('starts 3 px past the box edge on a ray to the $side', ({ aircraft, edge }) => {
    const line = leaderLine(BOX, aircraft, LEADER_LINE_END_GAP_3D_PX)!
    const distance = Math.hypot(aircraft.x - CENTRE.x, aircraft.y - CENTRE.y)
    expect(line.startX).toBeCloseTo(edge.x + ((aircraft.x - CENTRE.x) / distance) * START_GAP)
    expect(line.startY).toBeCloseTo(edge.y + ((aircraft.y - CENTRE.y) / distance) * START_GAP)
  })

  it.each([
    { view: '3D', gap: LEADER_LINE_END_GAP_3D_PX, expected: 3 },
    { view: 'top-down', gap: LEADER_LINE_END_GAP_2D_PX, expected: 12 },
  ])('ends $expected px short of the aircraft in the $view view', ({ gap, expected }) => {
    const aircraft = { x: 250, y: 100 }
    const line = leaderLine(BOX, aircraft, gap)!
    expect(Math.hypot(aircraft.x - line.endX, aircraft.y - line.endY)).toBeCloseTo(expected)
  })

  it('draws nothing when the box covers the aircraft', () => {
    expect(leaderLine(BOX, CENTRE, LEADER_LINE_END_GAP_3D_PX)).toBeNull()
    expect(leaderLine(BOX, { x: 80, y: 25 }, LEADER_LINE_END_GAP_3D_PX)).toBeNull()
  })

  it('draws nothing when the gaps leave no room between box and aircraft', () => {
    expect(leaderLine(BOX, { x: 110, y: 20 }, LEADER_LINE_END_GAP_3D_PX)).not.toBeNull()
    expect(leaderLine(BOX, { x: 110, y: 20 }, LEADER_LINE_END_GAP_2D_PX)).toBeNull()
  })
})

describe('snap', () => {
  it('rounds to a whole device pixel', () => {
    expect(snap(10.4, 1)).toBe(10)
    expect(snap(10.4, 2)).toBe(10.5)
    expect(snap(10.4, 1.5) * 1.5).toBeCloseTo(16)
  })
})
