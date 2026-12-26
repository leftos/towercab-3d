import { describe, expect, it } from 'vitest'
import { readBookmark, readDefaultView, readViewportLayout } from '@/services/airportChecks'
import { createMainViewport } from '@/stores/viewport/viewportHelpers'
import type { AirportParts } from '@/types/exportImport'

/** What becomes of a field in each state; `missing` gives the stored value, or 'refused' */
interface FieldCases {
  missing: unknown
  wrongType: unknown
  outOfRange?: readonly unknown[]
  valid: readonly unknown[]
}

type Row = [name: string, value: unknown, stored: unknown]

const REFUSED = 'refused'
const ABSENT = undefined

const anyNumber: FieldCases = { missing: REFUSED, wrongType: '5', valid: [-720, 0, 0.5] }
const within = (min: number, max: number): FieldCases => ({
  missing: REFUSED,
  wrongType: String(min),
  outOfRange: [min - 0.1, max + 0.1],
  valid: [min, max],
})
const offset: FieldCases = { ...within(-10_000_000, 10_000_000), valid: [-10_000_000, 12.5] }

const VIEW: Record<string, FieldCases> = {
  heading: anyNumber,
  pitch: within(-90, 90),
  fov: within(3, 120),
  positionOffsetX: offset,
  positionOffsetY: offset,
  positionOffsetZ: offset,
}
/** Some tower positions the app ships start lower than the 500 m a user can zoom to */
const topdownAltitude: FieldCases = { missing: REFUSED, wrongType: '2000', valid: [1, 304.8, 50_000] }
/** A user's own tower position can give any altitude, so a finite one is brought to the nearer limit */
const LIMITED_ALTITUDES = [
  [60_000, 50_000],
  [0.2, 1],
  [-5, 1],
] as const
const viewMode: FieldCases = { missing: '3d', wrongType: 3, outOfRange: ['4d'], valid: ['3d', 'topdown'] }
const text: FieldCases = { missing: ABSENT, wrongType: 5, valid: ['', 'Runway 27'] }

/** Every state of every field; a number is also tried as NaN and as infinity */
function rows(fields: Record<string, FieldCases>): Row[] {
  return Object.entries(fields).flatMap(([field, { missing, wrongType, outOfRange = [], valid }]): Row[] => [
    [`${field} missing`, [field, undefined], missing],
    [`${field} of a wrong type`, [field, wrongType], REFUSED],
    ...[Number.NaN, Number.POSITIVE_INFINITY].map((value): Row => [`${field} ${value}`, [field, value], REFUSED]),
    ...outOfRange.map((value): Row => [`${field} out of range: ${value}`, [field, value], REFUSED]),
    ...valid.map((value): Row => [`${field} valid: ${value}`, [field, value], value]),
  ])
}

const at = (value: unknown, path: string): unknown =>
  path.split('.').reduce((held, name) => (held as Record<string, unknown>)[name], value)

/** A copy with the value at the path, or without the field for undefined */
function changed(value: object, path: string, next: unknown): object {
  const copy = structuredClone(value)
  const names = path.split('.')
  const last = names.pop() as string
  const holder = names.reduce((held, name) => (held as Record<string, object>)[name], copy) as Record<string, unknown>
  if (next === undefined) delete holder[last]
  else holder[last] = next
  return copy
}

const view = { heading: 5, pitch: -10, fov: 60, positionOffsetX: 1, positionOffsetY: 2, positionOffsetZ: 3 }

describe('a default view', () => {
  const base = { ...view, topdownAltitude: 3000 }
  const fields = { ...VIEW, topdownAltitude: { ...topdownAltitude, missing: ABSENT } }

  it.each(rows(fields))('%s', (_name, change, stored) => {
    const [field, value] = change as [string, unknown]
    const read = readDefaultView(changed(base, field, value))
    if (stored === REFUSED) expect(read).toBeNull()
    else expect(read).toEqual({ ...base, [field]: stored })
  })

  it.each(LIMITED_ALTITUDES)('brings a top-down altitude of %s to %s', (altitude, limited) => {
    expect(readDefaultView({ ...base, topdownAltitude: altitude })).toEqual({ ...base, topdownAltitude: limited })
  })

  it.each([null, 'x', 3, []])('refuses %s', (value) => {
    expect(readDefaultView(value)).toBeNull()
  })
})

describe('a bookmark', () => {
  const base = { ...view, name: 'Tower', viewMode: 'topdown', topdownAltitude: 3000 }
  const fields = {
    ...VIEW,
    topdownAltitude: { ...topdownAltitude, missing: 2000 },
    viewMode,
    name: text,
  }

  it.each(rows(fields))('%s', (_name, change, stored) => {
    const [field, value] = change as [string, unknown]
    const read = readBookmark(changed(base, field, value))
    if (stored === REFUSED) expect(read).toBeNull()
    else expect(read).toEqual({ ...base, [field]: stored })
  })

  it.each(LIMITED_ALTITUDES)('brings a top-down altitude of %s to %s', (altitude, limited) => {
    expect(readBookmark({ ...base, topdownAltitude: altitude })).toEqual({ ...base, topdownAltitude: limited })
  })

  it('has every field the host requires, however little of the rest it held', () => {
    expect(readBookmark({ ...view, name: null, viewMode: null, topdownAltitude: null })).toEqual({
      ...view,
      viewMode: '3d',
      topdownAltitude: 2000,
    })
  })
})

describe('a viewport', () => {
  const main = createMainViewport()
  const base = {
    id: 'inset-1',
    label: 'Runway 27',
    layout: { x: 0.25, y: 0.25, width: 0.25, height: 0.25, zIndex: 1 },
    cameraState: { ...main.cameraState, viewMode: 'topdown', followMode: 'orbit' },
  }
  const remembered = { ...view, topdownAltitude: 3000 }
  const place: FieldCases = { missing: REFUSED, wrongType: '0', outOfRange: [-0.1, 1.1], valid: [0, 0.9, 1] }
  const size: FieldCases = { missing: REFUSED, wrongType: '1', outOfRange: [-0.1, 0, 1.1], valid: [0.01, 0.9, 1] }
  const fields: Record<string, FieldCases> = {
    id: { missing: REFUSED, wrongType: 5, outOfRange: ['', 'main'], valid: ['inset-2'] },
    label: text,
    'layout.x': place,
    'layout.y': place,
    'layout.width': size,
    'layout.height': size,
    'layout.zIndex': { missing: REFUSED, wrongType: '1', outOfRange: [-1, 0.5, 3_000_000_000], valid: [0, 250] },
    ...Object.fromEntries(Object.entries(VIEW).map(([field, cases]) => [`cameraState.${field}`, cases])),
    'cameraState.viewMode': viewMode,
    'cameraState.topdownAltitude': topdownAltitude,
    'cameraState.followMode': { missing: 'tower', wrongType: 1, outOfRange: ['chase'], valid: ['tower', 'orbit'] },
    'cameraState.followZoom': within(0.5, 20),
    'cameraState.orbitDistance': within(50, 5000),
    'cameraState.orbitHeading': anyNumber,
    'cameraState.orbitPitch': within(-89, 89),
    'cameraState.followingCallsign': { missing: null, wrongType: 5, valid: [null, 'AAL123'] },
    'cameraState.cameraVersion': { missing: 0, wrongType: '1', outOfRange: [-1, 0.5], valid: [0, 7] },
    'cameraState.preFollowState': {
      missing: null,
      wrongType: 'x',
      outOfRange: [{ heading: 1, pitch: 91, fov: 60, viewMode: '3d' }],
      valid: [null, { heading: 1, pitch: 2, fov: 60, viewMode: '3d' }],
    },
    'cameraState.lookAtTarget': {
      missing: null,
      wrongType: 'x',
      outOfRange: [{ heading: 1, pitch: 91 }],
      valid: [null, { heading: 1, pitch: 2 }],
    },
    'cameraState.pendingLookAtPosition': {
      missing: null,
      wrongType: 'x',
      outOfRange: [{ lat: 91, lon: 0, altitudeFt: 0 }],
      valid: [null, { lat: 37, lon: -122, altitudeFt: 9 }],
    },
    'cameraState.savedMode3dState': {
      missing: null,
      wrongType: 'x',
      outOfRange: [{ ...remembered, fov: 0 }],
      valid: [null, remembered],
    },
    'cameraState.savedMode2dState': {
      missing: null,
      wrongType: 'x',
      outOfRange: [{ ...remembered, topdownAltitude: '3000' }],
      valid: [null, remembered],
    },
  }
  const readInset = (inset: object) => readViewportLayout({ viewports: [main, inset], activeViewportId: 'main' })

  it.each(rows(fields))('%s', (_name, change, stored) => {
    const [field, value] = change as [string, unknown]
    const read = readInset(changed(base, field, value))
    if (stored === REFUSED) {
      expect(read).toBeNull()
      return
    }
    const inset = read?.viewports?.[1] as object
    expect(at(inset, field)).toEqual(stored)
    expect(changed(inset, field, 'same')).toEqual(changed(base, field, 'same'))
  })

  it('may run past the right and the bottom edge, as the smallest size does in a narrow window', () => {
    const layout = { ...base.layout, x: 0.74, width: 0.286, y: 0.9, height: 0.25 }
    expect(readInset({ ...base, layout })?.viewports?.[1]).toEqual({ ...base, layout })
  })

  it.each(LIMITED_ALTITUDES)('brings a top-down altitude of %s to %s, a remembered one too', (altitude, limited) => {
    const camera = (topdownAltitude: number) => ({
      ...base.cameraState,
      topdownAltitude,
      savedMode3dState: { ...remembered, topdownAltitude },
      savedMode2dState: { ...remembered, topdownAltitude },
    })
    expect(readInset({ ...base, cameraState: camera(altitude) })?.viewports?.[1]).toEqual({
      ...base,
      cameraState: camera(limited),
    })
  })

  it.each<[string, AirportParts['activeViewportId'] | null, string]>([
    ['of the inset', 'inset-1', 'inset-1'],
    ['of no viewport', 'gone', 'main'],
    ['that is missing', undefined, 'main'],
    ['that is null', null, 'main'],
  ])('takes an active id %s', (_name, activeViewportId, stored) => {
    const parts = { viewports: [main, base], activeViewportId } as AirportParts
    expect(readViewportLayout(parts)?.activeViewportId).toBe(stored)
  })

  it('refuses an active id that is no text', () => {
    expect(readViewportLayout({ viewports: [main], activeViewportId: 5 } as unknown as AirportParts)).toBeNull()
  })
})
