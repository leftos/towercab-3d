import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  CONVERT, FIRST, LIST, STAND_IN, asked, broken, browserAddress, draw, drawConverted, hold, livery, loaders, log, openPage, pathOf, rig, seed,
  setUpModelHost, settle, tearDownModelHost,
} from './modelCacheRig'

/** What a browser draws once the host says that its converted models were cleared. */

const invoke = vi.hoisted(() => vi.fn<(command: string, args?: Record<string, unknown>) => Promise<unknown>>())

vi.mock('@tauri-apps/api/core', () => ({ invoke }))
vi.mock('@tauri-apps/api/event', () => ({ listen: async () => () => {} }))

beforeEach(() => setUpModelHost(invoke))
afterEach(tearDownModelHost)

describe('a browser', () => {
  beforeEach(() => openPage('browser'))

  it('drops nothing for its first greeting, the same number again or a host that sends none', async () => {
    await drawConverted()
    const drawn = draw()

    for (const number of [undefined, FIRST, FIRST, undefined]) rig.msfs.hostGeneration(number)
    await settle()

    expect(draw()).toBe(drawn)
    expect(rig.msfs.cacheGeneration).toBe(0)
    expect(log).toEqual([])
  })

  it.each([
    ['higher', FIRST + 1],
    ['lower', FIRST - 1],
  ])('drops its models and lists them once for a %s number, however often it hears it', async (_label, number) => {
    await drawConverted()
    rig.msfs.hostGeneration(FIRST)
    rig.files.clear()
    const release = hold(LIST)

    rig.msfs.hostGeneration(number)
    await settle()
    expect(draw()).toMatchObject(STAND_IN)
    release()
    rig.msfs.hostGeneration(number)
    await settle()

    expect(draw()).toMatchObject({ modelUrl: browserAddress('OWN', 1), matchType: 'exact' })
    expect(rig.msfs.cacheGeneration).toBe(1)
    expect(asked(LIST)).toHaveLength(1)
    expect(asked(`${CONVERT} OWN`)).toHaveLength(1)
  })

  it('discards the answer of a conversion under way through a drop, asks again and blocks nothing', async () => {
    rig.msfs.hostGeneration(FIRST)
    seed(livery('OWN'))
    const releaseFirst = hold(CONVERT)
    draw()
    await settle()
    rig.msfs.hostGeneration(FIRST + 1)
    await settle()
    const releaseSecond = hold(CONVERT)
    releaseFirst()
    await settle()

    expect(pathOf('OWN')).toBeNull()
    expect(rig.msfs.conversionBlockedUntil('OWN', 'fsltl')).toBeNull()
    releaseSecond()
    await settle()
    expect(draw().modelUrl).toBe(browserAddress('OWN', 1))
    expect(asked(`${CONVERT} OWN`)).toHaveLength(2)
  })

  it('discards a list asked for before a drop', async () => {
    rig.msfs.hostGeneration(FIRST)
    rig.files.add('OLD')
    const release = hold(LIST)
    const starting = loaders().loadRemoteConvertedModels()
    await settle()
    rig.files = new Set(['NEW'])

    rig.msfs.hostGeneration(FIRST + 1)
    await settle()
    release()
    await starting
    await settle()

    expect([pathOf('OLD'), pathOf('NEW')]).toEqual([null, '/api/msfs/NEW.glb'])
    expect(asked(LIST)).toHaveLength(2)
  })

  it('asks for its model again when the host does not send the list', async () => {
    await drawConverted()
    rig.msfs.hostGeneration(FIRST)
    broken.add(LIST)

    rig.msfs.hostGeneration(FIRST + 1)
    await settle()
    expect(draw()).toMatchObject(STAND_IN)
    await settle()

    expect(draw().modelUrl).toBe(browserAddress('OWN', 1))
  })
})
