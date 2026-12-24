import * as Cesium from 'cesium'
import { describe, expect, it, vi } from 'vitest'
import { filterAircraftForRendering } from '@/hooks/useRenderCulling'
import type { InterpolatedAircraftState } from '@/types/vatsim'

// The tests pass both culling limits explicitly; the store only supplies the defaults.
vi.mock('@/stores/settingsStore', () => ({
  useSettingsStore: {
    getState: () => ({
      aircraft: { maxAircraftDisplay: 200 },
      memory: { aircraftDataRadiusNM: 100 },
    }),
  },
}))

const EARTH_RADIUS_NM = 3440.065
const KM_PER_NM = 1.852
const FOV_60_DEG = Math.PI / 3
const FOV_16_DEG = (16 * Math.PI) / 180

/** Longitude in degrees at the equator that sits the given distance due east of the camera at 0/0. */
function longitudeForKm(km: number): number {
  return (km / KM_PER_NM / EARTH_RADIUS_NM) * (180 / Math.PI)
}

function aircraftAtKm(...entries: Array<[string, number]>): Map<string, InterpolatedAircraftState> {
  const map = new Map<string, InterpolatedAircraftState>()
  for (const [callsign, km] of entries) {
    map.set(callsign, {
      callsign,
      interpolatedLatitude: 0,
      interpolatedLongitude: longitudeForKm(km),
      interpolatedAltitude: 100,
    } as unknown as InterpolatedAircraftState)
  }
  return map
}

interface FakeViewerOptions {
  fovRadians?: number
  frameNumber?: number
  cullingVolume?: { computeVisibility: (sphere: Cesium.BoundingSphere) => Cesium.Intersect }
}

function fakeViewer({
  fovRadians = FOV_60_DEG,
  frameNumber = 1,
  cullingVolume,
}: FakeViewerOptions = {}): Cesium.Viewer {
  return {
    camera: {
      positionCartographic: { latitude: 0, longitude: 0 },
      frustum: { fov: fovRadians },
    },
    scene: { frameState: { frameNumber, cullingVolume } },
  } as unknown as Cesium.Viewer
}

function render(
  viewer: Cesium.Viewer,
  aircraft: Map<string, InterpolatedAircraftState>,
  options: { maxAircraft?: number; renderRadiusNM?: number; alwaysInclude?: string | null } = {},
) {
  return filterAircraftForRendering({
    viewer,
    interpolatedAircraft: aircraft,
    maxAircraft: options.maxAircraft ?? 200,
    renderRadiusNM: options.renderRadiusNM ?? 100,
    alwaysInclude: options.alwaysInclude ?? null,
  })
}

function keys(map: Map<string, InterpolatedAircraftState>): string[] {
  return [...map.keys()].sort()
}

describe('filterAircraftForRendering', () => {
  it('keeps the label of an aircraft too small to draw and drops its model', () => {
    const result = render(fakeViewer(), aircraftAtKm(['FAR', 30], ['NEAR', 2]))
    expect(result.labelAircraft.has('FAR')).toBe(true)
    expect(result.filteredAircraft.has('FAR')).toBe(false)
    expect(result.labelAircraft.has('NEAR')).toBe(true)
    expect(result.filteredAircraft.has('NEAR')).toBe(true)
  })

  it('keeps the label and model of a followed aircraft too small to draw', () => {
    const result = render(fakeViewer(), aircraftAtKm(['FOLLOWED', 30]), { alwaysInclude: 'FOLLOWED' })
    expect(result.labelAircraft.has('FOLLOWED')).toBe(true)
    expect(result.filteredAircraft.has('FOLLOWED')).toBe(true)
  })

  it('takes the closest aircraft up to the max count for both labels and models', () => {
    const result = render(fakeViewer(), aircraftAtKm(['THIRTY', 30], ['TWO', 2], ['THREE', 3], ['ONE', 1]), {
      maxAircraft: 2,
    })
    expect(keys(result.labelAircraft)).toEqual(['ONE', 'TWO'])
    expect(keys(result.filteredAircraft)).toEqual(['ONE', 'TWO'])
  })

  it('keeps the followed aircraft among the closest max count for labels', () => {
    const result = render(fakeViewer(), aircraftAtKm(['FOLLOWED', 30], ['TWO', 2], ['THREE', 3], ['ONE', 1]), {
      maxAircraft: 2,
      alwaysInclude: 'FOLLOWED',
    })
    expect(keys(result.labelAircraft)).toEqual(['FOLLOWED', 'ONE'])
    expect(keys(result.filteredAircraft)).toEqual(['FOLLOWED', 'ONE'])
  })

  it('drops an aircraft outside the radius or outside the frustum from both maps', () => {
    const outsideRadius = render(fakeViewer(), aircraftAtKm(['OUT', 300], ['NEAR', 2]))
    expect(outsideRadius.labelAircraft.has('OUT')).toBe(false)
    expect(outsideRadius.filteredAircraft.has('OUT')).toBe(false)
    expect(outsideRadius.labelAircraft.has('NEAR')).toBe(true)

    const outsideFrustumViewer = fakeViewer({
      cullingVolume: { computeVisibility: () => Cesium.Intersect.OUTSIDE },
    })
    const outsideFrustum = render(outsideFrustumViewer, aircraftAtKm(['NEAR', 2]))
    expect(outsideFrustum.labelAircraft.has('NEAR')).toBe(false)
    expect(outsideFrustum.filteredAircraft.has('NEAR')).toBe(false)
  })

  it('keeps the followed aircraft outside the radius or outside the frustum in both maps', () => {
    const outsideRadius = render(fakeViewer(), aircraftAtKm(['FOLLOWED', 300]), { alwaysInclude: 'FOLLOWED' })
    expect(outsideRadius.labelAircraft.has('FOLLOWED')).toBe(true)
    expect(outsideRadius.filteredAircraft.has('FOLLOWED')).toBe(true)

    const outsideFrustumViewer = fakeViewer({
      cullingVolume: { computeVisibility: () => Cesium.Intersect.OUTSIDE },
    })
    const outsideFrustum = render(outsideFrustumViewer, aircraftAtKm(['FOLLOWED', 2]), { alwaysInclude: 'FOLLOWED' })
    expect(outsideFrustum.labelAircraft.has('FOLLOWED')).toBe(true)
    expect(outsideFrustum.filteredAircraft.has('FOLLOWED')).toBe(true)
  })

  it('shows a farther model through a narrower view', () => {
    const result = render(fakeViewer({ fovRadians: FOV_16_DEG }), aircraftAtKm(['FAR', 30]))
    expect(result.labelAircraft.has('FAR')).toBe(true)
    expect(result.filteredAircraft.has('FAR')).toBe(true)
  })

  it('returns the same result for the same frame and aircraft map', () => {
    const viewer = fakeViewer({ frameNumber: 7 })
    const aircraft = aircraftAtKm(['NEAR', 2])
    const first = render(viewer, aircraft)
    const second = render(viewer, aircraft)
    expect(second).toBe(first)
  })

  it('recomputes for a new frame number on the same aircraft map', () => {
    const aircraft = aircraftAtKm(['NEAR', 2])
    const first = render(fakeViewer({ frameNumber: 7 }), aircraft)
    const second = render(fakeViewer({ frameNumber: 8 }), aircraft)
    expect(second).not.toBe(first)
    expect(keys(second.labelAircraft)).toEqual(['NEAR'])
    expect(keys(second.filteredAircraft)).toEqual(['NEAR'])
  })
})
