import { Cartesian3 } from 'cesium'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const page = vi.hoisted(() => ({ isInset: false }))
vi.mock('@/utils/tauriApi', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/utils/tauriApi')>()),
  isInsetContext: () => page.isInset,
}))

import { useAirportStore } from '@/stores/airportStore'
import { pressActiveBinoculars, pressBinoculars, releaseBinoculars, scaleActiveStrength } from '@/stores/binocularPress'
import { isZoomed, useBinocularStore } from '@/stores/binocularStore'
import { useSettingsStore } from '@/stores/settingsStore'
import { useTowerPositioningStore } from '@/stores/towerPositioningStore'
import { useUIFeedbackStore } from '@/stores/uiFeedbackStore'
import { useViewportStore } from '@/stores/viewportStore'
import type { Airport, ViewportCameraState } from '@/types'

const zoom = () => useBinocularStore.getState()
const kept = () => useSettingsStore.getState().camera.binocularStrength
const AHEAD = new Cartesian3(1, 0, 0)
const press = (at: number) => pressBinoculars('main', at, () => AHEAD)

function setCamera(camera: Partial<ViewportCameraState>): void {
  useViewportStore.setState((state) => ({
    viewports: state.viewports.map((v) => ({ ...v, cameraState: { ...v.cameraState, ...camera } })),
  }))
}

beforeEach(() => {
  page.isInset = false
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  useBinocularStore.setState(useBinocularStore.getInitialState(), true)
  useViewportStore.setState(useViewportStore.getInitialState(), true)
  useUIFeedbackStore.setState(useUIFeedbackStore.getInitialState(), true)
  useTowerPositioningStore.setState({ isActive: false })
  useAirportStore.setState({ currentAirport: { icao: 'KSFO' } as Airport })
  useSettingsStore.getState().updateCameraSettings({ binocularStrength: 7 })
})

describe('a press and its release', () => {
  it('zooms while it is held', () => {
    press(1000)
    expect(zoom().hold).toBe('held')
    releaseBinoculars(1250)
    expect(zoom().hold).toBeNull()
  })

  it('keeps the zoom after a tap, until the next press', () => {
    press(1000)
    releaseBinoculars(1249)
    expect(zoom().hold).toBe('latched')
    press(5000)
    releaseBinoculars(5010)
    expect(zoom().hold).toBeNull()
  })

  it('ends a hold whose release was never heard at the next press', () => {
    press(1000)
    press(9000)
    expect(zoom().hold).toBeNull()
  })

  it('opens again while the zoom is still closing', () => {
    press(1000)
    zoom().setProgress(1)
    releaseBinoculars(2000)
    zoom().setProgress(0.5)
    press(2050)
    expect(zoom()).toMatchObject({ hold: 'held', progress: 0.5 })
  })
})

describe('what it aims at', () => {
  it('is the followed aircraft, wherever the pointer is', () => {
    setCamera({ followingCallsign: 'UAL3' })
    press(0)
    expect(zoom()).toMatchObject({ callsign: 'UAL3', direction: null })
  })

  it('is the point under the pointer with none followed', () => {
    press(0)
    expect(zoom()).toMatchObject({ callsign: null, direction: AHEAD })
  })
})

describe('where it is refused', () => {
  it.each([
    ['on the globe with nothing followed', () => useAirportStore.setState({ currentAirport: null })],
    ['in the tower positioning wizard', () => useTowerPositioningStore.setState({ isActive: true })],
    ['under a modal', () => useUIFeedbackStore.getState().pushModal()],
    ['while the main view flies', () => useViewportStore.getState().beginMainFlight('airport')],
  ])('%s', (_name, prepare) => {
    prepare()
    press(0)
    expect(isZoomed(zoom())).toBe(false)
  })

  it('not on the globe while an aircraft is followed, nor in the top-down view', () => {
    setCamera({ viewMode: 'topdown' })
    press(0)
    expect(zoom().hold).toBe('held')
    zoom().cut()
    useAirportStore.setState({ currentAirport: null })
    setCamera({ followingCallsign: 'UAL3', followMode: 'orbit' })
    press(0)
    expect(zoom().hold).toBe('held')
  })
})

describe('the strength', () => {
  it('changes from 3 to 20 times while looking, and the last value is kept', () => {
    press(0)
    expect(zoom().strength).toBe(7)
    zoom().scaleStrength(100)
    expect(zoom().strength).toBe(20)
    zoom().scaleStrength(0.001)
    expect(zoom().strength).toBe(3)
    zoom().scaleStrength(1.5)
    zoom().close()
    expect(kept()).toBe(4.5)
  })

  it("is not kept when it was only the narrow view's own", () => {
    setCamera({ fov: 5 })
    press(0)
    expect(zoom().strength).toBeCloseTo(12, 10)
    zoom().close()
    expect(kept()).toBe(7)
  })

  it('is kept when the zoom ends at once', () => {
    press(0)
    zoom().scaleStrength(2)
    zoom().cut()
    expect(kept()).toBe(14)
    expect(zoom()).toMatchObject({ hold: null, progress: 0 })
  })

  it('stays the same while the zoom closes', () => {
    press(0)
    zoom().setProgress(1)
    zoom().close()
    zoom().scaleStrength(2)
    expect(zoom().strength).toBe(7)
  })

  it('of an inset starts at the kept one, and a change stays in the inset', () => {
    page.isInset = true
    press(0)
    expect(zoom().strength).toBe(7)
    zoom().scaleStrength(2)
    zoom().close()
    expect(kept()).toBe(7)
    zoom().cut()
    press(0)
    expect(zoom().strength).toBe(14)
  })

  it.each([
    [1, 3],
    [12.5, 12.5],
    [50, 20],
  ])('%s is stored as %s', (given, stored) => {
    useSettingsStore.getState().updateCameraSettings({ binocularStrength: given })
    expect(kept()).toBe(stored)
  })
})

describe('the buttons of the main window', () => {
  it('zoom the main view on its middle', () => {
    pressActiveBinoculars(0)
    expect(zoom()).toMatchObject({ hold: 'held', direction: null, insetRequest: null })
  })

  it('ask an active inset instead', () => {
    const id = useViewportStore.getState().addViewport()
    useViewportStore.getState().setActiveViewport(id)
    pressActiveBinoculars(40)
    expect(zoom().hold).toBeNull()
    expect(zoom().insetRequest).toEqual({ viewportId: id, request: { action: 'press', at: 40 } })
    zoom().reportInset(id, true)
    scaleActiveStrength(1.2)
    expect(zoom().insetRequest).toEqual({ viewportId: id, request: { action: 'strength', factor: 1.2 } })
  })
})
