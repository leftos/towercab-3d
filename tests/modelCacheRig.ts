import { expect, vi } from 'vitest'
import type { SourceModelInfo } from '@/services/MSFSModelConversionService'

/**
 * The host with cache folders and the model services, their index seeded in memory, that the model cache
 * generation tests share. Each test file mocks Tauri itself and hands its `invoke` mock to the set-up.
 */

type InvokeMock = ReturnType<typeof vi.fn<(command: string, args?: Record<string, unknown>) => Promise<unknown>>>

/** What a test or the rig reassigns, read through this object */
export const rig = {} as {
  /** The host's cache folder in use */
  folder: string
  /** The titles the host has a converted file of in that folder */
  files: Set<string>
  aircraftModelService: (typeof import('@/services/AircraftModelService'))['aircraftModelService']
  msfs: (typeof import('@/services/MSFSModelConversionService'))['MSFSModelConversionService']
  userVMRService: (typeof import('@/services/UserVMRService'))['userVMRService']
}

export const CLEAR = 'clear'
export const LIST = 'list'
export const CONVERT = 'convert'
const MB = 1024 * 1024
/** The number of the host before anything was cleared */
export const FIRST = 1_767_225_600_000

/** The requests the host fails */
export const broken = new Set<string>()
/** What the host was asked, in order */
export const log: string[] = []
/** What a request waits for before the host answers it */
const gates = new Map<string, Promise<void>>()
/** Lets go of every request a test has held */
const releases: (() => void)[] = []

/** Has the host answer the requests of a kind made from now on only when the returned function is called */
export function hold(request: string): () => void {
  const { promise, resolve } = Promise.withResolvers<void>()
  gates.set(request, promise)
  const release = () => {
    if (gates.get(request) === promise) gates.delete(request)
    resolve()
  }
  releases.push(release)
  return release
}

/** Lets everything run that does not wait for a held request or for a timer */
export async function settle(): Promise<void> {
  for (let round = 0; round < 10; round++) {
    await vi.dynamicImportSettled()
    await vi.advanceTimersByTimeAsync(0)
  }
}

const fileOf = (title: string, at = rig.folder) => ({
  path: `${at}/${title}.glb`,
  model_key: `fsltl_${title}`,
  file_name: `${title}.glb`,
  file_size: MB,
  converter_version: 14,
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
    rig.files.clear()
    return { generation: FIRST + 1, notDeleted: 0 }
  },
  async list() {
    const listed = [...rig.files].map((title) => fileOf(title))
    await takeRequest(LIST)
    return listed
  },
  async convert(title: string) {
    const [into, at] = [rig.files, rig.folder]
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
      return rig.files.has(title) ? fileOf(title) : null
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
export async function openPage(page: 'window' | 'browser'): Promise<void> {
  vi.stubGlobal('window', {
    location: { origin: 'http://localhost:8765' },
    dispatchEvent: () => true,
    ...(page === 'window' ? { __TAURI__: {} } : {}),
  })
  vi.stubGlobal('fetch', answerFetch)
  vi.resetModules()
  ;({ aircraftModelService: rig.aircraftModelService } = await import('@/services/AircraftModelService'))
  ;({ MSFSModelConversionService: rig.msfs } = await import('@/services/MSFSModelConversionService'))
  ;({ userVMRService: rig.userVMRService } = await import('@/services/UserVMRService'))
}

/** An FSLTL livery of a B738, with no files behind it */
export function livery(modelName: string, airlineCode = 'UAL'): SourceModelInfo {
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

/** Puts these liveries in the index as the only FSLTL models */
export function seed(...models: SourceModelInfo[]): void {
  const index = rig.msfs as unknown as { setSourceModels(source: string, models: Map<string, SourceModelInfo>): void }
  index.setSourceModels('fsltl', new Map(models.map((model) => [model.modelName, model])))
}

interface Loaders {
  loadCachedModels(): Promise<void>
  loadRemoteConvertedModels(): Promise<void>
}

export const loaders = () => rig.msfs as unknown as Loaders
export const draw = () => rig.aircraftModelService.getModelInfo('B738', 'UAL123')
export const asked = (request: string) => log.filter((entry) => entry === request)
export const pathOf = (title: string) => rig.msfs.getCachedModel(title, 'fsltl')
const generationSuffix = (generation: number) => (generation > 0 ? `?g=${generation}` : '')
/** The address of a model in the page, which each drop makes another */
export const windowAddress = (title: string, drops = 0) =>
  `http://localhost:8765/api/msfs/${title}.glb${generationSuffix(drops)}`
export const browserAddress = (title: string, drops = 0) => `/api/msfs/${title}.glb${generationSuffix(drops)}`

/** Draws an aircraft from its converted livery */
export async function drawConverted(): Promise<void> {
  seed(livery('OWN'))
  draw()
  await settle()
  expect(draw().matchType).toBe('exact')
  log.length = 0
}

/** Gives the host another cache folder, which holds these models */
export function useOtherFolder(...titles: string[]): void {
  rig.folder = 'D:/new'
  rig.files = new Set(titles)
}

export const STAND_IN = { matchedModel: 'OWN', matchType: 'pending', modelUrl: './b738.glb', isFsltl: false }

/**
 * Puts the host and the console back to where every test starts, its commands answered through the mock.
 *
 * Timers are faked from here on, so that the teardown drops every wait a page starts: a real one, such as the
 * wait before the next try for a list, would run out during a later test and write to the log the tests share.
 */
export function setUpModelHost(invoke: InvokeMock): void {
  rig.folder = 'C:/old'
  rig.files = new Set()
  log.length = 0
  broken.clear()
  gates.clear()
  for (const method of ['log', 'warn', 'error'] as const) vi.spyOn(console, method).mockImplementation(() => {})
  invoke.mockImplementation((command, args) => answerCommand(command, String(args?.liveryTitle ?? '')))
  vi.useFakeTimers()
}

/** Lets go of what a test held and undoes its fakes */
export async function tearDownModelHost(): Promise<void> {
  for (const release of releases.splice(0)) release()
  try {
    await settle()
  } finally {
    vi.useRealTimers()
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  }
}
