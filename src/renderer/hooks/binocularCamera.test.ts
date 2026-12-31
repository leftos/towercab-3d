import { type Camera, Cartesian3, Math as CesiumMath, PerspectiveFrustum, Transforms } from 'cesium'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { type BinocularCamera, createBinocularCamera } from '@/hooks/binocularCamera'
import { useBinocularStore } from '@/stores/binocularStore'

const POSITION = Cartesian3.fromDegrees(-122.38, 37.61, 60)
const rad = CesiumMath.toRadians
const zoom = () => useBinocularStore.getState()

function world(east: number, north: number, up: number): Cartesian3 {
  const enu = Transforms.eastNorthUpToFixedFrame(POSITION)
  return Cartesian3.fromElements(
    enu[0] * east + enu[4] * north + enu[8] * up,
    enu[1] * east + enu[5] * north + enu[9] * up,
    enu[2] * east + enu[6] * north + enu[10] * up,
  )
}

function looking(heading: number, pitch: number): { direction: Cartesian3; up: Cartesian3 } {
  const [h, p] = [rad(heading), rad(pitch)]
  return {
    direction: world(Math.cos(p) * Math.sin(h), Math.cos(p) * Math.cos(h), Math.sin(p)),
    up: world(-Math.sin(p) * Math.sin(h), -Math.sin(p) * Math.cos(h), Math.cos(p)),
  }
}

function fakeCamera() {
  const frustum = new PerspectiveFrustum({ fov: rad(60), aspectRatio: 1.6, near: 1, far: 1e6 })
  return { direction: new Cartesian3(), up: new Cartesian3(), right: new Cartesian3(), positionWC: POSITION, frustum }
}

let camera: ReturnType<typeof fakeCamera>
let binoculars: BinocularCamera
let aircraft: Cartesian3 | null
let now: number

/** What the camera hooks do: turn the camera, set its lens, or both */
function writeBase(heading: number, pitch: number, fov?: number): void {
  const { direction, up } = looking(heading, pitch)
  Cartesian3.clone(direction, camera.direction)
  Cartesian3.clone(up, camera.up)
  Cartesian3.cross(direction, up, camera.right)
  if (fov !== undefined) camera.frustum.fov = rad(fov)
}

const view = () => ({
  direction: Cartesian3.clone(camera.direction),
  up: Cartesian3.clone(camera.up),
  right: Cartesian3.clone(camera.right),
  fov: camera.frustum.fov,
})
const shownFov = () => CesiumMath.toDegrees(camera.frustum.fov as number)
const offTarget = (target: Cartesian3) => CesiumMath.toDegrees(Cartesian3.angleBetween(camera.direction, target))

function draw(elapsed = 1000): void {
  now += elapsed
  binoculars.draw(now)
}

const open = (heading: number, pitch: number) =>
  zoom().open({ callsign: null, direction: looking(heading, pitch).direction }, 7, 0)

beforeEach(() => {
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  useBinocularStore.setState(useBinocularStore.getInitialState(), true)
  camera = fakeCamera()
  aircraft = null
  now = 0
  binoculars = createBinocularCamera(camera as unknown as Camera, () => aircraft)
  writeBase(103, -1.5, 55)
  draw()
})

describe('the zoomed camera', () => {
  it('shows the point at the strength asked for, and the exact view before comes back', () => {
    const before = view()
    open(84.6, 3)
    draw()
    expect(offTarget(looking(84.6, 3).direction)).toBeLessThan(1e-6)
    expect(shownFov()).toBeCloseTo(60 / 7, 10)
    zoom().close()
    draw()
    expect(view()).toEqual(before)
    expect(zoom().progress).toBe(0)
  })

  it('looks at the middle of the view without a point', () => {
    zoom().open({ callsign: null, direction: null }, 7, 0)
    draw()
    expect(offTarget(looking(103, -1.5).direction)).toBeLessThan(1e-6)
  })

  it('gives back what the camera code wrote meanwhile, turn and lens apart', () => {
    open(84.6, 3)
    draw()
    writeBase(200, -5)
    draw()
    expect(offTarget(looking(84.6, 3).direction)).toBeLessThan(1e-6)
    camera.frustum.fov = rad(33)
    draw()
    expect(shownFov()).toBeCloseTo(60 / 7, 10)
    zoom().close()
    draw()
    expect(view()).toMatchObject({ ...looking(200, -5), fov: rad(33) })
  })

  it('does not take the rounding of its own picture for a new view', () => {
    const before = view()
    open(84.6, 3)
    draw()
    Cartesian3.multiplyByScalar(camera.direction, 1 + 4 * Number.EPSILON, camera.direction)
    draw()
    zoom().close()
    draw()
    expect(view()).toEqual(before)
  })

  it('gives back at once what was written since the last frame', () => {
    open(84.6, 3)
    draw()
    writeBase(200, -5, 40)
    binoculars.cut()
    expect(view()).toMatchObject({ ...looking(200, -5), fov: rad(40) })
    expect(zoom()).toMatchObject({ hold: null, progress: 0 })
  })

  it('gives the view back when it is cut in the middle of the opening', () => {
    const before = view()
    open(84.6, 3)
    draw(75)
    expect(view()).not.toEqual(before)
    binoculars.cut()
    expect(view()).toEqual(before)
  })

  it('follows a new strength', () => {
    open(84.6, 3)
    draw()
    zoom().scaleStrength(2)
    draw()
    expect(shownFov()).toBeCloseTo(60 / 14, 10)
  })
})

describe('a followed aircraft', () => {
  const at = (heading: number) =>
    Cartesian3.add(
      POSITION,
      Cartesian3.multiplyByScalar(looking(heading, 2).direction, 5000, new Cartesian3()),
      new Cartesian3(),
    )

  it('is tracked, and the zoom stays on its last direction when it disappears', () => {
    zoom().open({ callsign: 'UAL3', direction: null }, 7, 0)
    aircraft = at(90)
    draw()
    aircraft = at(91)
    draw(16)
    expect(offTarget(looking(91, 2).direction)).toBeLessThan(1e-6)
    aircraft = null
    draw(16)
    expect(offTarget(looking(91, 2).direction)).toBeLessThan(1e-6)
    expect(zoom().hold).toBe('held')
  })

  it('is not lost by a drag', () => {
    zoom().open({ callsign: 'UAL3', direction: null }, 7, 0)
    aircraft = at(90)
    draw()
    zoom().nudgeAim(10, 5)
    draw(16)
    expect(offTarget(looking(90, 2).direction)).toBeLessThan(1e-6)
  })
})

describe('a drag', () => {
  it('moves the aim by its degrees times the zoomed over the kept field of view', () => {
    writeBase(103, 0, 60)
    open(90, 0)
    draw()
    zoom().nudgeAim(7, 0)
    zoom().nudgeAim(7, 0)
    draw(16)
    expect(offTarget(looking(92, 0).direction)).toBeLessThan(1e-6)
    zoom().nudgeAim(0, 7)
    draw(16)
    expect(offTarget(looking(92, 1).direction)).toBeLessThan(1e-6)
  })

  it('stops short of straight up', () => {
    open(90, 0)
    draw()
    zoom().nudgeAim(0, 5000)
    draw(16)
    expect(offTarget(world(0, 0, 1))).toBeCloseTo(1, 6)
  })
})

describe('the movement', () => {
  /** The greatest turn, in degrees, and the greatest lens factor between frames a millisecond apart */
  function steps(count: number): { turn: number; lens: number } {
    let [turn, lens] = [0, 1]
    for (let i = 0; i < count; i++) {
      const before = view()
      draw(1)
      turn = Math.max(turn, CesiumMath.toDegrees(Cartesian3.angleBetween(before.direction, camera.direction)))
      const factor = (before.fov as number) / (camera.frustum.fov as number)
      lens = Math.max(lens, factor, 1 / factor)
    }
    return { turn, lens }
  }

  function expectSmooth(count: number): void {
    const { turn, lens } = steps(count)
    expect(turn).toBeLessThan(1.5)
    expect(lens).toBeLessThan(1.06)
  }

  it('opens over 150 ms of drawn frames', () => {
    open(84.6, 3)
    draw(75)
    expect(zoom().progress).toBeCloseTo(0.5, 10)
    draw(75)
    expect(zoom().progress).toBe(1)
  })

  it('turns back without a jump when it is let go half way', () => {
    const before = view()
    open(84.6, 3)
    expectSmooth(60)
    zoom().close()
    expectSmooth(60)
    draw(1)
    expect(view()).toEqual(before)
  })

  it('goes on to a new aim without a jump when it is pressed again half way back', () => {
    const before = view()
    open(84.6, 3)
    draw(150)
    zoom().close()
    expectSmooth(70)
    open(112, -4)
    expectSmooth(40)
    zoom().close()
    expectSmooth(20)
    open(95, 0)
    expectSmooth(150)
    expect(offTarget(looking(95, 0).direction)).toBeLessThan(1e-6)
    zoom().close()
    draw(150)
    expect(view()).toEqual(before)
  })

  it('does not turn the picture over in the top-down view', () => {
    const down = world(0, 0, -1)
    Cartesian3.clone(down, camera.direction)
    Cartesian3.clone(world(0, 1, 0), camera.up)
    Cartesian3.clone(world(1, 0, 0), camera.right)
    const before = view()
    zoom().open({ callsign: null, direction: Cartesian3.normalize(world(0.1, -0.3, -1), new Cartesian3()) }, 7, 0)
    for (let i = 0; i < 15; i++) {
      draw(10)
      expect(Cartesian3.dot(camera.up, before.up)).toBeGreaterThan(0.9)
    }
    zoom().close()
    draw(150)
    expect(view()).toEqual(before)
  })
})
