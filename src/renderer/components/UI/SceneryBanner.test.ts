import type { ReactElement, ReactNode } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { SceneryData, SceneryJob } from '@/stores/sceneryStore'
import type { Buildings3D } from '@/types/settings'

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
  useRef: (initial: unknown) => ({ current: initial }),
  useEffect: (effect: () => void) => hooks.effects.push(effect),
  useSyncExternalStore: (_subscribe: unknown, getSnapshot: () => unknown) => getSnapshot(),
}))

const fakes = vi.hoisted(() => ({
  isRemote: false,
  airport: { icao: 'KSFO' } as { icao: string } | null,
  buildings3D: 'all' as Buildings3D,
  hasOwnScenery: false,
  dismissed: [] as string[],
  updateStatus: 'idle',
  scenery: {} as Record<string, unknown>,
  install: vi.fn(),
  retry: vi.fn(),
  cancel: vi.fn(),
  updateUISettings: vi.fn(),
}))
const fakeStore = vi.hoisted(() => (state: () => object) => {
  const hook = (selector?: (snapshot: object) => unknown) => (selector ? selector(state()) : state())
  return Object.assign(hook, { getState: state })
})

vi.mock('@/utils/remoteMode', () => ({ isRemoteMode: () => fakes.isRemote }))
vi.mock('@/services/ModService', () => ({
  modService: {
    subscribe: () => () => {},
    getRegistryVersion: () => 1,
    hasUserScenery: () => fakes.hasOwnScenery,
  },
}))
vi.mock('@/stores/sceneryStore', () => ({
  useSceneryStore: fakeStore(() => ({
    ...fakes.scenery,
    install: fakes.install,
    retry: fakes.retry,
    cancel: fakes.cancel,
  })),
}))
vi.mock('@/stores/airportStore', () => ({
  useAirportStore: fakeStore(() => ({ currentAirport: fakes.airport })),
}))
vi.mock('@/stores/settingsStore', () => ({
  useSettingsStore: fakeStore(() => ({
    cesium: { buildings3D: fakes.buildings3D },
    ui: { sceneryBannerDismissed: fakes.dismissed },
    updateUISettings: fakes.updateUISettings,
  })),
}))
vi.mock('@/stores/updateStore', () => ({
  useUpdateStore: fakeStore(() => ({ status: fakes.updateStatus })),
}))

type Props = {
  children?: ReactNode
  className?: string
  role?: string
  title?: string
  'aria-label'?: string
  'aria-modal'?: boolean | 'true'
  disabled?: boolean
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

const MB = 1048576
const OFFER = 'Official TowerCab 3D scenery is available for San Francisco (1.6 MB)'

function scenery(more: Partial<SceneryData> = {}): Record<string, unknown> {
  const airport = {
    code: 'KSFO',
    name: 'San Francisco',
    installedVersion: null,
    listedVersion: '1.0.0',
    listedSize: 1.6 * MB,
    updateAvailable: false,
    needsNewerApp: false,
    hasCard: false,
    cab: null,
  }
  return { airports: [airport], list: 'ok', jobs: {}, failures: {}, removals: {}, ...more }
}

function job(more: Partial<SceneryJob> = {}): Partial<SceneryData> {
  const base = { own: true, hasEnded: false, cancelling: false, settled: false, doneBytes: MB, totalBytes: 4 * MB }
  return { jobs: { KSFO: { ...base, ...more } } }
}

const FAILED: Partial<SceneryData> = { failures: { KSFO: { kind: 'damaged', message: 'A file is damaged' } } }

let SceneryBanner: typeof import('./SceneryBanner').default

/** A render, its effects, and the render they lead to */
function render(isClear = true): ReactElement<Props>[] {
  renderOnce(isClear)
  for (const effect of hooks.effects) effect()
  return renderOnce(isClear)
}

function renderOnce(isClear: boolean): ReactElement<Props>[] {
  hooks.next = 0
  hooks.effects = []
  return elements(SceneryBanner({ isClear }))
}

const box = (tree: ReactElement<Props>[]) => byClass(tree, 'update-notification')
const message = (tree: ReactElement<Props>[]) => words(byClass(tree, 'update-message'))

beforeEach(async () => {
  vi.resetModules()
  SceneryBanner = (await import('./SceneryBanner')).default
  hooks.slots = []
  Object.assign(fakes, {
    isRemote: false,
    airport: { icao: 'KSFO' },
    buildings3D: 'all',
    hasOwnScenery: false,
    dismissed: [],
    updateStatus: 'idle',
    scenery: scenery(),
  })
  for (const fake of [fakes.install, fakes.retry, fakes.cancel, fakes.updateUISettings]) fake.mockReset()
})

describe('the offer', () => {
  it('words the offer with its three buttons', () => {
    const tree = render()

    expect(box(tree)?.props.role).toBe('status')
    expect(box(tree)?.props.className).toBe('update-notification update-available')
    expect(message(tree)).toBe(OFFER)
    expect(tree.filter((e) => e.type === 'button').map((e) => words(e))).toEqual([
      'Download',
      'Not now',
      "Don't ask again",
    ])
    expect(button(tree, 'Download').props.className).toBe('update-button primary')
  })

  it.each(['all', 'cab'] as const)('is made with 3D Buildings at %s', (buildings3D) => {
    fakes.buildings3D = buildings3D

    expect(message(render())).toBe(OFFER)
  })

  it('downloads and follows the download', () => {
    button(render(), 'Download').props.onClick?.()
    fakes.scenery = scenery(job())

    expect(fakes.install).toHaveBeenCalledWith('KSFO')
    expect(message(render())).toBe('Scenery for San Francisco1.0 of 4.0 MB')
  })

  it('is gone for this run after Not now', () => {
    button(render(), 'Not now').props.onClick?.()

    expect(render()).toEqual([])
    expect(fakes.updateUISettings).not.toHaveBeenCalled()
  })

  it("writes the code to the dismissed ones after Don't ask again", () => {
    fakes.dismissed = ['KMRY']

    button(render(), "Don't ask again").props.onClick?.()

    expect(fakes.updateUISettings).toHaveBeenCalledWith({ sceneryBannerDismissed: ['KMRY', 'KSFO'] })
  })

  it.each<[string, () => void]>([
    ['3D Buildings off', () => (fakes.buildings3D = 'off')],
    ["a mod of the user's own", () => (fakes.hasOwnScenery = true)],
    ['no airport', () => (fakes.airport = null)],
    ['a remote browser', () => (fakes.isRemote = true)],
  ])('is absent with %s', (_name, arrange) => {
    arrange()

    expect(render()).toEqual([])
  })

  it('is absent while it is not its turn', () => {
    expect(render(false)).toEqual([])
  })

  it.each(['available', 'downloading', 'ready', 'error'])('waits while the update banner is %s', (status) => {
    fakes.updateStatus = status

    expect(render()).toEqual([])
  })

  it.each(['checking', 'up-to-date'])('does not wait while the update check is %s', (status) => {
    fakes.updateStatus = status

    expect(message(render())).toBe(OFFER)
  })
})

describe('the followed download', () => {
  const follow = (more: Partial<SceneryData>) => {
    button(render(), 'Download').props.onClick?.()
    fakes.scenery = scenery(more)
    return render()
  }

  it('shows its progress and cancels', () => {
    const tree = follow(job())

    expect(box(tree)?.props.className).toBe('update-notification update-downloading')
    expect(byClass(tree, 'progress-fill')?.props.style?.width).toBe('25%')
    expect(words(byClass(tree, 'progress-text'))).toBe('1.0 of 4.0 MB')
    button(tree, 'Cancel').props.onClick?.()
    expect(fakes.cancel).toHaveBeenCalledWith('KSFO')
  })

  it('has no amount while the total is unknown', () => {
    expect(byClass(follow(job({ totalBytes: null })), 'progress-text')).toBeUndefined()
  })

  it('disables Cancel while cancelling', () => {
    expect(button(follow(job({ cancelling: true })), 'Cancel').props.disabled).toBe(true)
  })

  it('stands lower while the update banner is drawn', () => {
    fakes.scenery = scenery()
    button(render(), 'Download').props.onClick?.()
    fakes.scenery = scenery(job())
    fakes.updateStatus = 'available'

    expect(box(render())?.props.className).toBe('update-notification update-downloading below-update')
  })

  it('is hidden while a dialog or screen is open and comes back after', () => {
    follow(job())

    expect(render(false)).toEqual([])
    expect(message(render())).toBe('Scenery for San Francisco1.0 of 4.0 MB')
  })

  it('forgets a download that ended, so a later one of the airport is not followed', () => {
    follow(job())
    fakes.scenery = scenery()
    expect(message(render())).toBe(OFFER)

    fakes.scenery = scenery(job())

    expect(render()).toEqual([])
  })

  it('keeps following the first of two downloads', () => {
    const first = scenery().airports as SceneryData['airports']
    const airports = [...first, { ...first[0], code: 'KMRY', name: 'Monterey' }]
    const jobs = job().jobs as SceneryData['jobs']
    follow(job())
    fakes.airport = { icao: 'KMRY' }
    fakes.scenery = scenery({ ...job(), airports })
    button(render(), 'Download').props.onClick?.()
    fakes.scenery = scenery({ airports, jobs: { ...jobs, KMRY: jobs.KSFO } })
    expect(message(render())).toContain('Monterey')

    fakes.airport = { icao: 'KSFO' }

    expect(message(render())).toBe('Scenery for San Francisco1.0 of 4.0 MB')
  })

  it('says why it failed, tries again and closes', () => {
    const tree = follow(FAILED)

    expect(box(tree)?.props.className).toBe('update-notification update-error')
    expect(byClass(tree, 'error')?.props.className).toBe('update-message error')
    expect(message(tree)).toBe('Download failed: A file is damaged')
    expect(button(tree, 'Try again').props.className).toBe('update-button primary')
    button(tree, 'Try again').props.onClick?.()
    expect(fakes.retry).toHaveBeenCalledWith('KSFO')
    expect(words(button(tree, 'Close'))).toBe('×')

    button(tree, 'Close').props.onClick?.()

    expect(render()).toEqual([])
  })
})
