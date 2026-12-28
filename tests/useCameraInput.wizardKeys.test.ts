import type * as Cesium from 'cesium'
import { beforeEach, describe, expect, it, vi } from 'vitest'

/** One render with every effect run. */
vi.mock('react', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react')>()),
  useRef: (initial: unknown) => ({ current: initial }),
  useMemo: (factory: () => unknown) => factory(),
  useEffect: (fn: () => void) => {
    fn()
  },
}))
vi.mock('cesium', async (importOriginal) => ({
  ...(await importOriginal<typeof import('cesium')>()),
  ScreenSpaceEventHandler: class {
    setInputAction() {}
    destroy() {}
  },
}))

const fakes = vi.hoisted(() => ({
  datablocks: { pendingDirection: 3, setPendingDirection: vi.fn() },
  setDatablockPosition: vi.fn(),
}))
const fakeStore = vi.hoisted(() => (state: Record<string, unknown>) => {
  const hook = (selector: (snapshot: Record<string, unknown>) => unknown) => selector(state)
  return Object.assign(hook, { getState: () => state })
})
vi.mock('@/hooks/useTouchInput', () => ({ useTouchInput: () => {} }))
vi.mock('@/stores/viewport/viewportHelpers', () => ({ startManipulation: () => {}, endManipulation: () => {} }))
vi.mock('@/stores/airportStore', () => ({ useAirportStore: fakeStore({ currentAirport: null }) }))
vi.mock('@/stores/globalSettingsStore', () => ({ useGlobalSettingsStore: fakeStore({}) }))
vi.mock('@/stores/settingsStore', () => ({ useSettingsStore: fakeStore({ camera: {} }) }))
vi.mock('@/stores/datablockPositionStore', () => ({ useDatablockPositionStore: fakeStore(fakes.datablocks) }))
vi.mock('@/stores/uiFeedbackStore', () => ({
  useUIFeedbackStore: fakeStore({ isInputBlocked: () => false, showFeedback: () => {} }),
}))
vi.mock('@/stores/viewportStore', () => ({
  useViewportStore: fakeStore({
    activeViewportId: 'main',
    viewports: [],
    setDatablockPosition: fakes.setDatablockPosition,
  }),
}))

import { useCameraInput } from '@/hooks/useCameraInput'
import { useTowerPositioningStore } from '@/stores/towerPositioningStore'

const wizard = () => useTowerPositioningStore.getState()
let press: (event: { key: string; repeat: boolean }) => void
let dispatched: string[]

beforeEach(() => {
  vi.clearAllMocks()
  dispatched = []
  vi.stubGlobal('HTMLInputElement', class {})
  vi.stubGlobal('HTMLTextAreaElement', class {})
  vi.stubGlobal('requestAnimationFrame', () => 1)
  vi.stubGlobal('window', {
    addEventListener: (name: string, listener: typeof press) => {
      if (name === 'keydown') press = listener
    },
    removeEventListener: () => {},
    dispatchEvent: (event: Event) => dispatched.push(event.type),
  })
  const canvas = { addEventListener: () => {}, removeEventListener: () => {} }
  const viewer = { canvas, camera: { heading: 0 }, isDestroyed: () => false }
  useCameraInput(viewer as unknown as Cesium.Viewer, 'main')
  wizard().startPositioning({
    icao: 'KSFO',
    modId: 'mods/mine',
    cabId: 'cab',
    manifestPath: 'mods/mine/manifest.json',
    hasTower: false,
    modelPosition: { lat: 37.6, lon: -122.3, height: 0, rotation: 0 },
    cameraPosition: null,
  })
})

describe('Enter in the positioning wizard', () => {
  it.each(['model', 'camera'] as const)('moves on from step 1 on a press alone, with the %s controls', (controls) => {
    if (controls === 'camera') wizard().toggleStep1ControlMode()

    press({ key: 'Enter', repeat: true })
    expect(wizard().step).toBe('model')
    expect(fakes.setDatablockPosition).not.toHaveBeenCalled()

    press({ key: 'Enter', repeat: false })
    expect(wizard().step).toBe('camera')
  })

  it('saves in step 2 on a press alone', () => {
    wizard().proceedToStep2()

    press({ key: 'Enter', repeat: true })
    expect(dispatched).toEqual([])
    expect(fakes.setDatablockPosition).not.toHaveBeenCalled()

    press({ key: 'Enter', repeat: false })
    expect(dispatched).toEqual(['tower-positioning-save'])
  })
})
