import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AirportViewportConfig, GlobalAirportViewportConfig, GlobalViewportSettings, Viewport } from '@/types'
import type { Airport } from '@/types/airport'

const page = vi.hoisted(() => {
  const items = new Map<string, string>()
  const refused = new Set<string>()
  const storage = {
    get length() {
      return items.size
    },
    key: (index: number) => [...items.keys()][index] ?? null,
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => {
      if (refused.has(key)) throw new Error('QuotaExceededError')
      items.set(key, String(value))
    },
    removeItem: (key: string) => {
      items.delete(key)
    },
  }
  const location = { search: '', href: 'http://localhost/', origin: 'http://localhost' }
  // The stores look their storage up at window.localStorage when they are created
  Object.defineProperty(globalThis, 'window', {
    value: { localStorage: storage, location, innerWidth: 1920 },
    configurable: true,
    writable: true,
  })
  Object.defineProperty(globalThis, 'localStorage', { value: storage, configurable: true })
  return { items, location, refused }
})

const DEVICE_VIEWS_KEY = 'viewport-store-device-views'
const INSET_PAGE = '?viewportId=inset-1&parentOrigin=http%3A%2F%2Flocalhost'
const AT_EYE = { positionOffsetX: 0, positionOffsetY: 0, positionOffsetZ: 0 }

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
const KPDX: Airport = { ...KOAK, icao: 'KPDX', name: 'KPDX', lat: 45.59, lon: -122.6 }

function sharedCamera(heading: number) {
  return {
    ...AT_EYE,
    viewMode: '3d',
    heading,
    pitch: 0,
    fov: 60,
    topdownAltitude: 5000,
    followMode: 'tower',
    followZoom: 1,
    orbitDistance: 500,
    orbitHeading: 315,
    orbitPitch: 15,
  }
}

const savedDefault = (heading: number) => ({ ...AT_EYE, heading, pitch: -5, fov: 50, topdownAltitude: 5000 })
const savedBookmark = (heading: number) => ({ ...savedDefault(heading), viewMode: '3d', name: 'final' })

/** An airport in the shared file, as an older version wrote it: with a main view and an inset */
function fileWithViews(heading: number): GlobalAirportViewportConfig {
  const layout = { x: 0.02, y: 0.02, width: 0.24, height: 0.3, zIndex: 1 }
  return {
    mainCamera: sharedCamera(heading),
    insets: [{ id: 'file-inset', layout, cameraState: sharedCamera(heading + 1) }],
    bookmarks: { 5: savedBookmark(280) },
  }
}

/** The views this device stored itself */
function storeViews(icao: string, headings: number[], rest: object = {}): void {
  const viewports = headings.map((heading, index) => ({
    id: index === 0 ? 'main' : `inset-${index}`,
    layout: { x: 0, y: 0, width: index === 0 ? 1 : 0.24, height: index === 0 ? 1 : 0.3, zIndex: index },
    cameraState: {
      ...sharedCamera(heading),
      followingCallsign: null,
      preFollowState: null,
      lookAtTarget: null,
      pendingLookAtPosition: null,
      cameraVersion: 0,
      savedMode3dState: null,
      savedMode2dState: null,
    },
  }))
  const airportViewportConfigs = { [icao]: { viewports, activeViewportId: 'main', ...rest } }
  page.items.set('viewport-store', JSON.stringify({ state: { airportViewportConfigs }, version: 0 }))
}

/** Starts the page's stores with the shared settings read; a second start is a reload with the storage kept */
async function start(airportConfigs: Record<string, GlobalAirportViewportConfig> = {}, initialized = true) {
  vi.resetModules()
  const { useGlobalSettingsStore } = await import('@/stores/globalSettingsStore')
  const posted = vi.fn(async (viewports: GlobalViewportSettings) => useGlobalSettingsStore.setState({ viewports }))
  const orbitSettings = { distance: 900, heading: 315, pitch: 15 }
  useGlobalSettingsStore.setState({
    initialized,
    setViewports: posted,
    viewports: { airportConfigs, orbitSettings, lastAirportIcao: null },
  })
  const { useViewportStore } = await import('@/stores/viewportStore')
  const { useAirportStore } = await import('@/stores/airportStore')
  const { flushPendingGlobalSync } = await import('@/stores/viewport')
  const { modService } = await import('@/services/ModService')
  const { readSharedAirports } = await import('@/services/sharedAirportNews')
  const { withFlightWritten } = await import('@/stores/viewport/deviceViews')
  const { startManipulation, endManipulation } = await import('@/stores/viewport/viewportHelpers')
  await Promise.resolve()
  useAirportStore.getState().loadAirports({ KOAK, KSFO, KPDX })
  vi.spyOn(useAirportStore.getState(), 'addToRecent').mockImplementation(() => {})
  const views = () => useViewportStore.getState()
  return {
    useViewportStore,
    airports: () => useAirportStore.getState(),
    views,
    posted,
    sync: flushPendingGlobalSync,
    /** The host tells of what another page saved there */
    hearOfSave: async (viewports: GlobalViewportSettings) => {
      vi.stubGlobal('fetch', async () => Response.json({ viewports }))
      await readSharedAirports()
    },
    /** The shared settings of a page started without them are read now */
    settingsArrive: () => useGlobalSettingsStore.setState({ initialized: true }),
    drag: startManipulation,
    drop: endManipulation,
    /** One frame of the camera hook on a flight, whose camera looks to `heading` */
    flightFrame: (heading: number, pitch = -60) => {
      views().checkMainFlight({ heading, pitch })
      useViewportStore.setState((state) => withFlightWritten(state, 'main', { heading, pitch }))
    },
    sceneryLooksTo: (heading: number) =>
      vi.spyOn(modService, 'getDefaultCamera').mockReturnValue({ lat: KOAK.lat, lon: KOAK.lon, height: 40, heading }),
    stored: (icao: string) => views().airportViewportConfigs[icao]?.viewports,
    saveDefaultElsewhere: (icao: string, heading: number) =>
      useViewportStore.setState((state) => ({
        airportViewportConfigs: {
          ...state.airportViewportConfigs,
          [icao]: {
            ...(state.airportViewportConfigs[icao] ?? { viewports: [], activeViewportId: 'main' }),
            default3d: savedDefault(heading),
          },
        },
      })),
  }
}

type Page = Awaited<ReturnType<typeof start>>

/** The airports' configs as the storage all pages share holds them now */
const inStorage = (): Record<string, AirportViewportConfig> =>
  JSON.parse(page.items.get('viewport-store') ?? 'null').state.airportViewportConfigs

const headings = (viewports: Viewport[] | undefined) => viewports?.map(({ cameraState }) => cameraState.heading)

// The first import of the stores is slow on a busy machine, so it runs here, where no test or hook timeout applies
await start()

beforeEach(() => {
  page.items.clear()
  page.refused.clear()
  page.location.search = ''
  Reflect.deleteProperty(window, '__TAURI__')
  vi.spyOn(console, 'log').mockImplementation(() => {})
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('what a device shares of its views', () => {
  it('posts nothing when the camera moves', async () => {
    const { airports, views, posted, sync } = await start()
    airports().selectAirport('KOAK')
    sync()
    posted.mockClear()

    views().setHeading(50)
    views().addViewport()
    sync()

    expect(posted).not.toHaveBeenCalled()
  })

  it.each<[string, (page: Page) => void, object]>([
    ['bookmark', ({ views }) => views().saveBookmark(3), { bookmarks: { 3: { heading: 50 } } }],
    ['default view', ({ views }) => views().saveCurrentAsDefault(), { default3d: { heading: 50 } }],
    ['label position', ({ views }) => views().setDatablockPosition(7), { datablockPosition: 7 }],
  ])('posts a saved %s without the view on screen', async (_what, save, shared) => {
    const opened = await start()
    opened.airports().selectAirport('KOAK')
    opened.views().setHeading(50)
    opened.sync()
    opened.posted.mockClear()

    save(opened)
    opened.sync()

    expect(opened.posted).toHaveBeenCalledTimes(1)
    const { KOAK: airport } = opened.posted.mock.calls[0][0].airportConfigs
    expect(airport).toMatchObject(shared)
    expect(Object.keys(airport)).toEqual(Object.keys(shared))
  })

  it("keeps its own main view and insets over the file's", async () => {
    storeViews('KOAK', [123, 45])
    const { airports, views } = await start({ KOAK: fileWithViews(90) })

    airports().selectAirport('KOAK')

    expect(headings(views().viewports)).toEqual([123, 45])
    expect(views().getBookmarks()?.[5]?.heading).toBe(280)
  })
})

describe('an airport this device has no view of', () => {
  it('opens at the shared default view', async () => {
    const { airports, views } = await start({ KOAK: { default3d: savedDefault(200) } })
    airports().selectAirport('KOAK')
    expect(views().getActiveCameraState()).toMatchObject({ heading: 200, pitch: -5, fov: 50 })
  })

  it("opens at the app's default with the scenery's heading when no default is saved", async () => {
    const { airports, views, sceneryLooksTo } = await start({ KOAK: { bookmarks: { 5: savedBookmark(280) } } })
    sceneryLooksTo(77)
    airports().selectAirport('KOAK')
    expect(views().getActiveCameraState().heading).toBe(77)
    expect(views().cameraAtSelection?.heading).toBe(77)
  })
})

it('a view with an inset comes back after leaving, and after a reload', async () => {
  const file = { KOAK: { bookmarks: { 5: savedBookmark(280) } } }
  const first = await start(file)
  first.airports().selectAirport('KOAK')
  first.views().addViewport()
  first.views().setHeading(50)
  first.airports().deselectAirport()
  first.airports().selectAirport('KOAK')
  expect(headings(first.views().viewports)).toEqual([0, 50])

  const second = await start(file)
  second.airports().selectAirport('KOAK')

  expect(headings(second.views().viewports)).toEqual([0, 50])
})

describe("the file's views on the desktop", () => {
  beforeEach(() => {
    Reflect.set(window, '__TAURI__', {})
  })

  it('are taken once for an airport without a view, and not again after its own was cleared', async () => {
    const first = await start({ KOAK: fileWithViews(90) })
    expect(headings(first.stored('KOAK'))).toEqual([90, 91])
    expect(first.posted).not.toHaveBeenCalled()
    first.airports().selectAirport('KOAK')
    expect(first.views().getBookmarks()?.[5]?.heading).toBe(280)
    expect(headings(first.views().viewports)).toEqual([90, 91])

    page.items.delete('viewport-store')
    const second = await start({ KOAK: fileWithViews(90) })

    expect(second.stored('KOAK')).toEqual([])
  })

  it('leave a view of its own alone, and are taken before the sync strips them', async () => {
    storeViews('KOAK', [123])
    const { stored, posted } = await start({ KOAK: fileWithViews(90), KSFO: fileWithViews(180) })
    expect(posted).toHaveBeenCalledTimes(1)
    expect(headings(stored('KOAK'))).toEqual([123])
    expect(headings(stored('KSFO'))).toEqual([180, 181])
  })

  it('are not taken when that cannot be recorded', async () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {})
    page.refused.add(DEVICE_VIEWS_KEY)
    const { stored } = await start({ KOAK: fileWithViews(90) })
    expect(stored('KOAK')).toEqual([])
    expect(errors).toHaveBeenCalledTimes(1)
  })
})

describe('the cameras a browser stored for addresses', () => {
  const addressCamera = JSON.stringify({ ...savedDefault(234), viewMode: '3d' })

  it("are laid over the airport's stored view once; a bookmark's stays", async () => {
    storeViews('KOAK', [123, 45])
    page.items.set('tc3d-url-cam:KOAK', addressCamera)
    page.items.set('tc3d-url-cam:KOAK:3', addressCamera)

    const { stored } = await start({ KOAK: fileWithViews(90) })

    expect(headings(stored('KOAK'))).toEqual([234, 45])
    expect(page.items.has('tc3d-url-cam:KOAK')).toBe(false)
    expect(page.items.get('tc3d-url-cam:KOAK:3')).toBe(addressCamera)
  })

  it('make a view where none is stored', async () => {
    page.items.set('tc3d-url-cam:KOAK', addressCamera)
    const { airports, views } = await start({ KOAK: fileWithViews(90) })
    expect(page.items.has('tc3d-url-cam:KOAK')).toBe(false)
    airports().selectAirport('KOAK')
    expect(headings(views().viewports)).toEqual([234])
  })

  it.each([true, false])('and the views in the file are left alone by an inset page (desktop: %s)', async (desktop) => {
    page.location.search = INSET_PAGE
    if (desktop) Reflect.set(window, '__TAURI__', {})
    page.items.set('tc3d-url-cam:KOAK', addressCamera)
    const { stored } = await start({ KSFO: fileWithViews(90) })
    expect(page.items.get('tc3d-url-cam:KOAK')).toBe(addressCamera)
    expect(page.items.has(DEVICE_VIEWS_KEY)).toBe(false)
    expect([stored('KOAK'), stored('KSFO')]).toEqual([undefined, []])
  })
})

describe('a view opened and left alone', () => {
  /** What the camera hook does on the way to an airport */
  function fly({ views, flightFrame }: Page): void {
    const { heading, pitch } = views().viewports[0].cameraState
    views().beginMainFlight('airport')
    flightFrame(140)
    flightFrame(70)
    flightFrame(heading, pitch)
    views().landMainFlight()
  }

  it.each<[string, (page: Page) => void]>([
    ['left to the menu', () => {}],
    ['switched away from', ({ airports }) => airports().selectAirport('KSFO')],
    ['flown to', fly],
    ['a bookmark saved', ({ views }) => views().saveBookmark(3)],
    ['a label position saved', ({ views }) => views().setDatablockPosition(7)],
    ['a default view saved', ({ views }) => views().saveCurrentAsDefault()],
  ])('is not stored, and a default view saved later shows: %s', async (_case, act) => {
    const opened = await start()
    opened.airports().selectAirport('KOAK')
    act(opened)
    opened.airports().deselectAirport()
    expect(opened.stored('KOAK') ?? []).toEqual([])

    opened.saveDefaultElsewhere('KOAK', 200)
    opened.airports().selectAirport('KOAK')

    expect(opened.views().getActiveCameraState().heading).toBe(200)
  })

  it("stays so when the scenery's heading arrives late", async () => {
    const { airports, views, stored, sceneryLooksTo } = await start()
    airports().selectAirport('KOAK')
    sceneryLooksTo(77)
    airports().followDefaultCamera('KOAK', { turnIfUnmoved: true })
    expect(views().getActiveCameraState().heading).toBe(77)
    airports().deselectAirport()
    expect(stored('KOAK') ?? []).toEqual([])
  })

  it('is stored once it was turned by one degree, and when it is turned back', async () => {
    const { airports, views, stored } = await start()
    airports().selectAirport('KOAK')
    views().adjustHeading(1)
    expect(headings(stored('KOAK'))).toEqual([1])
    views().adjustHeading(-1)
    expect(headings(stored('KOAK'))).toEqual([0])
  })

  it('is stored once an inset was opened', async () => {
    const { airports, views, stored } = await start()
    airports().selectAirport('KOAK')
    views().addViewport()
    expect(stored('KOAK')).toHaveLength(2)
  })
})

describe('a flight of the camera', () => {
  it('out to the globe stores nothing at an airport picked on the way', async () => {
    const { airports, stored, flightFrame, saveDefaultElsewhere, views } = await start()
    airports().selectAirport('KOAK')
    airports().deselectAirport()
    flightFrame(100)
    airports().selectAirport('KSFO')
    flightFrame(50, -75)
    flightFrame(5, -88)
    expect(stored('KSFO') ?? []).toEqual([])
    airports().deselectAirport()
    expect(stored('KSFO') ?? []).toEqual([])

    saveDefaultElsewhere('KSFO', 200)
    airports().selectAirport('KSFO')

    expect(views().getActiveCameraState().heading).toBe(200)
  })

  it('to one airport stores nothing at the next one picked on the way', async () => {
    const { airports, stored, flightFrame, views } = await start()
    airports().selectAirport('KOAK')
    airports().selectAirport('KSFO')
    views().beginMainFlight('airport')
    flightFrame(100)
    airports().selectAirport('KPDX')
    flightFrame(50)
    views().landMainFlight()
    views().refreshCamera()
    airports().deselectAirport()
    expect([stored('KSFO') ?? [], stored('KPDX') ?? []]).toEqual([[], []])
  })

  it('that ends early stores nothing', async () => {
    const { airports, stored, flightFrame, views } = await start()
    airports().selectAirport('KOAK')
    views().beginMainFlight('airport')
    flightFrame(100)
    views().cancelMainFlight()
    views().refreshCamera()
    airports().deselectAirport()
    expect(stored('KOAK') ?? []).toEqual([])
  })

  it('stores the view when the user drags after the flight is cut short', async () => {
    const { airports, stored, flightFrame, views, drag, drop } = await start()
    airports().selectAirport('KOAK')
    views().beginMainFlight('airport')
    flightFrame(100)
    views().cancelMainFlight()
    drag()
    views().adjustHeading(20)
    drop()
    expect(headings(stored('KOAK'))).toEqual([120])
  })

  it('stores the view when the user turns after the landing', async () => {
    const { airports, stored, flightFrame, views } = await start()
    airports().selectAirport('KOAK')
    views().beginMainFlight('airport')
    flightFrame(100)
    flightFrame(0, 0)
    views().landMainFlight()
    views().adjustHeading(1)
    expect(headings(stored('KOAK'))).toEqual([1])
  })
})

describe('the opening flight at an airport with a stored view', () => {
  const MID_FLIGHT = 47

  /** KOAK stored at 123, opened from the menu, its flight under way */
  async function openFlying(): Promise<Page> {
    storeViews('KOAK', [123])
    const opened = await start()
    opened.airports().selectAirport('KOAK')
    opened.views().beginMainFlight('airport')
    opened.flightFrame(20)
    opened.flightFrame(MID_FLIGHT)
    return opened
  }

  const storedHeadings = () => headings(inStorage().KOAK.viewports)

  it.each<[string, (page: Page) => void]>([
    ['left for another airport', ({ airports }) => airports().selectAirport('KSFO')],
    ['left to the menu', ({ airports }) => airports().deselectAirport()],
    ['reloaded', () => {}],
  ])('keeps the stored heading when %s on the way', async (_what, leave) => {
    leave(await openFlying())
    expect(storedHeadings()).toEqual([123])
    const reloaded = await start()
    reloaded.airports().selectAirport('KOAK')
    expect(headings(reloaded.views().viewports)).toEqual([123])
  })

  it('keeps what another tab stores meanwhile', async () => {
    storeViews('KOAK', [123])
    const first = await start()
    first.airports().selectAirport('KOAK')
    const second = await start()
    second.airports().selectAirport('KOAK')
    second.views().beginMainFlight('airport')
    second.flightFrame(20)
    first.views().setHeading(200)
    second.flightFrame(MID_FLIGHT)
    first.views().saveBookmark(3)
    second.flightFrame(123, 0)
    second.views().landMainFlight()
    expect(storedHeadings()).toEqual([200])
    expect(inStorage().KOAK.bookmarks?.[3]?.heading).toBe(200)
  })

  it('stores a new zoom with the heading the view had', async () => {
    const { views, flightFrame } = await openFlying()
    views().setFov(30)
    flightFrame(60)
    expect(inStorage().KOAK.viewports[0].cameraState).toMatchObject({ heading: 123, pitch: 0, fov: 30 })
  })

  it('stores the heading the user drags to', async () => {
    const { views, drag, drop } = await openFlying()
    views().cancelMainFlight()
    drag()
    views().adjustHeading(10)
    drop()
    expect(storedHeadings()).toEqual([MID_FLIGHT + 10])
  })

  it('changes nothing stored when it lands and nothing was touched', async () => {
    storeViews('KOAK', [123])
    const { airports, views, flightFrame } = await start()
    airports().selectAirport('KOAK')
    const before = page.items.get('viewport-store')
    views().beginMainFlight('airport')
    for (const heading of [20, MID_FLIGHT]) {
      flightFrame(heading)
      expect(page.items.get('viewport-store')).toBe(before)
    }
    flightFrame(123, 0)
    views().landMainFlight()
    expect(headings(views().viewports)).toEqual([123])
    expect(page.items.get('viewport-store')).toBe(before)
  })

  it('stores an inset opened on the way, and the main view as it was', async () => {
    const { views } = await openFlying()
    views().addViewport()
    expect(storedHeadings()).toEqual([123, MID_FLIGHT])
  })

  it('stores a mode switched to on the way with its own heading, and the 3D view as it was', async () => {
    const { views, flightFrame } = await openFlying()
    views().toggleViewMode()
    flightFrame(60)
    const { heading, pitch, viewMode, savedMode3dState } = inStorage().KOAK.viewports[0].cameraState
    expect({ heading, pitch, viewMode }).toEqual({ heading: 0, pitch: -90, viewMode: 'topdown' })
    expect(savedMode3dState?.heading).toBe(123)
    views().toggleViewMode()
    expect(storedHeadings()).toEqual([123])
  })

  it('saves a default view and a bookmark as they are on screen, and the view as it was', async () => {
    const { views } = await openFlying()
    views().saveCurrentAsDefault()
    views().saveBookmark(3)
    const { default3d, bookmarks } = inStorage().KOAK
    expect([default3d?.heading, bookmarks?.[3]?.heading]).toEqual([MID_FLIGHT, MID_FLIGHT])
    expect(storedHeadings()).toEqual([123])
  })

  it('back from an aircraft keeps the heading the user turned to before', async () => {
    const { views, flightFrame } = await openFlying()
    flightFrame(123, 0)
    views().landMainFlight()
    views().setHeading(50)
    views().beginMainFlight('followEnd')
    flightFrame(MID_FLIGHT)
    expect(storedHeadings()).toEqual([50])
  })
})

describe('two tabs of one browser', () => {
  async function openTwoTabs(): Promise<[Page, Page]> {
    storeViews('KOAK', [10])
    const tabs: [Page, Page] = [await start(), await start()]
    tabs[0].airports().selectAirport('KOAK')
    return tabs
  }

  const reload = async () => {
    const { stored, views } = await start()
    return { KOAK: headings(stored('KOAK')), KSFO: headings(stored('KSFO')), configs: views().airportViewportConfigs }
  }

  it('keep the view turned in one when the other moves elsewhere', async () => {
    const [first, second] = await openTwoTabs()
    first.views().setHeading(123)
    second.airports().selectAirport('KSFO')
    second.views().setHeading(50)
    expect(await reload()).toMatchObject({ KOAK: [123], KSFO: [50] })
  })

  it('keep the views both change in turn', async () => {
    const [first, second] = await openTwoTabs()
    second.airports().selectAirport('KSFO')
    for (const heading of [20, 30]) {
      first.views().setHeading(heading)
      second.views().setHeading(heading + 1)
    }
    first.views().setHeading(40)
    expect(await reload()).toMatchObject({ KOAK: [40], KSFO: [31] })
  })

  it('keep a bookmark saved in one when the camera moves in the other', async () => {
    const [first, second] = await openTwoTabs()
    second.airports().selectAirport('KSFO')
    first.views().saveBookmark(3)
    second.views().setHeading(50)
    expect((await reload()).configs.KOAK.bookmarks?.[3]?.heading).toBe(10)
  })

  it('show the view the other stored once the airport is opened', async () => {
    const [first, second] = await openTwoTabs()
    first.views().setHeading(123)
    second.airports().selectAirport('KSFO')
    second.airports().selectAirport('KOAK')
    expect(headings(second.views().viewports)).toEqual([123])
  })

  /** Both tabs at KOAK, the first turned it and saved a bookmark since */
  async function turnInFirst(): Promise<[Page, Page]> {
    const [first, second] = await openTwoTabs()
    second.airports().selectAirport('KOAK')
    first.views().setHeading(123)
    first.views().saveBookmark(3)
    return [first, second]
  }

  const expectKoakOfFirst = (heading = 123) => {
    expect(headings(inStorage().KOAK.viewports)).toEqual([heading])
    expect(inStorage().KOAK.bookmarks?.[3]?.heading).toBe(123)
  }

  it('show what the other saved while this one waited at the menu, and keep it', async () => {
    const [first, second] = await openTwoTabs()
    first.views().setHeading(123)
    first.views().saveBookmark(3)
    first.sync()
    await second.hearOfSave(first.posted.mock.calls[0][0])

    second.airports().selectAirport('KOAK')

    expect(headings(second.views().viewports)).toEqual([123])
    expect(second.views().getBookmarks()?.[3]?.heading).toBe(123)
    expectKoakOfFirst()
  })

  it.each<[string, (page: Page) => void]>([
    ['goes to another airport', ({ airports }) => airports().selectAirport('KSFO')],
    ['goes to the menu', ({ airports }) => airports().deselectAirport()],
    ['has its camera refreshed', ({ views }) => views().refreshCamera()],
  ])('keep what one stored when the other, unchanged at the same airport, %s', async (_what, act) => {
    const [, second] = await turnInFirst()
    act(second)
    expectKoakOfFirst()
  })

  it('open the airport anew with what the other stored, and a turn there keeps its bookmark', async () => {
    const [, second] = await turnInFirst()
    second.airports().selectAirport('KSFO')
    second.airports().selectAirport('KOAK')
    expect(headings(second.views().viewports)).toEqual([123])
    second.views().adjustHeading(1)
    expectKoakOfFirst(124)
  })

  describe('while one still loads the shared settings', () => {
    async function openLoadingTab(): Promise<[Page, Page]> {
      const [first] = await openTwoTabs()
      first.views().saveBookmark(3)
      first.sync()
      const shared = first.posted.mock.calls.at(-1)?.[0].airportConfigs
      expect(shared?.KOAK.bookmarks?.[3]?.heading).toBe(10)
      const second = await start(shared, false)
      second.airports().selectAirport('KOAK')
      first.views().setHeading(123)
      return [first, second]
    }

    it('keep what the other stored once they arrive', async () => {
      const [, second] = await openLoadingTab()
      second.settingsArrive()
      expect(headings(inStorage().KOAK.viewports)).toEqual([123])
    })

    it('store its own turn of the same airport, the last one', async () => {
      const [, second] = await openLoadingTab()
      second.views().setHeading(50)
      second.settingsArrive()
      expect(headings(inStorage().KOAK.viewports)).toEqual([50])
    })
  })

  it('keep a bookmark deleted in one when the camera moves in the other', async () => {
    const [first, second] = await turnInFirst()
    second.airports().selectAirport('KSFO')
    second.airports().selectAirport('KOAK')
    second.airports().selectAirport('KSFO')
    first.views().deleteBookmark(3)
    second.views().setHeading(50)
    expect(inStorage().KOAK.bookmarks).toEqual({})
    expect(headings(inStorage().KSFO.viewports)).toEqual([50])
  })

  it('drop from storage an airport one drops, but none it never had', async () => {
    const [first, second] = await openTwoTabs()
    first.airports().selectAirport('KPDX')
    first.views().setHeading(20)
    second.useViewportStore.setState({ airportViewportConfigs: {} })
    expect(Object.keys(inStorage())).toEqual(['KPDX'])
  })
})

describe('the stored views', () => {
  it('are neither read nor written in the frames of a camera move, but once it ends', async () => {
    const { airports, views, drag, drop } = await start()
    airports().selectAirport('KOAK')
    drag()
    const written = vi.spyOn(window.localStorage, 'setItem')
    const read = vi.spyOn(window.localStorage, 'getItem')
    for (const delta of [1, 2, 3]) views().adjustHeading(delta)
    expect([read.mock.calls, written.mock.calls]).toEqual([[], []])

    drop()

    expect(written).toHaveBeenCalledTimes(1)
  })

  it('are written anew, with one error, over what cannot be read', async () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {})
    const { airports, views } = await start()
    airports().selectAirport('KOAK')
    page.items.set('viewport-store', '{not json')
    views().setHeading(50)
    views().setHeading(60)
    expect(errors).toHaveBeenCalledTimes(1)
    expect(headings((await start()).stored('KOAK'))).toEqual([60])
  })

  it('are not parsed in the frames of a turn by key, and hold the view at its end', async () => {
    const { airports, views } = await start()
    airports().selectAirport('KOAK')
    views().adjustHeading(1)
    const parsed = vi.spyOn(JSON, 'parse')
    const written = vi.spyOn(JSON, 'stringify')
    for (let frame = 1; frame < 100; frame++) views().adjustHeading(1)
    const parses = parsed.mock.calls.length
    const textsToCompare = written.mock.calls.filter(([, replacer]) => typeof replacer === 'function').length
    parsed.mockRestore()
    written.mockRestore()

    expect({ parses, textsToCompare }).toEqual({ parses: 0, textsToCompare: 99 })
    expect(headings(inStorage().KOAK.viewports)).toEqual([100])
  })

  it.each<[string, () => void, number]>([
    ['removed', () => page.items.delete('viewport-store'), 0],
    ['damaged', () => page.items.set('viewport-store', '{not json'), 1],
  ])('hold every airport of the page again after they were %s', async (_what, harm, errorCount) => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {})
    const { airports, views } = await start()
    for (const icao of ['KSFO', 'KPDX', 'KOAK']) {
      airports().selectAirport(icao)
      views().setHeading(50)
    }

    harm()
    views().setHeading(60)

    const held = Object.entries(inStorage()).map(([icao, { viewports }]) => [icao, headings(viewports)])
    expect(Object.fromEntries(held)).toEqual({ KSFO: [50], KPDX: [50], KOAK: [60] })
    expect(errors).toHaveBeenCalledTimes(errorCount)
  })

  it('hold no look-at, so an inset opens again where it looked', async () => {
    const first = await start()
    first.airports().selectAirport('KOAK')
    first.views().addViewport()
    first.views().setHeading(45)
    first.views().lookAtPosition(37.7, -122.2, 100)

    const second = await start()
    second.airports().selectAirport('KOAK')

    const { cameraState } = second.views().viewports[1]
    expect(cameraState).toMatchObject({ heading: 45, lookAtTarget: null, pendingLookAtPosition: null })
    expect(second.stored('KOAK')?.[1].cameraState.pendingLookAtPosition).toBeNull()
  })

  it('that an older version saved with a look-at open without it', async () => {
    storeViews('KOAK', [10, 45])
    const saved = JSON.parse(page.items.get('viewport-store') ?? '')
    const inset = saved.state.airportViewportConfigs.KOAK.viewports[1]
    inset.cameraState.pendingLookAtPosition = { lat: 37.7, lon: -122.2, altitudeFt: 100 }
    page.items.set('viewport-store', JSON.stringify(saved))

    const { airports, views } = await start()
    airports().selectAirport('KOAK')

    expect(views().viewports[1].cameraState).toMatchObject({ heading: 45, pendingLookAtPosition: null })
  })
})

describe('the view stored after something done during a flight', () => {
  /** KOAK stored at 123, its flight under way */
  async function openFlying(): Promise<Page> {
    storeViews('KOAK', [123])
    const opened = await start()
    opened.airports().selectAirport('KOAK')
    opened.views().beginMainFlight('airport')
    opened.flightFrame(20)
    opened.flightFrame(47)
    return opened
  }
  const storedCamera = () => inStorage().KOAK.viewports[0].cameraState

  it('is the top-down view switched to, when a first install turns the 3D view at the landing', async () => {
    const { airports, views, flightFrame, sceneryLooksTo } = await openFlying()
    sceneryLooksTo(200)
    airports().followDefaultCamera('KOAK', { turnIfUnmoved: true })
    expect(views().mainFlight?.turnWaits).toBe(true)
    views().toggleViewMode()
    views().setHeading(33)
    const chosen = { viewMode: 'topdown', heading: 33, pitch: -90 }
    flightFrame(60)
    flightFrame(122, -1)
    expect(storedCamera()).toMatchObject(chosen)

    views().landMainFlight()
    views().refreshCamera()

    expect(storedCamera()).toMatchObject({ ...chosen, savedMode3dState: { heading: 200 } })
  })

  it.each(['followAircraft', 'followAircraftInOrbit'] as const)('is the one before the flight after %s ends', async (follow) => {
    const { views, flightFrame } = await openFlying()
    views()[follow]('UAL3')
    flightFrame(122, -1)
    views().landMainFlight()
    views().stopFollowing()
    expect(views().viewports[0].cameraState).toMatchObject({ heading: 123, pitch: 0 })
    expect(storedCamera()).toMatchObject({ heading: 123, pitch: 0 })
  })
})

describe("a hand turn while the main view's camera flies", () => {
  /** KOAK stored at 123, its flight under way */
  async function openFlying(): Promise<Page> {
    storeViews('KOAK', [123])
    const opened = await start()
    opened.airports().selectAirport('KOAK')
    opened.views().beginMainFlight('airport')
    opened.flightFrame(20)
    return opened
  }
  const storedCamera = () => inStorage().KOAK.viewports[0].cameraState
  const land = ({ flightFrame, views }: Page) => {
    flightFrame(123, 0)
    views().landMainFlight()
  }
  const turn = ({ views }: Page) => {
    views().adjustHeading(20)
    views().adjustPitch(5)
  }
  const dragTurn = (page: Page) => {
    page.drag()
    turn(page)
    page.drop()
  }

  it.each<[string, (page: Page) => void, (page: Page) => void]>([
    ['a drag, left before the landing', dragTurn, () => {}],
    ['a drag, left after the landing', dragTurn, land],
    ['a turn without one, left before the landing', turn, () => {}],
    ['a turn without one, left after the landing', turn, land],
  ])('changes neither the view nor what is stored: %s', async (_what, act, arrive) => {
    const page = await openFlying()
    const before = page.views().viewports[0].cameraState
    act(page)
    expect(page.views().viewports[0].cameraState).toEqual(before)
    page.flightFrame(47)
    arrive(page)
    page.airports().selectAirport('KSFO')
    expect(storedCamera()).toMatchObject({ heading: 123, pitch: 0 })
  })

  it('leaves a waiting first-install turn to happen at the landing', async () => {
    const page = await openFlying()
    page.sceneryLooksTo(200)
    page.airports().followDefaultCamera('KOAK', { turnIfUnmoved: true })
    turn(page)
    land(page)
    expect(page.views().viewports[0].cameraState.heading).toBe(200)
  })

  it('still turns an inset', async () => {
    const page = await openFlying()
    const inset = page.views().addViewport()
    page.views().setActiveViewport(inset)
    const { heading } = page.views().viewports[1].cameraState
    turn(page)
    expect(page.views().viewports[1].cameraState.heading).toBe((heading + 20) % 360)
  })

  it('holds a look asked for on the way until the landing, with the view stored as before it', async () => {
    const page = await openFlying()
    const { isMainFlying } = await import('@/stores/viewport/mainFlight')
    page.views().setLookAtTarget(200, -3)
    expect(isMainFlying(page.views(), 'main')).toBe(true)
    expect(isMainFlying(page.views(), 'inset-1')).toBe(false)
    land(page)
    expect(isMainFlying(page.views(), 'main')).toBe(false)
    expect(page.views().viewports[0].cameraState.lookAtTarget).toEqual({ heading: 200, pitch: -3 })
    expect(storedCamera()).toMatchObject({ heading: 123, pitch: 0 })
  })
})

describe('a bookmark or a reset while the camera flies', () => {
  /** KOAK stored at 123 with a bookmark, its flight under way */
  async function openFlying(bookmarkHeading = 280) {
    storeViews('KOAK', [123], { bookmarks: { 3: savedBookmark(bookmarkHeading) } })
    const opened = await start()
    const { modService } = await import('@/services/ModService')
    const { onViewSet } = await import('@/stores/viewResets')
    vi.spyOn(modService, 'hasDefaultCameraInCab').mockReturnValue(true)
    opened.airports().selectAirport('KOAK')
    opened.views().beginMainFlight('airport')
    opened.flightFrame(47, -5)
    /** What the view showed each time it was told of a new camera */
    const told: [string, number][] = []
    onViewSet((viewportId) => told.push([viewportId, opened.views().viewports[0].cameraState.heading]))
    return { ...opened, told }
  }
  const storedCamera = () => inStorage().KOAK.viewports[0].cameraState

  it.each<[string, (page: Page) => void]>([
    ['a bookmark', ({ views }) => views().loadBookmark(3)],
    ['a reset to the saved default', (page) => (page.saveDefaultElsewhere('KOAK', 200), page.views().resetToDefault())],
    ['a reset with no saved default', ({ views }) => views().resetToDefault()],
    ["a reset to the app's default", ({ views }) => views().resetToAppDefault()],
    ['Back to Cab', ({ views }) => views().goToCab()],
    ['a reset of the view', ({ views }) => views().resetView()],
  ])('tells once of the new camera before it writes it: %s', async (_what, act) => {
    const page = await openFlying()
    act(page)
    expect(page.told).toEqual([['main', 47]])
  })

  it('tells of nothing for a bookmark that is not there', async () => {
    const page = await openFlying()
    page.views().loadBookmark(4)
    expect(page.told).toEqual([])
  })

  it.each([
    ['other angles', 280],
    ['the heading and pitch the flight wrote last', 47],
  ])("stores the bookmark's view, at %s", async (_what, heading) => {
    const page = await openFlying(heading)
    page.views().loadBookmark(3)
    page.views().cancelMainFlight()
    page.airports().selectAirport('KSFO')
    expect(storedCamera()).toMatchObject({ heading, pitch: -5, fov: 50 })
  })

  it('keeps the top-down view of before the flight when Back to Cab leaves it', async () => {
    const page = await openFlying()
    page.views().toggleViewMode()
    const { heading } = page.views().viewports[0].cameraState
    page.flightFrame(60, -90)
    page.views().goToCab()
    expect(page.views().viewports[0].cameraState.savedMode2dState?.heading).toBe(heading)
  })
})
