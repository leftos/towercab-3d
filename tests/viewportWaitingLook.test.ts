import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Airport } from '@/types/airport'

const page = vi.hoisted(() => {
  const items = new Map<string, string>()
  const storage = {
    get length() {
      return items.size
    },
    key: (index: number) => [...items.keys()][index] ?? null,
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => {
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
  return { items }
})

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

const savedDefault = (heading: number) => ({ ...AT_EYE, heading, pitch: -5, fov: 50, topdownAltitude: 5000 })
const savedBookmark = (heading: number) => ({ ...savedDefault(heading), viewMode: '3d', name: 'final' })

/** The main view this device stored for an airport itself */
function storeViews(icao: string, heading: number, rest: object): void {
  const cameraState = {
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
  const layout = { x: 0, y: 0, width: 1, height: 1, zIndex: 0 }
  const viewports = [{ id: 'main', layout, cameraState }]
  const airportViewportConfigs = { [icao]: { viewports, activeViewportId: 'main', ...rest } }
  page.items.set('viewport-store', JSON.stringify({ state: { airportViewportConfigs }, version: 0 }))
}

/** Starts the page's stores with the shared settings read */
async function start() {
  vi.resetModules()
  const { useGlobalSettingsStore } = await import('@/stores/globalSettingsStore')
  useGlobalSettingsStore.setState({ initialized: true, setViewports: async () => {} })
  const { useViewportStore } = await import('@/stores/viewportStore')
  const { useAirportStore } = await import('@/stores/airportStore')
  const { withFlightWritten } = await import('@/stores/viewport/deviceViews')
  await Promise.resolve()
  useAirportStore.getState().loadAirports({ KOAK, KSFO })
  vi.spyOn(useAirportStore.getState(), 'addToRecent').mockImplementation(() => {})
  const views = () => useViewportStore.getState()
  return {
    airports: () => useAirportStore.getState(),
    views,
    /** One frame of the camera hook on a flight, whose camera looks to `heading` */
    flightFrame: (heading: number, pitch = -60) => {
      views().checkMainFlight({ heading, pitch })
      useViewportStore.setState((state) => withFlightWritten(state, 'main', { heading, pitch }))
    },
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

// The first import of the stores is slow on a busy machine, so it runs here, where no test or hook timeout applies
await start()

beforeEach(() => {
  page.items.clear()
  vi.restoreAllMocks()
  vi.spyOn(console, 'log').mockImplementation(() => {})
})

describe('a look that waits for the landing', () => {
  /** KOAK stored at 123 with a bookmark, its flight under way, a look at 200 asked for */
  async function openLooking(): Promise<Page> {
    storeViews('KOAK', [123], { bookmarks: { 3: savedBookmark(280) } })
    const opened = await start()
    opened.airports().selectAirport('KOAK')
    opened.views().beginMainFlight('airport')
    opened.flightFrame(47, -5)
    opened.views().setLookAtTarget(200, -3)
    return opened
  }
  const main = ({ views }: Page) => views().viewports[0].cameraState
  const noLook = { lookAtTarget: null, pendingLookAtPosition: null }

  it.each<[string, (page: Page) => void, number]>([
    ['a bookmark', ({ views }) => views().loadBookmark(3), 280],
    ['a reset to the saved default', (page) => (page.saveDefaultElsewhere('KOAK', 210), page.views().resetToDefault()), 210],
    ["a reset to the app's default", ({ views }) => views().resetToAppDefault(), 0],
    ['a reset of the view', ({ views }) => views().resetView(), 0],
    ['a follow', ({ views }) => views().followAircraft('UAL3'), 47],
    ['a follow in orbit', ({ views }) => views().followAircraftInOrbit('UAL3'), 47],
  ])('is dropped by %s', async (_what, act, heading) => {
    const page = await openLooking()
    act(page)
    expect(main(page)).toMatchObject({ ...noLook, heading })
  })

  it('is dropped when another airport is picked', async () => {
    const page = await openLooking()
    page.airports().selectAirport('KSFO')
    expect(main(page)).toMatchObject(noLook)
  })
})

describe('what happens to a waiting look before the landing', () => {
  const LOOK = { heading: 200, pitch: -3 }
  const main = ({ views }: Page) => views().viewports[0].cameraState
  const inset = ({ views }: Page) => views().viewports[1].id
  const ask = ({ views }: Page) => views().setLookAtTarget(LOOK.heading, LOOK.pitch)

  /** KOAK with an inset and the main view active, its flight under way, the look asked for */
  async function openLooking(): Promise<Page> {
    storeViews('KOAK', 123, {})
    const opened = await start()
    opened.airports().selectAirport('KOAK')
    opened.views().addViewport()
    opened.views().setActiveViewport('main')
    opened.views().beginMainFlight('airport')
    opened.flightFrame(47, -5)
    ask(opened)
    return opened
  }
  const followThenAsk = (opened: Page) => {
    opened.views().followAircraft('UAL3')
    ask(opened)
  }

  it.each<[string, (page: Page) => void]>([
    ['the top-down view is toggled', ({ views }) => views().toggleViewMode()],
    ['the top-down view is set', ({ views }) => views().setViewMode('topdown')],
    ['an inset is activated', (opened) => opened.views().setActiveViewport(inset(opened))],
    ['an inset is made', ({ views }) => views().addViewport()],
    ['the airport is left for the globe', ({ airports }) => airports().deselectAirport()],
    ['a follow ends', (opened) => (followThenAsk(opened), opened.views().stopFollowing())],
    ['a follow ends with a view', (opened) => (followThenAsk(opened), opened.views().stopFollowingWithView(10, -2))],
    ['the follow mode is toggled', (opened) => (followThenAsk(opened), opened.views().toggleFollowMode())],
    ['the follow mode is set', (opened) => (followThenAsk(opened), opened.views().setFollowMode('orbit'))],
  ])('is dropped when %s', async (_when, act) => {
    const opened = await openLooking()

    act(opened)
    opened.views().landMainFlight()

    expect(main(opened)).toMatchObject({ lookAtTarget: null, pendingLookAtPosition: null })
  })

  it('is not copied into an inset made on the way', async () => {
    const opened = await openLooking()
    opened.views().addViewport(undefined, 'main')
    expect(opened.views().viewports.at(-1)?.cameraState.lookAtTarget).toBeNull()
  })

  it.each<[string, (page: Page) => void]>([
    ['nothing happens', () => {}],
    ['a hand turns the view', ({ views }) => (views().adjustHeading(20), views().adjustPitch(5))],
    ['the view mode it has is set', ({ views }) => views().setViewMode('3d')],
    ['the main view is activated again', ({ views }) => views().setActiveViewport('main')],
    ['another inset is closed', (opened) => opened.views().removeViewport(inset(opened))],
    ['a follow is ended where none is', ({ views }) => views().stopFollowing()],
    ['the follow mode is toggled with no follow', ({ views }) => views().toggleFollowMode()],
    ['the zoom and the position change', ({ views }) => (views().adjustFov(5), views().moveUp(3))],
  ])('is still there at the landing when %s', async (_when, act) => {
    const opened = await openLooking()

    act(opened)
    opened.views().landMainFlight()

    expect(main(opened).lookAtTarget).toEqual(LOOK)
  })
})
