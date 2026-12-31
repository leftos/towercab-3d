import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('react', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react')>()),
  ...(await import('@/hooks/hookRenderer.testing')).reactFake,
}))

import { hookState } from '@/hooks/hookRenderer.testing'
import { readBinocularRequest, useBinocularReport, useInsetBinoculars } from '@/hooks/useInsetBinoculars'
import { modService } from '@/services/ModService'
import { useBinocularStore } from '@/stores/binocularStore'
import { useDatablockPositionStore } from '@/stores/datablockPositionStore'
import { useUIFeedbackStore } from '@/stores/uiFeedbackStore'
import { useViewportStore } from '@/stores/viewportStore'

const zoom = () => useBinocularStore.getState()
const send = vi.fn()
const iframe = {} as HTMLIFrameElement
const CLOSE = ['binoculars', { action: 'close' }]
let listeners: Map<string, (event: Record<string, unknown>) => void>

function render(isReady = true): void {
  hookState.begin()
  // biome-ignore lint/correctness/useHookAtTopLevel: driven by the minimal renderer above, one render per call
  useInsetBinoculars('inset-1', isReady, send, { current: iframe })
  hookState.runEffects()
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.useFakeTimers()
  listeners = new Map()
  for (const name of ['HTMLInputElement', 'HTMLTextAreaElement', 'HTMLSelectElement']) vi.stubGlobal(name, class {})
  vi.stubGlobal('document', { activeElement: null })
  vi.stubGlobal('window', {
    location: { search: '' },
    addEventListener: (name: string, listener: (event: Record<string, unknown>) => void) =>
      listeners.set(name, listener),
    removeEventListener: (name: string) => listeners.delete(name),
  })
  useDatablockPositionStore.getState().setPendingDirection(null)
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  hookState.reset()
  useBinocularStore.setState(useBinocularStore.getInitialState(), true)
  useViewportStore.setState(useViewportStore.getInitialState(), true)
  useUIFeedbackStore.setState(useUIFeedbackStore.getInitialState(), true)
})

afterEach(() => {
  hookState.unmount()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('the main window', () => {
  it('sends an inset what the buttons ask of it, each time and to no other', () => {
    render()
    zoom().askInset('inset-1', { action: 'press', at: 5 })
    zoom().askInset('inset-1', { action: 'press', at: 5 })
    zoom().askInset('inset-2', { action: 'release', at: 6 })
    zoom().reportInset('inset-1', true)
    expect(send.mock.calls).toEqual([
      ['binoculars', { action: 'press', at: 5 }],
      ['binoculars', { action: 'press', at: 5 }],
    ])
  })

  it('closes a zoomed inset when a menu opens here', () => {
    render()
    useUIFeedbackStore.getState().pushModal()
    expect(send).not.toHaveBeenCalled()
    useUIFeedbackStore.getState().popModal()
    zoom().reportInset('inset-1', true)
    useUIFeedbackStore.getState().openBarScreen('settings')
    expect(send.mock.calls).toEqual([['binoculars', { action: 'close' }]])
  })

  it('closes a zoomed inset when a bookmark puts it elsewhere', () => {
    const { viewports } = useViewportStore.getState()
    const inset = { ...viewports[0], id: 'inset-1' }
    const bookmarks = { 5: { ...inset.cameraState, heading: 77 } }
    useViewportStore.setState({
      viewports: [viewports[0], inset],
      currentAirportIcao: 'KSFO',
      airportViewportConfigs: { KSFO: { bookmarks } } as never,
    })
    render()
    zoom().reportInset('inset-1', true)
    useViewportStore.setState({
      viewports: [viewports[0], { ...inset, cameraState: { ...inset.cameraState, heading: 77 } }],
    })
    expect(send.mock.calls).toEqual([['binoculars', { action: 'close' }]])
  })

  it.each([
    ['its default', () => useViewportStore.getState().resetToDefault()],
    ['the default of the app', () => useViewportStore.getState().resetToAppDefault()],
    ['its place', () => useViewportStore.getState().resetPosition()],
    [
      'the cab',
      () => {
        vi.spyOn(modService, 'hasDefaultCameraInCab').mockReturnValue(true)
        useViewportStore.getState().goToCab()
      },
    ],
  ])('closes a zoomed inset that is sent back to %s, and only that one', (_name, reset) => {
    const { viewports } = useViewportStore.getState()
    useViewportStore.setState({
      viewports: [viewports[0], { ...viewports[0], id: 'inset-1' }],
      currentAirportIcao: 'KSFO',
    })
    render()
    zoom().reportInset('inset-1', true)
    reset()
    expect(send).not.toHaveBeenCalled()
    useViewportStore.setState({ activeViewportId: 'inset-1' })
    reset()
    expect(send).toHaveBeenCalledWith(...CLOSE)
  })

  describe('that loses the focus', () => {
    const blur = (activeElement: unknown) => {
      vi.stubGlobal('document', { activeElement })
      listeners.get('blur')?.({})
      vi.runAllTimers()
    }

    it('closes a zoomed inset, unless the focus went to it', () => {
      render()
      blur(null)
      zoom().reportInset('inset-1', true)
      blur(iframe)
      expect(send).not.toHaveBeenCalled()
      blur({})
      expect(send.mock.calls).toEqual([CLOSE])
    })
  })

  describe('at Escape', () => {
    const pressEscape = (event: Record<string, unknown> = {}) =>
      listeners.get('keydown')?.({ key: 'Escape', repeat: false, defaultPrevented: false, target: null, ...event })

    it('closes a zoomed inset, and does nothing without one', () => {
      render()
      pressEscape()
      expect(send).not.toHaveBeenCalled()
      zoom().reportInset('inset-1', true)
      pressEscape()
      expect(send.mock.calls).toEqual([CLOSE])
    })

    it.each([
      ['a repeat', () => pressEscape({ repeat: true })],
      ['one the settings drawer took', () => pressEscape({ defaultPrevented: true })],
      ['another key', () => pressEscape({ key: 'x' })],
      [
        'one for a menu',
        () => {
          useUIFeedbackStore.getState().pushModal()
          send.mockClear()
          pressEscape()
        },
      ],
    ])('leaves it open for %s', (_name, press) => {
      render()
      zoom().reportInset('inset-1', true)
      press()
      expect(send).not.toHaveBeenCalled()
    })

    it('first cancels a datablock that waits for its aircraft', () => {
      render()
      zoom().reportInset('inset-1', true)
      useDatablockPositionStore.getState().setPendingDirection(3)
      pressEscape()
      expect(useDatablockPositionStore.getState().pendingDirection).toBeNull()
      expect(send).not.toHaveBeenCalled()
      pressEscape()
      expect(send.mock.calls).toEqual([CLOSE])
    })
  })

  it('forgets the zoom of an inset that is gone', () => {
    render()
    zoom().reportInset('inset-1', true)
    hookState.unmount()
    expect(zoom().zoomedInset).toBeNull()
  })
})

describe('the inset', () => {
  it('reports when its zoom opens and when it has closed', () => {
    const report = vi.fn()
    hookState.begin()
    useBinocularReport(report)
    hookState.runEffects()
    zoom().open({ callsign: null, direction: null }, 7, 0)
    zoom().setProgress(1)
    zoom().close()
    zoom().setProgress(0.5)
    zoom().setProgress(0)
    expect(report.mock.calls).toEqual([[false], [true], [false]])
  })

  it.each([
    { action: 'press', at: 3 },
    { action: 'release', at: 3 },
    { action: 'strength', factor: 1.2 },
    { action: 'close' },
  ])('takes the request $action', (request) => {
    expect(readBinocularRequest(request)).toEqual(request)
  })

  it.each([
    null,
    'press',
    {},
    { action: 'press' },
    { action: 'strength', factor: 'much' },
    { action: 'strength', factor: 0 },
    { action: 'other' },
  ])('takes no request it cannot read: %j', (payload) => {
    expect(readBinocularRequest(payload)).toBeNull()
  })
})
