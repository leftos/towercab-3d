import type { ReactElement, ReactNode } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const hooks = vi.hoisted(() => ({ slots: [] as unknown[], next: 0, effects: [] as (() => void)[] }))

/** One render at a time, state kept between renders, effects run by `render` */
vi.mock('react', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react')>()),
  useState: (initial: unknown) => {
    const slot = hooks.next++
    if (!(slot in hooks.slots)) hooks.slots[slot] = typeof initial === 'function' ? initial() : initial
    const set = (value: unknown) => {
      hooks.slots[slot] = typeof value === 'function' ? value(hooks.slots[slot]) : value
    }
    return [hooks.slots[slot], set]
  },
  useRef: (initial: unknown) => {
    const slot = hooks.next++
    if (!(slot in hooks.slots)) hooks.slots[slot] = { current: initial }
    return hooks.slots[slot]
  },
  useCallback: (callback: unknown) => callback,
  useMemo: (compute: () => unknown) => compute(),
  useEffect: (effect: () => void, deps?: unknown[]) => {
    const slot = hooks.next++
    const before = hooks.slots[slot] as unknown[] | undefined
    if (before && deps?.every((dep, i) => Object.is(dep, before[i]))) return
    hooks.effects.push(() => {
      hooks.slots[slot] = deps
      effect()
    })
  },
  useSyncExternalStore: (_subscribe: unknown, getSnapshot: () => unknown) => getSnapshot(),
}))

const fakes = vi.hoisted(() => ({
  isRemote: false,
  scenery: {} as Record<string, unknown>,
  announced: null as string[] | null,
  escape: null as (() => void) | null,
  updateUISettings: vi.fn<(updates: { sceneryAnnounced: string[] }) => void>(),
  openBarScreen: vi.fn(),
  sceneryCard: vi.fn<(code: string) => Promise<string>>(),
  picker: { airports: new Map(), isAirportSelectorOpen: true } as Record<string, unknown>,
}))
const fakeStore = vi.hoisted(() => (state: () => object) => {
  const hook = (selector?: (snapshot: object) => unknown) => (selector ? selector(state()) : state())
  return Object.assign(hook, { getState: state })
})

vi.mock('@/services/SceneryService', () => ({ sceneryCard: fakes.sceneryCard }))
vi.mock('@/utils/remoteMode', () => ({ isRemoteMode: () => fakes.isRemote }))
vi.mock('@/hooks/useModalRegistration', () => ({
  useModalRegistration: (onClose: () => void) => {
    fakes.escape = onClose
  },
}))
vi.mock('@/stores/sceneryStore', () => ({ useSceneryStore: fakeStore(() => fakes.scenery) }))
vi.mock('@/stores/settingsStore', () => ({
  useSettingsStore: fakeStore(() => ({
    ui: { sceneryAnnounced: fakes.announced },
    updateUISettings: fakes.updateUISettings,
  })),
}))
vi.mock('@/stores/uiFeedbackStore', () => ({
  useUIFeedbackStore: fakeStore(() => ({ openBarScreen: fakes.openBarScreen })),
}))
vi.mock('@/stores/airportStore', () => ({ useAirportStore: fakeStore(() => fakes.picker) }))
vi.mock('@/stores/globalSettingsStore', () => ({
  useGlobalSettingsStore: fakeStore(() => ({
    airports: { recentAirports: ['KSFO', 'KMRY'] },
    realtraffic: { dataSource: 'vatsim' },
  })),
}))
vi.mock('@/stores/vatsimStore', () => ({ useVatsimStore: fakeStore(() => ({ allPilots: [] })) }))
vi.mock('@/stores/vnasStore', () => ({
  useVnasStore: fakeStore(() => ({ status: { state: 'disconnected' }, sessionFacilities: null })),
}))

import AirportSelector from './AirportSelector'
import ScenerySplash from './ScenerySplash'

type Props = {
  children?: ReactNode
  className?: string
  role?: string
  title?: string
  'aria-label'?: string
  'aria-modal'?: boolean | 'true'
  disabled?: boolean
  src?: string
  alt?: string
  onError?: () => void
  style?: { width?: string }
  onClick?: () => void
}

/** Every element of a tree, each component called where it stands */
function elements(node: ReactNode): ReactElement<Props>[] {
  if (Array.isArray(node)) return node.flatMap(elements)
  if (typeof node !== 'object' || node === null || !('props' in node)) return []
  const element = node as ReactElement<Props>
  if (typeof element.type === 'function') return elements((element.type as (props: Props) => ReactNode)(element.props))
  return [element, ...elements(element.props.children)]
}

/** The words of an element and of everything under it */
function words(node: ReactNode): string {
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(words).join('')
  if (typeof node !== 'object' || node === null || !('props' in node)) return ''
  return words((node as ReactElement<Props>).props.children)
}

function button(tree: ReactElement<Props>[], name: string): ReactElement<Props> {
  const found = tree.find((e) => e.type === 'button' && (e.props['aria-label'] ?? words(e)) === name)
  if (!found) throw new Error(`no button "${name}"`)
  return found
}

function byClass(tree: ReactElement<Props>[], name: string): ReactElement<Props> | undefined {
  return tree.find((e) => e.props.className?.split(' ').includes(name))
}

function airport(code: string, name: string, installedVersion: string | null = null, hasCard = false) {
  return { code, name, installedVersion, listedVersion: '1.0.0', needsNewerApp: false, hasCard, cab: null }
}

const KSFO = airport('KSFO', 'San Francisco')
const KMRY = airport('KMRY', 'Monterey')

function scenery(airports: object[] = [KSFO]): Record<string, unknown> {
  return { airports, list: 'ok', hasAnswer: true, refreshState: { phase: 'idle' } }
}

function renderOnce(isClear: boolean): ReactElement<Props>[] {
  hooks.next = 0
  hooks.effects = []
  return elements(ScenerySplash({ isClear }))
}

/** A render, its effects, and the render they lead to */
function render(isClear = true): ReactElement<Props>[] {
  renderOnce(isClear)
  for (const effect of hooks.effects) effect()
  return renderOnce(isClear)
}

const heading = (tree: ReactElement<Props>[]) => words(tree.find((e) => e.type === 'h2'))
const text = (tree: ReactElement<Props>[]) => words(tree.find((e) => e.type === 'p'))

beforeEach(() => {
  hooks.slots = []
  Object.assign(fakes, { isRemote: false, announced: null, escape: null, scenery: scenery() })
  fakes.updateUISettings.mockReset().mockImplementation(({ sceneryAnnounced }) => {
    fakes.announced = sceneryAnnounced
  })
  fakes.openBarScreen.mockReset()
  fakes.sceneryCard.mockReset().mockResolvedValue('asset://card.webp')
})

describe('the splash', () => {
  it('offers the scenery the first time', () => {
    const tree = render()

    const dialog = tree.find((e) => e.props.role === 'dialog')
    expect(dialog?.props['aria-modal']).toBe('true')
    expect(heading(tree)).toBe('New: official TowerCab 3D scenery')
    expect(text(tree)).toBe('Download detailed buildings for the airports you work.')
    expect(tree.filter((e) => e.type === 'button').map((e) => words(e))).toEqual(['Choose airports', 'Not now'])
    expect(button(tree, 'Choose airports').props.className).toBe('control-button primary')
    expect(fakes.updateUISettings).not.toHaveBeenCalled()
  })

  it('names new scenery', () => {
    fakes.announced = ['KSFO']
    fakes.scenery = scenery([KSFO, KMRY])

    const tree = render()

    expect(heading(tree)).toBe('New official scenery')
    expect(text(tree)).toBe('Now available: Monterey (KMRY).')
  })

  it.each<[string, () => void]>([
    ['Choose airports', () => button(render(), 'Choose airports').props.onClick?.()],
    ['Not now', () => button(render(), 'Not now').props.onClick?.()],
    [
      'Escape',
      () => {
        render()
        fakes.escape?.()
      },
    ],
  ])('records what was told and closes on %s', (name, answer) => {
    answer()

    expect(fakes.updateUISettings.mock.calls).toEqual([[{ sceneryAnnounced: ['KSFO'] }]])
    expect(fakes.openBarScreen.mock.calls).toEqual(name === 'Choose airports' ? [['mods']] : [])
    expect(render()).toEqual([])
    expect(fakes.updateUISettings).toHaveBeenCalledTimes(1)
  })

  it('ignores a click on its overlay', () => {
    const overlay = byClass(render(), 'scenery-splash-overlay')

    overlay?.props.onClick?.()

    expect(overlay).toBeDefined()
    expect(heading(render())).toBe('New: official TowerCab 3D scenery')
    expect(fakes.updateUISettings).not.toHaveBeenCalled()
    expect(fakes.openBarScreen).not.toHaveBeenCalled()
  })

  it('records installed scenery without showing', () => {
    fakes.scenery = scenery([airport('KSFO', 'San Francisco', '1.0.0')])

    expect(render()).toEqual([])
    expect(fakes.updateUISettings.mock.calls).toEqual([[{ sceneryAnnounced: ['KSFO'] }]])
  })

  it('writes nothing when nothing changed', () => {
    fakes.announced = ['KSFO']

    expect(render()).toEqual([])
    expect(fakes.updateUISettings).not.toHaveBeenCalled()
  })

  it('is not moved by new data once open', () => {
    render()
    fakes.scenery = scenery([KSFO, KMRY])
    expect(heading(render(false))).toBe('New: official TowerCab 3D scenery')

    fakes.scenery = scenery([airport('KSFO', 'San Francisco', '1.0.0')])

    expect(heading(render(false))).toBe('New: official TowerCab 3D scenery')
    expect(fakes.updateUISettings).not.toHaveBeenCalled()
  })

  it('is absent in a remote browser', () => {
    fakes.isRemote = true

    expect(render()).toEqual([])
    expect(fakes.updateUISettings).not.toHaveBeenCalled()
  })
})

describe("the splash's picture", () => {
  const settle = () => new Promise((resolve) => setTimeout(resolve, 0))
  const area = (tree: ReactElement<Props>[]) => byClass(tree, 'scenery-splash-picture')
  const picture = (tree: ReactElement<Props>[]) => tree.find((e) => e.type === 'img')
  const KSFO_PICTURE = 'scenery-splash-picture'
  const OWN_PICTURE = 'scenery-splash-picture own'

  /** The splash for newly released scenery, opened, with its effects run */
  function announce(hasCard = true): ReactElement<Props>[] {
    fakes.announced = ['KSFO']
    fakes.scenery = scenery([KSFO, airport('KMRY', 'Monterey', null, hasCard), airport('KRNO', 'Reno', null, true)])
    render()
    return render()
  }

  it('asks for the first named airport alone, and draws it in an area that waits empty', async () => {
    const waiting = announce()
    expect(area(waiting)?.props.className).toBe(OWN_PICTURE)
    expect(picture(waiting)).toBeUndefined()
    expect(words(area(waiting))).toBe('')

    await settle()
    const tree = render()

    expect(fakes.sceneryCard.mock.calls).toEqual([['KMRY']])
    expect(area(tree)?.props.className).toBe(OWN_PICTURE)
    expect(picture(tree)?.props.src).toBe('asset://card.webp')
    expect(picture(tree)?.props.alt).toBe('Picture of Monterey')
  })

  it("shows KSFO's at once for an airport without a card", async () => {
    const tree = announce(false)
    await settle()

    expect(area(tree)?.props.className).toBe(KSFO_PICTURE)
    expect(fakes.sceneryCard).not.toHaveBeenCalled()
  })

  it("shows KSFO's when the picture does not arrive", async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    fakes.sceneryCard.mockRejectedValue(new Error('offline'))
    announce()

    await settle()
    const tree = render()

    expect(area(tree)?.props.className).toBe(KSFO_PICTURE)
    expect(picture(tree)).toBeUndefined()
    expect(warn).toHaveBeenCalledTimes(1)
    warn.mockRestore()
  })

  it("shows KSFO's when the picture cannot be drawn", async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    announce()
    await settle()

    const drawn = picture(render())
    expect(drawn).toBeDefined()
    drawn?.props.onError?.()
    const tree = render()

    expect(area(tree)?.props.className).toBe(KSFO_PICTURE)
    expect(picture(tree)).toBeUndefined()
    warn.mockRestore()
  })

  it('asks for nothing on the very first splash', async () => {
    fakes.scenery = scenery([airport('KSFO', 'San Francisco', null, true)])
    render()
    const tree = render()
    await settle()

    expect(area(tree)?.props.className).toBe(KSFO_PICTURE)
    expect(fakes.sceneryCard).not.toHaveBeenCalled()
  })
})

describe("the picker's scenery mark", () => {
  const rows = () => {
    hooks.next = 0
    const found = elements(AirportSelector()).filter((e) => e.props.className === 'airport-result')
    return found.map((row) => byClass(elements(row), 'scenery-mark'))
  }

  beforeEach(() => {
    const details = ['KSFO', 'KMRY'].map((icao) => [icao, { icao, name: icao, city: 'x', country: 'US' }] as const)
    fakes.picker = { airports: new Map(details), isAirportSelectorOpen: true }
  })

  it('marks a listed airport and no other', () => {
    const [ksfo, kmry] = rows()

    expect(words(ksfo)).toBe('Scenery')
    expect(ksfo?.props.title).toBe('Official TowerCab 3D scenery')
    expect(kmry).toBeUndefined()
  })

  it('marks nothing in a remote browser', () => {
    fakes.isRemote = true

    expect(rows()).toEqual([undefined, undefined])
  })
})
