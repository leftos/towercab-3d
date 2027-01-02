import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  CLEAR, CONVERT, FIRST, LIST, STAND_IN, asked, draw, drawConverted, hold, livery, loaders, log, openPage, pathOf, rig, seed, setUpModelHost, settle,
  tearDownModelHost, useOtherFolder, windowAddress,
} from './modelCacheRig'

/**
 * What the desktop window draws once the host says that its converted models were cleared or are in another
 * folder.
 */

const invoke = vi.hoisted(() => vi.fn<(command: string, args?: Record<string, unknown>) => Promise<unknown>>())

vi.mock('@tauri-apps/api/core', () => ({ invoke }))
vi.mock('@tauri-apps/api/event', () => ({ listen: async () => () => {} }))

beforeEach(() => setUpModelHost(invoke))
afterEach(tearDownModelHost)

describe('the desktop window', () => {
  beforeEach(() => openPage('window'))

  it.each(['before', 'after'])('drops its models once for its own clear when the event comes %s the answer', async (when) => {
    await drawConverted()
    const release = hold(CLEAR)
    const clearing = rig.msfs.clearCache()
    await settle()
    if (when === 'before') rig.msfs.hostGeneration(FIRST + 1)
    release()
    await clearing
    if (when === 'after') rig.msfs.hostGeneration(FIRST + 1)
    await settle()

    expect(rig.msfs.cacheGeneration).toBe(1)
    expect(draw()).toMatchObject(STAND_IN)
    await settle()
    expect(draw().modelUrl).toBe(windowAddress('OWN', 1))
    expect(log).toEqual([CLEAR, `${CONVERT} OWN`])
  })

  it('draws the built-in model at once after a clear in another window, and asks again once', async () => {
    await drawConverted()
    rig.files.clear()
    const release = hold(LIST)

    rig.msfs.hostGeneration(FIRST + 1)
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
      rig.msfs.hostGeneration(FIRST + 1)
      await settle()
    })
    await useGlobalSettingsStore.getState().updateMsfsModels({ cacheDirectory: 'D:/new' })
    if (event === 'after') rig.msfs.hostGeneration(FIRST + 1)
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
      expect(rig.msfs.cacheGeneration).toBe(1)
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
      expect(rig.msfs.conversionBlockedUntil('OWN', 'fsltl')).toBeNull()
    },
  )

  it('gives no stand-in to an aircraft that drew a built-in model since the match cache was emptied', async () => {
    await drawConverted()
    rig.aircraftModelService.clearCache()
    seed()
    expect(draw()).toMatchObject({ matchType: 'exact', modelUrl: './b738.glb' })

    rig.files.clear()
    rig.msfs.hostGeneration(FIRST + 1)
    await settle()
    seed(livery('OWN'))
    rig.aircraftModelService.clearCache()

    expect(draw()).toMatchObject({ matchedModel: 'OWN', matchType: 'pending', modelUrl: '' })
  })

  it.each([
    [1, 2],
    [2, 1],
  ])('keeps the newest list after two numbers in quick succession, %i then %i', async (first, second) => {
    useOtherFolder('OLD')
    const releaseFirst = hold(LIST)
    rig.msfs.hostGeneration(FIRST + first)
    await settle()
    rig.files = new Set(['NEW'])
    const releaseSecond = hold(LIST)
    rig.msfs.hostGeneration(FIRST + second)
    await settle()
    releaseSecond()
    await settle()
    releaseFirst()
    await settle()

    expect(pathOf('OLD')).toBeNull()
    expect(pathOf('NEW')).toBe('D:/new/NEW.glb')
    expect(asked(LIST)).toHaveLength(2)
    expect(rig.msfs.cacheGeneration).toBe(2)
  })

  it('lists its models once more when the folder changed during the list at its start', async () => {
    rig.files.add('OLD')
    const release = hold(LIST)
    const starting = loaders().loadCachedModels()
    await settle()
    useOtherFolder('NEW')

    rig.msfs.hostGeneration(FIRST + 1)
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
    rig.msfs.hostGeneration(FIRST + 1)
    await settle()
    draw()
    await settle()
    expect(draw().modelUrl).toBe(windowAddress('OWN', 1))

    release()
    await settle()

    expect(rig.msfs.getStats().cacheCount).toBe(1)
  })
})
