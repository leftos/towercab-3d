import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Airport } from '@/types/airport'
import type { TowerPositionFile } from '@/types/mod'
import type { DiscoveredMod } from '@/utils/tauriApi'

vi.hoisted(() => {
  const storage = { getItem: () => null, setItem: () => {}, removeItem: () => {} }
  // zustand's persist middleware looks its storage up at window.localStorage when the store is created
  globalThis.window = { localStorage: storage, location: { search: '' } } as unknown as Window & typeof globalThis
})

const modsApi = vi.hoisted(() => ({
  discoverAllMods: vi.fn<() => Promise<DiscoveredMod[]>>(),
  readModManifest: vi.fn<(path: string) => Promise<unknown>>(),
  readTowerPositions: vi.fn<() => Promise<Record<string, unknown>>>(),
  getCustomTowerPositionIcaos: vi.fn<() => Promise<string[]>>(),
  updateTowerPosition: vi.fn<(icao: string, position: TowerPositionFile) => Promise<void>>(),
}))

vi.mock('@/utils/tauriApi', () => ({
  isTauri: () => false,
  isInsetContext: () => false,
  pageStorage: () => window.localStorage,
  joinPath: (a: string, b: string) => `${a}/${b}`,
  convertToAssetUrlSync: (path: string) => path,
  modApi: modsApi,
}))
vi.mock('@/services/CustomVMRService', () => ({
  customVMRService: {
    loadVMRFiles: async () => {},
    getStats: () => ({ vmrFiles: 0, defaultRules: 0, airlineRules: 0 }),
    getLoadedFiles: () => [],
  },
}))
vi.mock('@/stores/globalSettingsStore', () => ({
  useGlobalSettingsStore: {
    getState: () => ({
      initialized: false,
      disabledMods: [],
      setViewports: async () => {},
      realtraffic: { dataSource: 'vatsim' },
      airports: { recentAirports: [] },
      updateAirports: () => {},
      display: { defaultDatablockDirection: 9 },
    }),
    subscribe: () => () => {},
  },
}))
vi.mock('@/stores/realTrafficStore', () => ({ useRealTrafficStore: { getState: () => ({}) } }))
vi.mock('@/stores/vatsimStore', () => ({
  useVatsimStore: { getState: () => ({ allPilots: [], setReferencePosition: () => {} }) },
}))
vi.mock('@/stores/vnasStore', () => ({ useVnasStore: { getState: () => ({ canSubscribe: () => false }) } }))
vi.mock('@/hooks/useRemoteObservations', () => ({ requestRemoteAirportChange: () => {} }))
vi.mock('@/utils/urlParams', () => ({ updateUrlParams: () => {} }))

import { topdownCentre } from '@/hooks/topdownCentre'
import { parseTowerPosition } from '@/services/towerPositionFiles'
import type { ReplaceQuestion } from '@/services/towerPositionSave'
import type { GeoPosition, PositionOffset } from '@/utils/cameraGeometry'
import { resolveCameraPoint } from '@/utils/towerHeight'

const KBIL = { icao: 'KBIL', name: 'KBIL', city: '', elevation: 3581, lat: 45.8077, lon: -108.5429 } as Airport
const ORIGIN = { lat: 45.803755, lon: -108.539761, aglHeight: 40.2 }
const EYE = { lat: 45.803738, lon: -108.539728, aglHeight: 7.9, heading: 95.9 }
const CENTRE = { lat: 45.81, lon: -108.53, altitude: 3000, heading: 0 }
const CAMERA = { lat: 45.8, lon: -108.55, height: 30, heading: 90 }
const MOVED: PositionOffset = { x: 120, y: -70, z: 30 }
const NONE: PositionOffset = { x: 0, y: 0, z: 0 }

interface Host {
  position?: unknown
  isUsers?: boolean
  mods?: { name: string; official: boolean }[]
}

/** The scenery mod `name` with a camera of its own */
const manifestOf = (name: string) => ({
  type: 'scenery',
  name,
  author: 'x',
  version: '1.0.0',
  airport: 'KBIL',
  models: [{ id: 'hall', modelFile: 'hall.glb', position: { lat: 45.8, lon: -108.5 }, replaces: [] }],
  cameraPosition: CAMERA,
})

/** The page at KBIL after a start on a host with these files */
async function start({ position, isUsers = false, mods = [] }: Host) {
  vi.resetModules()
  modsApi.readTowerPositions.mockResolvedValue(position ? { KBIL: position } : {})
  modsApi.getCustomTowerPositionIcaos.mockResolvedValue(isUsers ? ['KBIL'] : [])
  modsApi.discoverAllMods.mockResolvedValue(
    mods.map(({ name, official }) => ({
      id: official ? 'mods/.official/kbil' : `mods/${name.toLowerCase()}`,
      path: name,
      modType: 'scenery',
      isGitRepo: false,
      repoName: null,
      official,
    })),
  )
  modsApi.readModManifest.mockImplementation(async (path) => manifestOf(path))

  const { modService } = await import('@/services/ModService')
  const { useAirportStore } = await import('@/stores/airportStore')
  const { useViewportStore } = await import('@/stores/viewportStore')
  const { useUIFeedbackStore } = await import('@/stores/uiFeedbackStore')
  const { saveTowerPosition } = await import('@/services/towerPositionSave')
  await modService.loadMods()
  useAirportStore.getState().loadAirports({ KBIL })
  useAirportStore.getState().selectAirport('KBIL')

  /** Where the main view's camera stands in 3D */
  const eye = (offset: PositionOffset): GeoPosition => {
    const { towerHeight, customTowerPosition } = useAirportStore.getState()
    return resolveCameraPoint({ airport: KBIL, towerHeight, position: customTowerPosition }, offset)
  }
  /** The point under the main view from above */
  const centre = (offset: PositionOffset) => {
    const { custom2dPosition } = useAirportStore.getState()
    const { latitude, longitude } = topdownCentre(undefined, custom2dPosition, offset, eye({ ...offset, z: 0 }))
    return { latitude, longitude }
  }
  const save = (viewMode: '3d' | 'topdown', offset: PositionOffset, isInset = false) => {
    const ask = vi.fn(({ answer }: ReplaceQuestion) => answer(true))
    const view = { viewMode, offset, isInset, heading: 30, topdownAltitude: 2500 }
    return saveTowerPosition(KBIL, view, ask)
  }
  const message = () => useUIFeedbackStore.getState().feedback
  return { modService, useAirportStore, useViewportStore, eye, centre, save, message }
}

const written = () => modsApi.updateTowerPosition.mock.calls[0][1]

function expectSamePoint(actual: Partial<GeoPosition>, expected: Partial<GeoPosition>): void {
  expect(actual.latitude).toBeCloseTo(expected.latitude as number, 9)
  expect(actual.longitude).toBeCloseTo(expected.longitude as number, 9)
  // The geoid differs by less than a millimeter between the two places
  if (expected.height !== undefined) expect(actual.height).toBeCloseTo(expected.height, 2)
}

beforeEach(() => {
  modsApi.updateTowerPosition.mockReset().mockResolvedValue()
  vi.spyOn(console, 'log').mockImplementation(() => {})
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

const BASES: [string, Host][] = [
  ['a bundled position with an origin', { position: { view3d: { ...EYE, viewOrigin: ORIGIN }, view2d: CENTRE } }],
  ['a bundled position without one', { position: { view3d: EYE } }],
  [
    "the user's own file",
    {
      position: {
        view3d: { ...EYE, viewOrigin: ORIGIN },
        view2d: { ...CENTRE, viewOrigin: { lat: ORIGIN.lat, lon: ORIGIN.lon } },
      },
      isUsers: true,
    },
  ],
  ['no position', {}],
]

describe.each(BASES)('a save over %s', (_, host) => {
  it.each([
    ['untouched', NONE],
    ['moved', MOVED],
  ])('keeps a 3D view that is %s where it stands, now and after a restart', async (_name, offset) => {
    const page = await start(host)
    const before = page.eye(offset)

    expect(await page.save('3d', offset)).not.toBeNull()

    expectSamePoint(page.eye(offset), before)
    const restarted = await start({ position: { ...(host.position ?? {}), ...written() }, isUsers: true })
    expectSamePoint(restarted.eye(offset), before)
    expectSamePoint(restarted.eye(NONE), before)
    expect(restarted.useAirportStore.getState().customTowerPosition).toEqual(
      page.useAirportStore.getState().customTowerPosition,
    )
  })

  it.each([
    ['untouched', NONE],
    ['moved', MOVED],
  ])('keeps a top-down view that is %s where it is, now and after a restart', async (_name, offset) => {
    const page = await start(host)
    const before = page.centre(offset)

    expect(await page.save('topdown', offset)).not.toBeNull()

    expectSamePoint(page.centre(offset), before)
    const restarted = await start({ position: { ...(host.position ?? {}), ...written() }, isUsers: true })
    expectSamePoint(restarted.centre(offset), before)
    expectSamePoint(restarted.centre(NONE), before)
    expect(restarted.useAirportStore.getState().custom2dPosition).toEqual(
      page.useAirportStore.getState().custom2dPosition,
    )
  })
})

describe('the page after a save', () => {
  it('keeps the offsets of its views, and pans a top-down view from the new centre without a jump', async () => {
    const page = await start(BASES[0][1])
    const views = page.useViewportStore
    views.getState().setViewMode('topdown')
    views.getState().setPositionOffsetX(MOVED.x)
    const offset = () => {
      const { positionOffsetX: x, positionOffsetY: y } = views.getState().viewports[0].cameraState
      return { x, y, z: 0 }
    }

    await page.save('topdown', offset())
    expect(offset()).toEqual({ x: MOVED.x, y: 0, z: 0 })

    views.getState().resetPosition()
    views.getState().setHeading(0)
    const start2d = page.centre(offset())
    views.getState().moveForward(50)
    const { latitude, longitude } = start2d
    expectSamePoint(page.centre(offset()), { latitude: latitude + 50 / 111111, longitude })
  })

  it.each(
    (['3d', 'topdown'] as const).flatMap((viewMode) =>
      [false, true].flatMap((isInset) =>
        [NONE, MOVED].map((main) => ({ viewMode, from: isInset ? 'an inset' : 'the main view', isInset, main })),
      ),
    ),
  )('leaves the main view at $main.x m in place after a $viewMode save from $from', async (row) => {
    const { viewMode, isInset, main } = row
    const page = await start(BASES[0][1])
    const drawn = () => (viewMode === '3d' ? page.eye(main) : page.centre(main))
    const before = drawn()

    expect(await page.save(viewMode, isInset ? { x: 300, y: 200, z: 15 } : main, isInset)).not.toBeNull()

    expectSamePoint(drawn(), before)
    expect(page.modService.getCustomTowerPosition('KBIL')).toMatchObject(
      parseTowerPosition('KBIL', written()) as object,
    )
  })

  it('writes the main view from where it is drawn after a top-down save from an inset', async () => {
    const page = await start(BASES[0][1])
    const { latitude, longitude } = page.centre(NONE)

    await page.save('topdown', MOVED, true)
    await page.save('topdown', NONE)

    const { view2d } = modsApi.updateTowerPosition.mock.calls[1][1]
    expectSamePoint({ latitude: view2d?.lat, longitude: view2d?.lon }, { latitude, longitude })
  })

  it('writes an inset from the centre of the airport, with the origin of the main view', async () => {
    const page = await start(BASES[0][1])

    await page.save('3d', MOVED, true)

    const { view3d } = written()
    const base = { ...KBIL, height: ORIGIN.aglHeight }
    const drawn = resolveCameraPoint({ airport: KBIL, towerHeight: ORIGIN.aglHeight, position: base }, MOVED)
    expectSamePoint({ latitude: view3d?.lat, longitude: view3d?.lon }, { ...drawn, height: undefined })
    expect(view3d?.aglHeight).toBeCloseTo(ORIGIN.aglHeight + MOVED.z, 6)
    expect(view3d?.viewOrigin).toEqual(ORIGIN)
  })

  it('shows why a save failed and takes nothing over', async () => {
    const page = await start(BASES[0][1])
    const before = page.useAirportStore.getState()
    modsApi.updateTowerPosition.mockRejectedValue('disk full')

    expect(await page.save('3d', MOVED)).toBeNull()

    expect(page.message()).toEqual({ type: 'error', message: expect.stringContaining('disk full') })
    expect(page.useAirportStore.getState()).toBe(before)
    expect(page.modService.get3dPosition('KBIL')).toEqual(before.customTowerPosition)
  })
})

describe('the view origin of the offered file', () => {
  const mods = [{ name: 'Private Field', official: false }]
  const offeredOrigins = async (position: unknown) => {
    const page = await start({ position, mods })
    const saves = [await page.save('3d', NONE), await page.save('3d', MOVED), await page.save('topdown', MOVED)]
    return saves.map((offer) => {
      if (!offer) throw new Error('a save failed')
      return (offer.fileContent.view3d as { viewOrigin?: unknown }).viewOrigin
    })
  }

  it('is the bundled one in every save, never the camera of a mod', async () => {
    const position = { view3d: { ...EYE, viewOrigin: ORIGIN }, bundledViewOrigin: ORIGIN }

    expect(await offeredOrigins(position)).toEqual([ORIGIN, ORIGIN, ORIGIN])
  })

  it('is missing where the bundled position has none, also when the user file holds one', async () => {
    expect(await offeredOrigins({ view3d: EYE })).toEqual([undefined, undefined, undefined])
    modsApi.updateTowerPosition.mockClear()
    expect(await offeredOrigins({ view3d: { ...EYE, viewOrigin: ORIGIN } })).toEqual([undefined, undefined, undefined])
  })
})

describe('a save where a mod brings its own camera', () => {
  const position = { view3d: EYE }

  it("names the user's mod whose camera stays in use, for a 3D save only", async () => {
    const page = await start({ position, mods: [{ name: 'Logan Field', official: false }] })

    await page.save('topdown', MOVED)
    expect(page.message()).toBeNull()

    await page.save('3d', MOVED)
    expect(page.message()).toEqual({ type: 'info', message: expect.stringContaining('Logan Field') })
    expect(page.useAirportStore.getState().customTowerPosition).toEqual(CAMERA)
  })

  it('says nothing at official scenery, whose camera the saved position replaces', async () => {
    const page = await start({ position, mods: [{ name: 'Official', official: true }] })

    await page.save('3d', NONE)

    expect(page.message()).toBeNull()
    expect(page.useAirportStore.getState().customTowerPosition).toMatchObject({ lat: CAMERA.lat, lon: CAMERA.lon })
    expect(page.modService.modOfDefaultCamera('KBIL')).toBeNull()
  })

  it('keeps the official camera over the bundled 3D view after a top-down save, now and after a restart', async () => {
    const mods = [{ name: 'Official', official: true }]
    const page = await start({ position, mods })

    await page.save('topdown', MOVED)

    expect(page.modService.getDefaultCamera('KBIL')).toEqual(CAMERA)
    const merged = { ...position, ...written(), view3dInherited: true }
    const restarted = await start({ position: merged, isUsers: true, mods })
    expect(restarted.modService.getDefaultCamera('KBIL')).toEqual(CAMERA)
  })
})
