import { describe, expect, it } from 'vitest'
import type { Airport } from '@/types/airport'
import type { View3dPosition } from '@/types/mod'
import { applyPositionOffsets, type GeoPosition, type PositionOffset } from '@/utils/cameraGeometry'
import {
  getTowerPosition,
  heightAboveGround,
  heightOverField,
  insetTowerHeight,
  moveOffset,
  moveTopdownOffset,
  resolveCameraPoint,
  resolveGroundHeight,
  type TowerView,
} from '@/utils/towerHeight'

const FIELD = 31.5

describe('heightAboveGround', () => {
  it('is the inverse of heightOverField', () => {
    const camera = { ...EYES.KSFO, height: 21.4 }
    const airport = airportOf('KSFO')
    const aboveGround = heightAboveGround(camera, airport, 3.7)

    expect(heightOverField({ ...camera, heightAboveGround: aboveGround }, airport, 3.7)).toBeCloseTo(21.4)
  })
})

describe('resolveGroundHeight', () => {
  it('takes the sampled terrain height when there is one', () => {
    expect(resolveGroundHeight(12.25, 14, FIELD)).toBe(12.25)
  })

  it('takes a sampled height of 0 rather than skipping it', () => {
    expect(resolveGroundHeight(0, 14, FIELD)).toBe(0)
  })

  it('falls back to the globe height when the sample has none', () => {
    expect(resolveGroundHeight(undefined, 14, FIELD)).toBe(14)
    expect(resolveGroundHeight(Number.NaN, 14, FIELD)).toBe(14)
  })

  it('falls back to the field elevation when neither terrain source has a height', () => {
    expect(resolveGroundHeight(undefined, undefined, FIELD)).toBe(FIELD)
    expect(resolveGroundHeight(Number.NaN, Number.POSITIVE_INFINITY, FIELD)).toBe(FIELD)
  })
})

const NONE: PositionOffset = { x: 0, y: 0, z: 0 }
const SAVED: PositionOffset = { x: 12, y: -7, z: -30 }

/** The points the saved views of four corrected airports were saved from */
const ORIGINS: Record<string, { lat: number; lon: number; height: number }> = {
  KAPA: { lat: 39.57513333333333, lon: -104.84514999999999, height: 53.3 },
  KBIL: { lat: 45.803755555555554, lon: -108.5397611111111, height: 40.2 },
  KSFO: { lat: 37.61578055555556, lon: -122.38382777777778, height: 74.7 },
  KTVL: { lat: 38.89526111111111, lon: -119.99819722222222, height: 20.7 },
}

/** The measured eyes of the same airports */
const EYES: Record<string, { lat: number; lon: number; height: number }> = {
  KAPA: { lat: 39.575146, lon: -104.84512, height: 21.4 },
  KBIL: { lat: 45.803738, lon: -108.539728, height: 7.9 },
  KSFO: { lat: 37.615882, lon: -122.383769, height: 62.5 },
  KTVL: { lat: 38.895262, lon: -119.998198, height: 25.6 },
}

function airportOf(icao: string): Airport {
  return { icao, iata: '', name: icao, city: '', state: '', country: 'US', elevation: 3581, lat: 45, lon: -108, tz: '' }
}

function correctedView(icao: string): TowerView {
  const position: View3dPosition = { ...EYES[icao], viewOrigin: ORIGINS[icao] }
  return { airport: airportOf(icao), towerHeight: position.height, position }
}

function withoutOrigin(view: TowerView): TowerView {
  if (!view.position) return view
  const { lat, lon, height } = view.position
  return { ...view, position: { lat, lon, height } }
}

function eyeOf(view: TowerView): GeoPosition {
  return getTowerPosition(view.airport, view.towerHeight, view.position ?? undefined)
}

/** Within a millimetre: 1e-9 degrees is about 0.1 mm */
function expectSamePoint(actual: GeoPosition, expected: GeoPosition): void {
  expect(Math.abs(actual.latitude - expected.latitude)).toBeLessThan(5e-9)
  expect(Math.abs(actual.longitude - expected.longitude)).toBeLessThan(5e-9)
  expect(Math.abs(actual.height - expected.height)).toBeLessThan(0.001)
}

describe('resolveCameraPoint', () => {
  it.each(Object.entries(ORIGINS))('puts a view saved at %s where it was saved', (icao, origin) => {
    const view = correctedView(icao)
    const saved = applyPositionOffsets(getTowerPosition(view.airport, origin.height, origin), SAVED)

    expectSamePoint(resolveCameraPoint(view, SAVED), saved)
  })

  it.each(Object.keys(ORIGINS))('puts a view without offsets at the corrected eye of %s', (icao) => {
    const view = correctedView(icao)

    expect(resolveCameraPoint(view, NONE)).toEqual(eyeOf(view))
  })

  it.each([
    { x: 1, y: 0, z: 0 },
    { x: 0, y: 1, z: 0 },
    { x: 0, y: 0, z: 1 },
    { x: 1e-9, y: 0, z: 0 },
  ])('counts from the view origin when any axis is set: %o', (offset) => {
    const view = correctedView('KBIL')
    const origin = getTowerPosition(view.airport, ORIGINS.KBIL.height, ORIGINS.KBIL)

    expect(resolveCameraPoint(view, offset)).toEqual(applyPositionOffsets(origin, offset))
  })

  it.each([NONE, SAVED])('counts from the tower point when it has no view origin: %o', (offset) => {
    const view = withoutOrigin(correctedView('KBIL'))

    expect(resolveCameraPoint(view, offset)).toEqual(applyPositionOffsets(eyeOf(view), offset))
  })

  it.each([NONE, SAVED])("counts from the airport's centre without a tower point: %o", (offset) => {
    const view: TowerView = { airport: airportOf('KXYZ'), towerHeight: 30, position: null }

    expect(resolveCameraPoint(view, offset)).toEqual(applyPositionOffsets(eyeOf(view), offset))
  })
})

describe('moveOffset', () => {
  it.each(Object.keys(ORIGINS))('moves 5 m up from the corrected eye of %s', (icao) => {
    const view = correctedView(icao)
    const eye = eyeOf(view)

    const moved = resolveCameraPoint(view, moveOffset(view, NONE, { x: 0, y: 0, z: 5 }))

    expectSamePoint(moved, { ...eye, height: eye.height + 5 })
  })

  it('comes back to the corrected eye after moving out and back', () => {
    const view = correctedView('KSFO')
    const out = moveOffset(view, NONE, { x: 31.7, y: -12.3, z: 4.1 })
    const back = moveOffset(view, out, { x: -31.7, y: 12.3, z: -4.1 })

    expectSamePoint(resolveCameraPoint(view, back), eyeOf(view))
  })

  it('adds to a saved offset as it is', () => {
    expect(moveOffset(correctedView('KBIL'), SAVED, { x: 1, y: 2, z: 3 })).toEqual({ x: 13, y: -5, z: -27 })
  })

  it('leaves an untouched view untouched when it moves by nothing', () => {
    expect(moveOffset(correctedView('KBIL'), NONE, NONE)).toEqual(NONE)
  })

  it('starts from 0 without a view origin, and without a tower', () => {
    const move = { x: 1, y: 2, z: 3 }

    expect(moveOffset(withoutOrigin(correctedView('KBIL')), NONE, move)).toEqual(move)
    expect(moveOffset(null, NONE, move)).toEqual(move)
  })

  it('stands at the corrected eye again after a reset', () => {
    const view = correctedView('KBIL')
    const moved = moveOffset(view, NONE, { x: 0, y: 0, z: 5 })

    expect(resolveCameraPoint(view, moved)).not.toEqual(eyeOf(view))
    expect(resolveCameraPoint(view, NONE)).toEqual(eyeOf(view))
  })
})

describe('moveTopdownOffset', () => {
  it('starts from the corrected eye and leaves the height offset alone', () => {
    const view = correctedView('KBIL')
    const moved = moveTopdownOffset(view, { x: 0, y: 0, z: 4 }, { x: 9, y: 0, z: 0 })

    const { latitude, longitude, height } = eyeOf(view)
    const east = applyPositionOffsets({ latitude, longitude, height }, { x: 9, y: 0, z: 0 })
    const centre = resolveCameraPoint(view, { ...moved, z: 0 })
    expect(moved.z).toBe(4)
    expect(Math.abs(centre.latitude - east.latitude)).toBeLessThan(5e-9)
    expect(Math.abs(centre.longitude - east.longitude)).toBeLessThan(5e-9)
  })

  it('leaves the centre untouched when it only moves up', () => {
    expect(moveTopdownOffset(correctedView('KBIL'), NONE, { x: 0, y: 0, z: 5 })).toEqual({ x: 0, y: 0, z: 5 })
  })
})

describe('insetTowerHeight', () => {
  const EYE_AT = { lat: 45.803738, lon: -108.539728, height: 7.9 }

  it("takes the view origin's height where the position has one", () => {
    expect(insetTowerHeight(7.9, { ...EYE_AT, viewOrigin: { ...EYE_AT, height: 40.2 } })).toBe(40.2)
  })

  it('takes the tower height for a position without a view origin', () => {
    expect(insetTowerHeight(7.9, EYE_AT)).toBe(7.9)
  })

  it('takes the tower height without a position', () => {
    expect(insetTowerHeight(7.9, null)).toBe(7.9)
  })
})
