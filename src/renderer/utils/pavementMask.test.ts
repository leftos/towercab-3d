import { describe, expect, it } from 'vitest'
import { buildPavementMask, type MaskRunway, type PavementMask, type RingM } from '@/utils/pavementMask'

const CAP = 4096

const ring = (...points: [number, number][]): RingM => new Float32Array(points.flat())
const box = (x0: number, y0: number, x1: number, y1: number) => ring([x0, y0], [x1, y0], [x1, y1], [x0, y1])

/** 1,000 m long and 45 m wide, from west to east through a height */
const runwayAt = (y: number): MaskRunway => ({ x: 0, y, alongX: 1, alongY: 0, halfLengthM: 500, halfWidthM: 22.5 })

function fromHalf(bits: number): number {
  const exponent = (bits >> 10) & 31
  const size = exponent === 0 ? (bits & 1023) * 2 ** -24 : (1 + (bits & 1023) / 1024) * 2 ** (exponent - 15)
  return bits & 0x8000 ? -size : size
}

function build(runways: MaskRunway[], pavements: RingM[][], capCells = CAP): PavementMask {
  const mask = buildPavementMask({ runways, pavements, capCells })
  if (!mask) throw new Error('no mask')
  return mask
}

/** What the cell at a place holds */
function at({ minX, minY, sizeM, cells, texels }: PavementMask, x: number, y: number) {
  const cell = (place: number, from: number) => Math.floor(((place - from) / sizeM) * cells)
  const i = (cell(y, minY) * cells + cell(x, minX)) * 2
  return { inside: fromHalf(texels[i]), apron: fromHalf(texels[i + 1]) }
}

/** Meters a distance in the mask may be off */
const CELL = 1.5

describe('buildPavementMask', () => {
  it('has a runway as pavement and never as an apron', () => {
    const mask = build([runwayAt(0)], [])
    expect(Math.abs(at(mask, 0, 0).inside - 22.5)).toBeLessThan(CELL)
    expect(at(mask, 0, 0).apron).toBe(0)
    expect(Math.abs(at(mask, 0, 30).inside + 7.5)).toBeLessThan(CELL)
  })

  it('follows a runway that lies askew', () => {
    const along = Math.SQRT1_2
    const mask = build([{ ...runwayAt(0), alongX: along, alongY: along }], [])
    expect(at(mask, 300, 300).inside).toBeGreaterThan(20)
    expect(at(mask, 300, -300).inside).toBe(-60)
  })

  it('keeps a runway across an apron a runway, with the apron on both sides', () => {
    const mask = build([runwayAt(0)], [[box(-200, -200, 200, 200)]])
    for (const y of [-20, 0, 20]) {
      expect(at(mask, 0, y).inside).toBeGreaterThan(20)
      expect(at(mask, 0, y).apron).toBe(0)
    }
    for (const y of [-100, 100]) expect(at(mask, 0, y).apron).toBe(1)
  })

  it('has a taxiway as pavement and no apron', () => {
    const mask = build([], [[box(-300, -11.5, 300, 11.5)]])
    expect(Math.abs(at(mask, 0, 0).inside - 11.5)).toBeLessThan(CELL)
    expect(at(mask, 0, 0).apron).toBe(0)
  })

  it('has broad pavement as an apron up to its edge, but not the taxiway that leaves it', () => {
    const mask = build([], [[box(-100, -100, 100, 100)], [box(100, -11.5, 400, 11.5)]])
    expect(at(mask, 0, 0)).toEqual({ inside: 60, apron: 1 })
    expect(Math.abs(at(mask, 0, 95).inside - 5)).toBeLessThan(CELL)
    expect(at(mask, 0, 95).apron).toBe(1)
    expect(at(mask, 200, 0).apron).toBe(0)
    expect(at(mask, 200, 0).inside).toBeGreaterThan(9)
  })

  it.each([
    ['one way round', box(-30, -30, 30, 30)],
    ['the other way round', ring([-30, -30], [-30, 30], [30, 30], [30, -30])],
  ])('leaves a grass island out, its outline %s', (_, island) => {
    const mask = build([], [[box(-100, -100, 100, 100), island]])
    expect(Math.abs(at(mask, 0, 0).inside + 30)).toBeLessThan(CELL)
    expect(at(mask, 0, 50).inside).toBeGreaterThan(15)
  })

  it('closes a gap under 10 m between two outlines, and no wider one', () => {
    const across = (gapM: number) => [[box(-100, -200, 100, -gapM / 2)], [box(-100, gapM / 2, 100, 200)]]
    expect(at(build([], across(8)), 0, 0).inside).toBeGreaterThan(0)
    expect(at(build([], across(14)), 0, 0).inside).toBeLessThan(-5)
  })

  it('has no seam where two outlines share an edge within a cell', () => {
    const mask = build([], [[box(-100, -100, 0.4, 100)], [box(0.4, -100, 100, 100)]])
    for (const x of [-2, 0, 0.4, 2]) expect(at(mask, x, 0)).toEqual({ inside: 60, apron: 1 })
  })

  it('goes 80 m past the pavement, and says 60 m where it is farther', () => {
    const mask = build([], [[box(0, 0, 300, 100)]])
    expect([mask.minX, mask.minY]).toEqual([-80, -80])
    expect(mask.sizeM).toBeGreaterThanOrEqual(460)
    expect(at(mask, -79, -79)).toEqual({ inside: -60, apron: 0 })
  })

  it.each([
    [4096, 310, 1.5],
    [100, 100, 4.6],
  ])('takes cells of 1.5 m, or coarser ones to stay within %i a side', (capCells, cells, cellM) => {
    const mask = build([], [[box(0, 0, 300, 100)]], capCells)
    expect(mask.cells).toBeLessThanOrEqual(capCells)
    expect(Math.abs(mask.cells - cells)).toBeLessThanOrEqual(3)
    expect(mask.sizeM / mask.cells).toBeCloseTo(cellM, 9)
    expect(mask.texels).toHaveLength(mask.cells ** 2 * 2)
  })

  it('makes none without any pavement, and refuses a point without a place', () => {
    expect(buildPavementMask({ runways: [], pavements: [], capCells: CAP })).toBeNull()
    expect(() => build([], [[ring([0, 0], [Number.NaN, 0], [10, 10])]])).toThrow('[PavementMask]')
  })
})
