import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { type SettingsChanges, withAcknowledged } from '@/stores/settingsChanges'
import type { AirportViewportConfig, GlobalAirportViewportConfig } from '@/types'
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

/** The host: it merges the changes it is sent into its file, as the desktop app and its server do */
const host = {
  file: structuredClone(DEFAULT_GLOBAL_SETTINGS),
  saves: [] as SettingsChanges[],
  reads: 0,
  /** What the next saves wait for before they are stored; a rejection fails the save */
  saveWaits: [] as Promise<void>[],
  /** What the next reads wait for before their answer, which is of the moment they came; a rejection fails the read */
  readWaits: [] as Promise<void>[],
  /** Called as each read comes */
  onRead: () => {},
}

async function store(changes: SettingsChanges): Promise<void> {
  host.saves.push(changes)
  await host.saveWaits.shift()
  host.file = withAcknowledged(host.file, changes)
}

async function read() {
  host.reads++
  const file = structuredClone(host.file)
  host.onRead()
  await host.readWaits.shift()
  return file
}

const tauri = vi.hoisted(() => ({ listen: vi.fn<(event: string, heard: () => void) => Promise<() => void>>() }))
vi.mock('@tauri-apps/api/event', () => ({ listen: tauri.listen }))
vi.mock('@tauri-apps/api/core', () => ({
  invoke: async (command: string, { changes }: { changes?: SettingsChanges } = {}) => {
    if (command === 'get_global_settings_path') return 'global-settings.json'
    if (command === 'read_global_settings') return read()
    if (command === 'write_global_settings' && changes) return store(changes)
    throw new Error(`unexpected command ${command}`)
  },
}))

async function answer(_url: unknown, { method = 'GET', body }: RequestInit = {}): Promise<Response> {
  if (method === 'GET') return Response.json(await read())
  try {
    await store(JSON.parse(String(body)))
  } catch {
    return new Response(null, { status: 500 })
  }
  return Response.json(host.file)
}

/** Holds the next of these requests until it is let go */
function holdNext(waits: Promise<void>[]): () => void {
  const { promise, resolve } = Promise.withResolvers<void>()
  waits.push(promise)
  return resolve
}

function failNext(waits: Promise<void>[]): void {
  const failed = Promise.reject(new Error('unreachable'))
  failed.catch(() => {})
  waits.push(failed)
}

/** Holds the next read; `reached` resolves once the host has it */
function holdNextRead() {
  const { promise: reached, resolve } = Promise.withResolvers<void>()
  host.onRead = resolve
  return { reached, release: holdNext(host.readWaits) }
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

const savedBookmark = (heading: number) => ({
  heading,
  pitch: -5,
  fov: 50,
  positionOffsetX: 0,
  positionOffsetY: 0,
  positionOffsetZ: 0,
  topdownAltitude: 5000,
  viewMode: '3d' as const,
  name: 'ramp',
})

/** Lets every save that waits for nothing end */
const settle = () => new Promise((resolve) => setTimeout(resolve, 0))

const headingsOf = (bookmarks: GlobalAirportViewportConfig['bookmarks']) =>
  Object.fromEntries(Object.entries(bookmarks ?? {}).map(([slot, { heading }]) => [slot, heading]))

/** Loads the app's stores anew, as a page does; `isRead` is false for a page that has not read the settings yet */
async function open(items: Map<string, string> = new Map(), isRead = true) {
  device.items = items
  vi.resetModules()
  const { initializeGlobalSettings, useGlobalSettingsStore } = await import('@/stores/globalSettingsStore')
  const { useViewportStore } = await import('@/stores/viewportStore')
  const { useAirportStore } = await import('@/stores/airportStore')
  const { flushPendingGlobalSync } = await import('@/stores/viewport')
  const { takeAirportsAsKnown } = await import('@/stores/hostSettings')
  const news = await import('@/services/sharedAirportNews')
  useAirportStore.getState().loadAirports({ KOAK })
  if (isRead) {
    await initializeGlobalSettings()
    await settle()
  }
  const views = () => useViewportStore.getState()
  const shared = () => useGlobalSettingsStore.getState()
  return {
    views,
    shared,
    readSettings: initializeGlobalSettings,
    pick: () => useAirportStore.getState().selectAirport('KOAK'),
    hear: news.readSharedAirports,
    notice: news.followAirportNotice,
    listen: news.listenForSharedAirports,
    takeAirportsAsKnown,
    /** Sends the airport data that waits, and lets the save end */
    sync: async () => {
      flushPendingGlobalSync()
      await settle()
    },
    saveAt: (slot: number, heading: number) => {
      views().setHeading(heading)
      views().saveBookmark(slot)
    },
    /** The bookmarks at KOAK by both of the page's stores, which have to agree */
    bookmarks: () => {
      const shown = headingsOf(views().airportViewportConfigs.KOAK?.bookmarks)
      expect(headingsOf(shared().viewports.airportConfigs.KOAK?.bookmarks)).toEqual(shown)
      return shown
    },
  }
}

type Page = Awaited<ReturnType<typeof open>>

const openAt = async (items?: Map<string, string>): Promise<Page> => {
  const page = await open(items)
  page.pick()
  await page.sync()
  return page
}

/** Another device's save, which reaches the host alone */
function savedElsewhere(KOAK: object): void {
  host.file = withAcknowledged(host.file, { viewports: { airportConfigs: { KOAK } } })
}

const atHost = () => headingsOf(host.file.viewports.airportConfigs.KOAK?.bookmarks)
const airportsSent = () => host.saves.flatMap(({ viewports }) => viewports?.airportConfigs ?? [])
const inStorage = (items: Map<string, string>): AirportViewportConfig =>
  JSON.parse(items.get('viewport-store') ?? 'null').state.airportViewportConfigs.KOAK
const storedHeading = (items: Map<string, string>) => inStorage(items).viewports[0].cameraState.heading

vi.stubGlobal('fetch', answer)
// The first import of the stores is slow on a busy machine, so it runs here, where no test or hook timeout applies
await open()

beforeEach(() => {
  Object.assign(host, { file: structuredClone(DEFAULT_GLOBAL_SETTINGS), saves: [], reads: 0 })
  Object.assign(host, { saveWaits: [], readWaits: [], onRead: () => {} })
  Reflect.deleteProperty(window, '__TAURI__')
  window.location.search = ''
  vi.stubGlobal('fetch', answer)
  tauri.listen.mockReset().mockResolvedValue(() => {})
  vi.spyOn(console, 'log').mockImplementation(() => {})
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('news of airport data saved elsewhere', () => {
  it('shows a bookmark, a default view and a label position without a reload, and sends none of them back', async () => {
    const [a, b] = [await openAt(), await openAt()]
    a.saveAt(5, 50)
    a.views().saveCurrentAsDefault()
    a.views().setDatablockPosition(7)
    await a.sync()
    host.saves = []

    await b.hear()

    expect(b.bookmarks()).toEqual({ 5: 50 })
    expect(b.views().airportViewportConfigs.KOAK.default3d?.heading).toBe(50)
    expect(b.views().getDatablockPosition()).toBe(7)
    await b.sync()
    await b.shared().updateDisplay({ leaderDistance: 4 })
    expect(host.saves).toEqual([{ display: { leaderDistance: 4 } }])
  })

  it('takes no other setting', async () => {
    const page = await openAt()
    host.file.display.leaderDistance = 4
    host.file.viewports.orbitSettings = { ...host.file.viewports.orbitSettings, distance: 1234 }
    await page.hear()
    expect(page.shared().display.leaderDistance).toBe(2)
    expect(page.shared().viewports.orbitSettings.distance).not.toBe(1234)
    expect(page.views().globalOrbitSettings.distance).not.toBe(1234)
  })

  it('moves no camera and stores no view', async () => {
    const items = new Map<string, string>()
    const [page, otherTab] = [await openAt(items), await openAt(items)]
    page.views().setHeading(50)
    otherTab.views().setHeading(123)
    const { viewports } = page.views()
    savedElsewhere({ bookmarks: { 5: savedBookmark(280) }, default3d: savedBookmark(200) })

    await page.hear()

    expect(page.bookmarks()).toEqual({ 5: 280 })
    expect(page.views().viewports).toBe(viewports)
    expect(storedHeading(items)).toBe(123)
    expect(headingsOf(inStorage(items).bookmarks)).toEqual({ 5: 280 })
  })

  it.each([
    ['one of two', { 5: savedBookmark(50), 7: savedBookmark(70) }, { 7: 70 }],
    ['the last', { 5: savedBookmark(50) }, {}],
  ])('a bookmark deleted elsewhere is not sent back by the next save: %s', async (_what, bookmarks, left) => {
    savedElsewhere({ bookmarks })
    const page = await openAt()
    savedElsewhere({ bookmarks: { 5: null } })
    await page.hear()
    expect(page.bookmarks()).toEqual(left)
    page.views().setDatablockPosition(7)
    await page.sync()
    expect(airportsSent()).toEqual([{ KOAK: { datablockPosition: 7 } }])
    expect(atHost()).toEqual(left)
  })
})

describe('a change of the page that the host does not have yet', () => {
  it('survives the news and is saved, when it still waits to be sent', async () => {
    const page = await openAt()
    page.saveAt(6, 60)
    savedElsewhere({ bookmarks: { 5: savedBookmark(50) } })
    await page.hear()
    expect(page.bookmarks()).toEqual({ 5: 50, 6: 60 })
    await page.sync()
    expect(atHost()).toEqual({ 5: 50, 6: 60 })
  })

  it('survives the news and is sent by the next save, when its own save failed', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const page = await openAt()
    page.saveAt(6, 60)
    failNext(host.saveWaits)
    await page.sync()
    savedElsewhere({ bookmarks: { 5: savedBookmark(50) } })
    await page.hear()
    expect(page.bookmarks()).toEqual({ 5: 50, 6: 60 })
    expect(atHost()).toEqual({ 5: 50 })
    await page.shared().updateDisplay({ leaderDistance: 4 })
    expect(atHost()).toEqual({ 5: 50, 6: 60 })
  })

  it('a save the news starts undoes nothing of what was read, also with another save beside it', async () => {
    savedElsewhere({ bookmarks: { 5: savedBookmark(50) } })
    const page = await openAt()
    page.saveAt(6, 60)
    savedElsewhere({ bookmarks: { 5: null, 7: savedBookmark(70) } })
    const release = holdNext(host.saveWaits)
    await page.hear()
    const beside = page.shared().updateDisplay({ leaderDistance: 4 })
    release()
    await beside
    await settle()
    expect(page.bookmarks()).toEqual({ 6: 60, 7: 70 })
    expect(atHost()).toEqual({ 6: 60, 7: 70 })
  })

  it('saves that overlap while the airports are taken send back none of the older ones', async () => {
    const page = await openAt()
    const releases = [holdNext(host.saveWaits), holdNext(host.saveWaits)]
    page.saveAt(6, 60)
    await page.sync()
    const beside = page.shared().updateDisplay({ leaderDistance: 4 })
    savedElsewhere({ bookmarks: { 7: savedBookmark(70) } })
    page.takeAirportsAsKnown(host.file.viewports.airportConfigs, page.shared().viewports.airportConfigs)
    for (const release of releases) release()
    await beside
    await settle()
    expect(atHost()).toEqual({ 6: 60, 7: 70 })
  })

  it('a save the news starts that fails is sent by the next one', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const page = await openAt()
    page.saveAt(6, 60)
    savedElsewhere({ bookmarks: { 5: savedBookmark(50) } })
    failNext(host.saveWaits)
    await page.hear()
    await settle()
    expect(atHost()).toEqual({ 5: 50 })
    await page.shared().updateDisplay({ leaderDistance: 4 })
    expect(atHost()).toEqual({ 5: 50, 6: 60 })
  })
})

describe('when the host is read', () => {
  it('news during a read is read again, once', async () => {
    const page = await openAt()
    host.reads = 0
    const { reached, release } = holdNextRead()
    const heard = [page.hear()]
    await reached
    savedElsewhere({ bookmarks: { 5: savedBookmark(50) } })
    heard.push(page.hear(), page.hear(), page.hear())
    expect(host.reads).toBe(1)
    release()
    await Promise.all(heard)
    expect(host.reads).toBe(2)
    expect(page.bookmarks()).toEqual({ 5: 50 })
  })

  it('a save that starts during the read is not lost', async () => {
    const page = await openAt()
    host.reads = 0
    savedElsewhere({ bookmarks: { 5: savedBookmark(50) } })
    const { reached, release } = holdNextRead()
    const heard = page.hear()
    await reached
    page.saveAt(6, 60)
    await page.sync()
    expect(atHost()).toEqual({ 5: 50, 6: 60 })
    release()
    await heard
    expect(host.reads).toBe(2)
    expect(page.bookmarks()).toEqual({ 5: 50, 6: 60 })
  })

  it('news waits for the saves of the page that run', async () => {
    const page = await openAt()
    host.reads = 0
    const release = holdNext(host.saveWaits)
    page.saveAt(6, 60)
    await page.sync()
    const heard = page.hear()
    await settle()
    expect(host.reads).toBe(0)
    release()
    await heard
    expect(host.reads).toBe(1)
    expect(page.bookmarks()).toEqual({ 6: 60 })
  })

  it('news before the page has its settings is read once it has them', async () => {
    const page = await open(new Map(), false)
    host.reads = 0
    const heard = page.hear()
    await settle()
    expect(host.reads).toBe(0)
    const { reached, release } = holdNextRead()
    const loaded = page.readSettings()
    await reached
    savedElsewhere({ bookmarks: { 5: savedBookmark(50) } })
    release()
    await Promise.all([loaded, heard])
    expect(page.bookmarks()).toEqual({ 5: 50 })
  })

  it('a failed read leaves all as it was, and the next news reads again', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    const page = await openAt()
    page.saveAt(6, 60)
    savedElsewhere({ bookmarks: { 5: savedBookmark(50) } })
    const { airportViewportConfigs } = page.views()
    const { viewports } = page.shared()
    host.saves = []
    failNext(host.readWaits)
    await page.hear()
    expect(error).toHaveBeenCalledOnce()
    expect(page.views().airportViewportConfigs).toBe(airportViewportConfigs)
    expect(page.shared().viewports).toBe(viewports)
    expect(host.saves).toEqual([])
    await page.hear()
    expect(page.bookmarks()).toEqual({ 5: 50, 6: 60 })
  })
})

describe('who hears the news', () => {
  it('the desktop page listens once, and reads at the event', async () => {
    Reflect.set(window, '__TAURI__', {})
    const page = await openAt()
    await page.listen()
    await page.listen()
    expect(tauri.listen).toHaveBeenCalledOnce()
    const [event, heard] = tauri.listen.mock.calls[0]
    expect(event).toBe('shared-airports-changed')
    savedElsewhere({ bookmarks: { 5: savedBookmark(50) } })
    const { reached, release } = holdNextRead()
    heard()
    await reached
    release()
    await page.hear()
    expect(page.bookmarks()).toEqual({ 5: 50 })
  })

  it("a browser page reads at the host's notice, and at no other message", async () => {
    const page = await openAt()
    host.reads = 0
    for (const message of ['{"type":"scenery_changed","code":"KOAK"}', 'not json', 'null', '[]']) page.notice(message)
    await settle()
    expect(host.reads).toBe(0)
    savedElsewhere({ bookmarks: { 5: savedBookmark(50) } })
    const { reached, release } = holdNextRead()
    page.notice('{"type":"airports_changed"}')
    await reached
    release()
    await page.hear()
    expect(page.bookmarks()).toEqual({ 5: 50 })
  })

  it('a browser page listens to no event of the desktop', async () => {
    await (await open()).listen()
    expect(tauri.listen).not.toHaveBeenCalled()
  })

  it('an inset listens to nothing and asks for nothing', async () => {
    Reflect.set(window, '__TAURI__', {})
    window.location.search = '?viewportId=inset-1&parentOrigin=http%3A%2F%2Flocalhost'
    const page = await open()
    host.reads = 0
    await page.listen()
    await page.hear()
    expect(tauri.listen).not.toHaveBeenCalled()
    expect(host.reads).toBe(0)
  })
})

describe('an airport opened after another tab stored it', () => {
  it("takes the view from storage, and not an old tab's bookmarks, default view or label position", async () => {
    savedElsewhere({ bookmarks: {} })
    const items = new Map<string, string>()
    const page = await open(items)
    const otherTab = await openAt(items)
    otherTab.views().setHeading(123)
    const entry = JSON.parse(items.get('viewport-store') ?? 'null')
    const old = { bookmarks: { 5: savedBookmark(280) }, default3d: savedBookmark(200), datablockPosition: 3 }
    Object.assign(entry.state.airportViewportConfigs.KOAK, old)
    items.set('viewport-store', JSON.stringify(entry))

    page.pick()

    expect(page.views().viewports[0].cameraState.heading).toBe(123)
    expect(page.bookmarks()).toEqual({})
    expect(page.views().airportViewportConfigs.KOAK.default3d).toBeUndefined()
    page.views().setDatablockPosition(7)
    await page.sync()
    expect(airportsSent()).toEqual([{ KOAK: { datablockPosition: 7 } }])
    expect(storedHeading(items)).toBe(123)
  })
})
