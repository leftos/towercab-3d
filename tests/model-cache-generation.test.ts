import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { SourceModelInfo } from '@/services/MSFSModelConversionService'

/**
 * What a window or a browser draws once the host's number says that its converted models were cleared or are
 * in another folder: the model services with their index seeded in memory, against a host with cache folders.
 */

const invoke = vi.hoisted(() => vi.fn<(command: string, args?: Record<string, unknown>) => Promise<unknown>>())

vi.mock('@tauri-apps/api/core', () => ({ invoke }))
vi.mock('@tauri-apps/api/event', () => ({ listen: async () => () => {} }))

const CLEAR = 'clear'
const LIST = 'list'
const CONVERT = 'convert'
const MB = 1024 * 1024
/** The number of the host before anything was cleared */
const FIRST = 1_767_225_600_000

let aircraftModelService: (typeof import('@/services/AircraftModelService'))['aircraftModelService']
let msfs: (typeof import('@/services/MSFSModelConversionService'))['MSFSModelConversionService']
let userVMRService: (typeof import('@/services/UserVMRService'))['userVMRService']

/** The host's cache folder in use */
let folder: string
/** The titles the host has a converted file of in that folder */
let files: Set<string>
/** The requests the host fails */
const broken = new Set<string>()
/** What the host was asked, in order */
const log: string[] = []
/** What a request waits for before the host answers it */
const gates = new Map<string, Promise<void>>()
/** Lets go of every request a test has held */
const releases: (() => void)[] = []

/** Has the host answer the requests of a kind made from now on only when the returned function is called */
function hold(request: string): () => void {
  const { promise, resolve } = Promise.withResolvers<void>()
  gates.set(request, promise)
  const release = () => {
    if (gates.get(request) === promise) gates.delete(request)
    resolve()
  }
  releases.push(release)
  return release
}

/** Lets everything run that does not wait for a held request, or for a timer a test has faked */
async function settle(): Promise<void> {
  for (let round = 0; round < 10; round++) {
    await vi.dynamicImportSettled()
    if (vi.isFakeTimers()) await vi.advanceTimersByTimeAsync(0)
    else await new Promise((resolve) => setTimeout(resolve, 0))
  }
}

const fileOf = (title: string, at = folder) => ({
  path: `${at}/${title}.glb`,
  model_key: `fsltl_${title}`,
  file_name: `${title}.glb`,
  file_size: MB,
  converter_version: 12,
})

/** Notes a request, waits while it is held and fails it when it is to fail */
async function takeRequest(request: string, title = ''): Promise<void> {
  log.push(`${request} ${title}`.trim())
  await gates.get(request)
  if (broken.has(request)) throw new Error('stopped')
}

/** The host: it lists and converts as of the moment it was asked */
const ask = {
  async clear(): Promise<{ generation: number; notDeleted: number }> {
    await takeRequest(CLEAR)
    files.clear()
    return { generation: FIRST + 1, notDeleted: 0 }
  },
  async list() {
    const listed = [...files].map((title) => fileOf(title))
    await takeRequest(LIST)
    return listed
  },
  async convert(title: string) {
    const [into, at] = [files, folder]
    await takeRequest(CONVERT, title)
    into.add(title)
    return { success: true, outputPath: fileOf(title, at).path, fileSize: MB, durationMs: 1 }
  },
}

async function answerCommand(command: string, title: string): Promise<unknown> {
  switch (command) {
    case 'clear_converted_models':
      return ask.clear()
    case 'list_converted_models':
      return ask.list()
    case 'find_converted_model':
      return files.has(title) ? fileOf(title) : null
    case 'convert_msfs_model':
      return ask.convert(title)
    default:
      return undefined
  }
}

async function answerFetch(url: string, init?: RequestInit): Promise<Response> {
  try {
    if (url === '/api/msfs/models') {
      return Response.json((await ask.list()).map(({ path: _hostPath, ...listed }) => listed))
    }
    const { model_name: title } = JSON.parse(String(init?.body)) as { model_name: string }
    await ask.convert(title)
    return Response.json({ success: true, output_path: fileOf(title).file_name })
  } catch {
    return new Response('', { status: 500 })
  }
}

/** Opens a page with fresh services, in the desktop window or in a browser */
async function openPage(page: 'window' | 'browser'): Promise<void> {
  vi.stubGlobal('window', {
    location: { origin: 'http://localhost:8765' },
    dispatchEvent: () => true,
    ...(page === 'window' ? { __TAURI__: {} } : {}),
  })
  vi.stubGlobal('fetch', answerFetch)
  vi.resetModules()
  ;({ aircraftModelService } = await import('@/services/AircraftModelService'))
  ;({ MSFSModelConversionService: msfs } = await import('@/services/MSFSModelConversionService'))
  ;({ userVMRService } = await import('@/services/UserVMRService'))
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

interface Loaders {
  loadCachedModels(): Promise<void>
  loadRemoteConvertedModels(): Promise<void>
}

const loaders = () => msfs as unknown as Loaders
const draw = () => aircraftModelService.getModelInfo('B738', 'UAL123')
const asked = (request: string) => log.filter((entry) => entry === request)
const pathOf = (title: string) => msfs.getCachedModel(title, 'fsltl')
const generationSuffix = (generation: number) => (generation > 0 ? `?g=${generation}` : '')
/** The address of a model in the page, which each drop makes another */
const windowAddress = (title: string, drops = 0) =>
  `http://localhost:8765/api/msfs/${title}.glb${generationSuffix(drops)}`
const browserAddress = (title: string, drops = 0) => `/api/msfs/${title}.glb${generationSuffix(drops)}`

/** Draws an aircraft from its converted livery */
async function drawConverted(): Promise<void> {
  seed(livery('OWN'))
  draw()
  await settle()
  expect(draw().matchType).toBe('exact')
  log.length = 0
}

/** Gives the host another cache folder, which holds these models */
function useOtherFolder(...titles: string[]): void {
  folder = 'D:/new'
  files = new Set(titles)
}

const STAND_IN = { matchedModel: 'OWN', matchType: 'pending', modelUrl: './b738.glb', isFsltl: false }

beforeEach(() => {
  folder = 'C:/old'
  files = new Set()
  log.length = 0
  broken.clear()
  gates.clear()
  for (const method of ['log', 'warn', 'error'] as const) vi.spyOn(console, method).mockImplementation(() => {})
  invoke.mockImplementation((command, args) => answerCommand(command, String(args?.liveryTitle ?? '')))
})

afterEach(async () => {
  for (const release of releases.splice(0)) release()
  await settle()
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('the desktop window', () => {
  beforeEach(() => openPage('window'))

  it.each(['before', 'after'])('drops its models once for its own clear when the event comes %s the answer', async (when) => {
    await drawConverted()
    const release = hold(CLEAR)
    const clearing = msfs.clearCache()
    await settle()
    if (when === 'before') msfs.hostGeneration(FIRST + 1)
    release()
    await clearing
    if (when === 'after') msfs.hostGeneration(FIRST + 1)
    await settle()

    expect(msfs.cacheGeneration).toBe(1)
    expect(draw()).toMatchObject(STAND_IN)
    await settle()
    expect(draw().modelUrl).toBe(windowAddress('OWN', 1))
    expect(log).toEqual([CLEAR, `${CONVERT} OWN`])
  })

  it('draws the built-in model at once after a clear in another window, and asks again once', async () => {
    await drawConverted()
    files.clear()
    const release = hold(LIST)

    msfs.hostGeneration(FIRST + 1)
    await settle()
    expect(draw()).toMatchObject(STAND_IN)
    release()
    await settle()

    expect(draw()).toMatchObject({ modelUrl: windowAddress('OWN', 1), matchType: 'exact' })
    expect(asked(LIST)).toHaveLength(1)
    expect(asked(`${CONVERT} OWN`)).toHaveLength(1)
  })

  /** Chooses another cache folder as the settings panel does, the host's event coming before or after the save ended */
  async function chooseFolder(event: string): Promise<void> {
    const { useGlobalSettingsStore } = await import('@/stores/globalSettingsStore')
    const { globalSettingsApi } = await import('@/utils/tauriApi')
    useGlobalSettingsStore.setState({ initialized: true })
    vi.spyOn(globalSettingsApi, 'write').mockImplementation(async () => {
      useOtherFolder()
      if (event !== 'before') return
      msfs.hostGeneration(FIRST + 1)
      await settle()
    })
    await useGlobalSettingsStore.getState().updateMsfsModels({ cacheDirectory: 'D:/new' })
    if (event === 'after') msfs.hostGeneration(FIRST + 1)
    await settle()
  }

  it.each(['before', 'after'])(
    'draws the built-in model, then the one of the new folder, when the event comes %s the match cache is emptied',
    async (event) => {
      await drawConverted()
      await chooseFolder(event)

      expect(draw()).toMatchObject(STAND_IN)
      await settle()
      expect(draw()).toMatchObject({ modelUrl: windowAddress('OWN', 1), matchType: 'exact' })
      expect(pathOf('OWN')).toBe('D:/new/OWN.glb')
      expect(msfs.cacheGeneration).toBe(1)
    },
  )

  it.each(['before', 'after'])(
    'discards what a conversion made in the old folder when the event comes %s the match cache is emptied',
    async (event) => {
      seed(livery('OWN'))
      const release = hold(CONVERT)
      draw()
      await settle()
      await chooseFolder(event)
      expect(draw()).toMatchObject(STAND_IN)

      release()
      await settle()

      expect(pathOf('OWN')).toBe('D:/new/OWN.glb')
      expect(draw().modelUrl).toBe(windowAddress('OWN', 1))
      expect(asked(`${CONVERT} OWN`)).toHaveLength(2)
      expect(msfs.conversionBlockedUntil('OWN', 'fsltl')).toBeNull()
    },
  )

  it('gives no stand-in to an aircraft that drew a built-in model since the match cache was emptied', async () => {
    await drawConverted()
    aircraftModelService.clearCache()
    seed()
    expect(draw()).toMatchObject({ matchType: 'exact', modelUrl: './b738.glb' })

    files.clear()
    msfs.hostGeneration(FIRST + 1)
    await settle()
    seed(livery('OWN'))
    aircraftModelService.clearCache()

    expect(draw()).toMatchObject({ matchedModel: 'OWN', matchType: 'pending', modelUrl: '' })
  })

  it.each([
    [1, 2],
    [2, 1],
  ])('keeps the newest list after two numbers in quick succession, %i then %i', async (first, second) => {
    useOtherFolder('OLD')
    const releaseFirst = hold(LIST)
    msfs.hostGeneration(FIRST + first)
    await settle()
    files = new Set(['NEW'])
    const releaseSecond = hold(LIST)
    msfs.hostGeneration(FIRST + second)
    await settle()
    releaseSecond()
    await settle()
    releaseFirst()
    await settle()

    expect(pathOf('OLD')).toBeNull()
    expect(pathOf('NEW')).toBe('D:/new/NEW.glb')
    expect(asked(LIST)).toHaveLength(2)
    expect(msfs.cacheGeneration).toBe(2)
  })

  it('lists its models once more when the folder changed during the list at its start', async () => {
    files.add('OLD')
    const release = hold(LIST)
    const starting = loaders().loadCachedModels()
    await settle()
    useOtherFolder('NEW')

    msfs.hostGeneration(FIRST + 1)
    await settle()
    release()
    await starting
    await settle()

    expect(pathOf('OLD')).toBeNull()
    expect(pathOf('NEW')).toBe('D:/new/NEW.glb')
    expect(asked(LIST)).toHaveLength(2)
  })

  it('counts a model once that it looked up before the list came', async () => {
    await drawConverted()
    useOtherFolder('OWN')
    const release = hold(LIST)
    msfs.hostGeneration(FIRST + 1)
    await settle()
    draw()
    await settle()
    expect(draw().modelUrl).toBe(windowAddress('OWN', 1))

    release()
    await settle()

    expect(msfs.getStats().cacheCount).toBe(1)
  })
})

describe('a browser', () => {
  beforeEach(() => openPage('browser'))

  it('drops nothing for its first greeting, the same number again or a host that sends none', async () => {
    await drawConverted()
    const drawn = draw()

    for (const number of [undefined, FIRST, FIRST, undefined]) msfs.hostGeneration(number)
    await settle()

    expect(draw()).toBe(drawn)
    expect(msfs.cacheGeneration).toBe(0)
    expect(log).toEqual([])
  })

  it.each([
    ['higher', FIRST + 1],
    ['lower', FIRST - 1],
  ])('drops its models and lists them once for a %s number, however often it hears it', async (_label, number) => {
    await drawConverted()
    msfs.hostGeneration(FIRST)
    files.clear()
    const release = hold(LIST)

    msfs.hostGeneration(number)
    await settle()
    expect(draw()).toMatchObject(STAND_IN)
    release()
    msfs.hostGeneration(number)
    await settle()

    expect(draw()).toMatchObject({ modelUrl: browserAddress('OWN', 1), matchType: 'exact' })
    expect(msfs.cacheGeneration).toBe(1)
    expect(asked(LIST)).toHaveLength(1)
    expect(asked(`${CONVERT} OWN`)).toHaveLength(1)
  })

  it('discards the answer of a conversion under way through a drop, asks again and blocks nothing', async () => {
    msfs.hostGeneration(FIRST)
    seed(livery('OWN'))
    const releaseFirst = hold(CONVERT)
    draw()
    await settle()
    msfs.hostGeneration(FIRST + 1)
    await settle()
    const releaseSecond = hold(CONVERT)
    releaseFirst()
    await settle()

    expect(pathOf('OWN')).toBeNull()
    expect(msfs.conversionBlockedUntil('OWN', 'fsltl')).toBeNull()
    releaseSecond()
    await settle()
    expect(draw().modelUrl).toBe(browserAddress('OWN', 1))
    expect(asked(`${CONVERT} OWN`)).toHaveLength(2)
  })

  it('discards a list asked for before a drop', async () => {
    msfs.hostGeneration(FIRST)
    files.add('OLD')
    const release = hold(LIST)
    const starting = loaders().loadRemoteConvertedModels()
    await settle()
    files = new Set(['NEW'])

    msfs.hostGeneration(FIRST + 1)
    await settle()
    release()
    await starting
    await settle()

    expect([pathOf('OLD'), pathOf('NEW')]).toEqual([null, '/api/msfs/NEW.glb'])
    expect(asked(LIST)).toHaveLength(2)
  })

  it('asks for its model again when the host does not send the list', async () => {
    await drawConverted()
    msfs.hostGeneration(FIRST)
    broken.add(LIST)

    msfs.hostGeneration(FIRST + 1)
    await settle()
    expect(draw()).toMatchObject(STAND_IN)
    await settle()

    expect(draw().modelUrl).toBe(browserAddress('OWN', 1))
  })
})

describe("a rule's model that no source lists", () => {
  it.each([
    ['window', windowAddress, () => loaders().loadCachedModels()],
    ['browser', browserAddress, () => loaders().loadRemoteConvertedModels()],
  ] as const)('has its address again in a %s once the list came', async (page, addressOf, load) => {
    await openPage(page)
    msfs.hostGeneration(FIRST)
    await settle()
    const drops = msfs.cacheGeneration
    seed(livery('OTHER', 'DAL'))
    vi.spyOn(userVMRService, 'getAlternatives').mockReturnValue(['KEPT'])
    files.add('KEPT')
    await load()
    aircraftModelService.clearCache()
    expect(draw().modelUrl).toBe(addressOf('KEPT', drops))
    useOtherFolder('KEPT')
    hold(CONVERT)
    const release = hold(LIST)

    msfs.hostGeneration(FIRST + 1)
    await settle()
    expect(draw().modelUrl).toBe('./b738.glb')
    release()
    await settle()

    expect(draw().modelUrl).toBe(addressOf('KEPT', drops + 1))
  })
})

describe('a model whose conversion failed', () => {
  it.each([
    ['another number in a browser', 'browser', async () => msfs.hostGeneration(FIRST + 1)],
    ['another number in the window', 'window', async () => msfs.hostGeneration(FIRST + 1)],
    ["the window's own clear", 'window', () => msfs.clearCache()],
  ] as const)('is asked for again at once after %s', async (_label, page, drop) => {
    await openPage(page)
    if (page === 'browser') msfs.hostGeneration(FIRST)
    seed(livery('OWN'))
    broken.add(CONVERT)
    draw()
    await settle()
    expect(draw().modelUrl).toBe('./b738.glb')
    expect(msfs.conversionBlockedUntil('OWN', 'fsltl')).not.toBeNull()
    broken.clear()

    await drop()
    await settle()
    expect(draw()).toMatchObject({ matchedModel: 'OWN', matchType: 'pending' })
    await settle()

    expect(draw()).toMatchObject({ matchedModel: 'OWN', matchType: 'exact' })
    expect(asked(`${CONVERT} OWN`)).toHaveLength(2)
  })
})

describe.each([
  ['window', windowAddress],
  ['browser', browserAddress],
] as const)('a list of models that fails after a drop in a %s', (page, addressOf) => {
  /** Waits that pass between the tries, in ms */
  const WAITS = [5_000, 30_000, 120_000]
  const passTime = async (ms: number) => {
    await vi.advanceTimersByTimeAsync(ms)
    await settle()
  }

  /** A page that has dropped its models and was refused the list, with a model only the list names */
  async function failFirstTry(): Promise<number> {
    await openPage(page)
    msfs.hostGeneration(FIRST)
    await settle()
    vi.spyOn(userVMRService, 'getAlternatives').mockReturnValue(['KEPT'])
    seed(livery('OTHER', 'DAL'))
    files.add('KEPT')
    vi.useFakeTimers()
    log.length = 0
    broken.add(LIST)
    msfs.hostGeneration(FIRST + 1)
    await settle()
    expect(draw().matchedModel).not.toBe('KEPT')
    return msfs.cacheGeneration
  }

  it("is asked for again after 5 s, and a rule's model has its address", async () => {
    const drops = await failFirstTry()
    broken.clear()

    await passTime(WAITS[0] - 1)
    expect(asked(LIST)).toHaveLength(1)
    await passTime(1)

    expect(asked(LIST)).toHaveLength(2)
    expect(draw().modelUrl).toBe(addressOf('KEPT', drops))
    await passTime(600_000)
    expect(asked(LIST)).toHaveLength(2)
  })

  it('is given up after the fourth try with one logged error', async () => {
    await failFirstTry()
    for (const [tries, wait] of WAITS.entries()) {
      await passTime(wait - 1)
      expect(asked(LIST)).toHaveLength(tries + 1)
      expect(console.error).not.toHaveBeenCalled()
      await passTime(1)
      expect(asked(LIST)).toHaveLength(tries + 2)
    }

    await passTime(600_000)
    expect(asked(LIST)).toHaveLength(4)
    expect(console.error).toHaveBeenCalledTimes(1)
  })

  it('is asked for no more once a newer number came, whose list is tried on its own', async () => {
    const drops = await failFirstTry()
    await passTime(1_000)
    msfs.hostGeneration(FIRST + 2)
    await settle()
    expect(asked(LIST)).toHaveLength(2)
    broken.clear()

    await passTime(WAITS[0] - 1)
    expect(asked(LIST)).toHaveLength(2)
    await passTime(600_000)

    expect(asked(LIST)).toHaveLength(3)
    expect(draw().modelUrl).toBe(addressOf('KEPT', drops + 1))
  })
})

describe('models queued before the list came', () => {
  it('are drawn from the list where it names them, and only the others are asked for', async () => {
    await openPage('browser')
    msfs.hostGeneration(FIRST)
    const models = Array.from({ length: 40 }, (_, at) => {
      const airline = `Q${String.fromCharCode(65 + Math.floor(at / 26), 65 + (at % 26))}`
      return livery(`M${at}`, airline)
    })
    const drawModel = ({ airlineCode }: SourceModelInfo) => aircraftModelService.getModelInfo('B738', `${airlineCode}1`)
    seed(...models)
    const listed = models.slice(10)
    files = new Set(listed.map(({ modelName }) => modelName))
    broken.add(CONVERT)
    const releaseList = hold(LIST)
    const releaseFirst = hold(CONVERT)
    msfs.hostGeneration(FIRST + 1)
    await settle()
    for (const model of models) drawModel(model)
    await settle()

    releaseList()
    await settle()
    releaseFirst()
    while (models.some(({ modelName }) => msfs.isConverting(modelName, 'fsltl'))) await settle()

    expect(log.filter((entry) => entry.startsWith(CONVERT))).toEqual(
      models.slice(0, 10).map(({ modelName }) => `${CONVERT} ${modelName}`),
    )
    for (const model of listed) {
      expect(msfs.conversionBlockedUntil(model.modelName, 'fsltl')).toBeNull()
      expect(drawModel(model).modelUrl).toBe(browserAddress(model.modelName, 1))
    }
  })
})

describe('an aircraft whose pending answer was dropped before the number came', () => {
  it('draws the built-in model at once in place of the converted one it drew', async () => {
    await openPage('window')
    await drawConverted()
    seed(livery('NEXT'), livery('OTHER', 'DAL'))
    aircraftModelService.clearCache()
    hold(CONVERT)
    expect(draw()).toMatchObject({ matchedModel: 'NEXT', matchType: 'pending', modelUrl: '' })
    await settle()
    const releaseOther = hold(CONVERT)
    aircraftModelService.getModelInfo('B738', 'DAL1')
    await settle()
    releaseOther()
    await settle()
    expect(pathOf('OTHER')).not.toBeNull()

    msfs.hostGeneration(FIRST + 1)
    await settle()

    expect(draw()).toMatchObject({ ...STAND_IN, matchedModel: 'NEXT' })
  })
})

describe('a model the list names after a drop', () => {
  /** A browser that drew its built-in model until the list names the livery, which is on file */
  beforeEach(async () => {
    await openPage('browser')
    msfs.hostGeneration(FIRST)
    seed(livery('OWN'))
    files.add('OWN')
  })

  const blockedUntil = () => msfs.conversionBlockedUntil('OWN', 'fsltl')

  it('is drawn at once though its conversion failed between two tries for the list', async () => {
    vi.useFakeTimers()
    for (const request of [LIST, CONVERT]) broken.add(request)
    msfs.hostGeneration(FIRST + 1)
    draw()
    await settle()
    expect(blockedUntil()).not.toBeNull()
    broken.clear()

    await vi.advanceTimersByTimeAsync(5_000)
    await settle()

    expect(blockedUntil()).toBeNull()
    expect(draw().modelUrl).toBe(browserAddress('OWN', 1))
    expect(asked(`${CONVERT} OWN`)).toHaveLength(1)
  })

  it('is not blocked by a conversion that was under way as the list came and then failed', async () => {
    const releaseList = hold(LIST)
    const releaseConversion = hold(CONVERT)
    broken.add(CONVERT)
    msfs.hostGeneration(FIRST + 1)
    await settle()
    draw()
    await settle()
    releaseList()
    await settle()

    releaseConversion()
    await settle()

    expect(blockedUntil()).toBeNull()
    expect(draw().modelUrl).toBe(browserAddress('OWN', 1))
    expect(asked(`${CONVERT} OWN`)).toHaveLength(1)
  })

  it('stays blocked when its file failed to load twice', async () => {
    vi.useFakeTimers()
    broken.add(LIST)
    msfs.hostGeneration(FIRST + 1)
    await settle()
    for (let load = 0; load < 2; load++) {
      draw()
      await settle()
      expect(draw().modelUrl).toBe(browserAddress('OWN', 1))
      aircraftModelService.modelLoadFailed(browserAddress('OWN', 1))
    }
    const until = blockedUntil()
    expect(until).not.toBeNull()
    broken.clear()

    await vi.advanceTimersByTimeAsync(5_000)
    await settle()

    expect(asked(LIST)).toHaveLength(2)
    expect(blockedUntil()).toBe(until)
    expect(draw().modelUrl).toBe('./b738.glb')
  })
})
