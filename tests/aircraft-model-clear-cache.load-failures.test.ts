import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  CLEAR, addressOf, asked, broken, draw, drawConverted, files, hold, livery, log, pathOf, rig, seed, setUpClearHost, settle, tearDownClearHost,
} from './clearCacheRig'

/** What an aircraft draws when its converted model does not load. */

const invoke = vi.hoisted(() => vi.fn<(command: string, args?: Record<string, unknown>) => Promise<unknown>>())

vi.mock('@tauri-apps/api/core', () => ({ invoke }))
vi.mock('@tauri-apps/api/event', () => ({ listen: async () => () => {} }))

beforeEach(() => setUpClearHost(invoke))
afterEach(tearDownClearHost)

const lookups = (title: string) => log.filter((entry) => entry === `find_converted_model ${title}`)

describe('a converted model that does not load and may not be converted', () => {
  /** Gives the host a converted file that the service has found */
  function keepFile(title: string): void {
    files.add(title)
    const service = rig.msfs as unknown as { memoryCache: Map<string, string> }
    service.memoryCache.set(`fsltl_${title}`, pathOf(title))
  }

  /** An aircraft drawn by a rule's model that no source lists, with a livery of another airline next in line */
  async function drawUnlistedRule(): Promise<void> {
    seed(livery('OTHER', 'DAL'))
    vi.spyOn(rig.userVMRService, 'getAlternatives').mockReturnValue(['KEPT'])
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
    rig.aircraftModelService.clearCache()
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

    rig.aircraftModelService.modelLoadFailed(address)
    expect(draw()).toMatchObject({ matchType: 'pending', modelUrl: '' })
    await settle()
    expect(draw().modelUrl).toBe(address)
    expect(log).toEqual(['find_converted_model KEPT'])

    rig.aircraftModelService.modelLoadFailed(address)
    expect(rig.msfs.conversionBlockedUntil('KEPT', 'fsltl')).not.toBeNull()
    expect(draw().modelUrl).toBe(next())
    await settle()
    expect(draw().modelUrl).toBe(next())
    expect(lookups('KEPT')).toHaveLength(1)
  })

  it.each(CASES)('gives way to the next candidate when its file is gone: %s', async (_label, prepare, next) => {
    const address = await drawKept(prepare)
    files.delete('KEPT')

    rig.aircraftModelService.modelLoadFailed(address)
    await settle()

    expect(draw().modelUrl).toBe(next())
    expect(log).toEqual(['find_converted_model KEPT'])
    expect(rig.msfs.conversionBlockedUntil('KEPT', 'fsltl')).toBeNull()
  })

  it('gives way at once in a browser when it is a livery past the third', async () => {
    const address = await drawKept(drawFourthLivery)
    delete (window as unknown as { __TAURI__?: object }).__TAURI__

    rig.aircraftModelService.modelLoadFailed(address)

    expect(draw().modelUrl).toBe('./b738.glb')
    expect(rig.msfs.conversionBlockedUntil('KEPT', 'fsltl')).toBeNull()
  })

  it("is loaded once more in a browser when it is a rule's model no source lists", async () => {
    const address = await drawKept(drawUnlistedRule)
    delete (window as unknown as { __TAURI__?: object }).__TAURI__

    // Two aircraft had the same load under way
    rig.aircraftModelService.modelLoadFailed(address)
    rig.aircraftModelService.modelLoadFailed(address)
    expect(draw().modelUrl).toBe(address)

    rig.aircraftModelService.modelLoadFailed(address)
    expect(draw().modelUrl).toBe(addressOf('OTHER'))
    expect(log).toEqual([])
  })

  it('is not brought back by a lookup the files were cleared under', async () => {
    const address = await drawKept(drawUnlistedRule)
    const release = hold('find_converted_model')
    broken.add(CLEAR)
    rig.aircraftModelService.modelLoadFailed(address)
    await settle()
    expect(lookups('KEPT')).toHaveLength(1)

    await expect(rig.msfs.clearCache()).rejects.toThrow()
    release()
    await settle()

    expect(rig.msfs.getCachedModel('KEPT', 'fsltl')).toBeNull()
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

    rig.aircraftModelService.modelLoadFailed(ADDRESS)
    for (let frame = 0; frame < 3; frame++) expect(draw()).toMatchObject({ matchType: 'pending', modelUrl: '' })
    await settle()

    expect(draw().modelUrl).toBe(ADDRESS)
    expect(request).toHaveBeenCalledTimes(1)
    expect(rig.msfs.conversionBlockedUntil('OWN', 'fsltl')).toBeNull()
  })

  it('is not blocked by a connection lost for a few frames', async () => {
    await drawInBrowser()
    const converted = answer
    answer = null

    for (let frame = 0; frame < 3; frame++) {
      if (draw().modelUrl === ADDRESS) rig.aircraftModelService.modelLoadFailed(ADDRESS)
      await settle()
    }
    answer = converted
    // The pause after a lost connection
    vi.setSystemTime(Date.now() + 30_000)
    expect(rig.msfs.conversionBlockedUntil('OWN', 'fsltl')).toBeNull()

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
    rig.aircraftModelService.modelLoadFailed(address)
    rig.aircraftModelService.modelLoadFailed(address)
    expect(draw()).toMatchObject({ matchedModel: 'OWN', matchType: 'pending', modelUrl: '' })
    await settle()
    expect(draw().modelUrl).toBe(address)
    expect(rig.msfs.conversionBlockedUntil('OWN', 'fsltl')).toBeNull()

    rig.aircraftModelService.modelLoadFailed(address)
    expect(rig.msfs.conversionBlockedUntil('OWN', 'fsltl')).not.toBeNull()
    await drawConverted()

    expect(draw().modelUrl).toBe(addressOf('NEXT'))
    expect(lookups('OWN')).toHaveLength(1)
    expect(asked('OWN')).toHaveLength(0)
  })

  it('has its failures counted anew after a load that succeeded', async () => {
    const address = await drawOwn()
    rig.aircraftModelService.modelLoadFailed(address)
    await drawConverted()
    rig.aircraftModelService.modelLoaded(address)

    rig.aircraftModelService.modelLoadFailed(address)
    await drawConverted()

    expect(rig.msfs.conversionBlockedUntil('OWN', 'fsltl')).toBeNull()
    expect(draw().modelUrl).toBe(address)
    expect(lookups('OWN')).toHaveLength(2)
  })

  it('counts for nothing once the files were cleared', async () => {
    const address = await drawOwn()
    await rig.msfs.clearCache()
    await drawConverted()
    log.length = 0

    rig.aircraftModelService.modelLoadFailed(address)
    rig.aircraftModelService.modelLoadFailed(address)

    expect(draw().modelUrl).toBe(addressOf('OWN', 1))
    expect(log).toEqual([])
  })

  it('leaves a built-in model and one of a custom rule as they are', () => {
    const rule = { modelPath: 'mods/b744.glb', modelName: 'RULE', scale: 1 }
    vi.spyOn(rig.customVMRService, 'findBestModel').mockImplementation((type) =>
      type === 'B744' ? (rule as ReturnType<typeof rig.customVMRService.findBestModel>) : null,
    )
    for (const type of ['B738', 'B744']) {
      const drawn = rig.aircraftModelService.getModelInfo(type, 'UAL123')
      for (let load = 0; load < 3; load++) rig.aircraftModelService.modelLoadFailed(drawn.modelUrl)
      expect(rig.aircraftModelService.getModelInfo(type, 'UAL123')).toBe(drawn)
    }
    expect(log).toEqual([])
  })
})
