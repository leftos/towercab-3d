import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  CONVERT, FIRST, LIST, STAND_IN, asked, broken, browserAddress, draw, drawConverted, hold, livery, loaders, log, openPage, pathOf, rig, seed,
  setUpModelHost, settle, tearDownModelHost, useOtherFolder, windowAddress,
} from './modelCacheRig'
import type { SourceModelInfo } from '@/services/MSFSModelConversionService'

/**
 * What single models draw once they were dropped: a rule's model that no source lists, one that failed to
 * convert, ones queued or pending as the number came, and ones the list names.
 */

const invoke = vi.hoisted(() => vi.fn<(command: string, args?: Record<string, unknown>) => Promise<unknown>>())

vi.mock('@tauri-apps/api/core', () => ({ invoke }))
vi.mock('@tauri-apps/api/event', () => ({ listen: async () => () => {} }))

beforeEach(() => setUpModelHost(invoke))
afterEach(tearDownModelHost)

describe("a rule's model that no source lists", () => {
  it.each([
    ['window', windowAddress, () => loaders().loadCachedModels()],
    ['browser', browserAddress, () => loaders().loadRemoteConvertedModels()],
  ] as const)('has its address again in a %s once the list came', async (page, addressOf, load) => {
    await openPage(page)
    rig.msfs.hostGeneration(FIRST)
    await settle()
    const drops = rig.msfs.cacheGeneration
    seed(livery('OTHER', 'DAL'))
    vi.spyOn(rig.userVMRService, 'getAlternatives').mockReturnValue(['KEPT'])
    rig.files.add('KEPT')
    await load()
    rig.aircraftModelService.clearCache()
    expect(draw().modelUrl).toBe(addressOf('KEPT', drops))
    useOtherFolder('KEPT')
    hold(CONVERT)
    const release = hold(LIST)

    rig.msfs.hostGeneration(FIRST + 1)
    await settle()
    expect(draw().modelUrl).toBe('./b738.glb')
    release()
    await settle()

    expect(draw().modelUrl).toBe(addressOf('KEPT', drops + 1))
  })
})

describe('a model whose conversion failed', () => {
  it.each([
    ['another number in a browser', 'browser', async () => rig.msfs.hostGeneration(FIRST + 1)],
    ['another number in the window', 'window', async () => rig.msfs.hostGeneration(FIRST + 1)],
    ["the window's own clear", 'window', () => rig.msfs.clearCache()],
  ] as const)('is asked for again at once after %s', async (_label, page, drop) => {
    await openPage(page)
    if (page === 'browser') rig.msfs.hostGeneration(FIRST)
    seed(livery('OWN'))
    broken.add(CONVERT)
    draw()
    await settle()
    expect(draw().modelUrl).toBe('./b738.glb')
    expect(rig.msfs.conversionBlockedUntil('OWN', 'fsltl')).not.toBeNull()
    broken.clear()

    await drop()
    await settle()
    expect(draw()).toMatchObject({ matchedModel: 'OWN', matchType: 'pending' })
    await settle()

    expect(draw()).toMatchObject({ matchedModel: 'OWN', matchType: 'exact' })
    expect(asked(`${CONVERT} OWN`)).toHaveLength(2)
  })
})

describe('models queued before the list came', () => {
  it('are drawn from the list where it names them, and only the others are asked for', async () => {
    await openPage('browser')
    rig.msfs.hostGeneration(FIRST)
    const models = Array.from({ length: 40 }, (_, at) => {
      const airline = `Q${String.fromCharCode(65 + Math.floor(at / 26), 65 + (at % 26))}`
      return livery(`M${at}`, airline)
    })
    const drawModel = ({ airlineCode }: SourceModelInfo) => rig.aircraftModelService.getModelInfo('B738', `${airlineCode}1`)
    seed(...models)
    const listed = models.slice(10)
    rig.files = new Set(listed.map(({ modelName }) => modelName))
    broken.add(CONVERT)
    const releaseList = hold(LIST)
    const releaseFirst = hold(CONVERT)
    rig.msfs.hostGeneration(FIRST + 1)
    await settle()
    for (const model of models) drawModel(model)
    await settle()

    releaseList()
    await settle()
    releaseFirst()
    while (models.some(({ modelName }) => rig.msfs.isConverting(modelName, 'fsltl'))) await settle()

    expect(log.filter((entry) => entry.startsWith(CONVERT))).toEqual(
      models.slice(0, 10).map(({ modelName }) => `${CONVERT} ${modelName}`),
    )
    for (const model of listed) {
      expect(rig.msfs.conversionBlockedUntil(model.modelName, 'fsltl')).toBeNull()
      expect(drawModel(model).modelUrl).toBe(browserAddress(model.modelName, 1))
    }
  })
})

describe('an aircraft whose pending answer was dropped before the number came', () => {
  it('draws the built-in model at once in place of the converted one it drew', async () => {
    await openPage('window')
    await drawConverted()
    seed(livery('NEXT'), livery('OTHER', 'DAL'))
    rig.aircraftModelService.clearCache()
    hold(CONVERT)
    expect(draw()).toMatchObject({ matchedModel: 'NEXT', matchType: 'pending', modelUrl: '' })
    await settle()
    const releaseOther = hold(CONVERT)
    rig.aircraftModelService.getModelInfo('B738', 'DAL1')
    await settle()
    releaseOther()
    await settle()
    expect(pathOf('OTHER')).not.toBeNull()

    rig.msfs.hostGeneration(FIRST + 1)
    await settle()

    expect(draw()).toMatchObject({ ...STAND_IN, matchedModel: 'NEXT' })
  })
})

describe('a model the list names after a drop', () => {
  /** A browser that drew its built-in model until the list names the livery, which is on file */
  beforeEach(async () => {
    await openPage('browser')
    rig.msfs.hostGeneration(FIRST)
    seed(livery('OWN'))
    rig.files.add('OWN')
  })

  const blockedUntil = () => rig.msfs.conversionBlockedUntil('OWN', 'fsltl')

  it('is drawn at once though its conversion failed between two tries for the list', async () => {
    vi.useFakeTimers()
    for (const request of [LIST, CONVERT]) broken.add(request)
    rig.msfs.hostGeneration(FIRST + 1)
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
    rig.msfs.hostGeneration(FIRST + 1)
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
    rig.msfs.hostGeneration(FIRST + 1)
    await settle()
    for (let load = 0; load < 2; load++) {
      draw()
      await settle()
      expect(draw().modelUrl).toBe(browserAddress('OWN', 1))
      rig.aircraftModelService.modelLoadFailed(browserAddress('OWN', 1))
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
