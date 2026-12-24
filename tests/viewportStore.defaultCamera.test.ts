import { describe, expect, it, vi } from 'vitest'

const SCENERY_CAMERA = { lat: 37.6, lon: -122.3, height: 60, heading: 90 }

vi.mock('../src/renderer/services/ModService', () => ({
  modService: {
    getDefaultCamera: () => SCENERY_CAMERA,
    get3dPosition: () => undefined,
    get2dPosition: () => undefined,
    getTowerModel: () => undefined,
  },
  getCameraPositionFromManifest: () => null,
}))
vi.mock('../src/renderer/hooks/useRemoteObservations', () => ({ requestRemoteAirportChange: () => {} }))

import { useAirportStore } from '../src/renderer/stores/airportStore'
import { useViewportStore } from '../src/renderer/stores/viewportStore'

describe('viewportStore.resetToAppDefault', () => {
  it('uses the default camera of the airport scenery', () => {
    useViewportStore.getState().setCurrentAirport('KSFO')

    useViewportStore.getState().resetToAppDefault()

    const airport = useAirportStore.getState()
    expect(airport.customTowerPosition).toEqual(SCENERY_CAMERA)
    expect(airport.customHeading).toBe(90)
    expect(airport.towerHeight).toBe(60)
    const { viewports, activeViewportId } = useViewportStore.getState()
    expect(viewports.find((viewport) => viewport.id === activeViewportId)?.cameraState.heading).toBe(90)
  })
})
