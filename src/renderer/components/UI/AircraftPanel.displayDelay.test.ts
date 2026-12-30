import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it, vi } from 'vitest'
import type { PlaybackMode } from '@/types/replay'

const fakes = vi.hoisted(() => ({ replay: { playbackMode: 'live' as PlaybackMode } }))
const fakeStore = vi.hoisted(() => (state: Record<string, unknown>) => {
  const hook = <T>(selector: (snapshot: Record<string, unknown>) => T): T => selector(state)
  return Object.assign(hook, { getState: () => state })
})

vi.mock('@/hooks/useActiveViewportCamera', () => ({ selectViewportCameraState: () => undefined }))
vi.mock('@/hooks/useAircraftInterpolation', () => ({ useAircraftInterpolation: () => new Map() }))
vi.mock('@/hooks/useAircraftFiltering', () => ({
  useAircraftFiltering: () => ({
    filtered: ['NEAR1', 'NEAR2'].map((callsign) => ({
      callsign,
      aircraftType: 'B738',
      interpolatedLatitude: 37.7,
      interpolatedLongitude: -122.2,
      interpolatedAltitude: 10,
      reportedAltitude: 10,
      interpolatedGroundspeed: 0,
      interpolatedHeading: 90,
      distance: 1,
      departure: null,
      arrival: null,
      displayDelay: 1500,
    })),
    referencePoint: { lat: 37.71, lon: -122.2, elevationMeters: 0 },
  }),
}))
vi.mock('@/hooks/useAircraftPanelDrag', () => ({
  useAircraftPanelDrag: () => ({ position: { x: 0, y: 0 }, isDragging: false, handlers: {} }),
}))
vi.mock('@/hooks/useTabletDockBehavior', () => ({ markAircraftPanelDockUserOverride: () => {} }))
vi.mock('@/services/GeoidService', () => ({
  geoidService: { ellipsoidalToMsl: (_lat: number, _lon: number, height: number) => height },
}))
vi.mock('@/stores/aircraftFilterStore', () => ({ useAircraftFilterStore: fakeStore({ searchQuery: '' }) }))
vi.mock('@/stores/airportStore', () => ({
  useAirportStore: fakeStore({ currentAirport: null, towerHeight: 30, customTowerPosition: null }),
}))
vi.mock('@/stores/replayStore', () => ({ useReplayStore: fakeStore(fakes.replay) }))
vi.mock('@/stores/runwayStore', () => ({ useRunwayStore: fakeStore({ isLoaded: false }) }))
vi.mock('@/stores/settingsStore', () => ({
  useSettingsStore: fakeStore({
    ui: { showAircraftPanel: true, aircraftPanelWidth: 300, aircraftPanelHeight: 0, aircraftPanelDockSide: 'right' },
    weather: { showWeatherEffects: false },
    aircraft: { pinFollowedAircraftToTop: false },
  }),
}))
vi.mock('@/stores/viewportStore', () => ({ useViewportStore: fakeStore({}) }))
vi.mock('@/stores/vnasStore', () => ({ useVnasStore: fakeStore({ status: { state: 'disconnected' } }) }))

import AircraftPanel from '@/components/UI/AircraftPanel'

it.each([
  { playbackMode: 'live' as const, dots: 2 },
  { playbackMode: 'imported' as const, dots: 2 },
  { playbackMode: 'replay' as const, dots: 0 },
])('of two rows, $dots show the display delay in the mode $playbackMode', ({ playbackMode, dots }) => {
  fakes.replay.playbackMode = playbackMode
  const markup = renderToStaticMarkup(createElement(AircraftPanel))
  expect(markup.match(/NEAR\d/g), 'rows').toEqual(['NEAR1', 'NEAR2'])
  expect(markup.match(/class="live-indicator"/g) ?? [], 'dots').toHaveLength(dots)
  expect(markup.match(/1\.5s/g) ?? [], 'display delays').toHaveLength(dots)
})
