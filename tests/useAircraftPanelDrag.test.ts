import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

/** Runs the hook once without a DOM: state setters record, effects run at once and keep their cleanups. */
const react = vi.hoisted(() => ({
  state: [] as unknown[],
  cleanups: [] as (() => void)[],
}))

vi.mock('react', () => ({
  useState: (initial: unknown) => {
    const index = react.state.length
    react.state.push(typeof initial === 'function' ? (initial as () => unknown)() : initial)
    const set = (next: unknown) => {
      react.state[index] = typeof next === 'function' ? (next as (prev: unknown) => unknown)(react.state[index]) : next
    }
    return [react.state[index], set]
  },
  useRef: (initial: unknown) => ({ current: initial }),
  useCallback: (fn: unknown) => fn,
  useEffect: (fn: () => (() => void) | undefined) => {
    const cleanup = fn()
    if (cleanup) react.cleanups.push(cleanup)
  },
}))

vi.mock('@/stores/settingsStore', () => ({
  useSettingsStore: (selector: (state: unknown) => unknown) =>
    selector({
      ui: { aircraftPanelDockSide: 'right', aircraftPanelPosition: { x: 0, y: 440 }, aircraftPanelWidth: 300 },
      updateUISettings: () => {},
    }),
}))

import { useAircraftPanelDrag } from '@/hooks/useAircraftPanelDrag'
import { MAP_CREDIT_BAND_EVENT } from '@/hooks/useMapCreditBand'

describe('useAircraftPanelDrag', () => {
  let band = '32px'
  let touchButton: object | null = null
  const fakeWindow = Object.assign(new EventTarget(), { innerWidth: 1000, innerHeight: 800 })
  const panel = { getBoundingClientRect: () => ({ height: 200 }) } as HTMLDivElement

  beforeEach(() => {
    react.state.length = 0
    react.cleanups.length = 0
    band = '32px'
    touchButton = null
    vi.stubGlobal('window', fakeWindow)
    vi.stubGlobal('document', {
      documentElement: {},
      querySelector: (selector: string) => (selector === '.touch-controls-toggle' ? touchButton : null),
    })
    // Browsers without @property give a computed token as its calc() text
    vi.stubGlobal('getComputedStyle', () => ({
      getPropertyValue: (name: string) =>
        ({ '--map-credits-h': band, '--bottom-clear': `calc(48px + max(${band}, 48px + 9px))` })[name] ?? '48px',
    }))
    vi.stubGlobal('ResizeObserver', class {
      observe() {}
      disconnect() {}
    })
  })

  afterEach(() => {
    for (const cleanup of react.cleanups) cleanup()
    vi.unstubAllGlobals()
  })

  it('a taller credits band moves a panel at the bottom up, until the hook unmounts', () => {
    useAircraftPanelDrag({ current: panel })
    fakeWindow.dispatchEvent(new Event(MAP_CREDIT_BAND_EVENT))
    expect(react.state[0]).toEqual({ x: 0, y: 440 })

    // 800 high, less 58 above, 48 + 100 + 10 below and the panel's 200
    band = '100px'
    fakeWindow.dispatchEvent(new Event(MAP_CREDIT_BAND_EVENT))
    expect(react.state[0]).toEqual({ x: 0, y: 384 })

    for (const cleanup of react.cleanups.splice(0)) cleanup()
    band = '200px'
    fakeWindow.dispatchEvent(new Event(MAP_CREDIT_BAND_EVENT))
    expect(react.state[0]).toEqual({ x: 0, y: 384 })
  })

  it('a panel at the bottom stays above the touch button where it is taller than the band', () => {
    touchButton = {}
    useAircraftPanelDrag({ current: panel })
    fakeWindow.dispatchEvent(new Event(MAP_CREDIT_BAND_EVENT))

    // 48 + 48 + 9 + 10 below, and the button's height no longer counts once the band is taller
    expect(react.state[0]).toEqual({ x: 0, y: 427 })
    band = '100px'
    fakeWindow.dispatchEvent(new Event(MAP_CREDIT_BAND_EVENT))
    expect(react.state[0]).toEqual({ x: 0, y: 384 })
  })
})
