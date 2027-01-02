import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  CLEAR, CONVERT, addressOf, asked, broken, draw, drawConverted, drawUnknownType, events, hold, livery, log, rig, seed, setUpClearHost, settle,
  tearDownClearHost,
} from './clearCacheRig'

/** What the desktop app draws after Clear Cache. */

const invoke = vi.hoisted(() => vi.fn<(command: string, args?: Record<string, unknown>) => Promise<unknown>>())

vi.mock('@tauri-apps/api/core', () => ({ invoke }))
vi.mock('@tauri-apps/api/event', () => ({ listen: async () => () => {} }))

beforeEach(() => setUpClearHost(invoke))
afterEach(tearDownClearHost)

const STAND_IN = { matchType: 'pending', msfsConversionPending: true, modelUrl: './b738.glb', isFsltl: false }

describe('a converted aircraft on screen after Clear Cache', () => {
  it('goes back to its built-in model at once, and its livery is converted once, after the deletion', async () => {
    seed(livery('OWN'))
    expect(await drawConverted()).toMatchObject({ modelUrl: addressOf('OWN'), matchType: 'exact' })
    const release = hold(CLEAR)
    log.length = 0
    events.length = 0

    const clearing = rig.msfs.clearCache()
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
    await rig.msfs.clearCache()
    expect(draw()).toMatchObject(STAND_IN)
    await settle()

    expect(draw()).toMatchObject({ modelUrl: addressOf('OWN', 1), matchType: 'exact', isFsltl: true })
  })

  it('keeps its stand-in through a second clear', async () => {
    seed(livery('OWN'))
    await drawConverted()
    await rig.msfs.clearCache()
    draw()
    await rig.msfs.clearCache()

    expect(draw()).toMatchObject(STAND_IN)
    await settle()
    expect(draw().modelUrl).toBe(addressOf('OWN', 2))
  })

  it('keeps its stand-in through an index reload before the conversion ended', async () => {
    seed(livery('OWN'))
    await drawConverted()
    const release = hold(CONVERT)
    await rig.msfs.clearCache()
    draw()

    rig.aircraftModelService.clearCache()

    expect(draw()).toMatchObject(STAND_IN)
    release()
    await settle()
    expect(draw().modelUrl).toBe(addressOf('OWN', 1))
  })

  it('gets its livery from its file when the host could not delete it', async () => {
    seed(livery('OWN'))
    await drawConverted()
    broken.add(CLEAR)
    await expect(rig.msfs.clearCache()).rejects.toThrow()

    expect(draw()).toMatchObject(STAND_IN)
    await settle()
    expect(draw()).toMatchObject({ modelUrl: addressOf('OWN', 1), matchType: 'exact' })
    expect(asked('OWN')).toHaveLength(1)
  })

  it('takes the generic model when its type is unknown, then its livery', async () => {
    seed(livery('OWN'))
    expect(await drawConverted(drawUnknownType)).toMatchObject({ modelUrl: addressOf('OWN') })
    await rig.msfs.clearCache()

    expect(drawUnknownType()).toMatchObject({ ...STAND_IN, scale: { x: 1, y: 1, z: 1 } })
    await settle()
    expect(drawUnknownType()).toMatchObject({ modelUrl: addressOf('OWN', 1), matchType: 'fallback' })
  })

  it('keeps a model it drew since while a better livery converts', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    seed(livery('BEST'), livery('NEXT'))
    await drawConverted()
    broken.add('BEST')
    await rig.msfs.clearCache()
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
    vi.spyOn(rig.customVMRService, 'findBestModel').mockImplementation((type) =>
      type === 'B744' ? (rule as ReturnType<typeof rig.customVMRService.findBestModel>) : null,
    )
    const frame = () => ['A320', 'B744'].map((type) => rig.aircraftModelService.getModelInfo(type, 'UAL123'))
    const before = frame()
    expect(before).toMatchObject([{ modelUrl: './a320.glb' }, { matchedModel: 'RULE' }])

    await rig.msfs.clearCache()

    expect(rig.msfs.cacheGeneration).toBe(1)
    expect(frame()).toEqual(before)
  })

  it('gives one never drawn no address while its livery converts', async () => {
    seed(livery('OWN'), livery('OTHER', 'DAL'))
    await drawConverted()
    await rig.msfs.clearCache()

    expect(draw()).toMatchObject(STAND_IN)
    expect(rig.aircraftModelService.getModelInfo('B738', 'DAL1')).toMatchObject({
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
    const drawNew = () => rig.aircraftModelService.getModelInfo('A320', 'UAL123')
    expect(drawNew()).toMatchObject({ matchedModel: 'NEW', matchType: 'pending', modelUrl: '' })

    await rig.msfs.clearCache()

    expect(drawNew()).toMatchObject({ ...STAND_IN, matchedModel: 'NEW', modelUrl: './a320.glb', wantedUrl: '' })
    expect(rig.aircraftModelService.getModelInfo('B738', 'DAL1')).toMatchObject({ matchedModel: 'OTHER', modelUrl: '' })
  })
})
