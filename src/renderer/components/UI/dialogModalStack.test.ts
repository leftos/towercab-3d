import type { ReactElement, ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { StateCreator } from 'zustand/vanilla'

const hooks = vi.hoisted(() => ({
  slots: [] as unknown[],
  next: 0,
  effects: [] as { slot: number; effect: () => unknown; deps?: unknown[] }[],
  cleanups: new Map<number, () => void>(),
  deps: new Map<number, unknown[] | undefined>(),
}))

/** One component at a time: state kept between renders, effects run and cleaned up as their deps change */
vi.mock('react', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react')>()),
  useState: (initial: unknown) => {
    const slot = hooks.next++
    if (!(slot in hooks.slots)) hooks.slots[slot] = initial
    const set = (value: unknown) => {
      hooks.slots[slot] = value
    }
    return [hooks.slots[slot], set]
  },
  useRef: (initial: unknown) => ({ current: initial }),
  useCallback: (callback: unknown) => callback,
  useMemo: (compute: () => unknown) => compute(),
  useEffect: (effect: () => unknown, deps?: unknown[]) => hooks.effects.push({ slot: hooks.next++, effect, deps }),
}))
vi.mock('react-dom', () => ({ createPortal: (node: unknown) => node }))
/** The real stores, read without React's subscription */
vi.mock('zustand', async () => {
  const { createStore } = await import('zustand/vanilla')
  const bind = (init: StateCreator<unknown>) => {
    const api = createStore<unknown>()(init)
    return Object.assign((selector: (state: unknown) => unknown) => selector(api.getState()), api)
  }
  return { create: (init?: StateCreator<unknown>) => (init ? bind(init) : bind) }
})

const fakes = vi.hoisted(() => ({ indexing: { isIndexing: false, progress: 0, status: '', source: null } }))
const fakeStore = vi.hoisted(() => (state: () => object) => (selector: (snapshot: object) => unknown) => {
  return selector(state())
})

vi.mock('@/stores/indexingStore', () => ({ useIndexingStore: fakeStore(() => fakes.indexing) }))
vi.mock('@/stores/settingsStore', () => ({ useSettingsStore: fakeStore(() => ({ updateUISettings: vi.fn() })) }))
vi.mock('@/stores/airportStore', () => ({
  useAirportStore: fakeStore(() => ({ currentAirport: null, towerHeight: 0, customTowerPosition: null })),
}))
vi.mock('@/stores/globalSettingsStore', () => ({
  useGlobalSettingsStore: fakeStore(() => ({
    display: { labelVisibilityDistance: 30 },
    realtraffic: { dataSource: 'vatsim' },
  })),
}))
vi.mock('@/stores/vatsimStore', () => ({
  useVatsimStore: fakeStore(() => ({
    allPilots: [{ callsign: 'UAL1', altitude: 0, groundspeed: 0, latitude: 0, longitude: 0 }],
  })),
}))
vi.mock('@/stores/vnasStore', () => ({
  useVnasStore: fakeStore(() => ({ status: { state: 'disconnected' }, aircraftStates: new Map() })),
}))
vi.mock('@/hooks/useActiveViewportCamera', () => ({
  useActiveViewportCamera: () => ({ followAircraft: vi.fn(), followAircraftInOrbit: vi.fn() }),
}))

import { useUIFeedbackStore } from '@/stores/uiFeedbackStore'
import ContributeDialog from './ContributeDialog'
import GlobalSearchPanel from './GlobalSearchPanel'
import { MSFSIndexingModal } from './MSFSIndexingModal'

type Props = {
  children?: ReactNode
  className?: string
  'aria-label'?: string
  value?: string
  onClick?: (event?: object) => void
  onChange?: (event: object) => void
  onKeyDown?: (event: object) => void
}

const listeners = new Set<(event: object) => void>()

/** Every element of a tree */
function elements(node: ReactNode): ReactElement<Props>[] {
  if (Array.isArray(node)) return node.flatMap(elements)
  if (typeof node !== 'object' || node === null || !('props' in node)) return []
  const element = node as ReactElement<Props>
  return [element, ...elements(element.props.children)]
}

/** A render and its effects, repeated once for what the effects changed */
function render(component: () => ReactNode): ReactElement<Props>[] {
  const once = () => {
    hooks.next = 0
    hooks.effects = []
    const tree = elements(component())
    for (const { slot, effect, deps } of hooks.effects) {
      const before = hooks.deps.get(slot)
      if (before && deps?.every((dep, i) => Object.is(dep, before[i]))) continue
      hooks.cleanups.get(slot)?.()
      hooks.cleanups.delete(slot)
      hooks.deps.set(slot, deps)
      const cleanup = effect()
      if (typeof cleanup === 'function') hooks.cleanups.set(slot, cleanup as () => void)
    }
    return tree
  }
  once()
  return once()
}

function unmount(): void {
  for (const cleanup of hooks.cleanups.values()) cleanup()
  hooks.cleanups.clear()
}

function press(key: string, ctrlKey = false): void {
  for (const listener of [...listeners]) listener({ key, ctrlKey, preventDefault: () => {} })
}

function byClass(tree: ReactElement<Props>[], name: string): ReactElement<Props> {
  const found = tree.find((e) => e.props.className?.split(' ').includes(name))
  if (!found) throw new Error(`no element of class "${name}"`)
  return found
}

const openModals = () => useUIFeedbackStore.getState().openModalCount

beforeEach(() => {
  hooks.slots = []
  hooks.cleanups.clear()
  hooks.deps.clear()
  listeners.clear()
  fakes.indexing.isIndexing = false
  useUIFeedbackStore.setState({ openModalCount: 0 })
  vi.stubGlobal('window', {
    addEventListener: (_type: string, listener: (event: object) => void) => listeners.add(listener),
    removeEventListener: (_type: string, listener: (event: object) => void) => listeners.delete(listener),
  })
  vi.stubGlobal('document', { body: {} })
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('the flight search', () => {
  const search = () => render(GlobalSearchPanel)

  /** The search, opened by its shortcut */
  function open() {
    search()
    press('k', true)
    return search()
  }

  it('is on the modal stack only while open', () => {
    search()
    expect(openModals()).toBe(0)

    open()

    expect(openModals()).toBe(1)
  })

  it('stays on it once when its shortcut is pressed again', () => {
    open()
    press('k', true)
    search()

    expect(openModals()).toBe(1)
  })

  it.each<[string, (tree: ReactElement<Props>[]) => void]>([
    ['Escape', () => press('Escape')],
    ['the close button', (tree) => byClass(tree, 'close-search-btn').props.onClick?.()],
    ['the overlay', (tree) => byClass(tree, 'global-search-overlay').props.onClick?.()],
    [
      'a picked result',
      (tree) => {
        byClass(tree, 'global-search-input').props.onChange?.({ target: { value: 'ual' } })
        byClass(search(), 'search-result-item').props.onClick?.()
      },
    ],
  ])('leaves it when closed by %s', (_name, close) => {
    close(open())
    search()

    expect(openModals()).toBe(0)
  })

  it('has a close button with a name for a screen reader', () => {
    expect(byClass(open(), 'close-search-btn').props['aria-label']).toBe('Close')
  })

  it('leaves it when unmounted while open', () => {
    open()

    unmount()

    expect(openModals()).toBe(0)
  })
})

describe('the contribute dialog', () => {
  const data = { icao: 'KSFO', viewLabel: '3D', fileContent: {} }

  it('is on the modal stack while mounted, and Escape closes it', () => {
    const onClose = vi.fn()
    render(() => ContributeDialog({ data, onClose }))
    expect(openModals()).toBe(1)

    press('Escape')
    expect(onClose).toHaveBeenCalledTimes(1)

    unmount()
    expect(openModals()).toBe(0)
  })
})

describe('the MSFS indexing modal', () => {
  it('is on the modal stack only while indexing', () => {
    render(MSFSIndexingModal)
    expect(openModals()).toBe(0)

    fakes.indexing.isIndexing = true
    render(MSFSIndexingModal)
    expect(openModals()).toBe(1)

    fakes.indexing.isIndexing = false
    render(MSFSIndexingModal)
    expect(openModals()).toBe(0)
  })
})
