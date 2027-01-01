import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { SourceModelInfo } from '@/services/MSFSModelConversionService'

/**
 * What the desktop app draws after Clear Cache: the model services with their index seeded in memory,
 * against a host whose converted files are a set of names.
 */

const invoke = vi.hoisted(() => vi.fn<(command: string, args?: Record<string, unknown>) => Promise<unknown>>())

vi.mock('@tauri-apps/api/core', () => ({ invoke }))
vi.mock('@tauri-apps/api/event', () => ({ listen: async () => () => {} }))

const CONVERTER_VERSION = 12
const CLEAR = 'clear_converted_models'
const CONVERT = 'convert_msfs_model'

/** The names of the events the services sent the window */
const events: string[] = []
/** The titles the host has a converted file of */
const files = new Set<string>()
/** The titles whose conversion fails */
const broken = new Set<string>()
/** What the host was asked and when it was done, in order */
const log: string[] = []
/** What a command waits for before the host carries it out */
const gates = new Map<string, Promise<void>>()
/** Lets go of every command a test has held */
const releases: (() => void)[] = []

let aircraftModelService: (typeof import('@/services/AircraftModelService'))['aircraftModelService']
let msfs: (typeof import('@/services/MSFSModelConversionService'))['MSFSModelConversionService']
let userVMRService: (typeof import('@/services/UserVMRService'))['userVMRService']
let customVMRService: (typeof import('@/services/CustomVMRService'))['customVMRService']

const pathOf = (title: string) => `C:/cache/${title}.glb`
/** The address of a converted model, which the files having been cleared n times makes another */
const addressOf = (title: string, generation = 0) =>
  `http://localhost:8765/api/msfs/${title}.glb${generation > 0 ? `?g=${generation}` : ''}`

function carryOut(command: string, title: string): unknown {
  switch (command) {
    case CLEAR:
      if (broken.has(CLEAR)) throw new Error('the folder is in use')
      files.clear()
      return { notDeleted: 0 }
    case 'find_converted_model':
      if (!files.has(title)) return null
      return { path: pathOf(title), file_size: 1, converter_version: CONVERTER_VERSION }
    case CONVERT:
      if (broken.has(title)) return { success: false, error: 'stopped', durationMs: 1 }
      files.add(title)
      return { success: true, outputPath: pathOf(title), fileSize: 1, durationMs: 1 }
    default:
      return undefined
  }
}

/** Has the host wait with a command until the returned function is called */
function hold(command: string): () => void {
  const { promise, resolve } = Promise.withResolvers<void>()
  gates.set(command, promise)
  const release = () => {
    gates.delete(command)
    resolve()
  }
  releases.push(release)
  return release
}

/** Lets everything run that does not wait for a held command */
async function settle(): Promise<void> {
  for (let round = 0; round < 10; round++) {
    await vi.dynamicImportSettled()
    await new Promise((resolve) => setTimeout(resolve, 0))
  }
}

function livery(modelName: string, airlineCode = 'UAL'): SourceModelInfo {
  return {
    source: 'fsltl',
    modelName,
    folderName: '',
    aircraftFolderPath: '',
    gltfPath: '',
    textureDirs: [],
    aircraftType: 'B738',
    airlineCode,
    atcId: null,
  }
}

function seed(...models: SourceModelInfo[]): void {
  const index = msfs as unknown as { setSourceModels(source: string, models: Map<string, SourceModelInfo>): void }
  index.setSourceModels('fsltl', new Map(models.map((model) => [model.modelName, model])))
}

const draw = () => aircraftModelService.getModelInfo('B738', 'UAL123')
const drawUnknownType = () => aircraftModelService.getModelInfo(null, 'UAL123')
const asked = (title: string) => log.filter((entry) => entry === `${CONVERT} ${title}`)

/** Draws until the livery of its own has been converted */
async function drawConverted(frame = draw) {
  frame()
  await settle()
  return frame()
}

beforeEach(async () => {
  events.length = 0
  log.length = 0
  files.clear()
  broken.clear()
  gates.clear()
  vi.stubGlobal('window', {
    location: { origin: 'http://localhost:8765' },
    dispatchEvent: ({ type }: Event) => events.push(type) > 0,
    __TAURI__: {},
  })
  for (const method of ['log', 'warn', 'error'] as const) vi.spyOn(console, method).mockImplementation(() => {})
  invoke.mockImplementation(async (command, args) => {
    const title = String(args?.liveryTitle ?? '')
    log.push(`${command} ${title}`.trim())
    await gates.get(command)
    if (command === CLEAR) log.push(`${CLEAR} ended`)
    return carryOut(command, title)
  })
  vi.resetModules()
  ;({ aircraftModelService } = await import('@/services/AircraftModelService'))
  ;({ MSFSModelConversionService: msfs } = await import('@/services/MSFSModelConversionService'))
  ;({ customVMRService } = await import('@/services/CustomVMRService'))
  ;({ userVMRService } = await import('@/services/UserVMRService'))
  log.length = 0
})

afterEach(async () => {
  for (const release of releases.splice(0)) release()
  await settle()
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

const STAND_IN = { matchType: 'pending', msfsConversionPending: true, modelUrl: './b738.glb', isFsltl: false }

describe('a converted aircraft on screen after Clear Cache', () => {
  it('goes back to its built-in model at once, and its livery is converted once, after the deletion', async () => {
    seed(livery('OWN'))
    expect(await drawConverted()).toMatchObject({ modelUrl: addressOf('OWN'), matchType: 'exact' })
    const release = hold(CLEAR)
    log.length = 0
    events.length = 0

    const clearing = msfs.clearCache()
    await settle()
    const standIn = draw()
    expect(standIn).toMatchObject({ ...STAND_IN, matchedModel: 'OWN', scale: { x: 1, y: 1, z: 1 } })
    expect(standIn.pendingMsfsModel?.modelName).toBe('OWN')
    expect(standIn.rotationOffset).toBeUndefined()
    expect(events).toEqual(['model-conversion-complete'])
    await settle()
    expect(log).toEqual([CLEAR])
    release()
    await clearing
    await settle()

    expect(log).toEqual([CLEAR, `${CLEAR} ended`, 'find_converted_model OWN', `${CONVERT} OWN`])
  })

  it('gets its livery again under another address once it is converted anew', async () => {
    seed(livery('OWN'))
    await drawConverted()
    await msfs.clearCache()
    expect(draw()).toMatchObject(STAND_IN)
    await settle()

    expect(draw()).toMatchObject({ modelUrl: addressOf('OWN', 1), matchType: 'exact', isFsltl: true })
  })

  it('keeps its stand-in through a second clear', async () => {
    seed(livery('OWN'))
    await drawConverted()
    await msfs.clearCache()
    draw()
    await msfs.clearCache()

    expect(draw()).toMatchObject(STAND_IN)
    await settle()
    expect(draw().modelUrl).toBe(addressOf('OWN', 2))
  })

  it('keeps its stand-in through an index reload before the conversion ended', async () => {
    seed(livery('OWN'))
    await drawConverted()
    const release = hold(CONVERT)
    await msfs.clearCache()
    draw()

    aircraftModelService.clearCache()

    expect(draw()).toMatchObject(STAND_IN)
    release()
    await settle()
    expect(draw().modelUrl).toBe(addressOf('OWN', 1))
  })

  it('gets its livery from its file when the host could not delete it', async () => {
    seed(livery('OWN'))
    await drawConverted()
    broken.add(CLEAR)
    await expect(msfs.clearCache()).rejects.toThrow()

    expect(draw()).toMatchObject(STAND_IN)
    await settle()
    expect(draw()).toMatchObject({ modelUrl: addressOf('OWN', 1), matchType: 'exact' })
    expect(asked('OWN')).toHaveLength(1)
  })

  it('takes the generic model when its type is unknown, then its livery', async () => {
    seed(livery('OWN'))
    expect(await drawConverted(drawUnknownType)).toMatchObject({ modelUrl: addressOf('OWN') })
    await msfs.clearCache()

    expect(drawUnknownType()).toMatchObject({ ...STAND_IN, scale: { x: 1, y: 1, z: 1 } })
    await settle()
    expect(drawUnknownType()).toMatchObject({ modelUrl: addressOf('OWN', 1), matchType: 'fallback' })
  })

  it('keeps a model it drew since while a better livery converts', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    seed(livery('BEST'), livery('NEXT'))
    await drawConverted()
    broken.add('BEST')
    await msfs.clearCache()
    await drawConverted()
    await drawConverted()
    expect(draw().modelUrl).toBe(addressOf('NEXT', 1))

    broken.clear()
    const release = hold(CONVERT)
    vi.setSystemTime(Date.now() + 10 * 60_000)
    expect(draw().modelUrl).toBe(addressOf('NEXT', 1))
    await settle()
    expect(asked('BEST')).toHaveLength(3)
    expect(draw().modelUrl).toBe(addressOf('NEXT', 1))
    release()
    await settle()

    expect(draw().modelUrl).toBe(addressOf('BEST', 1))
  })
})

describe('other aircraft after Clear Cache', () => {
  it('leaves a built-in model and one of a custom rule as they are', async () => {
    const rule = { modelPath: 'mods/b744.glb', modelName: 'RULE', scale: 1 }
    vi.spyOn(customVMRService, 'findBestModel').mockImplementation((type) =>
      type === 'B744' ? (rule as ReturnType<typeof customVMRService.findBestModel>) : null,
    )
    const frame = () => ['A320', 'B744'].map((type) => aircraftModelService.getModelInfo(type, 'UAL123'))
    const before = frame()
    expect(before).toMatchObject([{ modelUrl: './a320.glb' }, { matchedModel: 'RULE' }])

    await msfs.clearCache()

    expect(msfs.cacheGeneration).toBe(1)
    expect(frame()).toEqual(before)
  })

  it('gives one never drawn no address while its livery converts', async () => {
    seed(livery('OWN'), livery('OTHER', 'DAL'))
    await drawConverted()
    await msfs.clearCache()

    expect(draw()).toMatchObject(STAND_IN)
    expect(aircraftModelService.getModelInfo('B738', 'DAL1')).toMatchObject({
      matchedModel: 'OTHER',
      matchType: 'pending',
      modelUrl: '',
    })
  })
})

describe('an aircraft whose model was converting at Clear Cache', () => {
  it('takes its built-in model, and one first asked for afterwards has no address', async () => {
    seed(livery('OWN'), { ...livery('NEW'), aircraftType: 'A320' }, livery('OTHER', 'DAL'))
    hold(CONVERT)
    const drawNew = () => aircraftModelService.getModelInfo('A320', 'UAL123')
    expect(drawNew()).toMatchObject({ matchedModel: 'NEW', matchType: 'pending', modelUrl: '' })

    await msfs.clearCache()

    expect(drawNew()).toMatchObject({ ...STAND_IN, matchedModel: 'NEW', modelUrl: './a320.glb', wantedUrl: '' })
    expect(aircraftModelService.getModelInfo('B738', 'DAL1')).toMatchObject({ matchedModel: 'OTHER', modelUrl: '' })
  })
})

const lookups = (title: string) => log.filter((entry) => entry === `find_converted_model ${title}`)

describe('a converted model that does not load and may not be converted', () => {
  /** Gives the host a converted file that the service has found */
  function keepFile(title: string): void {
    files.add(title)
    const service = msfs as unknown as { memoryCache: Map<string, string> }
    service.memoryCache.set(`fsltl_${title}`, pathOf(title))
  }

  /** An aircraft drawn by a rule's model that no source lists, with a livery of another airline next in line */
  async function drawUnlistedRule(): Promise<void> {
    seed(livery('OTHER', 'DAL'))
    vi.spyOn(userVMRService, 'getAlternatives').mockReturnValue(['KEPT'])
    keepFile('OTHER')
    keepFile('KEPT')
  }

  /** An aircraft drawn by the fourth livery of its airline, the three that may be converted being blocked */
  async function drawFourthLivery(): Promise<void> {
    const failing = ['L1', 'L2', 'L3']
    for (const title of failing) broken.add(title)
    seed(...[...failing, 'KEPT'].map((title) => livery(title)))
    for (const _ of failing) await drawConverted()
    keepFile('KEPT')
    aircraftModelService.clearCache()
  }

  const CASES = [
    ["a rule's model no source lists", drawUnlistedRule, () => addressOf('OTHER')],
    ['a livery past the third', drawFourthLivery, () => './b738.glb'],
  ] as const

  /** Draws the model that is to fail */
  async function drawKept(prepare: () => Promise<void>): Promise<string> {
    await prepare()
    log.length = 0
    expect(draw().modelUrl).toBe(addressOf('KEPT'))
    return addressOf('KEPT')
  }

  it.each(CASES)('is looked up, loaded once more and then blocked: %s', async (_label, prepare, next) => {
    const address = await drawKept(prepare)

    aircraftModelService.modelLoadFailed(address)
    expect(draw()).toMatchObject({ matchType: 'pending', modelUrl: '' })
    await settle()
    expect(draw().modelUrl).toBe(address)
    expect(log).toEqual(['find_converted_model KEPT'])

    aircraftModelService.modelLoadFailed(address)
    expect(msfs.conversionBlockedUntil('KEPT', 'fsltl')).not.toBeNull()
    expect(draw().modelUrl).toBe(next())
    await settle()
    expect(draw().modelUrl).toBe(next())
    expect(lookups('KEPT')).toHaveLength(1)
  })

  it.each(CASES)('gives way to the next candidate when its file is gone: %s', async (_label, prepare, next) => {
    const address = await drawKept(prepare)
    files.delete('KEPT')

    aircraftModelService.modelLoadFailed(address)
    await settle()

    expect(draw().modelUrl).toBe(next())
    expect(log).toEqual(['find_converted_model KEPT'])
    expect(msfs.conversionBlockedUntil('KEPT', 'fsltl')).toBeNull()
  })

  it('gives way at once in a browser when it is a livery past the third', async () => {
    const address = await drawKept(drawFourthLivery)
    delete (window as unknown as { __TAURI__?: object }).__TAURI__

    aircraftModelService.modelLoadFailed(address)

    expect(draw().modelUrl).toBe('./b738.glb')
    expect(msfs.conversionBlockedUntil('KEPT', 'fsltl')).toBeNull()
  })

  it("is loaded once more in a browser when it is a rule's model no source lists", async () => {
    const address = await drawKept(drawUnlistedRule)
    delete (window as unknown as { __TAURI__?: object }).__TAURI__

    // Two aircraft had the same load under way
    aircraftModelService.modelLoadFailed(address)
    aircraftModelService.modelLoadFailed(address)
    expect(draw().modelUrl).toBe(address)

    aircraftModelService.modelLoadFailed(address)
    expect(draw().modelUrl).toBe(addressOf('OTHER'))
    expect(log).toEqual([])
  })

  it('is not brought back by a lookup the files were cleared under', async () => {
    const address = await drawKept(drawUnlistedRule)
    const release = hold('find_converted_model')
    broken.add(CLEAR)
    aircraftModelService.modelLoadFailed(address)
    await settle()
    expect(lookups('KEPT')).toHaveLength(1)

    await expect(msfs.clearCache()).rejects.toThrow()
    release()
    await settle()

    expect(msfs.getCachedModel('KEPT', 'fsltl')).toBeNull()
  })
})

describe('a listed model that does not load in a browser', () => {
  /** What the host answers a conversion request; null loses the connection */
  let answer: { success: boolean; output_path: string } | null
  const ADDRESS = '/api/msfs/OWN.glb'
  const request = vi.fn(async () => {
    if (!answer) throw new TypeError('Failed to fetch')
    return new Response(JSON.stringify(answer), { status: 200 })
  })

  /** An aircraft drawn in a browser from its converted livery */
  async function drawInBrowser(): Promise<void> {
    vi.useFakeTimers({ toFake: ['Date'] })
    delete (window as unknown as { __TAURI__?: object }).__TAURI__
    answer = { success: true, output_path: 'OWN.glb' }
    vi.stubGlobal('fetch', request)
    seed(livery('OWN'))
    expect((await drawConverted()).modelUrl).toBe(ADDRESS)
    request.mockClear()
  }

  it('is asked of the host once after one failed load, and drawn once converted', async () => {
    await drawInBrowser()

    aircraftModelService.modelLoadFailed(ADDRESS)
    for (let frame = 0; frame < 3; frame++) expect(draw()).toMatchObject({ matchType: 'pending', modelUrl: '' })
    await settle()

    expect(draw().modelUrl).toBe(ADDRESS)
    expect(request).toHaveBeenCalledTimes(1)
    expect(msfs.conversionBlockedUntil('OWN', 'fsltl')).toBeNull()
  })

  it('is not blocked by a connection lost for a few frames', async () => {
    await drawInBrowser()
    const converted = answer
    answer = null

    for (let frame = 0; frame < 3; frame++) {
      if (draw().modelUrl === ADDRESS) aircraftModelService.modelLoadFailed(ADDRESS)
      await settle()
    }
    answer = converted
    // The pause after a lost connection
    vi.setSystemTime(Date.now() + 30_000)
    expect(msfs.conversionBlockedUntil('OWN', 'fsltl')).toBeNull()

    expect((await drawConverted()).modelUrl).toBe(ADDRESS)
  })
})

describe('a converted model that does not load', () => {

  /** An aircraft drawn from its converted livery, with another livery next in line */
  async function drawOwn() {
    seed(livery('OWN'), livery('NEXT'))
    await drawConverted()
    log.length = 0
    return addressOf('OWN')
  }

  it('is looked up once more, then gives way to the next candidate', async () => {
    const address = await drawOwn()

    // Two aircraft had the same load under way
    aircraftModelService.modelLoadFailed(address)
    aircraftModelService.modelLoadFailed(address)
    expect(draw()).toMatchObject({ matchedModel: 'OWN', matchType: 'pending', modelUrl: '' })
    await settle()
    expect(draw().modelUrl).toBe(address)
    expect(msfs.conversionBlockedUntil('OWN', 'fsltl')).toBeNull()

    aircraftModelService.modelLoadFailed(address)
    expect(msfs.conversionBlockedUntil('OWN', 'fsltl')).not.toBeNull()
    await drawConverted()

    expect(draw().modelUrl).toBe(addressOf('NEXT'))
    expect(lookups('OWN')).toHaveLength(1)
    expect(asked('OWN')).toHaveLength(0)
  })

  it('has its failures counted anew after a load that succeeded', async () => {
    const address = await drawOwn()
    aircraftModelService.modelLoadFailed(address)
    await drawConverted()
    aircraftModelService.modelLoaded(address)

    aircraftModelService.modelLoadFailed(address)
    await drawConverted()

    expect(msfs.conversionBlockedUntil('OWN', 'fsltl')).toBeNull()
    expect(draw().modelUrl).toBe(address)
    expect(lookups('OWN')).toHaveLength(2)
  })

  it('counts for nothing once the files were cleared', async () => {
    const address = await drawOwn()
    await msfs.clearCache()
    await drawConverted()
    log.length = 0

    aircraftModelService.modelLoadFailed(address)
    aircraftModelService.modelLoadFailed(address)

    expect(draw().modelUrl).toBe(addressOf('OWN', 1))
    expect(log).toEqual([])
  })

  it('leaves a built-in model and one of a custom rule as they are', () => {
    const rule = { modelPath: 'mods/b744.glb', modelName: 'RULE', scale: 1 }
    vi.spyOn(customVMRService, 'findBestModel').mockImplementation((type) =>
      type === 'B744' ? (rule as ReturnType<typeof customVMRService.findBestModel>) : null,
    )
    for (const type of ['B738', 'B744']) {
      const drawn = aircraftModelService.getModelInfo(type, 'UAL123')
      for (let load = 0; load < 3; load++) aircraftModelService.modelLoadFailed(drawn.modelUrl)
      expect(aircraftModelService.getModelInfo(type, 'UAL123')).toBe(drawn)
    }
    expect(log).toEqual([])
  })
})
