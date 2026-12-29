import type { ReactElement, ReactNode } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

/** One render of a component with every dropdown open and no effect run. */
vi.mock('react', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react')>()),
  useState: (initial: unknown) => {
    if (initial === 'controls') return [fakes.barMode, () => {}]
    return [initial === false ? true : initial, (value: unknown) => fakes.stateSets.push(value)]
  },
  useRef: (initial: unknown) => ({ current: initial }),
  useMemo: (compute: () => unknown) => compute(),
  useCallback: (callback: unknown) => callback,
  useSyncExternalStore: (_subscribe: unknown, snapshot: () => unknown) => snapshot(),
  useEffect: () => {},
}))

const fakes = vi.hoisted(() => ({
  barMode: 'controls' as 'controls' | 'replay',
  stateSets: [] as unknown[],
  models: [] as { isCab: boolean }[] | null,
  buildings3D: 'all' as 'all' | 'cab' | 'off',
  activeViewportId: 'main',
  isPositioning: false,
  isCameraInCab: true,
  mainFlight: null as { kind: 'airport' | 'followEnd' } | null,
  goToCab: vi.fn(),
}))
const fakeStore = vi.hoisted(() => (state: Record<string, unknown>) => {
  const hook = <T>(selector: (snapshot: Record<string, unknown>) => T): T => selector(state)
  return Object.assign(hook, { getState: () => state })
})

vi.mock('@/hooks/useActiveViewportCamera', () => ({
  useActiveViewportCamera: () => ({ viewMode: '3d', heading: 0, pitch: 0, fov: 60, followingCallsign: null }),
}))
vi.mock('@/services/ModService', () => ({
  modService: {
    subscribe: () => () => {},
    getRegistryVersion: () => 0,
    getScenery: () => (fakes.models ? { icao: 'KOAK', models: fakes.models } : null),
    hasDefaultCameraInCab: () => fakes.isCameraInCab && (fakes.models?.some((model) => model.isCab) ?? false),
  },
}))
vi.mock('@/utils/tauriApi', () => ({ modApi: {} }))
vi.mock('@/stores/airportStore', () => ({
  useAirportStore: fakeStore({ currentAirport: { icao: 'KOAK', lat: 37.72, lon: -122.22, elevation: 9 } }),
}))
vi.mock('@/stores/aircraftTimelineStore', () => ({ useAircraftTimelineStore: fakeStore({}) }))
vi.mock('@/stores/measureStore', () => ({ useMeasureStore: fakeStore({}) }))
vi.mock('@/stores/replayStore', () => ({
  useReplayStore: fakeStore({ playbackMode: 'live', snapshots: [], getTotalDuration: () => 0 }),
}))
vi.mock('@/stores/runwayStore', () => ({ useRunwayStore: fakeStore({ getRunwaysWithCoordinates: () => [] }) }))
vi.mock('@/stores/settingsStore', () => ({
  useSettingsStore: fakeStore({
    ui: {},
    get cesium() {
      return { buildings3D: fakes.buildings3D }
    },
  }),
}))
vi.mock('@/stores/towerPositioningStore', () => ({
  useTowerPositioningStore: fakeStore({
    get isActive() {
      return fakes.isPositioning
    },
  }),
}))
vi.mock('@/stores/uiFeedbackStore', () => ({ useUIFeedbackStore: fakeStore({}) }))
vi.mock('@/stores/viewportStore', () => ({
  useViewportStore: fakeStore({
    viewports: [{}],
    hasCustomDefault: () => false,
    goToCab: fakes.goToCab,
    get mainFlight() {
      return fakes.mainFlight
    },
    get activeViewportId() {
      return fakes.activeViewportId
    },
  }),
}))
vi.mock('@/hooks/useReplayPlayback', () => ({ useReplayPlayback: () => {} }))
vi.mock('@/components/UI/BookmarkManagerModal', () => ({ default: () => null }))
vi.mock('@/components/UI/ContributeDialog', () => ({ default: () => null }))
vi.mock('@/components/UI/ExportWizardModal', () => ({ default: () => null }))
vi.mock('@/components/UI/GlobalSearchPanel', () => ({ default: () => null }))
vi.mock('@/components/UI/ImportModal', () => ({ default: () => null }))
vi.mock('@/components/UI/MoreMenu', () => ({ default: () => null }))
vi.mock('@/components/UI/SettingsDrawer', () => ({ default: () => null }))
vi.mock('@/components/UI/mods/ModsButton', () => ({ default: () => null }))

import ControlsBar from '@/components/UI/ControlsBar'
import ReplayControls from '@/components/UI/ReplayControls'
import { CAB_BUTTON_LABEL, CAB_ITEM_LABEL, CAB_TITLE } from '@/hooks/useCabInUse'

type Props = {
  className?: string
  title?: string
  disabled?: boolean
  children?: ReactNode
  onClick?: (e: unknown) => void
  'data-testid'?: string
}
type Element = ReactElement<Props>

/** Every element of a rendered tree, in document order */
function elements(node: ReactNode): Element[] {
  if (Array.isArray(node)) return node.flatMap(elements)
  if (typeof node !== 'object' || node === null || !('props' in node)) return []
  const element = node as Element
  return [element, ...elements(element.props.children)]
}

function byClass(tree: Element[], className: string): Element | undefined {
  return tree.find((element) => element.props.className?.split(' ').includes(className))
}

function byTestId(tree: Element[], testId: string): Element | undefined {
  return tree.find((element) => element.props['data-testid'] === testId)
}

const menu = () => elements(ControlsBar())
const replay = () => elements(ReplayControls({ onSettingsClick: () => {} }))
const item = () => byTestId(menu(), 'back-to-cab')
const button = () => byTestId(replay(), 'back-to-cab-replay')

beforeEach(() => {
  fakes.barMode = 'controls'
  fakes.stateSets.length = 0
  fakes.models = [{ isCab: false }, { isCab: true }]
  fakes.buildings3D = 'all'
  fakes.activeViewportId = 'main'
  fakes.isPositioning = false
  fakes.isCameraInCab = true
  fakes.mainFlight = null
  fakes.goToCab.mockClear()
})

const HIDDEN: [string, () => void][] = [
  ['the airport has no scenery', () => (fakes.models = null)],
  ['the scenery has no cab', () => (fakes.models = [{ isCab: false }])],
  ['3D Buildings is off', () => (fakes.buildings3D = 'off')],
  ['an inset is active', () => (fakes.activeViewportId = 'inset-1')],
  ['the positioning wizard is open', () => (fakes.isPositioning = true)],
  ['the default camera is not inside the cab', () => (fakes.isCameraInCab = false)],
  ['the main view is flying to the airport', () => (fakes.mainFlight = { kind: 'airport' })],
]

describe('the way back to the cab after the flight to the airport', () => {
  it('is gone while the main view flies and back once it has landed', () => {
    fakes.mainFlight = { kind: 'airport' }
    expect([item(), button()]).toEqual([undefined, undefined])

    fakes.mainFlight = null

    expect(item()).toBeDefined()
    expect(button()).toBeDefined()
  })
})

describe('the way back to the cab during the flight that ends a follow', () => {
  const disabled = () => [item()?.props.disabled, button()?.props.disabled]

  it('stays in its place under the pointer that ended the follow, disabled until the flight lands', () => {
    fakes.mainFlight = { kind: 'followEnd' }

    expect(disabled()).toEqual([true, true])

    fakes.mainFlight = null

    expect(disabled()).toEqual([false, false])
  })
})

describe('the way back to the cab in the Defaults menu', () => {
  it('is the first item of the open menu', () => {
    const dropdown = byClass(menu(), 'defaults-dropdown-menu')
    const [first] = elements(dropdown?.props.children)

    expect(first.props['data-testid']).toBe('back-to-cab')
    expect(first.props.title).toBe(CAB_TITLE)
    expect(first.props.children).toBe(CAB_ITEM_LABEL)
  })

  it('is there with 3D Buildings showing the tower only', () => {
    fakes.buildings3D = 'cab'

    expect(item()).toBeDefined()
  })

  it.each(HIDDEN)('is gone when %s', (_when, arrange) => {
    arrange()

    expect(item()).toBeUndefined()
  })

  it.each([false, true])('goes to the cab and closes the menu, with Shift held: %s', (shiftKey) => {
    const found = item()
    fakes.stateSets.length = 0

    found?.props.onClick?.({ shiftKey })

    expect(fakes.goToCab).toHaveBeenCalledOnce()
    expect(fakes.stateSets).toEqual([false])
  })
})

describe('the way back to the cab in the replay bar', () => {
  it('is the first thing on the left', () => {
    const left = byClass(replay(), 'replay-controls-left')
    const [first] = elements(left?.props.children)

    expect(first.props['data-testid']).toBe('back-to-cab-replay')
    expect(first.props.title).toBe(CAB_TITLE)
    expect(byClass(elements(first), 'button-label')?.props.children).toBe(CAB_BUTTON_LABEL)
  })

  it('is what the bar shows in replay mode', () => {
    fakes.barMode = 'replay'

    expect(menu().some((element) => element.type === ReplayControls)).toBe(true)
  })

  it.each(HIDDEN)('is gone when %s', (_when, arrange) => {
    arrange()

    expect(button()).toBeUndefined()
  })

  it('goes to the cab', () => {
    button()?.props.onClick?.({})

    expect(fakes.goToCab).toHaveBeenCalledOnce()
  })
})
