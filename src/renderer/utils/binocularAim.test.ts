import { Cartesian3, Math as CesiumMath, Transforms } from 'cesium'
import { describe, expect, it } from 'vitest'
import { aimFrame, anglesOf, axesAt, type CameraAxes, openingAngles } from '@/utils/binocularAim'

const POSITION = Cartesian3.fromDegrees(-122.38, 37.61, 60)
const rad = CesiumMath.toRadians

function world(east: number, north: number, up: number): Cartesian3 {
  const enu = Transforms.eastNorthUpToFixedFrame(POSITION)
  return Cartesian3.fromElements(
    enu[0] * east + enu[4] * north + enu[8] * up,
    enu[1] * east + enu[5] * north + enu[9] * up,
    enu[2] * east + enu[6] * north + enu[10] * up,
  )
}

/** The camera's axes at a compass heading and pitch, without roll */
function looking(heading: number, pitch: number): CameraAxes {
  const [h, p] = [rad(heading), rad(pitch)]
  return {
    direction: world(Math.cos(p) * Math.sin(h), Math.cos(p) * Math.cos(h), Math.sin(p)),
    up: world(-Math.sin(p) * Math.sin(h), -Math.sin(p) * Math.cos(h), Math.cos(p)),
  }
}

/** Where a direction stands on the screen of a camera, in half screens at a focal length of 1 */
function place(axes: CameraAxes, direction: Cartesian3): { x: number; y: number } {
  const depth = Cartesian3.dot(direction, axes.direction)
  const right = Cartesian3.cross(axes.direction, axes.up, new Cartesian3())
  return { x: Cartesian3.dot(direction, right) / depth, y: Cartesian3.dot(direction, axes.up) / depth }
}

function near(actual: Cartesian3, expected: Cartesian3): void {
  expect(Cartesian3.distance(actual, expected)).toBeLessThan(1e-9)
}

describe('the aim of the zoom', () => {
  it.each([
    ['a taxiway below the horizon', looking(103, -1.5), looking(84.6, -2)],
    ['an aircraft above the horizon', looking(350, -10), looking(12, 25)],
    ['a point across north', looking(5, 0), looking(340, -3)],
  ])('looks at %s with the horizon level', (_name, kept, target) => {
    const frame = aimFrame(kept, POSITION)
    near(axesAt(frame, anglesOf(frame, kept.direction)).direction, kept.direction)
    const zoomed = axesAt(frame, anglesOf(frame, target.direction))
    near(zoomed.direction, target.direction)
    near(zoomed.up, target.up)
  })

  it('keeps what is up on the screen up in the top-down view, on any side of the middle', () => {
    const kept: CameraAxes = { direction: world(0, 0, -1), up: world(0, 1, 0) }
    const frame = aimFrame(kept, POSITION)
    for (const [east, north] of [
      [0.3, 0],
      [-0.3, 0.2],
      [0, -0.4],
    ]) {
      const target = Cartesian3.normalize(world(east, north, -1), new Cartesian3())
      const zoomed = axesAt(frame, anglesOf(frame, target))
      near(zoomed.direction, target)
      expect(Cartesian3.dot(zoomed.up, kept.up)).toBeGreaterThan(0.9)
    }
  })
})

describe('the turn while the zoom opens', () => {
  const kept = looking(103, 0)
  const target = looking(84.6, 0)
  const frame = aimFrame(kept, POSITION)
  const from = anglesOf(frame, kept.direction)
  const to = anglesOf(frame, target.direction)

  it('starts at the kept view and ends on the target', () => {
    expect(openingAngles(from, to, 0, 1).heading).toBeCloseTo(from.heading, 12)
    expect(openingAngles(from, to, 1, 0.1).heading).toBeCloseTo(to.heading, 12)
  })

  it('moves the target evenly to the middle of the screen', () => {
    const start = place(kept, target.direction).x
    for (const eased of [0.2, 0.4, 0.6, 0.8]) {
      const focal = 7 ** eased
      const axes = axesAt(frame, openingAngles(from, to, eased, 1 / focal))
      expect(place(axes, target.direction).x * focal).toBeCloseTo(start * (1 - eased), 10)
    }
  })

  it('stays between its ends when the target is far off to the side', () => {
    const aside = { heading: rad(100), pitch: 0 }
    const headings = [0, 0.25, 0.5, 0.75, 1].map((eased) => openingAngles(from, aside, eased, 1).heading)
    expect([...headings].sort((a, b) => a - b)).toEqual(headings)
    expect(headings[4]).toBeCloseTo(aside.heading, 12)
  })
})
