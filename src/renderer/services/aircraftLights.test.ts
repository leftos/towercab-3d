/** When the host is asked for a model's lights, and what a frame gets meanwhile and after */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const desktop = vi.hoisted(() => ({ isOn: false }))
const invoke = vi.hoisted(() => vi.fn())
const parseGroundDataFromUrl = vi.hoisted(() => vi.fn())
vi.mock('@/utils/tauriApi', () => ({ isTauri: () => desktop.isOn }))
vi.mock('@tauri-apps/api/core', () => ({ invoke }))
vi.mock('@/utils/gltfAnimationParser', () => ({ parseGroundDataFromUrl }))
vi.mock('@/services/AircraftDimensionsService', () => ({ aircraftDimensionsService: {} }))
vi.mock('@/stores/globalSettingsStore', () => ({
  useGlobalSettingsStore: {
    getState: () => ({ msfsModels: { priority: ['fsltl'], enableFsltl: true, enableAig: false } }),
    subscribe: () => () => {},
  },
}))

const FILE = 'fsltl_FSLTL_B738_Southwest-0123abcd.glb'
const ADDRESS = `/api/msfs/${FILE}`
const ANSWER = { lights: ['Type:1#LocalPosition:0,0,10', 'Type:6#Node:taxi'], datum: '0,0,0' }

const fetched = vi.fn()
const reply = (status: number, body: unknown = null) => ({ status, ok: status === 200, json: async () => body })

/** The service anew, with nothing asked yet */
async function load() {
  vi.resetModules()
  return import('./aircraftLights')
}

beforeEach(() => {
  desktop.isOn = false
  fetched.mockReset().mockResolvedValue(reply(200, ANSWER))
  invoke.mockReset().mockResolvedValue(ANSWER)
  parseGroundDataFromUrl.mockReset().mockResolvedValue({ nodes: { names: ['Taxi'], scale: 0.5 } })
  vi.stubGlobal('fetch', fetched)
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('aircraftLightsOf', () => {
  it('asks the route once and then gives the lights as the model file draws them', async () => {
    const { aircraftLightsOf } = await load()
    expect(aircraftLightsOf(ADDRESS)).toBeUndefined()
    expect(aircraftLightsOf(ADDRESS)).toBeUndefined()
    await vi.waitFor(() => expect(aircraftLightsOf(ADDRESS)).toBeDefined())
    const lights = aircraftLightsOf(ADDRESS)
    expect(lights).toMatchObject([
      { kind: 'beacon', place: { x: 0, y: expect.closeTo(1.524, 6), z: 0 } },
      { kind: 'taxi', node: 'Taxi' },
    ])
    expect(aircraftLightsOf(ADDRESS)).toBe(lights)
    expect(fetched.mock.calls).toEqual([[`/api/msfs/lights/${FILE}`]])
    expect(parseGroundDataFromUrl.mock.calls).toEqual([[ADDRESS]])
  })

  it('asks the command on the desktop, by the file name in the asset address', async () => {
    desktop.isOn = true
    const { aircraftLightsOf } = await load()
    const address = `http://asset.localhost/C%3A/My%20Files/msfs_cache/${FILE}?g=2`
    aircraftLightsOf(address)
    await vi.waitFor(() => expect(aircraftLightsOf(address)).toHaveLength(2))
    expect(invoke.mock.calls).toEqual([['msfs_model_lights', { fileName: FILE }]])
    expect(fetched).not.toHaveBeenCalled()
  })

  it.each(['', './b738.glb', '/api/mods/file/aircraft/a/model.glb', `/api/msfs/${FILE}.txt`])(
    'gives null for %s, which is no converted model, without an ask',
    async (address) => {
      const { aircraftLightsOf } = await load()
      expect(aircraftLightsOf(address)).toBeNull()
      expect(fetched).not.toHaveBeenCalled()
    },
  )

  it('gives null for missing lights until the model index is replaced', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    fetched.mockResolvedValueOnce(reply(404))
    const { aircraftLightsOf, forgetMissingLights } = await load()
    aircraftLightsOf(ADDRESS)
    await vi.waitFor(() => expect(aircraftLightsOf(ADDRESS)).toBeNull())
    expect(fetched).toHaveBeenCalledTimes(1)

    forgetMissingLights()
    expect(aircraftLightsOf(ADDRESS)).toBeUndefined()
    await vi.waitFor(() => expect(aircraftLightsOf(ADDRESS)).toHaveLength(2))
    forgetMissingLights()
    expect(aircraftLightsOf(ADDRESS)).toHaveLength(2)
    expect(error).not.toHaveBeenCalled()
  })

  it.each([
    ['missing', 404, 0],
    ['failed', 500, 1],
  ])('asks for %s lights again at the first frame after a minute', async (_what, status, logged) => {
    let now = 1000
    vi.spyOn(performance, 'now').mockImplementation(() => now)
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    fetched.mockResolvedValueOnce(reply(status)).mockResolvedValueOnce(reply(status))
    const { aircraftLightsOf } = await load()
    aircraftLightsOf(ADDRESS)
    await vi.waitFor(() => expect(aircraftLightsOf(ADDRESS)).toBeNull())

    now += 59_000
    expect(aircraftLightsOf(ADDRESS)).toBeNull()
    expect(fetched).toHaveBeenCalledTimes(1)
    now += 2_000
    expect(fetched).toHaveBeenCalledTimes(1)
    expect(aircraftLightsOf(ADDRESS)).toBeNull()
    expect(aircraftLightsOf(ADDRESS)).toBeNull()
    expect(fetched).toHaveBeenCalledTimes(2)

    await vi.waitFor(() => {
      now += 61_000
      expect(aircraftLightsOf(ADDRESS)).toHaveLength(2)
    })
    now += 61_000
    expect(aircraftLightsOf(ADDRESS)).toHaveLength(2)
    expect(fetched).toHaveBeenCalledTimes(3)
    expect(error).toHaveBeenCalledTimes(logged)
  })

  it('asks again once the conversion service has another model index', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {})
    fetched.mockResolvedValueOnce(reply(404))
    const { aircraftLightsOf } = await load()
    aircraftLightsOf(ADDRESS)
    await vi.waitFor(() => expect(aircraftLightsOf(ADDRESS)).toBeNull())

    const { MSFSModelConversionService } = await import('./MSFSModelConversionService')
    const model = { source: 'fsltl', modelName: 'A', aircraftType: 'B738', airlineCode: null, atcId: null }
    fetched.mockResolvedValueOnce(reply(200, { fsltl: [model], aig: [], totalCount: 1, complete: true }))
    fetched.mockResolvedValueOnce(reply(200, []))
    await (MSFSModelConversionService as unknown as { fetchRemoteModelIndex(): Promise<void> }).fetchRemoteModelIndex()
    expect(aircraftLightsOf(ADDRESS)).toBeUndefined()
  })

  it('logs the failure of a model once, however it fails', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    fetched.mockResolvedValueOnce(reply(500))
    parseGroundDataFromUrl.mockResolvedValueOnce(null)
    const { aircraftLightsOf, forgetMissingLights } = await load()
    for (let failure = 0; failure < 2; failure++) {
      forgetMissingLights()
      expect(aircraftLightsOf(ADDRESS)).toBeUndefined()
      await vi.waitFor(() => expect(aircraftLightsOf(ADDRESS)).toBeNull())
    }
    expect(error).toHaveBeenCalledTimes(1)
    expect(error.mock.calls[0][0]).toContain(FILE)
  })

  it('asks again after an ask that came to nothing while the index was replaced', async () => {
    let answer = (_: unknown): void => {}
    fetched.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)))
    const { aircraftLightsOf, forgetMissingLights } = await load()
    aircraftLightsOf(ADDRESS)
    forgetMissingLights()
    answer(reply(404))
    await vi.waitFor(() => expect(aircraftLightsOf(ADDRESS)).toHaveLength(2))
    expect(fetched).toHaveBeenCalledTimes(2)
  })

  it('asks for four models at a time', async () => {
    const pending: ((_: unknown) => void)[] = []
    fetched.mockImplementation(() => new Promise((resolve) => pending.push(resolve)))
    const { aircraftLightsOf } = await load()
    for (let n = 0; n < 6; n++) aircraftLightsOf(`/api/msfs/fsltl_${n}.glb`)
    expect(fetched).toHaveBeenCalledTimes(4)
    pending[0](reply(404))
    await vi.waitFor(() => expect(fetched).toHaveBeenCalledTimes(5))
    expect(pending).toHaveLength(5)
  })
})
