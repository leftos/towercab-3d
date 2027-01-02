import { vi } from 'vitest'
import type { SourceModelInfo } from '@/services/MSFSModelConversionService'

/**
 * The host whose converted files are a set of names and the model services, their index seeded in memory,
 * that the Clear Cache tests share. Each test file mocks Tauri itself and hands its `invoke` mock to the
 * set-up.
 */

type InvokeMock = ReturnType<typeof vi.fn<(command: string, args?: Record<string, unknown>) => Promise<unknown>>>

const CONVERTER_VERSION = 12
export const CLEAR = 'clear_converted_models'
export const CONVERT = 'convert_msfs_model'

/** The names of the events the services sent the window */
export const events: string[] = []
/** The titles the host has a converted file of */
export const files = new Set<string>()
/** The titles whose conversion fails */
export const broken = new Set<string>()
/** What the host was asked and when it was done, in order */
export const log: string[] = []
/** What a command waits for before the host carries it out */
const gates = new Map<string, Promise<void>>()
/** Lets go of every command a test has held */
const releases: (() => void)[] = []

/** What a test or the rig reassigns, read through this object */
export const rig = {} as {
  aircraftModelService: (typeof import('@/services/AircraftModelService'))['aircraftModelService']
  msfs: (typeof import('@/services/MSFSModelConversionService'))['MSFSModelConversionService']
  userVMRService: (typeof import('@/services/UserVMRService'))['userVMRService']
  customVMRService: (typeof import('@/services/CustomVMRService'))['customVMRService']
}

export const pathOf = (title: string) => `C:/cache/${title}.glb`
/** The address of a converted model, which the files having been cleared n times makes another */
export const addressOf = (title: string, generation = 0) =>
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
export function hold(command: string): () => void {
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
export async function settle(): Promise<void> {
  for (let round = 0; round < 10; round++) {
    await vi.dynamicImportSettled()
    await new Promise((resolve) => setTimeout(resolve, 0))
  }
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

export const draw = () => rig.aircraftModelService.getModelInfo('B738', 'UAL123')
export const drawUnknownType = () => rig.aircraftModelService.getModelInfo(null, 'UAL123')
export const asked = (title: string) => log.filter((entry) => entry === `${CONVERT} ${title}`)

/** Draws until the livery of its own has been converted */
export async function drawConverted(frame = draw) {
  frame()
  await settle()
  return frame()
}

/** Empties the host, stubs the window and loads the services anew, the host answering through the mock */
export async function setUpClearHost(invoke: InvokeMock): Promise<void> {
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
  ;({ aircraftModelService: rig.aircraftModelService } = await import('@/services/AircraftModelService'))
  ;({ MSFSModelConversionService: rig.msfs } = await import('@/services/MSFSModelConversionService'))
  ;({ customVMRService: rig.customVMRService } = await import('@/services/CustomVMRService'))
  ;({ userVMRService: rig.userVMRService } = await import('@/services/UserVMRService'))
  log.length = 0
}

/** Lets go of what a test held and undoes its fakes */
export async function tearDownClearHost(): Promise<void> {
  for (const release of releases.splice(0)) release()
  await settle()
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
}
