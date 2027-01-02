import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  FIRST, LIST, asked, broken, browserAddress, draw, livery, log, openPage, rig, seed, setUpModelHost, settle, tearDownModelHost, windowAddress,
} from './modelCacheRig'

/** The waits between the tries for a list of models that fails after the models were dropped. */

const invoke = vi.hoisted(() => vi.fn<(command: string, args?: Record<string, unknown>) => Promise<unknown>>())

vi.mock('@tauri-apps/api/core', () => ({ invoke }))
vi.mock('@tauri-apps/api/event', () => ({ listen: async () => () => {} }))

beforeEach(() => setUpModelHost(invoke))
afterEach(tearDownModelHost)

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
    rig.msfs.hostGeneration(FIRST)
    await settle()
    vi.spyOn(rig.userVMRService, 'getAlternatives').mockReturnValue(['KEPT'])
    seed(livery('OTHER', 'DAL'))
    rig.files.add('KEPT')
    vi.useFakeTimers()
    log.length = 0
    broken.add(LIST)
    rig.msfs.hostGeneration(FIRST + 1)
    await settle()
    expect(draw().matchedModel).not.toBe('KEPT')
    return rig.msfs.cacheGeneration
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
    rig.msfs.hostGeneration(FIRST + 2)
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
