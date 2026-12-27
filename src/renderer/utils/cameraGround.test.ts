import * as Cesium from 'cesium'
import { describe, expect, it } from 'vitest'
import { CAMERA_GROUND_HOLD_METERS, createCameraGround } from '@/utils/cameraGround'

const VIEWER = {} as unknown as Cesium.Viewer
const OTHER_VIEWER = {} as unknown as Cesium.Viewer
const POSITION = Cesium.Cartographic.fromDegrees(-122.383762, 37.615878)
/** The radius the haversine helper in utils uses, in metres. */
const EARTH_RADIUS_METERS = 3440.065 * 1852

/** A position the given number of metres north of `from` (negative = south). */
function northOf(from: Cesium.Cartographic, meters: number): Cesium.Cartographic {
  return Cesium.Cartographic.fromRadians(from.longitude, from.latitude + meters / EARTH_RADIUS_METERS)
}

describe('createCameraGround', () => {
  it('returns and remembers a fine height, and reports it settled', () => {
    const ground = createCameraGround(() => 42)

    expect(ground.heightAt(VIEWER, POSITION)).toBe(42)
    expect(ground.isSettled(VIEWER, POSITION)).toBe(true)
  })

  it('holds a remembered height once the fine height is gone, within the hold distance', () => {
    let fine: number | undefined = 42
    const ground = createCameraGround(() => fine)
    expect(ground.heightAt(VIEWER, POSITION)).toBe(42)

    fine = undefined
    expect(ground.isSettled(VIEWER, POSITION)).toBe(false)
    expect(ground.heightAt(VIEWER, POSITION)).toBe(42)
    expect(ground.heightAt(VIEWER, northOf(POSITION, 100))).toBe(42)
  })

  it('holds the remembered height while a fill tile is the deepest, as readFine reports no height', () => {
    let fine: number | undefined = 42
    const ground = createCameraGround(() => fine)
    expect(ground.heightAt(VIEWER, POSITION)).toBe(42)

    fine = undefined
    expect(ground.heightAt(VIEWER, northOf(POSITION, 200))).toBe(42)
  })

  it('returns nothing when no height was read and none is remembered', () => {
    const ground = createCameraGround(() => undefined)

    expect(ground.heightAt(VIEWER, POSITION)).toBeUndefined()
    expect(ground.isSettled(VIEWER, POSITION)).toBe(false)
  })

  it.each([
    { name: 'just inside the hold distance to the north', meters: CAMERA_GROUND_HOLD_METERS - 1, expected: 42 },
    { name: 'just inside the hold distance to the south', meters: -(CAMERA_GROUND_HOLD_METERS - 1), expected: 42 },
    { name: 'just outside the hold distance to the north', meters: CAMERA_GROUND_HOLD_METERS + 1, expected: undefined },
    {
      name: 'just outside the hold distance to the south',
      meters: -(CAMERA_GROUND_HOLD_METERS + 1),
      expected: undefined,
    },
  ])('uses the remembered height $name', ({ meters, expected }) => {
    let fine: number | undefined = 42
    const ground = createCameraGround(() => fine)
    expect(ground.heightAt(VIEWER, POSITION)).toBe(42)

    fine = undefined
    expect(ground.heightAt(VIEWER, northOf(POSITION, meters))).toBe(expected)
  })

  it('takes the new fine height when a fine height comes again', () => {
    let fine: number | undefined = 42
    const ground = createCameraGround(() => fine)
    expect(ground.heightAt(VIEWER, POSITION)).toBe(42)

    fine = undefined
    expect(ground.heightAt(VIEWER, POSITION)).toBe(42)

    fine = 55
    expect(ground.isSettled(VIEWER, POSITION)).toBe(true)
    expect(ground.heightAt(VIEWER, POSITION)).toBe(55)

    fine = undefined
    expect(ground.heightAt(VIEWER, northOf(POSITION, 100))).toBe(55)
  })

  it('keeps nothing of the old viewer when the viewer is replaced', () => {
    let fine: number | undefined = 42
    const ground = createCameraGround(() => fine)
    expect(ground.heightAt(VIEWER, POSITION)).toBe(42)

    fine = undefined
    expect(ground.heightAt(OTHER_VIEWER, POSITION)).toBeUndefined()

    fine = 17
    expect(ground.heightAt(OTHER_VIEWER, POSITION)).toBe(17)

    fine = undefined
    expect(ground.heightAt(VIEWER, POSITION)).toBeUndefined()
  })

  it('forgets the remembered height when told to', () => {
    let fine: number | undefined = 42
    const ground = createCameraGround(() => fine)
    expect(ground.heightAt(VIEWER, POSITION)).toBe(42)

    fine = undefined
    ground.forget()
    expect(ground.heightAt(VIEWER, POSITION)).toBeUndefined()
  })
})
