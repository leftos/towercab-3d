import type { ReactElement, ReactNode } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

/** The panel open: its first state is the open flag */
const hooks = vi.hoisted(() => ({ next: 0 }))
vi.mock('react', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react')>()),
  useState: (initial: unknown) => [hooks.next++ === 0 ? true : initial, () => {}],
  useRef: (initial: unknown) => ({ current: initial }),
  useMemo: (compute: () => unknown) => compute(),
  useCallback: (callback: unknown) => callback,
  useEffect: () => {},
}))
vi.mock('react-dom', () => ({ createPortal: (node: unknown) => node }))

const fakes = vi.hoisted(() => ({ dataSource: 'vatsim', vnasState: 'disconnected' }))
const fakeStore = vi.hoisted(() => (read: () => Record<string, unknown>) => {
  const hook = <T>(selector: (snapshot: Record<string, unknown>) => T): T => selector(read())
  return Object.assign(hook, { getState: read })
})

vi.mock('@/hooks/useActiveViewportCamera', () => ({ useActiveViewportCamera: () => ({}) }))
vi.mock('@/stores/airportStore', () => ({ useAirportStore: fakeStore(() => ({ currentAirport: null })) }))
vi.mock('@/stores/globalSettingsStore', () => ({
  useGlobalSettingsStore: fakeStore(() => ({
    realtraffic: { dataSource: fakes.dataSource },
    display: { labelVisibilityDistance: 30 },
  })),
}))
vi.mock('@/stores/uiFeedbackStore', () => ({ useUIFeedbackStore: fakeStore(() => ({})) }))
vi.mock('@/stores/vatsimStore', () => ({ useVatsimStore: fakeStore(() => ({ allPilots: [] })) }))
vi.mock('@/stores/vnasStore', () => ({
  useVnasStore: fakeStore(() => ({ status: { state: fakes.vnasState }, aircraftStates: new Map() })),
}))

import GlobalSearchPanel from '@/components/UI/GlobalSearchPanel'

type Element = ReactElement<{ className?: string; children?: ReactNode }>

/** Every element of a rendered tree */
function elements(node: ReactNode): Element[] {
  if (Array.isArray(node)) return node.flatMap(elements)
  if (typeof node !== 'object' || node === null || !('props' in node)) return []
  const element = node as Element
  return [element, ...elements(element.props.children)]
}

/** The update-rate badges of the open panel's footer */
function badges(): string[] {
  hooks.next = 0
  return elements(GlobalSearchPanel()).flatMap(({ props }) => {
    const [first, kind] = props.className?.split(' ') ?? []
    return first === 'data-source-badge' ? [kind] : []
  })
}

beforeEach(() => {
  vi.stubGlobal('document', { body: {} })
})

describe('the update rate in the search window', () => {
  it.each([
    ['vatsim', 'connected', ['live']],
    ['vatsim', 'disconnected', ['fallback']],
    ['realtraffic', 'connected', []],
    ['realtraffic', 'disconnected', []],
  ])('for %s with vNAS %s', (dataSource, vnasState, expected) => {
    Object.assign(fakes, { dataSource, vnasState })

    expect(badges()).toEqual(expected)
  })
})
