import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { type SettingsChanges, withAcknowledged } from '@/stores/settingsChanges'
import type { AirportViewportConfig, GlobalAirportViewportConfig, GlobalSettings } from '@/types'
import { DEFAULT_GLOBAL_SETTINGS } from '@/types'
import type { Airport } from '@/types/airport'

/** The storage of the device whose page is being opened; a page keeps the one it was opened with */
const device = vi.hoisted(() => {
  const state = { items: new Map<string, string>() }
  const storageOf = (items: Map<string, string>) => ({
    get length() {
      return items.size
    },
    key: (index: number) => [...items.keys()][index] ?? null,
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => void items.set(key, String(value)),
    removeItem: (key: string) => void items.delete(key),
  })
  const page = {
    get localStorage() {
      return storageOf(state.items)
    },
    location: { search: '', href: 'http://localhost/', origin: 'http://localhost' },
    innerWidth: 1920,
  }
  Object.defineProperty(globalThis, 'window', { value: page, configurable: true, writable: true })
  Object.defineProperty(globalThis, 'localStorage', { get: () => storageOf(state.items), configurable: true })
  return state
})

/** One save as the host got it, however it was sent */
interface Save {
  by: string
  changes: SettingsChanges
}

/** The host: it merges the changes it is sent into its file, as the desktop app and its server do */
const host = {
  file: structuredClone(DEFAULT_GLOBAL_SETTINGS),
  saves: [] as Save[],
  /** What the next saves wait for before they are stored; a rejection fails the save */
  waits: [] as Promise<void>[],
}

async function store(by: string, changes: SettingsChanges): Promise<void> {
  host.saves.push({ by, changes })
  await host.waits.shift()
  host.file = withAcknowledged(host.file, changes)
}

vi.mock('@tauri-apps/api/core', () => ({
  invoke: async (command: string, { changes }: { changes?: SettingsChanges } = {}) => {
    if (command === 'get_global_settings_path') return 'global-settings.json'
    if (command === 'read_global_settings') return structuredClone(host.file)
    if (command === 'write_global_settings' && changes) return store(command, changes)
    throw new Error(`unexpected command ${command}`)
  },
}))

async function answer(_url: unknown, { method = 'GET', body }: RequestInit = {}): Promise<Response> {
  if (method === 'GET') return Response.json(host.file)
  try {
    await store(method, JSON.parse(String(body)))
  } catch {
    return new Response(null, { status: 500 })
  }
  return Response.json(host.file)
}

/** Holds the next save until it is let go */
function holdNextSave(): () => void {
  const { promise, resolve } = Promise.withResolvers<void>()
  host.waits.push(promise)
  return resolve
}

const KOAK: Airport = {
  icao: 'KOAK',
  iata: '',
  name: 'KOAK',
  city: '',
  state: '',
  country: 'US',
  elevation: 10,
  lat: 37.72,
  lon: -122.22,
  tz: '',
}
const KSFO: Airport = { ...KOAK, icao: 'KSFO', name: 'KSFO', lat: 37.62, lon: -122.38 }

const savedDefault = (heading: number) => ({
  heading,
  pitch: -5,
  fov: 50,
  positionOffsetX: 0,
  positionOffsetY: 0,
  positionOffsetZ: 0,
  topdownAltitude: 5000,
})
const savedBookmark = (heading: number, name = 'ramp') => ({ ...savedDefault(heading), viewMode: '3d' as const, name })

/** The file holds these airports */
function hostHolds(airportConfigs: Record<string, GlobalAirportViewportConfig>): void {
  host.file.viewports.airportConfigs = structuredClone(airportConfigs)
}

/** A device's storage that holds these parts of KOAK, with no view */
function storageWith(parts: Partial<AirportViewportConfig>): Map<string, string> {
  const airportViewportConfigs = { KOAK: { viewports: [], activeViewportId: 'main', ...parts } }
  return new Map([['viewport-store', JSON.stringify({ state: { airportViewportConfigs }, version: 0 })]])
}

/** Lets every save that waits for nothing end */
const settle = () => new Promise((resolve) => setTimeout(resolve, 0))

/** Loads the app's stores anew, as a page does; `read` is false for a page that has not read the settings yet */
async function open(items: Map<string, string> = new Map(), read = true) {
  device.items = items
  vi.resetModules()
  const { initializeGlobalSettings, useGlobalSettingsStore } = await import('@/stores/globalSettingsStore')
  const { useViewportStore } = await import('@/stores/viewportStore')
  const { useAirportStore } = await import('@/stores/airportStore')
  const { flushPendingGlobalSync } = await import('@/stores/viewport')
  const { importAirports } = await import('@/services/airportParts')
  useAirportStore.getState().loadAirports({ KOAK, KSFO })
  const readSettings = async () => {
    await initializeGlobalSettings()
    await settle()
  }
  if (read) await readSettings()
  const views = () => useViewportStore.getState()
  return {
    views,
    shared: () => useGlobalSettingsStore.getState(),
    readSettings,
    pick: (icao: string) => useAirportStore.getState().selectAirport(icao),
    /** Sends the airport data that waits, and lets the save end */
    sync: async () => {
      flushPendingGlobalSync()
      await settle()
    },
    saveAt: (slot: number, heading: number, name?: string) => {
      views().setHeading(heading)
      views().saveBookmark(slot, name)
    },
    importBookmarks: (bookmarks: Record<number, object>, mode: 'merge' | 'replace') =>
      importAirports({ KOAK: { bookmarks } } as never, new Set(['airports.KOAK.bookmarks']), mode),
  }
}

type Page = Awaited<ReturnType<typeof open>>

/** The airports that the host's saves so far named, with what they changed there */
const airportsSent = () => host.saves.flatMap(({ changes }) => changes.viewports?.airportConfigs ?? [])
const storedAtHost = () => host.file.viewports.airportConfigs.KOAK
const inStorage = (items: Map<string, string>): AirportViewportConfig =>
  JSON.parse(items.get('viewport-store') ?? 'null').state.airportViewportConfigs.KOAK
const headingsOf = (bookmarks: GlobalAirportViewportConfig['bookmarks']) =>
  Object.fromEntries(Object.entries(bookmarks ?? {}).map(([slot, { heading }]) => [slot, heading]))

vi.stubGlobal('fetch', answer)
// The first import of the stores is slow on a busy machine, so it runs here, where no test or hook timeout applies
await open()

beforeEach(() => {
  host.file = structuredClone(DEFAULT_GLOBAL_SETTINGS)
  host.saves = []
  host.waits = []
  Reflect.deleteProperty(window, '__TAURI__')
  vi.stubGlobal('fetch', answer)
  vi.spyOn(console, 'log').mockImplementation(() => {})
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('what a page sends', () => {
  it('picking an airport sends no bookmark, default view or label position', async () => {
    const page = await open()
    hostHolds({ KOAK: { bookmarks: { 5: savedBookmark(280) }, default3d: savedDefault(200), datablockPosition: 3 } })
    page.pick('KOAK')
    await page.sync()
    expect(host.saves).not.toEqual([])
    expect(airportsSent()).toEqual([])
    expect(headingsOf(storedAtHost().bookmarks)).toEqual({ 5: 280 })
  })

  it('a browser sends its changes by PATCH', async () => {
    const page = await open()
    await page.shared().updateDisplay({ leaderDistance: 4 })
    expect(host.saves).toEqual([{ by: 'PATCH', changes: { display: { leaderDistance: 4 } } }])
  })

  it('the desktop sends its changes beside the whole settings', async () => {
    Reflect.set(window, '__TAURI__', {})
    const page = await open()
    host.saves = []
    await page.shared().updateDisplay({ leaderDistance: 4 })
    expect(host.saves).toEqual([{ by: 'write_global_settings', changes: { display: { leaderDistance: 4 } } }])
  })

  it('a change that failed to save goes with the next save', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const page = await open()
    const refused = Promise.reject(new Error('disk full'))
    refused.catch(() => {})
    host.waits.push(refused)
    await expect(page.shared().updateDisplay({ leaderDistance: 4 })).rejects.toThrow()
    expect(host.file.display.leaderDistance).toBe(2)
    await page.shared().updateDisplay({ showGroundTraffic: false })
    expect(host.file.display).toMatchObject({ leaderDistance: 4, showGroundTraffic: false })
  })

  it('a save while an earlier one still runs sends both changes', async () => {
    const page = await open()
    const release = holdNextSave()
    const first = page.shared().updateDisplay({ leaderDistance: 4 })
    await page.shared().updateDisplay({ showGroundTraffic: false })
    expect(host.saves.map(({ changes }) => changes)).toEqual([
      { display: { leaderDistance: 4 } },
      { display: { leaderDistance: 4, showGroundTraffic: false } },
    ])
    release()
    await first
    expect(host.saves).toHaveLength(2)
  })

  it.each<[string, (page: Page) => Promise<void>]>([
    ['alone', async () => {}],
    ['with another change', (page) => page.shared().updateDisplay({ showGroundTraffic: false })],
  ])('a value put back while its save runs is put back at the host too: %s', async (_what, change) => {
    const page = await open()
    const release = holdNextSave()
    const first = page.shared().updateDisplay({ leaderDistance: 4 })
    const second = page.shared().updateDisplay({ leaderDistance: 2 })
    const third = change(page)
    release()
    await Promise.all([first, second, third])
    await settle()
    expect(host.file.display).toEqual(page.shared().display)
    expect(host.file.display.leaderDistance).toBe(2)
  })

  it('a save with nothing changed writes nothing', async () => {
    const page = await open()
    await page.shared().updateDisplay({ leaderDistance: page.shared().display.leaderDistance })
    await page.shared().setViewports(page.shared().viewports)
    expect(host.saves).toEqual([])
  })

  it.each([
    ['a new device', () => new Map<string, string>()],
    ['a device that stored them before', () => storageWith({ default3d: savedDefault(200) })],
  ])('loading, and opening an airport, in a browser writes no default view and no bookmark: %s', async (_what, items) => {
    const { topdownAltitude: _, ...olderBookmark } = savedBookmark(280)
    hostHolds({ KOAK: { bookmarks: { 5: olderBookmark }, default3d: savedDefault(200) } })
    const page = await open(items())
    expect(host.saves).toEqual([])
    page.pick('KOAK')
    await page.sync()
    expect(airportsSent()).toEqual([])
  })
})

describe('what a device still stores', () => {
  const stored = () => storageWith({ bookmarks: { 5: savedBookmark(280) } })

  it.each([false, true])(
    'the last bookmark deleted elsewhere is gone on a device that still stores it (desktop: %s)',
    async (desktop) => {
      if (desktop) Reflect.set(window, '__TAURI__', {})
      hostHolds({ KOAK: { bookmarks: {} } })
      const items = stored()
      const page = await open(items)
      page.pick('KOAK')
      expect(page.views().getBookmarks()).toEqual({})
      page.views().setDatablockPosition(7)
      await page.sync()
      expect(storedAtHost()).toEqual({ bookmarks: {}, datablockPosition: 7 })
      expect(inStorage(items).bookmarks).toEqual({})
    },
  )

  it.each<[string, Record<string, GlobalAirportViewportConfig>]>([
    ['the airport', { KSFO: { datablockPosition: 3 } }],
    ['any list of the airport', { KOAK: { datablockPosition: 3 } }],
  ])('a bookmark of an airport the file lacks is sent: it lacks %s', async (_what, airports) => {
    Reflect.set(window, '__TAURI__', {})
    hostHolds(airports)
    await open(stored())
    expect(headingsOf(storedAtHost().bookmarks)).toEqual({ 5: 280 })
    expect(host.file.viewports.airportConfigs).toMatchObject(airports)
  })

  it('an empty list left in storage does not take another device its bookmarks', async () => {
    const emptied = await open(storageWith({ bookmarks: {} }))
    emptied.pick('KOAK')
    await emptied.sync()
    expect(airportsSent()).toEqual([])
    const page = await open(stored())
    page.pick('KOAK')
    expect(headingsOf(page.views().getBookmarks())).toEqual({ 5: 280 })
    page.views().setDatablockPosition(7)
    await page.sync()
    expect(headingsOf(storedAtHost().bookmarks)).toEqual({ 5: 280 })
  })

  it('a page whose storage cannot be opened still saves what it changed', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const held = Object.getOwnPropertyDescriptor(window, 'localStorage') as PropertyDescriptor
    Object.defineProperty(window, 'localStorage', {
      get: () => {
        throw new Error('denied')
      },
      configurable: true,
    })
    try {
      const page = await open()
      page.pick('KOAK')
      page.saveAt(5, 50)
      await page.sync()
    } finally {
      Object.defineProperty(window, 'localStorage', held)
    }
    expect(headingsOf(storedAtHost().bookmarks)).toEqual({ 5: 50 })
  })

  it('a page that has not read the settings saves nothing', async () => {
    const page = await open(stored(), false)
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    page.pick('KOAK')
    page.saveAt(6, 60)
    await page.sync()
    expect(host.saves).toEqual([])
  })
})

describe('two pages, of which the second has not heard of what the first saved', () => {
  const two = { bookmarks: { 5: savedBookmark(10), 7: savedBookmark(70) } }
  const last = { bookmarks: { 5: savedBookmark(10) } }
  /** An airport at the host, each bookmark as its heading and name and each default view as its heading */
  const inShort = ({ bookmarks, default3d, default2d, datablockPosition }: GlobalAirportViewportConfig) => ({
    bookmarks:
      bookmarks &&
      Object.fromEntries(Object.entries(bookmarks).map(([slot, { heading, name }]) => [slot, [heading, name ?? null]])),
    default3d: default3d?.heading,
    default2d: default2d?.heading,
    datablockPosition,
  })
  const setDefault = (heading: number) => (page: Page) => {
    page.views().setHeading(heading)
    page.views().saveCurrentAsDefault()
  }

  it.each<[string, GlobalAirportViewportConfig, (page: Page) => unknown, (page: Page) => unknown, object]>([
    ['adds 5, adds 6', {}, (a) => a.saveAt(5, 50), (b) => b.saveAt(6, 60), { bookmarks: { 5: [50, null], 6: [60, null] } }],
    ['adds 5, picks an airport', {}, (a) => a.saveAt(5, 50), (b) => b.pick('KSFO'), { bookmarks: { 5: [50, null] } }],
    [
      'adds 5, changes a setting',
      {},
      (a) => a.saveAt(5, 50),
      (b) => b.shared().updateDisplay({ leaderDistance: 4 }),
      { bookmarks: { 5: [50, null] } },
    ],
    ['adds 5, adds 5', {}, (a) => a.saveAt(5, 50), (b) => b.saveAt(5, 60), { bookmarks: { 5: [60, null] } }],
    [
      're-saves 5, renames 5',
      last,
      (a) => a.saveAt(5, 50, 'ramp'),
      (b) => b.views().renameBookmark(5, 'gate'),
      { bookmarks: { 5: [50, 'gate'] } },
    ],
    [
      'renames 5, re-saves 5 without a name',
      last,
      (a) => a.views().renameBookmark(5, 'gate'),
      (b) => b.saveAt(5, 60),
      { bookmarks: { 5: [60, null] } },
    ],
    [
      'renames 5, renames 5',
      last,
      (a) => a.views().renameBookmark(5, 'gate'),
      (b) => b.views().renameBookmark(5, 'stand'),
      { bookmarks: { 5: [10, 'stand'] } },
    ],
    [
      'deletes 5, renames 5',
      two,
      (a) => a.views().deleteBookmark(5),
      (b) => b.views().renameBookmark(5, 'stand'),
      { bookmarks: { 7: [70, 'ramp'] } },
    ],
    [
      'renames 5, deletes 5',
      two,
      (a) => a.views().renameBookmark(5, 'gate'),
      (b) => b.views().deleteBookmark(5),
      { bookmarks: { 7: [70, 'ramp'] } },
    ],
    [
      're-saves 5, deletes 5',
      two,
      (a) => a.saveAt(5, 50),
      (b) => b.views().deleteBookmark(5),
      { bookmarks: { 7: [70, 'ramp'] } },
    ],
    [
      'deletes 5, re-saves 5',
      last,
      (a) => a.views().deleteBookmark(5),
      (b) => b.saveAt(5, 60),
      { bookmarks: { 5: [60, null] } },
    ],
    ['deletes 5, the last, and picks an airport', last, (a) => a.views().deleteBookmark(5), (b) => b.pick('KSFO'), { bookmarks: {} }],
    [
      'deletes 5, the last, and sets the label position',
      last,
      (a) => a.views().deleteBookmark(5),
      (b) => b.views().setDatablockPosition(7),
      { bookmarks: {}, datablockPosition: 7 },
    ],
    ['sets default 3D, sets default 3D', {}, setDefault(50), setDefault(60), { default3d: 60 }],
    [
      'sets default 3D, sets default 2D',
      {},
      setDefault(50),
      (b) => {
        b.views().setViewMode('topdown')
        setDefault(60)(b)
      },
      { default3d: 50, default2d: 60 },
    ],
    [
      'sets default 3D, sets the label position',
      {},
      setDefault(50),
      (b) => b.views().setDatablockPosition(7),
      { default3d: 50, datablockPosition: 7 },
    ],
    [
      'sets the label position, sets the label position',
      {},
      (a) => a.views().setDatablockPosition(3),
      (b) => b.views().setDatablockPosition(7),
      { datablockPosition: 7 },
    ],
    [
      'adds 9, imports 5 and 6 to merge',
      last,
      (a) => a.saveAt(9, 90),
      (b) => b.importBookmarks({ 5: savedBookmark(50), 6: savedBookmark(60) }, 'merge'),
      { bookmarks: { 5: [50, 'ramp'], 6: [60, 'ramp'], 9: [90, null] } },
    ],
    [
      'adds 9, imports 6 in place of all',
      last,
      (a) => a.saveAt(9, 90),
      (b) => b.importBookmarks({ 6: savedBookmark(60) }, 'replace'),
      { bookmarks: { 6: [60, 'ramp'], 9: [90, null] } },
    ],
  ])('%s', async (_what, shared, actA, actB, expected) => {
    hostHolds({ KOAK: shared })
    const [a, b] = [await open(), await open()]
    for (const page of [a, b]) page.pick('KOAK')
    await actA(a)
    await a.sync()
    await actB(b)
    await b.sync()
    expect(inShort(storedAtHost())).toEqual(expected)
  })
})

describe('two tabs of one browser', () => {
  /** Both tabs at KOAK, which the host and their storage know */
  async function openTabs(): Promise<{ items: Map<string, string>; tabs: [Page, Page] }> {
    hostHolds({ KOAK: { datablockPosition: 3 } })
    const items = new Map<string, string>()
    const tabs: [Page, Page] = [await open(items), await open(items)]
    for (const tab of tabs) tab.pick('KOAK')
    return { items, tabs }
  }
  const storedHeading = (items: Map<string, string>) => inStorage(items).viewports[0].cameraState.heading

  it('two tabs keep the bookmark each saved at one airport', async () => {
    const { items, tabs } = await openTabs()
    tabs[0].saveAt(5, 50)
    tabs[1].saveAt(6, 60)
    for (const tab of tabs) await tab.sync()
    expect(headingsOf(inStorage(items).bookmarks)).toEqual({ 5: 50, 6: 60 })
    expect(headingsOf(storedAtHost().bookmarks)).toEqual({ 5: 50, 6: 60 })
  })

  it('importing a bookmark keeps the view the other tab stored since', async () => {
    const { items, tabs } = await openTabs()
    tabs[0].views().setHeading(123)
    tabs[1].importBookmarks({ 6: savedBookmark(60) }, 'merge')
    expect(storedHeading(items)).toBe(123)
    expect(headingsOf(inStorage(items).bookmarks)).toEqual({ 6: 60 })
  })

  it("a bookmark the shared settings bring leaves the other tab's newer view stored", async () => {
    hostHolds({ KOAK: { datablockPosition: 3 } })
    const items = new Map<string, string>()
    const first = await open(items)
    first.pick('KOAK')
    first.views().setHeading(50)
    const second = await open(items, false)
    first.views().setHeading(123)
    hostHolds({ KOAK: { bookmarks: { 5: savedBookmark(280) } } })
    await second.readSettings()
    expect(storedHeading(items)).toBe(123)
    expect(headingsOf(inStorage(items).bookmarks)).toEqual({ 5: 280 })
  })

  it('each keeps the default view and the label position the other saved, and the last view wins', async () => {
    const { items, tabs } = await openTabs()
    tabs[0].views().setHeading(50)
    tabs[0].views().saveCurrentAsDefault()
    tabs[1].views().setDatablockPosition(7)
    tabs[1].views().setHeading(60)
    expect(inStorage(items)).toMatchObject({ default3d: { heading: 50 }, datablockPosition: 7 })
    expect(storedHeading(items)).toBe(60)
  })

  it('a default view saved where the other tab has just stored a view leaves that view', async () => {
    const items = new Map<string, string>()
    const [first, second] = [await open(items), await open(items)]
    for (const tab of [first, second]) tab.pick('KOAK')
    first.views().setHeading(123)
    second.views().saveCurrentAsDefault()
    expect(storedHeading(items)).toBe(123)
    expect(inStorage(items).default3d?.heading).toBe(0)
  })
})
