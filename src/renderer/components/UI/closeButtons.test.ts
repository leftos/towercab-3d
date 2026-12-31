import type { ReactElement, ReactNode } from 'react'
import { beforeEach, expect, it, vi } from 'vitest'

/** State kept between the renders of one component, and no effect run */
const hooks = vi.hoisted(() => ({ slots: [] as unknown[], next: 0 }))
vi.mock('react', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react')>()),
  useState: (initial: unknown) => {
    const slot = hooks.next++
    if (!(slot in hooks.slots)) hooks.slots[slot] = initial
    return [
      hooks.slots[slot],
      (value: unknown) => {
        hooks.slots[slot] = value
      },
    ]
  },
  useRef: (initial: unknown) => ({ current: initial }),
  useMemo: (compute: () => unknown) => compute(),
  useCallback: (callback: unknown) => callback,
  useEffect: () => {},
}))

const fakeStore = vi.hoisted(() => (state: Record<string, unknown>) => {
  const hook = <T>(selector: (snapshot: Record<string, unknown>) => T): T => selector(state)
  return Object.assign(hook, { getState: () => state })
})

vi.mock('@/services/DiagnosticService', () => ({ saveDiagnostic: async () => 'C:/saved.tc3d-diag' }))
vi.mock('@/utils/remoteMode', () => ({ isRemoteMode: () => false }))
vi.mock('@/hooks/useAircraftDataSource', () => ({
  getAircraftDataSource: () => ({ timestamp: 0, playbackMode: 'live' }),
}))
vi.mock('@/stores/aircraftTimelineStore', () => ({
  useAircraftTimelineStore: fakeStore({ timelines: new Map(), dynamicDelays: new Map() }),
}))
vi.mock('@/stores/airportStore', () => ({ useAirportStore: fakeStore({ currentAirport: null }) }))
vi.mock('@/stores/globalSettingsStore', () => ({
  useGlobalSettingsStore: fakeStore({ display: { labelVisibilityDistance: 30 } }),
}))
vi.mock('@/stores/replayStore', () => ({ useReplayStore: fakeStore({ playbackMode: 'live' }) }))
vi.mock('@/stores/settingsStore', () => ({ useSettingsStore: fakeStore({}) }))
vi.mock('@/stores/uiFeedbackStore', () => ({ useUIFeedbackStore: fakeStore({}) }))
vi.mock('@/stores/viewportStore', () => ({
  useViewportStore: fakeStore({ currentAirportIcao: 'KOAK', airportViewportConfigs: {} }),
}))
vi.mock('@/stores/vnasStore', () => ({
  useVnasStore: fakeStore({ status: { state: 'disconnected', environment: 'live', subscribedFacilities: [] } }),
}))

import AircraftTimelineModal from '@/components/UI/AircraftTimelineModal'
import BookmarkManagerModal from '@/components/UI/BookmarkManagerModal'
import { TouchCommandInput } from '@/components/UI/TouchControls'
import { VnasStatusPopover } from '@/components/UI/VnasStatusPopover'

type Props = {
  className?: string
  title?: string
  disabled?: boolean
  children?: ReactNode
  onClick?: () => unknown
  'aria-label'?: string
}
type Element = ReactElement<Props>

function elements(node: ReactNode): Element[] {
  if (Array.isArray(node)) return node.flatMap(elements)
  if (typeof node !== 'object' || node === null || !('props' in node)) return []
  const element = node as Element
  return [element, ...elements(element.props.children)]
}

function render(component: () => ReactNode): Element[] {
  hooks.next = 0
  return elements(component())
}

const byClass = (tree: Element[], name: string) => tree.filter((e) => e.props.className?.split(' ').includes(name))

const onClose = vi.fn()

beforeEach(() => {
  hooks.slots = []
  onClose.mockClear()
})

it.each<[string, () => ReactNode, string]>([
  ['the vNAS window', () => VnasStatusPopover({ onClose }), 'vnas-popover-close'],
  ['the touch commands', () => TouchCommandInput({ isOpen: true, onClose }), 'touch-command-close'],
  ['the aircraft timeline', () => AircraftTimelineModal({ onClose }), 'close-button'],
  ['the bookmarks', () => BookmarkManagerModal({ onClose }), 'close-button'],
])('the close button of %s has a name for a screen reader', (_name, component, className) => {
  const [button] = byClass(render(component), className)
  button.props.onClick?.()

  expect(onClose).toHaveBeenCalledOnce()
  expect(button.props['aria-label']).toBe('Close')
})

it('the close button of the message about a saved diagnostic file has one too', async () => {
  const timeline = () => render(() => AircraftTimelineModal({ onClose }))
  const [, save] = byClass(timeline(), 'timeline-autoscroll')
  await save.props.onClick?.()
  const [, button] = byClass(timeline(), 'close-button')

  expect(button.props['aria-label']).toBe('Close')
  button.props.onClick?.()
  expect(byClass(timeline(), 'close-button')).toHaveLength(1)
})
