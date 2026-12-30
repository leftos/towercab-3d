import { beforeEach, describe, expect, it, vi } from 'vitest'
import { type CabSaveRequest, saveCabPlacement } from '@/services/cabPlacementSave'
import type { Airport } from '@/types/airport'

// A Tauri-shaped window before the real airport store loads
vi.hoisted(() => {
  const localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} }
  const tauri = { __TAURI_INTERNALS__: { invoke: async () => null } }
  globalThis.window = { ...tauri, localStorage } as unknown as Window & typeof globalThis
})

/** What the code under test uses of the airport store */
interface AirportStoreApi {
  getState: () => unknown
  setState: (change: { towerGround: { icao: string; height: number } }) => void
}

const fakes = vi.hoisted(() => ({
  calls: [] as string[],
  readTextFile: vi.fn<(path: string) => Promise<string>>(),
  writeTextFile: vi.fn<(path: string, content: string) => Promise<void>>(),
  checkPathWritable: vi.fn<(path: string) => Promise<boolean>>(),
  appDataPath: vi.fn<(...segments: string[]) => Promise<string>>(),
  reloadUserScenery: vi.fn<(id: string) => Promise<void>>(),
  followDefaultCamera: vi.fn<(icao: string, options: { turnIfUnmoved: boolean }) => void>(),
  getDefaultCamera: vi.fn<(icao: string) => unknown>(),
  store: {} as AirportStoreApi,
}))

vi.mock('@/utils/tauriApi', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/utils/tauriApi')>()),
  modApi: {
    readTextFile: fakes.readTextFile,
    writeTextFile: fakes.writeTextFile,
    checkPathWritable: fakes.checkPathWritable,
  },
  appDataPath: fakes.appDataPath,
}))
vi.mock('@/services/ModService', () => ({
  modService: {
    reloadUserScenery: fakes.reloadUserScenery,
    getDefaultCamera: fakes.getDefaultCamera,
    getScenery: () => ({ groundPlace: { lat: 37.62, lon: -122.32 } }),
  },
}))
vi.mock('@/stores/airportStore', () => ({
  useAirportStore: {
    getState: () => fakes.store.getState(),
    setState: (change: Parameters<AirportStoreApi['setState']>[0]) => fakes.store.setState(change),
  },
}))

// Heights over sea level become ellipsoidal heights by a fixed undulation.
const GEOID_UNDULATION = -33
vi.mock('@/services/GeoidService', () => ({
  geoidService: { mslToEllipsoidal: (_lat: number, _lon: number, msl: number) => msl + GEOID_UNDULATION },
}))

const AIRPORT: Airport = {
  icao: 'KSFO',
  iata: '',
  name: 'KSFO',
  city: '',
  state: '',
  country: 'US',
  elevation: 100,
  lat: 37.6,
  lon: -122.3,
  tz: '',
}
const CAB = { lat: 37.62, lon: -122.32, height: 12, rotation: 45 }
const CAMERA = { lat: 37.621, lon: -122.321, height: 60, heading: 270 }
const PATH = 'C:\\mods\\a\\manifest.json'
const MANIFEST = { type: 'scenery', models: [{ id: 'cab', role: 'cab', position: { lat: 37.6, lon: -122.3 } }] }

function request(changes: Partial<CabSaveRequest>): CabSaveRequest {
  const base = { icao: 'KSFO', modId: 'mods/cabs/a', cabId: 'cab', manifestPath: PATH }
  return { ...base, cab: CAB, camera: CAMERA, airport: AIRPORT, hasTower: false, ground: 3.7, ...changes }
}

const { useAirportStore } = await vi.importActual<typeof import('@/stores/airportStore')>('@/stores/airportStore')

const OLD_GROUND = { icao: 'KSFO', height: 3 }
/** The state of the fake airport store */
let airportState: { currentAirport: Airport | null; towerGround: { icao: string; height: number } }

function written() {
  return JSON.parse(fakes.writeTextFile.mock.calls[0][1])
}

beforeEach(() => {
  fakes.calls.length = 0
  airportState = { currentAirport: AIRPORT, towerGround: OLD_GROUND }
  fakes.store = {
    getState: () => ({ ...airportState, followDefaultCamera: fakes.followDefaultCamera }),
    setState: (change) => {
      fakes.calls.push('ground')
      airportState = { ...airportState, ...change }
    },
  }
  fakes.readTextFile.mockReset().mockResolvedValue(JSON.stringify(MANIFEST))
  fakes.writeTextFile.mockReset().mockImplementation(async () => {
    fakes.calls.push('write')
  })
  fakes.checkPathWritable.mockReset().mockResolvedValue(true)
  fakes.appDataPath.mockReset().mockImplementation(async (...segments) => ['D:/data', ...segments].join('/'))
  fakes.reloadUserScenery.mockReset().mockImplementation(async () => {
    fakes.calls.push('reload')
  })
  fakes.followDefaultCamera.mockReset().mockImplementation(() => {
    fakes.calls.push('follow')
  })
})

describe('saveCabPlacement', () => {
  it.each([
    [PATH, 'C:\\mods\\a'],
    ['/home/u/mods/a/manifest.json', '/home/u/mods/a'],
  ])('writes into %s when its folder is writable', async (manifestPath, folder) => {
    expect(await saveCabPlacement(request({ manifestPath }))).toEqual({ kind: 'saved' })

    expect(fakes.checkPathWritable).toHaveBeenCalledWith(folder)
    expect(fakes.writeTextFile).toHaveBeenCalledWith(manifestPath, expect.any(String))
    expect(fakes.reloadUserScenery).toHaveBeenCalledWith('mods/cabs/a')
    expect(fakes.followDefaultCamera).toHaveBeenCalledWith('KSFO', { turnIfUnmoved: false })
    expect(fakes.calls).toEqual(['write', 'reload', 'ground', 'follow'])
  })

  it.each([
    ['the ground the camera was counted from', 8, { icao: 'KSFO', height: 8 }],
    ['the ground it had where none is known', null, OLD_GROUND],
  ])('has the camera followed on %s', async (_what, ground, expected) => {
    let followedOn: unknown = null
    fakes.followDefaultCamera.mockImplementation(() => {
      followedOn = airportState.towerGround
    })
    await saveCabPlacement(request({ icao: 'ksfo', ground }))
    expect(followedOn).toEqual(expected)
  })

  it("leaves the ground under a package's tower alone, also one sampled during the save", async () => {
    const newer = { icao: 'KSFO', height: 5 }
    fakes.reloadUserScenery.mockImplementation(async () => {
      airportState = { ...airportState, towerGround: newer }
    })
    await saveCabPlacement(request({ hasTower: true, ground: 3 }))
    expect(fakes.followDefaultCamera).toHaveBeenCalledTimes(1)
    expect(airportState.towerGround).toBe(newer)
  })

  it('leaves the ground of an airport chosen during the save alone', async () => {
    const other = { icao: 'KLAX', height: 1 }
    airportState = { currentAirport: { ...AIRPORT, icao: 'KLAX' }, towerGround: other }
    await saveCabPlacement(request({ ground: 8 }))
    expect(airportState.towerGround).toBe(other)
  })

  it('stands the eye of the real airport store at once where the new sample will leave it', async () => {
    fakes.store = useAirportStore
    useAirportStore.setState({ currentAirport: AIRPORT, towerGround: OLD_GROUND })
    fakes.getDefaultCamera.mockImplementation(() => written().cameraPosition)

    await saveCabPlacement(request({ ground: 8 }))

    const eye = useAirportStore.getState().customTowerPosition
    expect(eye?.height).toBeCloseTo(CAMERA.height, 6)
    useAirportStore.getState().setTowerGround({ icao: 'KSFO', height: 8 })
    expect(useAirportStore.getState().customTowerPosition?.height).toBe(eye?.height)
  })

  it('writes the cab, and the camera with its height above the ground', async () => {
    await saveCabPlacement(request({}))

    expect(written().models[0].position).toEqual(CAB)
    const { heightAboveGround, ...camera } = written().cameraPosition
    expect(camera).toEqual(CAMERA)
    // The field is 100 ft, 30.48 m, over sea level, and so -2.52 m over the ellipsoid.
    expect(heightAboveGround).toBeCloseTo(60 - 2.52 - 3.7)
    const text = fakes.writeTextFile.mock.calls[0][1]
    expect(text.endsWith('}\n')).toBe(true)
    expect(text.endsWith('\n\n')).toBe(false)
  })

  it('writes no height above ground where the ground is not known', async () => {
    await saveCabPlacement(request({ ground: null }))

    expect(written().cameraPosition).toEqual(CAMERA)
  })

  it('writes to the app data folder when the package cannot be written', async () => {
    fakes.checkPathWritable.mockResolvedValue(false)
    const path = 'D:/data/temp-manifests/KSFO/manifest.json'

    expect(await saveCabPlacement(request({}))).toEqual({ kind: 'savedElsewhere', path })

    expect(fakes.writeTextFile.mock.calls.map(([target]) => target)).toEqual([path])
    expect(fakes.calls).toEqual(['write'])
  })

  it.each([
    ['cannot be read', () => Promise.reject(new Error('access denied')), 'access denied'],
    ['is no JSON', () => Promise.resolve('{'), 'JSON'],
  ])('rejects when the manifest %s', async (_name, read, reason) => {
    fakes.readTextFile.mockImplementation(read)

    const save = saveCabPlacement(request({}))

    await expect(save).rejects.toThrow(`Could not read ${PATH}: `)
    await expect(save).rejects.toThrow(reason)
    expect(fakes.writeTextFile).not.toHaveBeenCalled()
  })

  it('rejects when the saved package cannot be read again, and does not follow the camera', async () => {
    fakes.reloadUserScenery.mockRejectedValue(new Error('bad entry'))

    await expect(saveCabPlacement(request({}))).rejects.toThrow(/\S.*: bad entry$/)

    expect(fakes.writeTextFile).toHaveBeenCalledOnce()
    expect(fakes.followDefaultCamera).not.toHaveBeenCalled()
  })
})
