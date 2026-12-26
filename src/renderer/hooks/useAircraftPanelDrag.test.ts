import { describe, expect, it } from 'vitest'
import {
  constrainPanelOffset,
  dragPanelOffset,
  drawnPanelWidth,
  type PanelBounds,
  resizedPanel,
  resizedPanelWidth,
} from '@/hooks/useAircraftPanelDrag'

const PANEL_WIDTH = 320

const BOUNDS: PanelBounds = {
  windowWidth: 1280,
  windowHeight: 720,
  drawerWidth: 0,
  panelWidth: PANEL_WIDTH,
  panelHeight: 300,
  topInset: 58,
  bottomInset: 90,
}

/** The panel's left edge on the page for an offset from its docked corner, 10 px off the edge */
function panelLeft(dockSide: 'left' | 'right', x: number, bounds: PanelBounds): number {
  if (dockSide === 'left') return 10 + x
  return bounds.windowWidth - bounds.drawerWidth - 10 - x - bounds.panelWidth
}

describe('constrainPanelOffset', () => {
  it.each([
    ['right', 0, 0, 0, 950],
    ['right', 0, 500, 500, 450],
    ['right', 0, 2000, 940, 10],
    ['right', 420, 0, 0, 530],
    ['right', 420, 500, 500, 30],
    ['right', 420, 2000, 520, 10],
    ['left', 0, 0, 0, 10],
    ['left', 0, 500, 500, 510],
    ['left', 0, 2000, 940, 950],
    ['left', 420, 0, 0, 10],
    ['left', 420, 500, 500, 510],
    ['left', 420, 2000, 520, 530],
  ] as const)('docked %s beside a %d px drawer, offset %d becomes %d', (dockSide, drawerWidth, offset, x, left) => {
    const bounds = { ...BOUNDS, drawerWidth }
    const result = constrainPanelOffset({ x: offset, y: 0 }, bounds)
    expect(result.x).toBe(x)
    expect(panelLeft(dockSide, result.x, bounds)).toBe(left)
  })

  it.each([0, 500, 2000])('is 0 in a window too small for the panel and the drawer, for offset %d', (offset) => {
    const bounds = { ...BOUNDS, windowWidth: 700, drawerWidth: 420 }
    expect(constrainPanelOffset({ x: offset, y: 0 }, bounds).x).toBe(0)
  })

  it.each([
    [0, 0],
    [200, 200],
    [2000, 272],
  ])('keeps the panel between the bars: offset %d becomes %d', (offset, y) => {
    expect(constrainPanelOffset({ x: 0, y: offset }, BOUNDS).y).toBe(y)
  })
})

describe('drawnPanelWidth', () => {
  it.each([
    ['the stored width where it fits', 1000, 0, 500, 500],
    ['the free part less both margins', 1000, 620, 500, 360],
    ['the stored width when it just fits', 1000, 480, 500, 500],
    ['0 without any free part', 400, 400, 500, 0],
  ])('is %s (window %d, drawer %d, stored %d)', (_name, windowWidth, drawerWidth, panelWidth, expected) => {
    expect(drawnPanelWidth({ windowWidth, drawerWidth, panelWidth })).toBe(expected)
  })

  it.each([0, 980])('leaves the panel 10 px from the left edge in a narrow free part, for offset %d', (offset) => {
    const bounds = { ...BOUNDS, windowWidth: 1000, drawerWidth: 620, panelWidth: 500 }
    const { x } = constrainPanelOffset({ x: offset, y: 0 }, bounds)
    expect(panelLeft('right', x, { ...bounds, panelWidth: drawnPanelWidth(bounds) })).toBe(10)
  })
})

describe('resizedPanelWidth', () => {
  it.each([
    ['a move of 0 px', 1000, 620, 500, 0, 0, 500],
    ['a move of 4 px', 1000, 620, 500, 0, 4, 500],
    ['a move of -4 px', 1000, 620, 500, 0, -4, 500],
    ['a move of -5 px', 1000, 620, 500, 0, -5, 355],
    ['a move of -60 px', 1000, 620, 500, 0, -60, 300],
    ['a move of 60 px', 1000, 620, 500, 0, 60, 360],
    ['a move of -400 px', 1000, 620, 500, 0, -400, 180],
    ['a move of -60 px without a drawer', 1000, 0, 500, 0, -60, 440],
    ['a move of -60 px with no room for 180 px', 700, 560, 500, 0, -60, 180],
    ['a move of 60 px past the free width left of x 110', 1000, 620, 250, 110, 60, 250],
  ])(
    '%s (window %d, drawer %d, stored %d, drawn x %d, delta %d) gives %d',
    (_name, windowWidth, drawerWidth, panelWidth, startX, delta, expected) => {
      const startWidth = drawnPanelWidth({ windowWidth, drawerWidth, panelWidth })
      expect(resizedPanelWidth(startWidth, delta, { windowWidth, drawerWidth, panelWidth, startX })).toBe(expected)
    },
  )
})

describe('resizedPanel', () => {
  // x counts inward from the docked side, so a left-docked panel gives the same numbers as a right-docked one
  it.each([
    ['narrows by 60 px beside the drawer', 1000, 620, 500, 300, -60, 300, 0],
    ['widens by 60 px beside the drawer', 1000, 620, 500, 300, 60, 360, 0],
    ['moves within the threshold', 1000, 620, 500, 300, -4, 500, 300],
    ['widens a pushed panel up to the free width left of it', 1000, 620, 250, 300, 60, 250, 110],
    ['narrows a pushed panel', 1000, 620, 250, 300, -60, 190, 110],
    ['widens without a drawer', 1000, 0, 250, 300, 60, 310, 300],
    ['stops at 500 px without a drawer', 1000, 0, 250, 300, 600, 500, 300],
  ])(
    '%s (window %d, drawer %d, stored width %d at x %d, delta %d) gives width %d and x %d',
    (_name, windowWidth, drawerWidth, storedWidth, storedX, delta, width, x) => {
      const bounds = { ...BOUNDS, windowWidth, drawerWidth, panelWidth: storedWidth }
      const drawn = constrainPanelOffset({ x: storedX, y: 0 }, bounds)
      const result = resizedPanel(
        { drawnWidth: drawnPanelWidth(bounds), drawnX: drawn.x, wanted: { x: storedX, y: 40 } },
        delta,
        { windowWidth, drawerWidth, panelWidth: storedWidth },
      )
      expect(result).toEqual({ width, position: { x, y: 40 } })
    },
  )
})

describe('dragPanelOffset', () => {
  // The drawer pushed the panel from 900 to 520, and a low window pushed it from 400 up to 272
  const bounds = { ...BOUNDS, drawerWidth: 420 }
  const start = { wanted: { x: 900, y: 400 }, drawn: { x: 520, y: 272 } }

  it.each([
    ['both axes', { x: -20, y: -72 }, { x: 500, y: 200 }],
    ['only down or up', { x: 0, y: -72 }, { x: 900, y: 200 }],
    ['only sideways', { x: -20, y: 0 }, { x: 500, y: 400 }],
    ['neither axis', { x: 0, y: 0 }, { x: 900, y: 400 }],
    ['both axes past the limits', { x: 5000, y: -5000 }, { x: 520, y: 0 }],
    ['a nearly straight drag sideways', { x: -2, y: -72 }, { x: 900, y: 200 }],
    ['a drag of 4 px on each axis', { x: -4, y: -4 }, { x: 900, y: 400 }],
    ['a drag of 5 px sideways', { x: -5, y: 0 }, { x: 515, y: 400 }],
    ['a drag of 5 px up', { x: 0, y: -5 }, { x: 900, y: 267 }],
  ])('moves from where the panel is drawn on the axes dragged: %s', (_name, delta, expected) => {
    expect(dragPanelOffset(start, delta, bounds)).toEqual(expected)
  })
})
