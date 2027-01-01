import { describe, expect, it } from 'vitest'
import { TOPDOWN_ALTITUDE_DEFAULT } from '@/constants'
import { DEFAULT_GLOBAL_SETTINGS, type GlobalAirportViewportConfig, type GlobalSettings } from '@/types'
import { changesSince, withAcknowledged } from './settingsChanges'

const withAirports = (airportConfigs: Record<string, GlobalAirportViewportConfig>): GlobalSettings => ({
  ...DEFAULT_GLOBAL_SETTINGS,
  viewports: { ...DEFAULT_GLOBAL_SETTINGS.viewports, airportConfigs },
})

const view = { heading: 10, pitch: -5, fov: 60, positionOffsetX: 0, positionOffsetY: 0, positionOffsetZ: 0 }
const bookmark = { ...view, viewMode: '3d' as const, topdownAltitude: 3000 }

describe('changesSince', () => {
  const held = withAirports({ KOAK: { default3d: view, datablockPosition: 7, bookmarks: { 5: bookmark } }, KSFO: {} })

  it('finds nothing in an equal copy', () => {
    expect(changesSince(held, structuredClone(held))).toBeNull()
  })

  it('takes no airport, part or value the page does not hold for a change', () => {
    const { disabledMods: _, ...partial } = withAirports({ KOAK: { datablockPosition: 7 } })
    expect(changesSince(held, partial as GlobalSettings)).toBeNull()
    expect(
      changesSince(held, withAirports({ KOAK: { ...held.viewports.airportConfigs.KOAK, default3d: undefined } })),
    ).toBeNull()
  })

  it('takes the altitude filled in for an older bookmark for no change', () => {
    const { topdownAltitude: _, ...older } = bookmark
    const known = withAirports({ KOAK: { bookmarks: { 5: older } } })
    const filled = { ...older, topdownAltitude: TOPDOWN_ALTITUDE_DEFAULT }
    expect(changesSince(known, withAirports({ KOAK: { bookmarks: { 5: filled } } }))).toBeNull()
    expect(changesSince(known, withAirports({ KOAK: { bookmarks: { 5: { ...filled, name: 'ramp' } } } }))).toEqual({
      viewports: { airportConfigs: { KOAK: { bookmarks: { 5: { name: 'ramp' } } } } },
    })
  })

  it('sends no view of an older version', () => {
    const inset = { id: 'inset-1', layout: { x: 0, y: 0, width: 1, height: 1, zIndex: 1 } }
    const current = withAirports({ KOAK: { ...held.viewports.airportConfigs.KOAK, insets: [inset as never] } })
    expect(changesSince(held, current)).toBeNull()
  })
})

describe('withAcknowledged', () => {
  it('leaves what it was given as it was', () => {
    const known = withAirports({ KOAK: { bookmarks: { 5: bookmark, 6: bookmark } } })
    const before = structuredClone(known)
    withAcknowledged(known, {
      viewports: { airportConfigs: { KOAK: { bookmarks: { 5: null, 6: { name: 'gate' } } } } },
    })
    expect(known).toEqual(before)
  })
})
