import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { SourceModelInfo } from './MSFSModelConversionService'

const settings = {
  cacheDirectory: 'C:/cache' as string | null,
  textureScale: '1k',
  cacheLimitMB: null as number | null,
}

vi.mock('@/stores/globalSettingsStore', () => ({
  useGlobalSettingsStore: { getState: () => ({ msfsModels: settings }) },
}))
const host = vi.hoisted(() => ({
  isTauri: false,
  invoke: vi.fn<(command: string, args?: Record<string, unknown>) => Promise<unknown>>(),
}))

vi.mock('@/utils/tauriApi', () => ({ isTauri: () => host.isTauri }))
vi.mock('@tauri-apps/api/core', () => ({ invoke: host.invoke }))
vi.mock('./AircraftDimensionsService', () => ({ aircraftDimensionsService: {} }))

const fetchMock = vi.fn<(input: string, init?: RequestInit) => Promise<Response>>()

/** The service's private loaders the tests drive */
interface ServiceLoaders {
  loadCachedModels(): Promise<void>
  fetchRemoteModelIndex(): Promise<void>
}

function loaders(service: unknown): ServiceLoaders {
  return service as ServiceLoaders
}

/** What the host's cache scan lists for one GLB */
function scanned(fileName: string, modelKey: string | null, converterVersion: number | null) {
  return {
    path: `C:/cache/${fileName}`,
    model_key: modelKey,
    file_name: fileName,
    file_size: 2048,
    converter_version: converterVersion,
  }
}

const CURRENT_VERSION = 12

function model(name: string): SourceModelInfo {
  const folder = 'C:/Community/fsltl-traffic-base/SimObjects/Airplanes/FSLTL_B738_ZZZZ'
  return {
    source: 'fsltl',
    modelName: name,
    folderName: 'FSLTL_B738_ZZZZ',
    aircraftFolderPath: folder,
    gltfPath: `${folder}/model/B738.gltf`,
    textureDirs: [`${folder}/texture.AAL`],
    aircraftType: 'B738',
    airlineCode: 'AAL',
    atcId: null,
  }
}

function converted(name: string): Response {
  return new Response(JSON.stringify({ success: true, output_path: `fsltl_${name}.glb` }), { status: 200 })
}

function busy(retryAfter: string): Response {
  return new Response(JSON.stringify({ success: false, error: 'busy' }), {
    status: 503,
    headers: { 'Retry-After': retryAfter },
  })
}

/** The private state the tests read */
interface ServiceInternals {
  activeConversions: number
}

/** A fresh service, so no test sees another's caches or counters */
async function freshService() {
  vi.resetModules()
  const { MSFSModelConversionService } = await import('./MSFSModelConversionService')
  return MSFSModelConversionService
}

/** Keeps the service from loading AircraftModelService, whose stores this file does not stub */
function stubMatchCache(service: unknown) {
  return vi.spyOn(service as { clearModelMatchCache(): Promise<void> }, 'clearModelMatchCache').mockResolvedValue()
}

function internals(service: unknown): ServiceInternals {
  return service as ServiceInternals
}

describe('MSFSModelConversionService remote conversions', () => {
  beforeEach(() => {
    fetchMock.mockReset()
    vi.stubGlobal('fetch', fetchMock)
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('returns the active counter to 0 after several remote conversions', async () => {
    const service = await freshService()
    fetchMock.mockImplementation(async (_input, init) => {
      const body = JSON.parse(String(init?.body)) as { model_name: string }
      return converted(body.model_name)
    })

    const results = await Promise.all(['A', 'B', 'C'].map((name) => service.convertModel(model(name))))

    expect(results.every((result) => result.success)).toBe(true)
    expect(internals(service).activeConversions).toBe(0)
  })

  it('retries a refused model after Retry-After, three times, then lets it wait 5 minutes', async () => {
    vi.useFakeTimers()
    const service = await freshService()
    fetchMock.mockImplementation(async () => busy('5'))

    let result: { success: boolean } | undefined
    const pending = service.convertModel(model('Busy')).then((r) => {
      result = r
    })

    await vi.advanceTimersByTimeAsync(0)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(4999)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(1)
    expect(fetchMock).toHaveBeenCalledTimes(2)
    await vi.advanceTimersByTimeAsync(10000)
    expect(fetchMock).toHaveBeenCalledTimes(4)
    await pending
    expect(result?.success).toBe(false)

    await vi.advanceTimersByTimeAsync(60000)
    expect(fetchMock).toHaveBeenCalledTimes(4)
    expect(internals(service).activeConversions).toBe(0)
    expect(service.conversionBlockedUntil('Busy', 'fsltl')).toBe(Date.now() - 60_000 + 5 * 60_000)
    expect(service.conversionBlockedUntil('Untried', 'fsltl')).not.toBeNull()
    await vi.advanceTimersByTimeAsync(5 * 60_000)
    expect(service.conversionBlockedUntil('Busy', 'fsltl')).toBeNull()

    // The busy host counted as no failure: the first real one blocks for 10 minutes
    fetchMock.mockImplementation(async () => new Response('', { status: 500 }))
    await service.convertModel(model('Busy'))
    expect(service.conversionBlockedUntil('Busy', 'fsltl')).toBe(Date.now() + 10 * 60_000)
  })

  const unreachable = [
    ['the fetch throws', () => Promise.reject(new TypeError('Failed to fetch'))],
    ['the answer is a 502', async () => new Response('', { status: 502 })],
    ['the answer is a 504', async () => new Response('', { status: 504 })],
  ] as const

  it.each(unreachable)('pauses the host, longer each time, while %s', async (_label, answer) => {
    vi.useFakeTimers()
    const service = await freshService()
    fetchMock.mockImplementation(answer)

    for (const seconds of [30, 60, 120, 240, 300, 300]) {
      const result = await service.convertModel(model('Lost'))

      expect(result.success).toBe(false)
      expect(service.conversionBlockedUntil('Lost', 'fsltl')).toBe(Date.now() + seconds * 1000)
      expect(service.conversionBlockedUntil('Untried', 'fsltl')).toBe(Date.now() + seconds * 1000)
      expect(service.isConverting('Lost', 'fsltl')).toBe(false)
      await vi.advanceTimersByTimeAsync(seconds * 1000)
    }
    expect(fetchMock).toHaveBeenCalledTimes(6)

    fetchMock.mockImplementation(async () => converted('Found'))
    await service.convertModel(model('Found'))
    fetchMock.mockImplementation(answer)
    await service.convertModel(model('Lost'))

    expect(service.conversionBlockedUntil('Lost', 'fsltl')).toBe(Date.now() + 30_000)
    expect(service.conversionBlockedUntil('Found', 'fsltl')).toBeNull()
  })

  it('answers what is queued, sending none of it, once the host pauses', async () => {
    const service = await freshService()
    fetchMock.mockImplementation(() => Promise.reject(new TypeError('Failed to fetch')))

    const results = await Promise.all(['A', 'B', 'C'].map((name) => service.convertModel(model(name))))

    expect(results.map((result) => result.success)).toEqual([false, false, false])
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(['A', 'B', 'C'].map((name) => service.isConverting(name, 'fsltl'))).toEqual([false, false, false])
  })

  it.each([
    ['the answer is a 404', () => new Response('', { status: 404 })],
    ['the answer is a 500', () => new Response('', { status: 500 })],
    ['the host says it did not succeed', () => new Response('{"success":false,"error":"bad"}', { status: 200 })],
    ['the answer is a web page', () => new Response('<!doctype html>', { status: 200 })],
  ])('blocks the model for 10 minutes when %s', async (_label, answer) => {
    vi.useFakeTimers()
    const service = await freshService()
    fetchMock.mockImplementation(async () => answer())

    const result = await service.convertModel(model('Broken'))

    expect(result.success).toBe(false)
    expect(service.conversionBlockedUntil('Broken', 'fsltl')).toBe(Date.now() + 10 * 60_000)
    await vi.advanceTimersByTimeAsync(10 * 60_000)
    expect(service.conversionBlockedUntil('Broken', 'fsltl')).toBeNull()
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('forgets the failures of a model that then converts', async () => {
    vi.useFakeTimers()
    const service = await freshService()
    fetchMock.mockImplementation(async () => new Response('', { status: 500 }))
    await service.convertModel(model('Mended'))
    await vi.advanceTimersByTimeAsync(10 * 60_000)

    fetchMock.mockImplementation(async () => converted('Mended'))
    await service.convertModel(model('Mended'))
    stubMatchCache(service)
    await service.clearCache()
    fetchMock.mockImplementation(async () => new Response('', { status: 500 }))
    await service.convertModel(model('Mended'))

    expect(service.conversionBlockedUntil('Mended', 'fsltl')).toBe(Date.now() + 10 * 60_000)
  })

  it('sends at most one convert request at a time from a remote browser', async () => {
    const service = await freshService()
    let inFlight = 0
    let mostInFlight = 0
    fetchMock.mockImplementation(async (_input, init) => {
      inFlight++
      mostInFlight = Math.max(mostInFlight, inFlight)
      await new Promise((resolve) => setTimeout(resolve, 0))
      inFlight--
      const body = JSON.parse(String(init?.body)) as { model_name: string }
      return converted(body.model_name)
    })

    await Promise.all(['P', 'Q', 'R'].map((name) => service.convertModel(model(name))))

    expect(fetchMock).toHaveBeenCalledTimes(3)
    expect(mostInFlight).toBe(1)
  })

  it('frees the conversion slot while a refused model waits to retry', async () => {
    vi.useFakeTimers()
    const service = await freshService()
    fetchMock.mockImplementation(async (_input, init) => {
      const body = JSON.parse(String(init?.body)) as { model_name: string }
      return body.model_name === 'Refused' ? busy('5') : converted(body.model_name)
    })

    void service.convertModel(model('Refused'))
    const other = service.convertModel(model('Other'))
    await vi.advanceTimersByTimeAsync(0)

    const requested = fetchMock.mock.calls.map(
      ([, init]) => (JSON.parse(String(init?.body)) as { model_name: string }).model_name,
    )
    expect(requested).toEqual(['Refused', 'Other'])
    expect((await other).success).toBe(true)
  })

  it('makes one request for two calls for one model before any await', async () => {
    const service = await freshService()
    fetchMock.mockImplementation(async () => converted('Twice'))

    const first = service.convertModel(model('Twice'))
    const second = service.convertModel(model('Twice'))
    const results = await Promise.all([first, second])

    expect(results.every((result) => result.success)).toBe(true)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('loads a converted model from the URL of its file name, keyed by its embedded title', async () => {
    const service = await freshService()
    fetchMock.mockImplementation(async (input) => {
      if (input === '/api/msfs/models') {
        const listed = scanned('fsltl_Some_Title-1a2b3c4d.glb', 'fsltl_Some Title', CURRENT_VERSION)
        const { path: _hostPath, ...remote } = listed
        return new Response(JSON.stringify([remote]), { status: 200 })
      }
      return new Response('', { status: 404 })
    })

    await loaders(service).fetchRemoteModelIndex()

    expect(service.getCachedModel('Some Title', 'fsltl')).toBe('/api/msfs/fsltl_Some_Title-1a2b3c4d.glb')
  })
})

describe('MSFSModelConversionService remote model index', () => {
  const RETRY_MS = 10_000
  const LIMIT_MS = 15 * 60_000

  /** What the host answers to each index request in turn; the last answer repeats */
  let answers: Array<() => Response>
  let indexRequests: number

  /** An index answer with FSLTL models of these names */
  function index(names: string[], complete?: boolean): () => Response {
    const fsltl = names.map((name) => ({
      source: 'fsltl',
      modelName: name,
      aircraftType: 'B738',
      airlineCode: 'AAL',
      atcId: null,
    }))
    const body = { fsltl, aig: [], totalCount: names.length, complete }
    return () => ({ ok: true, status: 200, json: async () => body }) as unknown as Response
  }

  const failed = () => ({ ok: false, status: 500 }) as unknown as Response

  /** A fresh service on fake timers, and a spy on its dropping of cached model matches */
  async function indexedService() {
    const service = await freshService()
    const clearMatches = stubMatchCache(service)
    vi.useFakeTimers()
    const names = () => service.getAvailableModels('fsltl').map((m) => m.modelName)
    return { service, clearMatches, names }
  }

  beforeEach(() => {
    answers = []
    indexRequests = 0
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: string) => {
        if (input === '/api/msfs/index') {
          const answer = answers[Math.min(indexRequests, answers.length - 1)]
          indexRequests++
          return answer()
        }
        if (input === '/api/msfs/convert') return { ok: false, status: 500 } as unknown as Response
        const { path: _hostPath, ...listed } = scanned('fsltl_Ready-1a2b3c4d.glb', 'fsltl_Ready', CURRENT_VERSION)
        return { ok: true, status: 200, json: async () => [listed] } as unknown as Response
      }),
    )
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('asks again while the index is incomplete, and takes the complete one whole', async () => {
    const { service, clearMatches, names } = await indexedService()
    answers = [index(['Early', 'Ready'], false), index(['Ready', 'Late'], true)]

    await service.initialize()
    expect(names()).toEqual(['Early', 'Ready'])
    clearMatches.mockClear()
    await vi.advanceTimersByTimeAsync(RETRY_MS)

    expect(names()).toEqual(['Ready', 'Late'])
    expect(clearMatches).toHaveBeenCalledTimes(1)
    expect(service.getCachedModel('Ready', 'fsltl')).toBe('/api/msfs/fsltl_Ready-1a2b3c4d.glb')
    await vi.advanceTimersByTimeAsync(LIMIT_MS)
    expect(indexRequests).toBe(2)
  })

  it.each([
    ['says it is complete', true],
    ['does not say, as an older host', undefined],
  ])('asks once when the first answer %s', async (_label, complete) => {
    const { service, names } = await indexedService()
    answers = [index(['Only'], complete)]

    await service.initialize()
    await vi.advanceTimersByTimeAsync(LIMIT_MS)

    expect(names()).toEqual(['Only'])
    expect(indexRequests).toBe(1)
  })

  it.each([
    ['keeps the blocks when the same names come again', ['Same'], true],
    ['lifts the blocks when other names come', ['Same', 'New'], false],
  ])('%s', async (_label, later, blocked) => {
    const { service } = await indexedService()
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    answers = [index(['Same'], false), index(later, true)]
    await service.initialize()
    await service.convertModel(model('Broken'))

    await vi.advanceTimersByTimeAsync(RETRY_MS)

    expect(indexRequests).toBe(2)
    expect(service.conversionBlockedUntil('Broken', 'fsltl') !== null).toBe(blocked)
  })

  it('keeps the cached matches when the same names come again', async () => {
    const { service, clearMatches } = await indexedService()
    answers = [index(['Same'], false), index(['Same'], true)]

    await service.initialize()
    clearMatches.mockClear()
    await vi.advanceTimersByTimeAsync(RETRY_MS)

    expect(indexRequests).toBe(2)
    expect(clearMatches).not.toHaveBeenCalled()
  })

  it('keeps what is loaded through a failed try, and asks again', async () => {
    const { service, clearMatches, names } = await indexedService()
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    answers = [index(['Early'], false), failed, index(['Early', 'Late'], true)]

    await service.initialize()
    clearMatches.mockClear()
    await vi.advanceTimersByTimeAsync(RETRY_MS)
    expect(indexRequests).toBe(2)
    expect(names()).toEqual(['Early'])
    expect(clearMatches).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(RETRY_MS)

    expect(indexRequests).toBe(3)
    expect(names()).toEqual(['Early', 'Late'])
  })

  it.each([
    ['a server error', failed],
    [
      'a network error',
      () => {
        throw new TypeError('Failed to fetch')
      },
    ],
  ])('asks again when the first answer is %s', async (_label, firstAnswer) => {
    const { service, clearMatches, names } = await indexedService()
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    answers = [firstAnswer, index(['Listed'], true)]

    await service.initialize()
    expect(names()).toEqual([])
    clearMatches.mockClear()
    await vi.advanceTimersByTimeAsync(LIMIT_MS)

    expect(indexRequests).toBe(2)
    expect(names()).toEqual(['Listed'])
    expect(clearMatches).toHaveBeenCalledTimes(1)
  })

  it.each([
    ['a 404', () => ({ ok: false, status: 404 }) as unknown as Response],
    ['a web page', () => new Response('<!doctype html>', { status: 200 })],
  ])('asks once when the first answer is %s, as from a server without the route', async (_label, answer) => {
    const { service } = await indexedService()
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    answers = [answer]

    await service.initialize()
    await vi.advanceTimersByTimeAsync(LIMIT_MS)

    expect(indexRequests).toBe(1)
  })

  it('stops asking after 15 minutes of incomplete answers, with one warning', async () => {
    const { service, names } = await indexedService()
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    answers = [index(['Early'], false)]

    await service.initialize()
    await vi.advanceTimersByTimeAsync(LIMIT_MS)
    expect(indexRequests).toBe(1 + LIMIT_MS / RETRY_MS)
    await vi.advanceTimersByTimeAsync(LIMIT_MS)

    expect(indexRequests).toBe(1 + LIMIT_MS / RETRY_MS)
    expect(warn).toHaveBeenCalledTimes(1)
    expect(names()).toEqual(['Early'])
  })

  it('initializes on the first answer and asks again on one timer only', async () => {
    const { service } = await indexedService()
    answers = [index(['Early'], false)]
    let initialized = false

    void service.initialize().then(() => {
      initialized = true
    })
    void service.initialize()
    await vi.advanceTimersByTimeAsync(0)
    expect(initialized).toBe(true)
    expect(indexRequests).toBe(1)

    await loaders(service).fetchRemoteModelIndex()
    expect(indexRequests).toBe(2)
    await vi.advanceTimersByTimeAsync(RETRY_MS)
    expect(indexRequests).toBe(3)
  })
})

describe('MSFSModelConversionService host cache', () => {
  beforeEach(() => {
    host.isTauri = true
    host.invoke.mockReset()
  })

  afterEach(() => {
    host.isTauri = false
    settings.cacheDirectory = 'C:/cache'
    settings.cacheLimitMB = null
  })

  /** Commands the host was sent, by name */
  const sent = (command: string) => host.invoke.mock.calls.filter(([name]) => name === command)

  it.each([null, ''])(
    'loads the default folder at start and deletes nothing when the chosen folder is %o',
    async (folder) => {
      settings.cacheDirectory = folder
      const service = await freshService()
      const current = scanned('fsltl_Kept-00000001.glb', 'fsltl_Kept', CURRENT_VERSION)
      const old = scanned('fsltl_Old-00000002.glb', 'fsltl_Old', CURRENT_VERSION - 1)
      host.invoke.mockImplementation(async (command) =>
        command === 'list_converted_models' ? [current, old] : undefined,
      )

      await service.initialize()

      expect(service.getCachedModel('Kept', 'fsltl')).toBe(current.path)
      expect(service.getCachedModel('Old', 'fsltl')).toBeNull()
      expect(sent('delete_converted_model')).toEqual([])
    },
  )

  it('looks a model up in the default folder before converting it', async () => {
    settings.cacheDirectory = null
    const service = await freshService()
    const found = scanned('fsltl_Disk_Model-0badf00d.glb', 'fsltl_Disk Model', CURRENT_VERSION)
    host.invoke.mockImplementation(async (command) => (command === 'find_converted_model' ? found : undefined))

    const result = await service.convertModel(model('Disk Model'))

    expect(result).toEqual({ success: true, glbPath: found.path })
    expect(sent('convert_msfs_model')).toEqual([])
  })

  it('converts without naming a folder', async () => {
    const service = await freshService()
    const outputPath = 'C:/cache/fsltl_New-00000003.glb'
    host.invoke.mockImplementation(async (command) =>
      command === 'convert_msfs_model' ? { success: true, outputPath, fileSize: 1024 * 1024, durationMs: 1 } : null,
    )

    const result = await service.convertModel(model('New'))

    expect(result).toEqual({ success: true, glbPath: outputPath })
    expect(service.getStats().cacheCount).toBe(1)
    expect(sent('convert_msfs_model')[0]?.[1]).not.toHaveProperty('outputDir')
    expect(host.invoke.mock.calls.map(([command]) => command)).toEqual(['find_converted_model', 'convert_msfs_model'])
  })

  it.each([null, 'C:/cache'])('clears the folder in use when the chosen folder is %o', async (folder) => {
    settings.cacheDirectory = folder
    const service = await freshService()
    host.invoke.mockImplementation(async (command) =>
      command === 'list_converted_models'
        ? [scanned('fsltl_A-00000001.glb', 'fsltl_A', CURRENT_VERSION)]
        : { notDeleted: 0 },
    )
    const clearMatches = stubMatchCache(service)
    await loaders(service).loadCachedModels()

    await service.clearCache()

    expect(sent('clear_converted_models')).toEqual([['clear_converted_models']])
    expect(clearMatches).toHaveBeenCalledTimes(1)
    expect(service.getStats().cacheCount).toBe(0)
  })

  it('answers a clear with the number of files the host could not delete', async () => {
    const service = await freshService()
    stubMatchCache(service)
    host.invoke.mockImplementation(async (command) =>
      command === 'clear_converted_models' ? { notDeleted: 3 } : undefined,
    )

    expect(await service.clearCache()).toBe(3)
  })

  it('drops its own models and then passes on why the host could not clear', async () => {
    const service = await freshService()
    const clearMatches = stubMatchCache(service)
    host.invoke.mockImplementation(async (command) => {
      if (command === 'clear_converted_models') return Promise.reject('folder locked')
      return [scanned('fsltl_A-00000001.glb', 'fsltl_A', CURRENT_VERSION)]
    })
    await loaders(service).loadCachedModels()

    await expect(service.clearCache()).rejects.toBe('folder locked')

    expect(service.getStats().cacheCount).toBe(0)
    expect(clearMatches).toHaveBeenCalledTimes(1)
  })

  it('leaves a cache over its limit to the host', async () => {
    settings.cacheLimitMB = 1
    const service = await freshService()
    const first = scanned('fsltl_A-00000001.glb', 'fsltl_A', CURRENT_VERSION)
    const outputPath = 'C:/cache/fsltl_B-00000002.glb'
    host.invoke.mockImplementation(async (command) => {
      if (command === 'list_converted_models') return [first]
      if (command !== 'convert_msfs_model') return null
      return { success: true, outputPath, fileSize: 1024 * 1024, durationMs: 1 }
    })
    await loaders(service).loadCachedModels()

    await service.convertModel(model('B'))
    await vi.dynamicImportSettled()

    expect(sent('delete_converted_model')).toEqual([])
    expect(service.getCachedModel('A', 'fsltl')).toBe(first.path)
    expect(service.getCachedModel('B', 'fsltl')).toBe(outputPath)
  })

  it('keys a scanned model by its embedded title and loads it from its file', async () => {
    const service = await freshService()
    host.invoke.mockImplementation(async (command) =>
      command === 'list_converted_models'
        ? [scanned('fsltl_Some_Title-1a2b3c4d.glb', 'fsltl_Some Title', CURRENT_VERSION)]
        : undefined,
    )

    await loaders(service).loadCachedModels()

    expect(service.getCachedModel('Some Title', 'fsltl')).toBe('C:/cache/fsltl_Some_Title-1a2b3c4d.glb')
    expect(host.invoke).not.toHaveBeenCalledWith('delete_converted_model', expect.anything())
  })

  it('gives no address for a scanned model of an old converter version or without a key, and deletes nothing', async () => {
    const service = await freshService()
    const old = scanned('fsltl_Old-00000001.glb', 'fsltl_Old', CURRENT_VERSION - 1)
    const unkeyed = scanned('fsltl_Raw Title.glb', null, null)
    host.invoke.mockImplementation(async (command) =>
      command === 'list_converted_models' ? [old, unkeyed] : undefined,
    )

    await loaders(service).loadCachedModels()

    expect(host.invoke).not.toHaveBeenCalledWith('delete_converted_model', expect.anything())
    expect(service.getCachedModel('Old', 'fsltl')).toBeNull()
  })

  it('finds a converted model on disk by its key without building a file name', async () => {
    const service = await freshService()
    const found = scanned('fsltl_Disk_Model-0badf00d.glb', 'fsltl_Disk Model', CURRENT_VERSION)
    host.invoke.mockImplementation(async (command) => (command === 'find_converted_model' ? found : undefined))

    const result = await service.convertModel(model('Disk Model'))

    expect(result).toEqual({ success: true, glbPath: found.path })
    expect(host.invoke).toHaveBeenCalledWith('find_converted_model', {
      source: 'fsltl',
      liveryTitle: 'Disk Model',
    })
    expect(host.invoke).not.toHaveBeenCalledWith('file_exists', expect.anything())
    expect(host.invoke).not.toHaveBeenCalledWith('convert_msfs_model', expect.anything())
    expect(service.getCachedModel('Disk Model', 'fsltl')).toBe(found.path)
  })

  it('converts again when the model on disk is of an old converter version', async () => {
    const service = await freshService()
    const outdated = scanned('fsltl_Disk_Model-0badf00d.glb', 'fsltl_Disk Model', CURRENT_VERSION - 1)
    host.invoke.mockImplementation(async (command) => (command === 'find_converted_model' ? outdated : undefined))

    await service.convertModel(model('Disk Model'))

    expect(host.invoke).toHaveBeenCalledWith('convert_msfs_model', expect.anything())
  })

  it.each([
    ['says it did not succeed', async () => ({ success: false, error: 'stopped', durationMs: 0 })],
    ['rejects', async () => Promise.reject(new Error('converter crashed'))],
  ])('blocks the model for 10 minutes when the converter %s', async (_label, convert) => {
    vi.useFakeTimers()
    const service = await freshService()
    host.invoke.mockImplementation(async (command) => (command === 'convert_msfs_model' ? convert() : null))

    await service.convertModel(model('Disk Model'))

    expect(service.conversionBlockedUntil('Disk Model', 'fsltl')).toBe(Date.now() + 10 * 60_000)
    vi.useRealTimers()
  })

  it('sends the index source and no source path to convert_msfs_model', async () => {
    const service = await freshService()
    host.invoke.mockImplementation(async (command) => {
      if (command === 'convert_msfs_model') {
        return { success: false, error: 'stopped', durationMs: 0 }
      }
      return null
    })

    await service.convertModel(model('Disk Model'))

    const args = host.invoke.mock.calls.find(([command]) => command === 'convert_msfs_model')?.[1]
    expect(args).toHaveProperty('source', 'fsltl')
    expect(args).not.toHaveProperty('sourcePath')
  })
})

describe('MSFSModelConversionService and Clear Cache', () => {
  beforeEach(() => {
    host.isTauri = true
    host.invoke.mockReset()
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })

  afterEach(() => {
    host.isTauri = false
    vi.restoreAllMocks()
  })

  /** Lets everything run that does not wait for the host */
  async function settle(): Promise<void> {
    for (let round = 0; round < 5; round++) {
      await vi.dynamicImportSettled()
      await new Promise((resolve) => setTimeout(resolve, 0))
    }
  }

  /** A host that answers a command only when the test says so, and the log of what it was asked and answered */
  function holdHost() {
    const log: string[] = []
    const waiting: { name: string; resolve: (answer: unknown) => void; reject: (error: Error) => void }[] = []
    host.invoke.mockImplementation((command, args) => {
      const name = args?.liveryTitle ? `${command} ${args.liveryTitle}` : command
      log.push(name)
      return new Promise((resolve, reject) => waiting.push({ name, resolve, reject }))
    })
    const take = async (name: string) => {
      await settle()
      const at = waiting.findIndex((call) => call.name === name)
      if (at === -1) throw new Error(`The host was not asked for ${name}, only for ${log.join(', ')}`)
      log.push(`${name} ended`)
      return waiting.splice(at, 1)[0]
    }
    return {
      log,
      answer: async (name: string, answer: unknown) => {
        ;(await take(name)).resolve(answer)
        await settle()
      },
      fail: async (name: string) => {
        ;(await take(name)).reject(new Error('stopped'))
        await settle()
      },
    }
  }

  const CLEAR = 'clear_converted_models'
  const CLEARED = { notDeleted: 0 }
  const find = (name: string) => `find_converted_model ${name}`
  const convert = (name: string) => `convert_msfs_model ${name}`
  const onDisk = (name: string) => scanned(`fsltl_${name}.glb`, `fsltl_${name}`, CURRENT_VERSION)
  const made = (name: string) => ({
    success: true,
    outputPath: `C:/cache/fsltl_${name}.glb`,
    fileSize: 1,
    durationMs: 1,
  })

  async function clearableService() {
    const service = await freshService()
    stubMatchCache(service)
    return service
  }

  /** A service whose conversion of one model the host has under way */
  async function convertingService(name: string) {
    const service = await clearableService()
    const held = holdHost()
    const result = service.convertModel(model(name))
    await held.answer(find(name), null)
    return { service, held, result }
  }

  it('asks the host for nothing while it deletes the files', async () => {
    const service = await clearableService()
    const held = holdHost()
    const clearing = service.clearCache()

    const looked = service.convertModel(model('A'))
    const listed = loaders(service).loadCachedModels()
    await settle()
    expect(service.isConverting('A', 'fsltl')).toBe(true)
    expect(held.log).toEqual([CLEAR])
    await held.answer(CLEAR, CLEARED)
    await clearing
    await held.answer(find('A'), onDisk('A'))
    await held.answer('list_converted_models', [])
    await listed

    expect(await looked).toEqual({ success: true, glbPath: 'C:/cache/fsltl_A.glb' })
    expect(held.log.slice(0, 2)).toEqual([CLEAR, `${CLEAR} ended`])
  })

  it.each([
    ['converts it again when the file is gone', null, 2],
    ['does not convert it again when the file is there', 'found', 1],
  ])('looks a model up anew whose conversion ended after a clear, and %s', async (_label, onHost, conversions) => {
    const { service, held, result } = await convertingService('A')
    const clearing = service.clearCache()
    await held.answer(CLEAR, CLEARED)
    await clearing

    await held.answer(convert('A'), made('A'))
    expect(service.getCachedModel('A', 'fsltl')).toBeNull()
    expect(service.isConverting('A', 'fsltl')).toBe(true)
    await held.answer(find('A'), onHost && onDisk('A'))
    if (!onHost) await held.answer(convert('A'), made('A'))

    expect(await result).toMatchObject({ success: true, glbPath: 'C:/cache/fsltl_A.glb' })
    expect(service.getCachedModel('A', 'fsltl')).toBe('C:/cache/fsltl_A.glb')
    expect(service.isConverting('A', 'fsltl')).toBe(false)
    expect(held.log.filter((entry) => entry === convert('A'))).toHaveLength(conversions)
  })

  it('looks a model up anew whose lookup ended after a clear', async () => {
    const service = await clearableService()
    const held = holdHost()
    const result = service.convertModel(model('A'))
    await settle()
    const clearing = service.clearCache()
    await held.answer(CLEAR, CLEARED)
    await clearing

    await held.answer(find('A'), onDisk('A'))
    expect(service.getCachedModel('A', 'fsltl')).toBeNull()
    await held.answer(find('A'), null)
    await held.answer(convert('A'), made('A'))

    expect(await result).toMatchObject({ success: true })
  })

  it.each([
    ['says so', (held: ReturnType<typeof holdHost>) => held.answer(convert('A'), { success: false, error: 'stopped' })],
    ['rejects', (held: ReturnType<typeof holdHost>) => held.fail(convert('A'))],
  ])('blocks nothing for a conversion that failed after a clear, when the host %s', async (_label, fail) => {
    const { service, held, result } = await convertingService('A')
    const clearing = service.clearCache()
    await held.answer(CLEAR, CLEARED)
    await clearing

    await fail(held)
    expect(service.conversionBlockedUntil('A', 'fsltl')).toBeNull()
    await held.answer(find('A'), null)
    await held.answer(convert('A'), made('A'))

    expect(await result).toMatchObject({ success: true, glbPath: 'C:/cache/fsltl_A.glb' })
  })

  it('starts a queued model once, after the deletion', async () => {
    const service = await clearableService()
    const held = holdHost()
    const results = ['A', 'B', 'Queued'].map((name) => service.convertModel(model(name)))
    for (const name of ['A', 'B', 'Queued']) await held.answer(find(name), null)
    const clearing = service.clearCache()
    for (const name of ['A', 'B']) await held.answer(convert(name), made(name))
    expect(held.log).not.toContain(convert('Queued'))

    await held.answer(CLEAR, CLEARED)
    await clearing
    await held.answer(convert('Queued'), made('Queued'))
    for (const name of ['A', 'B']) await held.answer(find(name), onDisk(name))

    expect(await Promise.all(results)).toMatchObject([{ success: true }, { success: true }, { success: true }])
    expect(held.log.filter((entry) => entry === convert('Queued'))).toHaveLength(1)
  })

  it('gives one answer after two clears during one conversion', async () => {
    const { service, held, result } = await convertingService('A')
    const clearing = [service.clearCache(), service.clearCache()]
    expect(service.cacheGeneration).toBe(2)
    await held.answer(convert('A'), made('A'))
    await held.answer(CLEAR, CLEARED)
    expect(held.log.filter((entry) => entry === find('A'))).toHaveLength(1)
    await held.answer(CLEAR, CLEARED)
    await Promise.all(clearing)
    await held.answer(find('A'), onDisk('A'))

    expect(await result).toEqual({ success: true, glbPath: 'C:/cache/fsltl_A.glb' })
    expect(held.log.filter((entry) => entry === find('A'))).toHaveLength(2)
    expect(held.log.filter((entry) => entry === convert('A'))).toHaveLength(1)
  })

  it('looks models up again after the host failed to delete the files', async () => {
    const service = await clearableService()
    const held = holdHost()
    const clearing = service.clearCache()
    const result = service.convertModel(model('A'))
    const refused = expect(clearing).rejects.toThrow()
    await held.fail(CLEAR)
    await refused
    await held.answer(find('A'), onDisk('A'))

    expect(await result).toEqual({ success: true, glbPath: 'C:/cache/fsltl_A.glb' })
    expect(held.log).toEqual([CLEAR, `${CLEAR} ended`, find('A'), `${find('A')} ended`])
  })
})

describe('MSFSModelConversionService and a Community folder out of reach', () => {
  const answer = (communityReachable: boolean) => ({ communityReachable, fsltlFound: false, aigFound: false })

  beforeEach(() => {
    host.isTauri = true
    host.invoke.mockReset()
    vi.spyOn(console, 'log').mockImplementation(() => {})
  })

  afterEach(() => {
    host.isTauri = false
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  /** A desktop service that has detected a folder in or out of reach */
  async function detected(reachable: boolean) {
    const service = await freshService()
    host.invoke.mockResolvedValueOnce(answer(reachable))
    await service.detectInstallations('E:/Community')
    return service
  }

  it('blocks no model for the folder alone', async () => {
    const service = await detected(false)

    expect(service.isCommunityUnreachable()).toBe(true)
    expect(service.conversionBlockedUntil('Away', 'fsltl')).toBeNull()
  })

  it('converts again once a folder in reach is chosen', async () => {
    const service = await detected(false)
    host.invoke.mockResolvedValueOnce(answer(true))
    await service.detectInstallations('C:/Community')
    host.invoke.mockResolvedValue(null)

    await service.convertModel(model('Back'))

    expect(service.isCommunityUnreachable()).toBe(false)
    expect(host.invoke).toHaveBeenCalledWith('convert_msfs_model', expect.anything())
  })

  it('counts a detection that fails as a call as out of reach', async () => {
    const service = await freshService()
    vi.spyOn(console, 'error').mockImplementation(() => {})
    host.invoke.mockRejectedValue(new Error('no host'))

    await service.detectInstallations('E:/Community')

    expect(service.getDetectionResult()?.communityReachable).toBe(false)
    expect(service.isCommunityUnreachable()).toBe(true)
  })

  it('takes a folder as in reach while none is chosen', async () => {
    const service = await freshService()
    expect(service.isCommunityUnreachable()).toBe(false)
  })

  it.each([
    ['says it is out of reach', { communityReachable: false }, true],
    ['says it is in reach', { communityReachable: true }, false],
    ['does not say, as an older host', {}, false],
    ['cannot be read', null, false],
  ])('in a browser, reads the folder from an index that %s', async (_label, body, unreachable) => {
    host.isTauri = false
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: string) => {
        if (input !== '/api/msfs/index') return new Response('[]', { status: 200 })
        if (!body) return new Response('', { status: 404 })
        return new Response(JSON.stringify({ fsltl: [], aig: [], ...body }), { status: 200 })
      }),
    )
    const service = await freshService()
    stubMatchCache(service)

    await loaders(service).fetchRemoteModelIndex()

    expect(service.isCommunityUnreachable()).toBe(unreachable)
  })
})
