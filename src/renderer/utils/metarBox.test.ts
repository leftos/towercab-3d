import { describe, expect, it } from 'vitest'
import { boxContains, metarBoxes } from '@/utils/metarBox'

describe('metarBoxes', () => {
  it('reaches the asked distance on every side', () => {
    const [box, ...others] = metarBoxes(60, 10, 150)

    expect(others).toEqual([])
    expect(box.south).toBeCloseTo(57.5, 6)
    expect(box.north).toBeCloseTo(62.5, 6)
    // A circle is widest a little poleward of its centre: more than the 5 degrees of 2.5 / cos(60)
    expect(10 - box.west).toBeCloseTo(5.0048, 3)
    expect(box.east - 10).toBeCloseTo(5.0048, 3)
  })

  it.each([
    ['east of it', -179],
    ['west of it', 179],
    ['given past it', 181],
  ])('splits a box at the 180th meridian for a place %s', (_case, lon) => {
    const boxes = metarBoxes(0, lon, 120)

    expect(boxes).toHaveLength(2)
    expect(boxes[0].east).toBe(180)
    expect(boxes[1].west).toBe(-180)
    const width = boxes.reduce((sum, box) => sum + box.east - box.west, 0)
    expect(width).toBeCloseTo(4, 6)
  })

  it.each([
    ['at the north pole', 90, 87.5, 90],
    ['near the north pole', 88, 85.5, 90],
    ['near the south pole', -88, -90, -85.5],
  ])('takes every longitude %s', (_case, lat, south, north) => {
    expect(metarBoxes(lat, 25, 150)).toEqual([{ south, west: -180, north, east: 180 }])
  })
})

describe('boxContains', () => {
  const outer = { south: 10, west: 20, north: 30, east: 40 }

  it('holds a box that touches its edges', () => {
    expect(boxContains(outer, outer)).toBe(true)
  })

  it.each([
    ['south', 9.9],
    ['west', 19.9],
    ['north', 30.1],
    ['east', 40.1],
  ])('does not hold a box that passes its %s edge', (edge, value) => {
    expect(boxContains(outer, { ...outer, [edge]: value })).toBe(false)
  })
})
