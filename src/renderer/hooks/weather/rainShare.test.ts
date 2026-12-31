import * as Cesium from 'cesium'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { type CloudFrame, stageRainShare } from '@/hooks/weather/rainShare'

const GROUND = Cesium.Cartesian3.fromDegrees(-122.2208, 37.7213, 0)

function frameOnGround(change: Partial<CloudFrame> = {}): CloudFrame {
  const toFixed = Cesium.Transforms.eastNorthUpToFixedFrame(GROUND)
  const fixedToEnu = Cesium.Matrix4.inverseTransformation(toFixed, new Cesium.Matrix4())
  return { fixedToEnu, shiftStartM: 0, shiftStartMs: 0, ...change }
}

/** The share under an overcast from 1,000 to 1,600 m, which the rain thins out in from 1,300 m */
function shareAt(positionWC: Cesium.Cartesian3, frame: CloudFrame | null): number {
  const viewer = { camera: { positionWC } } as unknown as Cesium.Viewer
  const inputs = {
    staged: [{ base: 1000, thickness: 600, coverage: 1, form: 'stratocumulus' as const, capped: false }],
  }
  return stageRainShare(viewer, { frame: { current: frame }, inputs: { current: inputs } })(true)
}

describe('stageRainShare', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it("follows the earth's curve away from the airport, as the drawn deck does", () => {
    const far = Cesium.Cartesian3.fromDegrees(-122.2208, 37.9713, 1450)
    expect(shareAt(far, frameOnGround())).toBeCloseTo(0.5, 2)
  })

  it('moves with the deck while it slides to another ground', () => {
    vi.spyOn(performance, 'now').mockReturnValue(5000)
    const at = Cesium.Cartesian3.fromDegrees(-122.2208, 37.7213, 1300)
    expect(shareAt(at, frameOnGround())).toBeCloseTo(1, 6)
    expect(shareAt(at, frameOnGround({ shiftStartM: 150, shiftStartMs: 5000 }))).toBeCloseTo(0.5, 6)
  })

  it('is none above clouds that come back to the stage once the rain is over', () => {
    const positionWC = Cesium.Cartesian3.fromDegrees(-122.2208, 37.7213, 5000)
    const viewer = { camera: { positionWC } } as unknown as Cesium.Viewer
    const overcast = { base: 610, thickness: 600, coverage: 1, form: 'stratocumulus' as const, capped: false }
    const inputs = { current: { staged: [] as (typeof overcast)[] } }
    const read = stageRainShare(viewer, { frame: { current: frameOnGround() }, inputs })
    expect(read(true)).toBe(1)
    expect(read(false)).toBe(1)
    inputs.current = { staged: [overcast] }
    expect(read(false)).toBe(0)
  })

  it('is whole without a frame', () => {
    expect(shareAt(Cesium.Cartesian3.fromDegrees(-122.2208, 37.7213, 5000), null)).toBe(1)
  })
})
