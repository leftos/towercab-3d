import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { PlaybackMode } from '@/types/replay'

const fakes = vi.hoisted(() => ({
  replay: { playbackMode: 'live' as PlaybackMode },
  dataSource: 'vatsim' as 'vatsim' | 'realtraffic',
  vnasState: 'disconnected',
  showWeatherEffects: false,
  airport: null as object | null,
}))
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
  geoidService: {
    ellipsoidalToMsl: (_lat: number, _lon: number, height: number) => height,
    mslToEllipsoidal: (_lat: number, _lon: number, height: number) => height,
  },
}))
vi.mock('@/stores/aircraftFilterStore', () => ({ useAircraftFilterStore: fakeStore({ searchQuery: '' }) }))
vi.mock('@/stores/airportStore', () => ({
  useAirportStore: fakeStore({
    get currentAirport() {
      return fakes.airport
    },
    towerHeight: 30,
    customTowerPosition: null,
  }),
}))
vi.mock('@/stores/globalSettingsStore', () => ({
  useGlobalSettingsStore: fakeStore({
    get realtraffic() {
      return { dataSource: fakes.dataSource }
    },
  }),
}))
vi.mock('@/stores/replayStore', () => ({ useReplayStore: fakeStore(fakes.replay) }))
vi.mock('@/stores/runwayStore', () => ({ useRunwayStore: fakeStore({ isLoaded: false }) }))
vi.mock('@/stores/settingsStore', () => ({
  useSettingsStore: fakeStore({
    ui: { showAircraftPanel: true, aircraftPanelWidth: 300, aircraftPanelHeight: 0, aircraftPanelDockSide: 'right' },
    get weather() {
      return { showWeatherEffects: fakes.showWeatherEffects }
    },
    aircraft: { pinFollowedAircraftToTop: false },
  }),
}))
vi.mock('@/stores/viewportStore', () => ({ useViewportStore: fakeStore({}) }))
vi.mock('@/stores/vnasStore', () => ({
  useVnasStore: fakeStore({
    get status() {
      return { state: fakes.vnasState }
    },
  }),
}))

import AircraftPanel, { FILTER_TITLES } from '@/components/UI/AircraftPanel'

beforeEach(() => {
  fakes.replay.playbackMode = 'live'
  Object.assign(fakes, { dataSource: 'vatsim', vnasState: 'disconnected', showWeatherEffects: false, airport: null })
})

it.each([
  { playbackMode: 'live' as const, dots: 2 },
  { playbackMode: 'imported' as const, dots: 2 },
  { playbackMode: 'replay' as const, dots: 0 },
])('of two rows, $dots show the display delay in the mode $playbackMode', ({ playbackMode, dots }) => {
  fakes.replay.playbackMode = playbackMode
  const markup = renderToStaticMarkup(createElement(AircraftPanel))
  expect(markup.match(/NEAR\d/g), 'rows').toEqual(['NEAR1', 'NEAR2'])
  expect(markup.match(/class="live-indicator"/g) ?? [], 'dots').toHaveLength(dots)
  expect(markup.match(/1\.5 s\b/g) ?? [], 'display delays').toHaveLength(dots)
})

it.each([
  { dataSource: 'vatsim' as const, vnasState: 'disconnected', badge: 'fallback' },
  { dataSource: 'vatsim' as const, vnasState: 'connected', badge: 'live' },
  { dataSource: 'realtraffic' as const, vnasState: 'disconnected', badge: undefined },
  { dataSource: 'realtraffic' as const, vnasState: 'connected', badge: undefined },
])('shows the badge $badge for the source $dataSource with vNAS $vnasState', ({ badge, ...source }) => {
  Object.assign(fakes, source)
  const markup = renderToStaticMarkup(createElement(AircraftPanel))
  expect(markup.match(/class="data-source-badge (\w+)"/)?.[1]).toBe(badge)
})

describe('the title of a filter', () => {
  /** The titles of the Visible and the airport filter, and whether each can be pressed */
  function filters() {
    const markup = renderToStaticMarkup(createElement(AircraftPanel)).replaceAll('&#x27;', "'")
    return [...markup.matchAll(/<button[^>]*class="filter-btn[^>]*>/g)].map(([button]) => ({
      title: button.match(/title="([^"]*)"/)?.[1],
      disabled: button.includes('disabled=""'),
    }))
  }

  it('gives the reason while the filter is disabled', () => {
    expect(filters()).toEqual([
      { title: FILTER_TITLES.visible.disabled, disabled: true },
      { title: FILTER_TITLES.airport.disabled, disabled: true },
    ])
  })

  it('says what the filter does otherwise', () => {
    fakes.showWeatherEffects = true
    fakes.airport = { icao: 'KOAK', lat: 37.72, lon: -122.22, elevation: 9 }

    expect(filters()).toEqual([
      { title: FILTER_TITLES.visible.enabled, disabled: false },
      { title: FILTER_TITLES.airport.enabled, disabled: false },
    ])
  })
})
