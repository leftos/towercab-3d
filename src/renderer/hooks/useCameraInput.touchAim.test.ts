import * as Cesium from 'cesium'
import { beforeEach, expect, it, vi } from 'vitest'
import type { StateCreator } from 'zustand'

/** One render with every effect run */
vi.mock('react', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react')>()),
  useRef: (initial: unknown) => ({ current: initial }),
  useMemo: (factory: () => unknown) => factory(),
  useEffect: (fn: () => void) => {
    fn()
  },
}))
type Action = (movement: Record<string, unknown>) => void
/** What the mouse code and the touch code both do at a gesture on the one canvas */
const gestures = vi.hoisted(() => [] as { type: number; action: (movement: Record<string, unknown>) => void }[])
vi.mock('cesium', async (importOriginal) => ({
  ...(await importOriginal<typeof import('cesium')>()),
  ScreenSpaceEventHandler: class {
    setInputAction(action: Action, type: number) {
      gestures.push({ type, action })
    }
    destroy() {}
  },
}))
/** The stores as hooks that only read */
vi.mock('zustand', async (importOriginal) => {
  const { createStore } = await import('zustand/vanilla')
  const make = (initializer: StateCreator<unknown>) => {
    const store = createStore(initializer)
    return Object.assign((selector: (state: unknown) => unknown) => selector(store.getState()), store)
  }
  return {
    ...(await importOriginal<typeof import('zustand')>()),
    create: (initializer?: StateCreator<unknown>) => (initializer ? make(initializer) : make),
  }
})
vi.mock('@/utils/deviceDetection', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/utils/deviceDetection')>()),
  isTouchDevice: () => true,
}))

import { useCameraInput } from '@/hooks/useCameraInput'
import { useAirportStore } from '@/stores/airportStore'
import { pressBinoculars } from '@/stores/binocularPress'
import { useBinocularStore } from '@/stores/binocularStore'
import { useSettingsStore } from '@/stores/settingsStore'
import { useViewportStore } from '@/stores/viewportStore'
import type { Airport } from '@/types'

const { LEFT_DOWN, MOUSE_MOVE } = Cesium.ScreenSpaceEventType

function gesture(type: number, movement: Record<string, unknown>): void {
  for (const { type: listened, action } of gestures) if (listened === type) action(movement)
}

beforeEach(() => {
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  gestures.length = 0
  vi.stubGlobal('requestAnimationFrame', () => 1)
  vi.stubGlobal('window', { location: { search: '' }, addEventListener: () => {} })
  useBinocularStore.setState(useBinocularStore.getInitialState(), true)
  useViewportStore.setState(useViewportStore.getInitialState(), true)
  useAirportStore.setState({ currentAirport: { icao: 'KSFO', elevation: 13 } as Airport })
})

it.each([
  ['against the finger', false, -30],
  ['with it when touch is inverted', true, 30],
])('a finger that moves 100 pixels in the top-down view moves the aim once, %s', (_name, invertX, heading) => {
  useSettingsStore.getState().updateCameraSettings({ touchInvert: { invertX, invertY: false } })
  useViewportStore.getState().setViewMode('topdown')
  const canvas = { clientWidth: 800, clientHeight: 600, addEventListener: () => {} }
  const viewer = { canvas, camera: { heading: 0 }, isDestroyed: () => false }
  useCameraInput(viewer as unknown as Cesium.Viewer, 'main')
  pressBinoculars('main', 0, () => null)
  gesture(LEFT_DOWN, { position: { x: 100, y: 100 } })
  gesture(MOUSE_MOVE, { startPosition: { x: 100, y: 100 }, endPosition: { x: 200, y: 100 } })
  expect(useBinocularStore.getState().nudge.heading).toBeCloseTo(heading, 10)
})
