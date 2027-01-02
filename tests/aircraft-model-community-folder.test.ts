import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { HostPause } from '@/services/conversionFailures'
import type { SourceModelInfo } from '@/services/MSFSModelConversionService'

/**
 * What an aircraft draws, and what the host is asked for, while the host's Community folder is out of
 * reach, with the MSFS service's index seeded in memory.
 */

const invoke = vi.hoisted(() => vi.fn<(command: string, args?: unknown) => Promise<unknown>>())

vi.mock('@tauri-apps/api/core', () => ({ invoke }))
vi.mock('@tauri-apps/api/event', () => ({ listen: async () => () => {} }))

// The services read the page origin and dispatch window events; node has neither.
vi.stubGlobal('window', {
  location: { origin: 'http://localhost:8765' },
  dispatchEvent: () => true,
})

let aircraftModelService: (typeof import('@/services/AircraftModelService'))['aircraftModelService']
let msfs: (typeof import('@/services/MSFSModelConversionService'))['MSFSModelConversionService']

/** Seed the FSLTL index with one United 737 livery */
function seedLivery(modelName: string): void {
  const model: SourceModelInfo = {
    source: 'fsltl',
    modelName,
    folderName: '',
    aircraftFolderPath: '',
    gltfPath: '',
    textureDirs: [],
    aircraftType: 'B738',
    airlineCode: 'UAL',
    atcId: null,
  }
  const internals = msfs as unknown as { setSourceModels(source: 'fsltl', models: Map<string, SourceModelInfo>): void }
  internals.setSourceModels('fsltl', new Map([[modelName, model]]))
}

beforeAll(async () => {
  ;({ aircraftModelService } = await import('@/services/AircraftModelService'))
  ;({ MSFSModelConversionService: msfs } = await import('@/services/MSFSModelConversionService'))
})

beforeEach(() => {
  vi.restoreAllMocks()
  invoke.mockReset()
  aircraftModelService.clearCache()
})

describe('AircraftModelService with the Community folder out of reach', () => {
  /** Detect a folder, as the host answers for one in or out of reach */
  async function detectFolder(communityReachable: boolean): Promise<void> {
    invoke.mockResolvedValueOnce({ communityReachable, fsltlFound: false, aigFound: false })
    await msfs.detectInstallations('E:/Community')
  }

  beforeEach(async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {})
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    ;(globalThis.window as unknown as { __TAURI__?: unknown }).__TAURI__ = {}
    await detectFolder(false)
    invoke.mockReset()
    vi.useFakeTimers()
  })

  afterEach(async () => {
    vi.useRealTimers()
    await detectFolder(true)
    delete (globalThis.window as unknown as { __TAURI__?: unknown }).__TAURI__
  })

  const sent = (name: string) => invoke.mock.calls.filter(([command]) => command === name)

  const draw = () => aircraftModelService.getModelInfo('B738', 'UAL123')

  /** Draw, let what that started come to its end, and draw again */
  async function drawAndSettle() {
    draw()
    for (let round = 0; round < 3; round++) {
      await vi.dynamicImportSettled()
      await vi.advanceTimersByTimeAsync(10)
    }
    return draw()
  }

  const remember = (modelName: string) =>
    (msfs as unknown as { memoryCache: Map<string, string> }).memoryCache.set(`fsltl_${modelName}`, `C:/cache/${modelName}.glb`)

  /** A host whose cache folder holds the model's file */
  function hostHasFile(modelName: string): void {
    const onDisk = { path: `C:/cache/${modelName}.glb`, converter_version: 14 }
    invoke.mockImplementation(async (command) => {
      if (command === 'list_converted_models') throw new Error('folder busy')
      return command === 'find_converted_model' ? onDisk : null
    })
  }

  it('draws a model in memory from its converted file', () => {
    seedLivery('AWAY_KEPT')
    remember('AWAY_KEPT')

    expect(draw().modelUrl).toContain('AWAY_KEPT.glb')
    expect(sent('convert_msfs_model')).toEqual([])
  })

  it("finds and draws a file that the start's list of converted models failed to give", async () => {
    seedLivery('AWAY_UNLISTED')
    hostHasFile('AWAY_UNLISTED')
    await (msfs as unknown as { loadCachedModels(): Promise<boolean> }).loadCachedModels()

    expect((await drawAndSettle()).modelUrl).toContain('AWAY_UNLISTED.glb')
    expect(sent('convert_msfs_model')).toEqual([])
  })

  it('converts nothing without a file, logs no error and looks again once the block ends', async () => {
    const error = vi.spyOn(console, 'error')
    seedLivery('AWAY_NEW')
    invoke.mockResolvedValue(null)

    expect((await drawAndSettle()).modelUrl).toBe('./b738.glb')
    await vi.advanceTimersByTimeAsync(10 * 60_000 - 1000)
    await drawAndSettle()
    expect(sent('find_converted_model')).toHaveLength(1)
    await vi.advanceTimersByTimeAsync(1000)
    await drawAndSettle()

    expect(sent('find_converted_model')).toHaveLength(2)
    expect(sent('convert_msfs_model')).toEqual([])
    expect(error).not.toHaveBeenCalled()
  })

  it('looks a model up again, when its block ends, whose load failed twice', async () => {
    seedLivery('AWAY_LOAD')
    remember('AWAY_LOAD')
    hostHasFile('AWAY_LOAD')
    aircraftModelService.modelLoadFailed(draw().modelUrl)
    aircraftModelService.modelLoadFailed((await drawAndSettle()).modelUrl)
    expect((await drawAndSettle()).modelUrl).toBe('./b738.glb')
    invoke.mockClear()

    await vi.advanceTimersByTimeAsync(10 * 60_000)

    expect((await drawAndSettle()).modelUrl).toContain('AWAY_LOAD.glb')
    expect(sent('find_converted_model')).toHaveLength(1)
  })
})

describe('AircraftModelService in a browser of a host whose Community folder is out of reach', () => {
  /** The titles the host was asked to convert */
  let asked: string[]
  /** What the host answers to each index request in turn; the last answer repeats */
  let indexes: { names: string[]; complete: boolean; communityReachable: boolean }[]

  const entry = (modelName: string) => ({ modelName, aircraftType: 'B738', airlineCode: 'UAL', atcId: null })

  beforeEach(() => {
    asked = []
    ;(msfs as unknown as { hostPause: HostPause }).hostPause = new HostPause(() => Date.now())
    vi.spyOn(console, 'log').mockImplementation(() => {})
    vi.useFakeTimers()
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: string, init?: RequestInit) => {
        if (input === '/api/msfs/index') {
          const { names, ...rest } = (indexes.length > 1 ? indexes.shift() : indexes[0]) as (typeof indexes)[number]
          return new Response(JSON.stringify({ fsltl: names.map(entry), aig: [], ...rest }), { status: 200 })
        }
        if (input !== '/api/msfs/convert') return new Response('[]', { status: 200 })
        const { model_name: title } = JSON.parse(String(init?.body)) as { model_name: string }
        asked.push(title)
        return new Response(JSON.stringify({ success: true, output_path: `${title}.glb` }), { status: 200 })
      }),
    )
  })

  afterEach(async () => {
    indexes = [{ names: [], complete: true, communityReachable: true }]
    await readIndex()
    vi.useRealTimers()
  })

  const readIndex = () => (msfs as unknown as { fetchRemoteModelIndex(): Promise<void> }).fetchRemoteModelIndex()

  const draw = (airline = 'UAL') => aircraftModelService.getModelInfo('B738', `${airline}123`)

  async function drawAndSettle() {
    draw()
    await vi.advanceTimersByTimeAsync(10)
    return draw()
  }

  it('asks the host again for a model whose download failed once, and draws its answer', async () => {
    indexes = [{ names: ['FAR_LOAD'], complete: true, communityReachable: false }]
    await readIndex()
    const first = await drawAndSettle()

    aircraftModelService.modelLoadFailed(first.modelUrl)

    expect((await drawAndSettle()).modelUrl).toContain('FAR_LOAD.glb')
    expect(asked).toEqual(['FAR_LOAD', 'FAR_LOAD'])
  })

  it('asks for conversions, with nothing blocked, before and after a refreshed index says in reach', async () => {
    indexes = [
      { names: ['FAR_ONE', 'FAR_TWO'], complete: false, communityReachable: false },
      { names: ['FAR_ONE', 'FAR_TWO'], complete: true, communityReachable: true },
    ]
    await readIndex()
    await drawAndSettle()
    expect(asked).toEqual(['FAR_ONE'])

    await vi.advanceTimersByTimeAsync(10_000)

    expect(msfs.isCommunityUnreachable()).toBe(false)
    expect(msfs.conversionBlockedUntil('FAR_TWO', 'fsltl')).toBeNull()
  })
})
