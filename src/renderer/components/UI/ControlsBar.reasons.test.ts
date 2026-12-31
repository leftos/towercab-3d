import type { ReactElement, ReactNode } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

/** State kept between the renders of one component, and every effect run */
const hooks = vi.hoisted(() => ({ slots: [] as unknown[], next: 0 }))
vi.mock('react', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react')>()),
  useState: (initial: unknown) => {
    const slot = hooks.next++
    if (!(slot in hooks.slots)) hooks.slots[slot] = initial
    return [
      hooks.slots[slot],
      (value: unknown) => {
        hooks.slots[slot] = typeof value === 'function' ? value(hooks.slots[slot]) : value
      },
    ]
  },
  useRef: (initial: unknown) => ({ current: initial }),
  useMemo: (compute: () => unknown, deps: unknown[]) => {
    const slot = hooks.next++
    const kept = hooks.slots[slot] as { deps: unknown[]; value: unknown } | undefined
    if (!kept || deps.some((dep, i) => !Object.is(dep, kept.deps[i]))) hooks.slots[slot] = { deps, value: compute() }
    return (hooks.slots[slot] as { value: unknown }).value
  },
  useCallback: (callback: unknown) => callback,
  useEffect: (effect: () => void) => {
    effect()
  },
}))

const fakes = vi.hoisted(() => ({
  airport: null as object | null,
  camera: {} as Record<string, unknown>,
  runways: [] as object[],
  runwayData: { isLoaded: true, isLoading: false, error: null as string | null },
  withCoordinates: (): object[] => [],
  hasDefault: false,
  replay: {} as Record<string, unknown>,
  feedback: {} as Record<string, unknown>,
  migration: { success: true, settingsFound: false },
}))
const fakeStore = vi.hoisted(() => (read: () => Record<string, unknown>) => {
  const hook = <T>(selector: (snapshot: Record<string, unknown>) => T): T => selector(read())
  return Object.assign(hook, { getState: read })
})

vi.mock('@/hooks/useActiveViewportCamera', () => ({ useActiveViewportCamera: () => fakes.camera }))
vi.mock('@/hooks/useCabInUse', () => ({ useCabInUse: () => 'hidden' }))
vi.mock('@/hooks/useReplayPlayback', () => ({ useReplayPlayback: () => {} }))
vi.mock('@/services/ModService', () => ({ modService: {} }))
vi.mock('@/services/MigrationService', () => ({ reimportFromElectron: async () => fakes.migration }))
vi.mock('@/utils/tauriApi', () => ({ modApi: {} }))
vi.mock('@/stores/airportStore', () => ({ useAirportStore: fakeStore(() => ({ currentAirport: fakes.airport })) }))
vi.mock('@/stores/aircraftTimelineStore', () => ({ useAircraftTimelineStore: fakeStore(() => ({})) }))
vi.mock('@/stores/measureStore', () => ({ useMeasureStore: fakeStore(() => ({})) }))
vi.mock('@/stores/replayStore', () => ({ useReplayStore: fakeStore(() => fakes.replay) }))
vi.mock('@/stores/runwayStore', () => ({
  useRunwayStore: fakeStore(() => ({ ...fakes.runwayData, getRunwaysWithCoordinates: fakes.withCoordinates })),
}))
vi.mock('@/stores/settingsStore', () => ({ useSettingsStore: fakeStore(() => ({ ui: {} })) }))
vi.mock('@/stores/uiFeedbackStore', () => ({ useUIFeedbackStore: fakeStore(() => fakes.feedback) }))
vi.mock('@/stores/viewportStore', () => ({
  useViewportStore: fakeStore(() => ({ viewports: [{}], hasCustomDefault: () => fakes.hasDefault })),
}))
vi.mock('@/components/UI/BookmarkManagerModal', () => ({ default: () => null }))
vi.mock('@/components/UI/ContributeDialog', () => ({ default: () => null }))
vi.mock('@/components/UI/ExportWizardModal', () => ({ default: () => null }))
vi.mock('@/components/UI/GlobalSearchPanel', () => ({ default: () => null }))
vi.mock('@/components/UI/ImportModal', () => ({ default: () => null }))
vi.mock('@/components/UI/SettingsDrawer', () => ({ default: () => null }))
vi.mock('@/components/UI/mods/ModsButton', () => ({ default: () => null }))

import ControlsBar, { CONTROL_REASONS } from '@/components/UI/ControlsBar'
import ImportModal from '@/components/UI/ImportModal'
import MoreMenu, { type MoreMenuItem } from '@/components/UI/MoreMenu'
import ReplayControls, { REPLAY_REASONS } from '@/components/UI/ReplayControls'
import {
  ELECTRON_MIGRATION_FAILED_TEXT,
  ELECTRON_MIGRATION_MISSING_TEXT,
} from '@/components/UI/settings/panels/ImportExportPanel'

type Props = {
  className?: string
  title?: string
  disabled?: boolean
  children?: ReactNode
  onClick?: (e?: unknown) => void
  onElectronImport?: () => Promise<void>
  items?: MoreMenuItem[]
  'aria-label'?: string
}
type Element = ReactElement<Props>

/** Every element of a rendered tree, in document order */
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

/** The buttons of the bar with the Defaults menu open, by what they do */
function barButtons() {
  render(ControlsBar)
  const closed = render(ControlsBar)
  const [, defaults] = byClass(closed, 'control-button')
  defaults.props.onClick?.()
  const tree = render(ControlsBar)
  const [view, , runway] = byClass(tree, 'control-button')
  const [, bookmarks, inset] = byClass(tree, 'hide-on-mobile').filter((e) => e.type === 'button')
  const [, goToDefault] = byClass(tree, 'defaults-dropdown-item')
  return { view, defaults, runway, bookmarks, inset, goToDefault }
}

const RUNWAY = { lowEnd: { lat: 1, lon: 1, ident: '10L' }, highEnd: { lat: 2, lon: 2, ident: '28R' } }

beforeEach(() => {
  hooks.slots = []
  fakes.airport = { icao: 'KOAK', lat: 37.72, lon: -122.22, elevation: 9 }
  fakes.camera = { viewMode: '3d', heading: 0, pitch: 0, fov: 60, followingCallsign: null }
  fakes.runways = [RUNWAY]
  fakes.runwayData = { isLoaded: true, isLoading: false, error: null }
  fakes.withCoordinates = () => fakes.runways
  fakes.hasDefault = true
  fakes.replay = { playbackMode: 'live', snapshots: [], getTotalDuration: () => 0 }
  fakes.feedback = { pushModal: () => {}, popModal: () => {} }
  const listeners = { addEventListener: () => {}, removeEventListener: () => {} }
  vi.stubGlobal('window', listeners)
  vi.stubGlobal('document', listeners)
  vi.stubGlobal('localStorage', { removeItem: () => {} })
})

describe('the reason a control of the bar is disabled', () => {
  const REASONS: unknown[] = Object.values(CONTROL_REASONS ?? {})

  it('is given by none that can be used', () => {
    for (const { props } of Object.values(barButtons())) {
      expect(props.disabled).toBe(false)
      expect(props.title).toMatch(/\S/)
      expect(REASONS).not.toContain(props.title)
    }
  })

  it('is the missing airport, or for the view also the missing aircraft', () => {
    fakes.airport = null
    const { view, defaults, bookmarks, inset, runway } = barButtons()

    expect(view.props).toMatchObject({ disabled: true, title: CONTROL_REASONS.noView })
    for (const { props } of [defaults, bookmarks, inset, runway]) {
      expect(props).toMatchObject({ disabled: true, title: CONTROL_REASONS.noAirport })
    }
  })

  it('leaves the view to a followed aircraft without an airport', () => {
    fakes.airport = null
    fakes.camera = { ...fakes.camera, followMode: 'orbit', followingCallsign: 'UAL1' }

    expect(barButtons().view.props.disabled).toBe(false)
  })

  it.each(['3d', 'topdown'] as const)('is the missing %s default view for the item that goes to it', (viewMode) => {
    fakes.hasDefault = false
    fakes.camera = { ...fakes.camera, viewMode }

    expect(barButtons().goToDefault.props).toMatchObject({
      disabled: true,
      title: CONTROL_REASONS.noDefault?.[viewMode],
    })
    expect(CONTROL_REASONS.noDefault?.[viewMode]).toMatch(/\S/)
  })

  it('is the missing runway data at an airport without any', () => {
    fakes.runways = []

    expect(barButtons().runway.props).toMatchObject({ disabled: true, title: CONTROL_REASONS.noRunways })
  })

  it.each([
    ['could not be loaded', { isLoaded: false, isLoading: false, error: 'boom' }, 'runwaysFailed'],
    ['is still loading', { isLoaded: false, isLoading: true, error: null }, 'runwaysLoading'],
    ['has not started to load', { isLoaded: false, isLoading: false, error: null }, 'runwaysLoading'],
    ['is loaded without any runway here', { isLoaded: true, isLoading: false, error: null }, 'noRunways'],
  ] as const)('is the state of runway data that %s', (_case, data, reason) => {
    fakes.runways = []
    fakes.runwayData = data

    expect(CONTROL_REASONS[reason]).toMatch(/\S/)
    expect(barButtons().runway.props).toMatchObject({ disabled: true, title: CONTROL_REASONS[reason] })
  })

  it('is gone once the runway data arrives after the airport was picked', () => {
    fakes.runways = []
    fakes.runwayData = { isLoaded: false, isLoading: true, error: null }
    expect(barButtons().runway.props.disabled).toBe(true)

    fakes.runways = [RUNWAY]
    fakes.runwayData = { isLoaded: true, isLoading: false, error: null }

    const [, , runway] = byClass(render(ControlsBar), 'control-button')
    expect(runway.props.disabled).toBe(false)
  })

  it('leaves the buttons that show only an icon their name', () => {
    fakes.airport = null
    const { bookmarks, inset } = barButtons()

    for (const { props } of [bookmarks, inset]) {
      expect(props['aria-label']).toMatch(/\S/)
      expect(props['aria-label']).not.toBe(props.title)
    }
  })
})

describe('the title of an item in the More menu', () => {
  /** The items of the right menu, as the bar gives them */
  function moreItems(): MoreMenuItem[] {
    hooks.slots = []
    const menus = render(ControlsBar).filter((element) => element.type === MoreMenu)
    return menus[1].props.items ?? []
  }

  /** What the open menu shows for them, by id */
  function shown(items: MoreMenuItem[]) {
    hooks.slots = [true]
    const buttons = byClass(
      render(() => MoreMenu({ items })),
      'more-menu-item',
    )
    return new Map(items.map(({ id }, i) => [id, buttons[i].props]))
  }

  it('is the reason of a disabled one, and none otherwise', () => {
    fakes.airport = null
    const menu = shown(moreItems())

    expect(menu.get('bookmarks')).toMatchObject({ disabled: true, title: CONTROL_REASONS.noAirport })
    expect(menu.get('inset')).toMatchObject({ disabled: true, title: CONTROL_REASONS.noAirport })
    expect(menu.get('measure')?.title).toBeUndefined()
  })

  it('is absent at an airport', () => {
    const menu = shown(moreItems())

    expect([...menu.values()].map(({ title }) => title)).toEqual([undefined, undefined, undefined])
  })
})

describe('the reason a replay control is disabled', () => {
  const REASONS: unknown[] = Object.values(REPLAY_REASONS ?? {})
  const THREE = [{ timestamp: 1 }, { timestamp: 2 }, { timestamp: 3 }]

  function replayTitles(state: Record<string, unknown>) {
    fakes.replay = {
      playbackMode: 'live',
      snapshots: [],
      currentIndex: 0,
      segmentProgress: 0,
      importedTimeRange: null,
      getTotalDuration: () => 0,
      ...state,
    }
    const tree = render(() => ReplayControls({ onSettingsClick: () => {} }))
    const [back, forward] = byClass(tree, 'step-btn')
    const [[play], [bar], [speed]] = ['play-btn', 'scrubber-input', 'speed-btn'].map((name) => byClass(tree, name))
    const controls = Object.entries({ back, play, forward, bar, speed })
    for (const [name, { props }] of controls) expect(REASONS.includes(props.title), name).toBe(props.disabled)
    return Object.fromEntries(controls.map(([name, { props }]) => [name, props.disabled ? props.title : null]))
  }

  const range = { start: 0, end: 60_000 }
  const { nothingRecorded, imported, atStart, atEnd, live } = REPLAY_REASONS ?? {}

  it.each([
    [
      'nothing recorded',
      {},
      { back: nothingRecorded, play: nothingRecorded, forward: nothingRecorded, bar: nothingRecorded, speed: live },
    ],
    ['the live view', { snapshots: THREE }, { back: null, play: null, forward: atEnd, bar: null, speed: live }],
    [
      'the first moment',
      { playbackMode: 'replay', snapshots: THREE },
      { back: atStart, play: null, forward: null, bar: null, speed: null },
    ],
    [
      'the last moment',
      { playbackMode: 'replay', snapshots: THREE, currentIndex: 2 },
      { back: null, play: null, forward: atEnd, bar: null, speed: null },
    ],
    [
      'an imported replay',
      { playbackMode: 'imported', importedTimeRange: range },
      { back: imported, play: null, forward: imported, bar: null, speed: null },
    ],
  ])('fits %s', (_case, state, expected) => {
    expect(replayTitles(state)).toEqual(expected)
  })
})

describe('the import from the old Electron version', () => {
  it.each([
    ['could not be read', { success: false, settingsFound: false }, ELECTRON_MIGRATION_FAILED_TEXT],
    ['are not there', { success: true, settingsFound: false }, ELECTRON_MIGRATION_MISSING_TEXT],
  ])('says so when the settings %s', async (_case, migration, text) => {
    const showSettingsTransferMessage = vi.fn()
    fakes.migration = migration
    Object.assign(fakes.feedback, {
      settingsTransferRequested: 'import',
      acknowledgeSettingsTransfer: () => {},
      showSettingsTransferMessage,
    })
    render(ControlsBar)
    const modal = render(ControlsBar).find((element) => element.type === ImportModal)

    await modal?.props.onElectronImport?.()

    expect(text).toMatch(/\S/)
    expect(showSettingsTransferMessage).toHaveBeenLastCalledWith({ kind: 'error', text })
  })
})
