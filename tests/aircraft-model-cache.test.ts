import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { HostPause } from '@/services/conversionFailures'
import type { SourceModelInfo } from '@/services/MSFSModelConversionService'

/**
 * Model cache behaviour of AircraftModelService, with the MSFS
 * services' index seeded in memory: no Community folder, no real conversion.
 */

const invoke = vi.hoisted(() => vi.fn<(command: string, args?: unknown) => Promise<SourceModelInfo[] | null>>())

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
  vi.spyOn(msfs, 'conversionBlockedUntil').mockReturnValue(null)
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
  // Clearing the files marks what was drawn, and the service outlives a test
  ;(aircraftModelService as unknown as { clearedKeys: Set<string> }).clearedKeys.clear()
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
    expect(registered.matchType).toBe('exact')

    const other = aircraftModelService.getModelInfo('C172', 'N200XY')
    expect(other.matchedModel).toBe('FSLTL_C172_N100VE')
    expect(other.matchType).toBe('fallback')
  })

  it.each([
    ['a plain livery', null],
    ["another aircraft's private livery", 'N999ZZ'],
  ])('draws %s of the type at its own size, reported as a fallback', (_case, atcId) => {
    seedFsltlModels(sourceModel({ modelName: 'FSLTL_C172_STAND_IN', atcId }))
    stubSourceLookup(['FSLTL_C172_STAND_IN'])

    const info = aircraftModelService.getModelInfo('C172', 'N100VE')

    expect(info).toMatchObject({ matchedModel: 'FSLTL_C172_STAND_IN', matchType: 'fallback', scale: { x: 1, y: 1, z: 1 } })
  })

  it.each([
    ['a plain livery', null],
    ['a generic livery', 'ZZZZ'],
  ])('reports %s not yet converted as pending, and as a fallback once converted', async (_case, airlineCode) => {
    const cached: string[] = []
    seedFsltlModels(sourceModel({ modelName: 'FSLTL_C172_LATER', airlineCode }))
    stubSourceLookup(cached)
    const conversion = Promise.resolve({ success: true, glbPath: 'C:/cache/FSLTL_C172_LATER.glb' })
    vi.spyOn(msfs, 'convertModel').mockReturnValue(conversion)

    const converting = aircraftModelService.getModelInfo('C172', 'N100VE')
    expect(converting).toMatchObject({ matchedModel: 'FSLTL_C172_LATER', matchType: 'pending', modelUrl: '' })

    cached.push('FSLTL_C172_LATER')
    await conversion

    const converted = aircraftModelService.getModelInfo('C172', 'N100VE')
    expect(converted).toMatchObject({ matchedModel: 'FSLTL_C172_LATER', matchType: 'fallback' })
    expect(converted.modelUrl).toContain('FSLTL_C172_LATER')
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
    vi.spyOn(msfs, 'conversionBlockedUntil').mockImplementation((_name, source) =>
      source === 'fsltl' ? Number.MAX_SAFE_INTEGER : null,
    )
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

describe('AircraftModelService and liveries that do not convert', () => {
  const MINUTE = 60_000

  /** The titles the browser asked the host to convert, in order */
  let asked: string[]

  /** A host that answers each conversion request by its title */
  function stubHost(answer: (title: string) => Promise<Response>): void {
    asked = []
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_input: unknown, init?: RequestInit) => {
        const { model_name: title } = JSON.parse(String(init?.body)) as { model_name: string }
        asked.push(title)
        return answer(title)
      }),
    )
  }

  /** A host that converts every title but those named */
  function stubHostFailing(...broken: string[]): void {
    stubHost(async (title) => {
      const success = !broken.includes(title)
      return new Response(JSON.stringify({ success, output_path: `${title}.glb` }), { status: 200 })
    })
  }

  const livery = (modelName: string, airlineCode = 'UAL') =>
    sourceModel({ modelName, aircraftType: 'B738', airlineCode })

  const draw = () => aircraftModelService.getModelInfo('B738', 'UAL123')

  /** Draw, then let the conversion that draw started come to its end */
  async function drawAndSettle() {
    const drawn = draw()
    await vi.advanceTimersByTimeAsync(10)
    return drawn
  }

  beforeEach(() => {
    // The service outlives a test, and a host pause of one must not reach the next
    ;(msfs as unknown as { hostPause: HostPause }).hostPause = new HostPause(() => Date.now())
    vi.useFakeTimers()
    vi.spyOn(console, 'warn').mockImplementation(() => {})
  })

  afterEach(async () => {
    // A conversion left unanswered would hold its place in the queue into the next test, and so would one that
    // is asked for again because the cache was cleared during it
    while (held.length > 0) await finishHeld(false)
    vi.useRealTimers()
  })

  it('draws the next livery when the first fails, and the first again once its block has ended', async () => {
    seedFsltlModels(livery('NEXT_A'), livery('NEXT_B'))
    stubHostFailing('NEXT_A')

    expect((await drawAndSettle()).matchedModel).toBe('NEXT_A')
    expect((await drawAndSettle()).matchedModel).toBe('NEXT_B')
    await vi.advanceTimersByTimeAsync(9 * MINUTE)
    expect(draw()).toMatchObject({ matchedModel: 'NEXT_B', matchType: 'exact' })

    await vi.advanceTimersByTimeAsync(MINUTE)

    expect(draw()).toMatchObject({ matchedModel: 'NEXT_B', matchType: 'exact' })
    expect(asked).toEqual(['NEXT_A', 'NEXT_B', 'NEXT_A'])
  })

  it('draws the rule when both liveries fail, and the exact one again when the first block ends', async () => {
    seedFsltlModels(livery('BOTH_A'), livery('BOTH_B'), livery('BOTH_RULE', 'DAL'))
    stubHostFailing('BOTH_A', 'BOTH_B')
    vi.spyOn(userVMRService, 'getAlternatives').mockReturnValue(['BOTH_RULE'])

    await drawAndSettle()
    await vi.advanceTimersByTimeAsync(MINUTE)
    await drawAndSettle()
    await drawAndSettle()
    expect(draw()).toMatchObject({ matchedModel: 'BOTH_RULE', matchType: 'exact' })

    await vi.advanceTimersByTimeAsync(9 * MINUTE)

    expect(draw()).toMatchObject({ matchedModel: 'BOTH_RULE', modelUrl: expect.stringContaining('BOTH_RULE') })
    expect(asked).toEqual(['BOTH_A', 'BOTH_B', 'BOTH_RULE', 'BOTH_A'])
  })

  it('works out an answer with no block on its way once', async () => {
    seedFsltlModels(livery('ONCE_A'))
    stubHostFailing()
    await drawAndSettle()
    const matchCandidates = vi.spyOn(msfs, 'matchCandidates')

    draw()
    await vi.advanceTimersByTimeAsync(24 * 60 * MINUTE)
    for (let frame = 0; frame < 1000; frame++) draw()

    expect(matchCandidates).toHaveBeenCalledTimes(1)
  })

  it('sends one request for an aircraft drawn every frame with the connection down', async () => {
    seedFsltlModels(livery('DOWN_A'), livery('DOWN_B'))
    stubHost(() => Promise.reject(new TypeError('Failed to fetch')))

    for (let frame = 0; frame < 1000; frame++) draw()
    await vi.advanceTimersByTimeAsync(10)
    for (let frame = 0; frame < 1000; frame++) draw()

    expect(asked).toEqual(['DOWN_A'])
    expect(draw()).toMatchObject({ modelUrl: './b738.glb' })
  })

  it('skips and judges again by one reading of the clock when a block ends during a lookup', async () => {
    seedFsltlModels(livery('EDGE_A'), livery('EDGE_B'))
    stubHostFailing('EDGE_A')
    await drawAndSettle()
    await drawAndSettle()
    const until = msfs.conversionBlockedUntil('EDGE_A', 'fsltl') ?? 0
    aircraftModelService.clearCache()

    let time = until - 1
    const clock = vi.spyOn(Date, 'now').mockImplementation(() => time++)
    expect(draw().matchedModel).toBe('EDGE_B')
    clock.mockRestore()
    await vi.advanceTimersByTimeAsync(11 * MINUTE)
    draw()
    await vi.advanceTimersByTimeAsync(0)

    expect(asked).toEqual(['EDGE_A', 'EDGE_B', 'EDGE_A'])
  })

  it('leaves no unknown-type answer without an end when a block ends during the lookup', async () => {
    seedFsltlModels(livery('EDGE_U'))
    stubHostFailing('EDGE_U')
    const drawUnknown = () => aircraftModelService.getModelInfo(null, 'UAL123')
    drawUnknown()
    await vi.advanceTimersByTimeAsync(10)
    const until = msfs.conversionBlockedUntil('EDGE_U', 'fsltl') ?? 0
    aircraftModelService.clearCache()

    let time = until - 1
    const clock = vi.spyOn(Date, 'now').mockImplementation(() => time++)
    expect(drawUnknown().modelUrl).toBe('./b738.glb')
    clock.mockRestore()
    await vi.advanceTimersByTimeAsync(11 * MINUTE)
    drawUnknown()
    await vi.advanceTimersByTimeAsync(0)

    expect(asked).toEqual(['EDGE_U', 'EDGE_U'])
  })

  it.each([
    ['converts', true, 'SIB_A'],
    ['fails again', false, 'SIB_B'],
  ])('keeps a converted sibling drawn while the better livery converts and then %s', async (_label, success, after) => {
    const [first, second] = [`SIB_A_${success}`, `SIB_B_${success}`]
    seedFsltlModels(livery(first), livery(second))
    stubHostFailing(first)
    await drawAndSettle()
    await drawAndSettle()
    let finish = () => {}
    stubHost(
      () =>
        new Promise((resolve) => {
          finish = () => resolve(new Response(JSON.stringify({ success, output_path: 'a.glb' }), { status: 200 }))
        }),
    )
    await vi.advanceTimersByTimeAsync(10 * MINUTE)

    for (let frame = 0; frame < 3; frame++) {
      expect(await drawAndSettle()).toMatchObject({ matchedModel: second, matchType: 'exact' })
    }
    expect(draw().modelUrl).not.toBe('')
    expect(asked).toEqual([first])

    finish()
    await vi.advanceTimersByTimeAsync(10)

    expect(draw().matchedModel).toBe(`${after}_${success}`)
  })

  /** Forty liveries of one type and airline, under a title prefix */
  const many = (prefix: string, count: number) =>
    Array.from({ length: count }, (_unused, index) => livery(`${prefix}_${index}`))

  it('gives up after three liveries when every conversion fails', async () => {
    seedFsltlModels(...many('FORTY', 40))
    stubHost(async () => new Response('{"success":false}', { status: 200 }))

    for (let frame = 0; frame < 20; frame++) await drawAndSettle()

    expect(asked).toEqual(['FORTY_0', 'FORTY_1', 'FORTY_2'])
    expect(draw().modelUrl).toBe('./b738.glb')
  })

  it('asks for three of the five liveries a rule names, and still for its name of another airline', async () => {
    const names = [0, 1, 2, 3, 4].map((index) => `NAMED_${index}`)
    seedFsltlModels(...names.map((name) => livery(name)), livery('NAMED_D', 'DAL'))
    stubHost(async () => new Response('{"success":false}', { status: 200 }))
    vi.spyOn(userVMRService, 'getAlternatives').mockReturnValue([...names, 'NAMED_D'])

    for (let frame = 0; frame < 20; frame++) await drawAndSettle()

    expect(asked).toEqual(['NAMED_0', 'NAMED_1', 'NAMED_2', 'NAMED_D'])
  })

  /** Convert a model ahead of the lookups that may draw it */
  async function convertAhead(model: SourceModelInfo): Promise<void> {
    const done = msfs.convertModel(model)
    await vi.advanceTimersByTimeAsync(10)
    await done
  }

  it('draws a converted fourth livery when the three that may be converted fail', async () => {
    const liveries = [0, 1, 2, 3, 4].map((index) => livery(`AHEAD_${index}`))
    seedFsltlModels(...liveries)
    stubHostFailing('AHEAD_0', 'AHEAD_1', 'AHEAD_2')
    await convertAhead(liveries[3] as SourceModelInfo)
    vi.spyOn(userVMRService, 'getAlternatives').mockReturnValue(liveries.map((each) => each.modelName))

    for (let frame = 0; frame < 20; frame++) await drawAndSettle()

    expect(draw()).toMatchObject({ matchedModel: 'AHEAD_3', matchType: 'exact' })
    expect(asked).toEqual(['AHEAD_3', 'AHEAD_0', 'AHEAD_1', 'AHEAD_2'])
  })

  it('never converts a livery over the limit through the nearest-size step', async () => {
    const names = [0, 1, 2, 3, 4].map((index) => `LIMIT_${index}`)
    seedFsltlModels(...names.map((name) => livery(name)))
    stubHost(async () => new Response('{"success":false}', { status: 200 }))
    vi.spyOn(userVMRService, 'getAlternatives').mockReturnValue(names.slice(1))

    for (let frame = 0; frame < 20; frame++) await drawAndSettle()

    expect(asked).toEqual(['LIMIT_1', 'LIMIT_2', 'LIMIT_3'])
    expect(draw().modelUrl).toBe('./b738.glb')
  })

  it('leaves a busy host alone after one livery, drawing the built-in model', async () => {
    seedFsltlModels(...many('FIVE', 5))
    stubHost(async () => new Response('', { status: 503, headers: { 'Retry-After': '1' } }))

    draw()
    await vi.advanceTimersByTimeAsync(3000)
    for (let second = 0; second < 290; second++) {
      draw()
      await vi.advanceTimersByTimeAsync(1000)
    }

    expect(asked).toEqual(['FIVE_0', 'FIVE_0', 'FIVE_0', 'FIVE_0'])
    expect(draw().modelUrl).toBe('./b738.glb')
  })

  it('asks a lost host once a pause, less often, and starts over after an answer', async () => {
    seedFsltlModels(livery('LOST_A'), sourceModel({ modelName: 'LOST_D', aircraftType: 'B738', airlineCode: 'DAL' }))
    const lost = () => Promise.reject(new TypeError('Failed to fetch'))
    stubHost(lost)
    const drawFrames = () => {
      for (let frame = 0; frame < 1000; frame++) draw()
    }

    draw()
    await vi.advanceTimersByTimeAsync(10)
    expect(draw().modelUrl).toBe('./b738.glb')
    let requests = 1
    let elapsed = 10
    for (const seconds of [30, 60, 120, 240, 300, 300]) {
      await vi.advanceTimersByTimeAsync(seconds * 1000 - elapsed - 1)
      drawFrames()
      expect(asked).toHaveLength(requests)
      await vi.advanceTimersByTimeAsync(1)
      drawFrames()
      await vi.advanceTimersByTimeAsync(0)
      expect(asked).toHaveLength(++requests)
      elapsed = 0
    }

    const answered = stubHostFailing
    await vi.advanceTimersByTimeAsync(300_000)
    answered()
    await drawAndSettle()
    expect(draw()).toMatchObject({ matchedModel: 'LOST_A', matchType: 'exact' })

    stubHost(lost)
    const drawDal = () => aircraftModelService.getModelInfo('B738', 'DAL1')
    drawDal()
    await vi.advanceTimersByTimeAsync(0)
    expect(msfs.conversionBlockedUntil('LOST_D', 'fsltl')).toBe(Date.now() + 30_000)
    expect(draw().matchedModel).toBe('LOST_A')
  })

  it('asks a host that stayed busy again after 5 minutes', async () => {
    seedFsltlModels(livery('BUSY_A'))
    stubHost(async () => new Response('', { status: 503, headers: { 'Retry-After': '1' } }))

    draw()
    await vi.advanceTimersByTimeAsync(3000)
    expect(asked).toHaveLength(4)
    await vi.advanceTimersByTimeAsync(5 * MINUTE - 1000)
    for (let frame = 0; frame < 1000; frame++) draw()
    expect(draw().matchedModel).not.toBe('BUSY_A')
    expect(asked).toHaveLength(4)

    await vi.advanceTimersByTimeAsync(1000)

    expect(draw()).toMatchObject({ modelUrl: './b738.glb' })
    await vi.advanceTimersByTimeAsync(0)
    expect(asked).toHaveLength(5)
  })

  /** The conversion requests a held host has not answered */
  const held: ((success: boolean) => void)[] = []

  async function finishHeld(success: boolean): Promise<void> {
    for (const finish of held.splice(0)) finish(success)
    await vi.advanceTimersByTimeAsync(10)
  }

  /** A host whose conversions end only when the test says how */
  function holdHost(): (success: boolean) => Promise<void> {
    stubHost(
      (title) =>
        new Promise((resolve) => {
          held.push((success) => resolve(new Response(JSON.stringify({ success, output_path: `${title}.glb` }), { status: 200 })))
        }),
    )
    return finishHeld
  }

  const drawUnknownType = () => aircraftModelService.getModelInfo(null, 'UAL123')

  it.each([
    ['converts', true, { matchType: 'fallback', matchedModel: 'HELD_U_true', modelUrl: expect.stringContaining('HELD_U_true') }],
    ['fails', false, { matchType: 'fallback', modelUrl: './b738.glb' }],
  ])('draws an unknown type whose livery another aircraft is converting once it %s', async (_label, success, after) => {
    seedFsltlModels(livery(`HELD_U_${success}`))
    const finish = holdHost()
    draw()
    await vi.advanceTimersByTimeAsync(0)

    expect(drawUnknownType()).toMatchObject({ matchType: 'pending', modelUrl: '' })
    await finish(success)

    expect(drawUnknownType()).toMatchObject(after)
    expect(asked).toEqual([`HELD_U_${success}`])
  })

  const drawnModel = (modelName: string) => ({ matchedModel: modelName, modelUrl: expect.stringContaining(modelName) })

  /**
   * Both liveries of the type have failed and the rule's model is drawn; the first block then ends,
   * with the host holding the conversion of the first livery
   */
  async function drawRuleUntilBlockEnds(prefix: string) {
    const [first, second, rule] = [`${prefix}_A`, `${prefix}_B`, `${prefix}_RULE`]
    seedFsltlModels(livery(first), livery(second), livery(rule, 'DAL'))
    stubHostFailing(first, second)
    vi.spyOn(userVMRService, 'getAlternatives').mockReturnValue([rule])
    await drawAndSettle()
    await vi.advanceTimersByTimeAsync(MINUTE)
    await drawAndSettle()
    await drawAndSettle()
    expect(draw()).toMatchObject(drawnModel(rule))
    const finish = holdHost()
    await vi.advanceTimersByTimeAsync(9 * MINUTE)
    return { finish, first, rule }
  }

  it('keeps the rule model drawn while the exact livery converts again, then draws the exact one', async () => {
    const { finish, first, rule } = await drawRuleUntilBlockEnds('KEEP_RULE')

    expect(draw()).toMatchObject(drawnModel(rule))
    expect(asked).toEqual([first])
    await finish(true)

    expect(draw()).toMatchObject(drawnModel(first))
  })

  it.each([
    ['nearest', [sourceModel({ modelName: 'KEEP_NEAR', aircraftType: 'B739', airlineCode: 'UAL' })], 'KEEP_NEAR'],
    ['generic', [livery('KEEP_PLAIN', 'ZZZZ')], 'KEEP_PLAIN'],
    ['built-in', [], 'b738'],
  ])('keeps the %s model drawn while the better livery converts again', async (label, standIns, drawn) => {
    seedDimensions('B739', 35.8, 42.1)
    const own = `KEEP_OWN_${label}`
    seedFsltlModels(sourceModel({ modelName: own, aircraftType: 'B738', atcId: 'UAL123' }), ...standIns)
    stubHostFailing(own)
    await drawAndSettle()
    await drawAndSettle()
    expect(draw()).toMatchObject(drawnModel(drawn))
    const finish = holdHost()
    await vi.advanceTimersByTimeAsync(10 * MINUTE)

    expect(draw()).toMatchObject(drawnModel(drawn))
    expect(asked).toEqual([own])
    await finish(true)

    expect(draw()).toMatchObject(drawnModel(own))
  })

  it('keeps the rule model drawn when another conversion ends meanwhile', async () => {
    const { rule } = await drawRuleUntilBlockEnds('KEEP_OTHER')
    draw()

    aircraftModelService.invalidateCacheForModel('SOME_OTHER_MODEL')

    expect(draw()).toMatchObject(drawnModel(rule))
  })

  it('keeps the rule model drawn, never a pending one, when the exact livery fails again', async () => {
    const { finish, rule } = await drawRuleUntilBlockEnds('KEEP_FAIL')
    const frames = [draw()]

    await finish(false)
    frames.push(draw())

    for (const frame of frames) expect(frame).toMatchObject(drawnModel(rule))
  })

  it('forgets the drawn model when the cache is cleared', async () => {
    const { first } = await drawRuleUntilBlockEnds('KEEP_CLEAR')
    draw()

    aircraftModelService.clearCache()

    expect(draw()).toMatchObject({ matchedModel: first, matchType: 'pending', modelUrl: '' })
  })

  it('gives a second aircraft of the same key the drawn model while the better one converts', async () => {
    const { rule } = await drawRuleUntilBlockEnds('KEEP_SECOND')
    draw()

    expect(aircraftModelService.getModelInfo('B738', 'UAL456')).toMatchObject(drawnModel(rule))
  })

  it('works out a kept answer once however often it is drawn', async () => {
    const { rule } = await drawRuleUntilBlockEnds('KEEP_ONCE')
    const matchCandidates = vi.spyOn(msfs, 'matchCandidates')

    for (let frame = 0; frame < 1000; frame++) draw()

    expect(draw()).toMatchObject(drawnModel(rule))
    expect(matchCandidates).toHaveBeenCalledTimes(1)
  })

  /** Have a converted model fail to load, with a host that no longer has its file */
  async function failToLoad(modelName: string): Promise<void> {
    invoke.mockImplementation(async () => null)
    ;(globalThis.window as unknown as { __TAURI__?: unknown }).__TAURI__ = {}
    await msfs.modelLoadFailed({ source: 'fsltl', modelName }, `/api/msfs/${modelName}.glb`)
    delete (globalThis.window as unknown as { __TAURI__?: unknown }).__TAURI__

    expect(invoke).toHaveBeenCalledWith('find_converted_model', { source: 'fsltl', liveryTitle: modelName })
  }

  it.each([
    ['the cache is cleared', 'GONE_CLEAR', () => msfs.clearCache(), './b738.glb'],
    ['its file is gone', 'GONE_FILE', failToLoad, ''],
  ])('draws no kept rule model once %s', async (_label, prefix, remove, modelUrl) => {
    const { first, rule } = await drawRuleUntilBlockEnds(prefix)

    await remove(rule)

    expect(draw()).toMatchObject({ matchedModel: first, matchType: 'pending', modelUrl })
  })

  it.each([
    ['worked', async () => ({ notDeleted: 0 })],
    ['failed part way', async () => Promise.reject('one file is locked')],
  ])('converts a drawn model again after a cache clear that %s', async (label, clear) => {
    const name = `CLEARED_${label.slice(0, 6)}`
    vi.spyOn(console, 'error').mockImplementation(() => {})
    seedFsltlModels(livery(name))
    stubHostFailing()
    await drawAndSettle()
    expect(draw()).toMatchObject(drawnModel(name))
    const finish = holdHost()

    invoke.mockImplementation(clear)
    ;(globalThis.window as unknown as { __TAURI__?: unknown }).__TAURI__ = {}
    const refusal = await msfs.clearCache().then(
      () => null,
      (reason: unknown) => reason,
    )
    delete (globalThis.window as unknown as { __TAURI__?: unknown }).__TAURI__

    expect(refusal).toBe(label === 'worked' ? null : 'one file is locked')
    expect(invoke).toHaveBeenCalledWith('clear_converted_models')
    expect(draw()).toMatchObject({ matchedModel: name, matchType: 'pending', modelUrl: './b738.glb' })
    await vi.advanceTimersByTimeAsync(0)
    expect(asked).toEqual([name])
    await finish(true)
    expect(draw()).toMatchObject(drawnModel(name))
  })

  it('keeps a built-in model drawn when the file of the livery is gone, and forgets it when the cache is cleared', async () => {
    seedFsltlModels(sourceModel({ modelName: 'GONE_OWN', aircraftType: 'B738', atcId: 'UAL123' }))
    stubHostFailing('GONE_OWN')
    await drawAndSettle()
    await drawAndSettle()
    holdHost()
    await vi.advanceTimersByTimeAsync(10 * MINUTE)

    await failToLoad('GONE_OWN')
    expect(draw()).toMatchObject(drawnModel('b738'))
    await msfs.clearCache()

    expect(draw()).toMatchObject({ matchedModel: 'GONE_OWN', matchType: 'pending', modelUrl: '' })
    expect(asked).toEqual(['GONE_OWN'])
  })

  it('draws an aircraft that never had a model as pending', () => {
    seedFsltlModels(livery('NEVER_A'))
    holdHost()

    expect(draw()).toMatchObject({ matchedModel: 'NEVER_A', matchType: 'pending', modelUrl: '' })
  })

  it('keeps the generic model for an unknown type while the livery converts again', async () => {
    seedFsltlModels(livery('KEEP_UNKNOWN'))
    stubHostFailing('KEEP_UNKNOWN')
    drawUnknownType()
    await vi.advanceTimersByTimeAsync(10)
    expect(drawUnknownType().modelUrl).toBe('./b738.glb')
    const finish = holdHost()
    await vi.advanceTimersByTimeAsync(10 * MINUTE)

    expect(drawUnknownType().modelUrl).toBe('./b738.glb')
    expect(asked).toEqual(['KEEP_UNKNOWN'])
    await finish(true)

    expect(drawUnknownType()).toMatchObject(drawnModel('KEEP_UNKNOWN'))
  })

  it('converts the livery of an aircraft of unknown type again once its block has ended', async () => {
    seedFsltlModels(livery('UNKNOWN_A'))
    stubHostFailing('UNKNOWN_A')
    const drawUnknown = () => aircraftModelService.getModelInfo(null, 'UAL123')

    drawUnknown()
    await vi.advanceTimersByTimeAsync(10)
    for (let frame = 0; frame < 1000; frame++) drawUnknown()
    await vi.advanceTimersByTimeAsync(9 * MINUTE)
    drawUnknown()
    expect(asked).toEqual(['UNKNOWN_A'])

    await vi.advanceTimersByTimeAsync(MINUTE)
    drawUnknown()
    await vi.advanceTimersByTimeAsync(0)

    expect(asked).toEqual(['UNKNOWN_A', 'UNKNOWN_A'])
  })
})
