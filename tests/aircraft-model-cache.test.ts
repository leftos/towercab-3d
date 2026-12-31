import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { SourceModelInfo } from '@/services/MSFSModelConversionService'

/**
 * Model cache behaviour of AircraftModelService, with the MSFS
 * services' index seeded in memory: no Community folder, no real conversion.
 */

const invoke = vi.hoisted(() => vi.fn<(command: string, args?: unknown) => Promise<SourceModelInfo[]>>())

vi.mock('@tauri-apps/api/core', () => ({ invoke }))
vi.mock('@tauri-apps/api/event', () => ({ listen: async () => () => {} }))

// The services read the page origin and dispatch window events; node has neither.
vi.stubGlobal('window', {
  location: { origin: 'http://localhost:8765' },
  dispatchEvent: () => true,
})

const realFetch = globalThis.fetch

type IndexInternals = {
  setSourceModels: (source: 'fsltl' | 'aig', models: Map<string, SourceModelInfo>) => void
  buildFsltlIndex: (path: string) => Promise<void>
  buildAigIndex: (path: string) => Promise<void>
}

type DimensionsInternals = { dimensions: Map<string, { wingspan: number; length: number }> }

let aircraftModelService: (typeof import('@/services/AircraftModelService'))['aircraftModelService']
let msfs: (typeof import('@/services/MSFSModelConversionService'))['MSFSModelConversionService']
let dimensions: (typeof import('@/services/AircraftDimensionsService'))['aircraftDimensionsService']
let userVMRService: (typeof import('@/services/UserVMRService'))['userVMRService']

/** Build an indexed source model; the conversion fields are irrelevant to matching. */
function sourceModel(overrides: Partial<SourceModelInfo> & { modelName: string }): SourceModelInfo {
  return {
    source: 'fsltl',
    modelName: overrides.modelName,
    folderName: '',
    aircraftFolderPath: '',
    gltfPath: '',
    textureDirs: [],
    aircraftType: 'C172',
    airlineCode: null,
    atcId: null,
    ...overrides,
  }
}

function indexInternals(): IndexInternals {
  return msfs as unknown as IndexInternals
}

function seedFsltlModels(...models: SourceModelInfo[]): void {
  indexInternals().setSourceModels('fsltl', new Map(models.map((model) => [model.modelName, model])))
}

function seedDimensions(aircraftType: string, wingspan: number, length: number): void {
  const internals = dimensions as unknown as DimensionsInternals
  internals.dimensions.set(aircraftType, { wingspan, length })
}

/** Stub the conversion side of the MSFS service: the named models are already cached as GLBs. */
function stubSourceLookup(cachedModelNames: string[] = []): void {
  vi.spyOn(msfs, 'getCachedModel').mockImplementation((modelName) =>
    cachedModelNames.includes(modelName) ? `C:/cache/${modelName}.glb` : null,
  )
  vi.spyOn(msfs, 'isConverting').mockReturnValue(false)
  vi.spyOn(msfs, 'hasConversionFailed').mockReturnValue(false)
  vi.spyOn(msfs, 'convertModel').mockResolvedValue({ success: true, glbPath: 'C:/cache/unused.glb' })
}

beforeAll(async () => {
  ;({ aircraftModelService } = await import('@/services/AircraftModelService'))
  ;({ MSFSModelConversionService: msfs } = await import('@/services/MSFSModelConversionService'))
  ;({ aircraftDimensionsService: dimensions } = await import('@/services/AircraftDimensionsService'))
  ;({ userVMRService } = await import('@/services/UserVMRService'))
})

beforeEach(() => {
  vi.restoreAllMocks()
  invoke.mockReset()
  indexInternals().setSourceModels('fsltl', new Map())
  indexInternals().setSourceModels('aig', new Map())
  ;(dimensions as unknown as DimensionsInternals).dimensions.clear()
  seedDimensions('C172', 11, 8.28)
  seedDimensions('B738', 35.78, 39.47)
  aircraftModelService.clearCache()
})

afterEach(() => {
  vi.stubGlobal('fetch', realFetch)
  delete (globalThis.window as unknown as { __TAURI__?: unknown }).__TAURI__
})

describe('AircraftModelService model cache', () => {
  it('registration match is cached per callsign, not per type', () => {
    seedFsltlModels(
      sourceModel({ modelName: 'FSLTL_C172_N100VE', aircraftType: 'C172', airlineCode: null, atcId: 'N100VE' }),
    )
    stubSourceLookup(['FSLTL_C172_N100VE'])

    const registered = aircraftModelService.getModelInfo('C172', 'N100VE')
    expect(registered.matchedModel).toBe('FSLTL_C172_N100VE')

    const other = aircraftModelService.getModelInfo('C172', 'N200XY')
    expect(other.matchedModel).not.toBe('FSLTL_C172_N100VE')
    expect(other.modelUrl).not.toContain('FSLTL_C172_N100VE')
  })

  it('the same registered callsign hits the cache', () => {
    seedFsltlModels(
      sourceModel({ modelName: 'FSLTL_C172_N100VE', aircraftType: 'C172', airlineCode: null, atcId: 'N100VE' }),
    )
    stubSourceLookup(['FSLTL_C172_N100VE'])
    const matchCandidates = vi.spyOn(msfs, 'matchCandidates')

    const first = aircraftModelService.getModelInfo('C172', 'N100VE')
    const second = aircraftModelService.getModelInfo('C172', 'N100VE')

    expect(matchCandidates).toHaveBeenCalledTimes(1)
    expect(second.matchedModel).toBe(first.matchedModel)
  })

  it.each([
    ['the registered one first', ['CUT1234', 'CUT5678']],
    ['the registered one second', ['CUT5678', 'CUT1234']],
  ])('two callsigns of one prefix, one registered, each get their own answer: %s', (_order, callsigns) => {
    seedFsltlModels(sourceModel({ modelName: 'FSLTL_C172_CUT1234', atcId: 'CUT1234' }))
    stubSourceLookup(['FSLTL_C172_CUT1234'])

    const drawn = new Map(
      callsigns.map((callsign) => [callsign, aircraftModelService.getModelInfo('C172', callsign).matchedModel]),
    )

    expect(drawn.get('CUT1234')).toBe('FSLTL_C172_CUT1234')
    expect(drawn.get('CUT5678')).not.toBe('FSLTL_C172_CUT1234')
  })

  it('unregistered callsigns of an airline share one lookup', () => {
    seedFsltlModels(sourceModel({ modelName: 'FSLTL_C172_CUT1234', atcId: 'CUT1234' }))
    stubSourceLookup(['FSLTL_C172_CUT1234'])
    const matchCandidates = vi.spyOn(msfs, 'matchCandidates')

    aircraftModelService.getModelInfo('C172', 'CUT5678')
    aircraftModelService.getModelInfo('C172', 'CUT9999')

    expect(matchCandidates).toHaveBeenCalledTimes(1)
  })

  it('a rule draws the converted file of a name whose first source failed to convert', () => {
    const shared = { modelName: 'SHARED_B738_UAL', aircraftType: 'B738', airlineCode: 'UAL' }
    seedFsltlModels(sourceModel(shared))
    indexInternals().setSourceModels('aig', new Map([[shared.modelName, sourceModel({ ...shared, source: 'aig' })]]))
    stubSourceLookup()
    vi.spyOn(msfs, 'hasConversionFailed').mockImplementation((_name, source) => source === 'fsltl')
    vi.spyOn(msfs, 'getCachedModel').mockImplementation((name, source) =>
      source === 'aig' ? `C:/cache/aig/${name}.glb` : null,
    )
    vi.spyOn(userVMRService, 'getAlternatives').mockReturnValue([shared.modelName])

    const drawn = aircraftModelService.getModelInfo('B738', 'UAL123')

    expect(drawn.matchedModel).toBe(shared.modelName)
    expect(drawn.matchType).toBe('exact')
  })

  it('unknown-type airline aircraft checks the cache before scanning', () => {
    seedFsltlModels(
      sourceModel({ modelName: 'FSLTL_B738_UAL', aircraftType: 'B738', airlineCode: 'UAL', atcId: null }),
    )
    stubSourceLookup(['FSLTL_B738_UAL'])
    const findAirlineFallbackModel = vi.spyOn(msfs, 'findAirlineFallbackModel')

    const first = aircraftModelService.getModelInfo(null, 'UAL123')
    const second = aircraftModelService.getModelInfo(null, 'UAL123')

    expect(findAirlineFallbackModel).toHaveBeenCalledTimes(1)
    expect(first.matchedModel).toBe('FSLTL_B738_UAL')
    expect(second.matchedModel).toBe('FSLTL_B738_UAL')
  })

  it('unknown-type airline with no fallback model does not rescan', () => {
    stubSourceLookup()
    const findAirlineFallbackModel = vi.spyOn(msfs, 'findAirlineFallbackModel').mockReturnValue(null)

    const first = aircraftModelService.getModelInfo(null, 'UAL123')
    const second = aircraftModelService.getModelInfo(null, 'UAL123')

    expect(findAirlineFallbackModel).toHaveBeenCalledTimes(1)
    expect(first.matchType).toBe('fallback')
    expect(first.modelUrl).toBe('./b738.glb')
    expect(second.modelUrl).toBe(first.modelUrl)
  })

  it('remote index reload clears the model cache', async () => {
    const matchCandidates = vi.spyOn(msfs, 'matchCandidates')

    aircraftModelService.getModelInfo('A320', 'UAL123')
    expect(matchCandidates).toHaveBeenCalledTimes(1)

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: unknown) => {
        const url = String(input)
        if (url.endsWith('/api/msfs/index')) {
          return { ok: true, json: async () => ({ fsltl: [], aig: [], totalCount: 0, complete: true }) }
        }
        if (url.endsWith('/api/msfs/models')) {
          return { ok: true, json: async () => [] }
        }
        throw new Error(`unexpected fetch: ${url}`)
      }),
    )
    await msfs.initialize()

    aircraftModelService.getModelInfo('A320', 'UAL123')
    expect(matchCandidates).toHaveBeenCalledTimes(2)
  })

  it('desktop index load clears the model cache', async () => {
    invoke.mockImplementation(async (command) =>
      command === 'list_aig_models'
        ? [sourceModel({ modelName: 'AIG_C172_INDEXED', aircraftType: 'C172', source: 'aig' })]
        : [sourceModel({ modelName: 'FSLTL_C172_INDEXED', aircraftType: 'C172' })],
    )
    ;(globalThis.window as unknown as { __TAURI__?: unknown }).__TAURI__ = {}
    const matchCandidates = vi.spyOn(msfs, 'matchCandidates')

    aircraftModelService.getModelInfo('A320', 'UAL123')
    expect(matchCandidates).toHaveBeenCalledTimes(1)

    await indexInternals().buildFsltlIndex('C:/Community/fsltl-traffic-base')
    aircraftModelService.getModelInfo('A320', 'UAL123')
    expect(matchCandidates).toHaveBeenCalledTimes(2)

    await indexInternals().buildAigIndex('C:/Community/aig-aitraffic-oci')
    aircraftModelService.getModelInfo('A320', 'UAL123')
    expect(matchCandidates).toHaveBeenCalledTimes(3)
  })
})
