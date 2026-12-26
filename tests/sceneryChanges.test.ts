import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { SceneryChange } from '@/services/ModService'

type Handler = (event: { payload: unknown }) => void

const fakes = vi.hoisted(() => ({
  isTauri: vi.fn<() => boolean>(),
  listen: vi.fn<(event: string, handler: (event: { payload: unknown }) => void) => Promise<() => void>>(),
  loadMods: vi.fn<() => Promise<void>>(),
  staleOfficialScenery: vi.fn<() => Promise<string[]>>(),
  reloadOfficialScenery: vi.fn<(code: string) => Promise<SceneryChange>>(),
  followDefaultCamera: vi.fn<(code: string, options: { turnIfUnmoved: boolean }) => void>(),
}))
vi.mock('@tauri-apps/api/event', () => ({ listen: fakes.listen }))
vi.mock('@/utils/tauriApi', () => ({ isTauri: fakes.isTauri }))
vi.mock('@/services/ModService', () => ({
  modService: {
    loadMods: fakes.loadMods,
    staleOfficialScenery: fakes.staleOfficialScenery,
    reloadOfficialScenery: fakes.reloadOfficialScenery,
  },
}))
vi.mock('@/stores/airportStore', () => ({
  useAirportStore: { getState: () => ({ followDefaultCamera: fakes.followDefaultCamera }) },
}))

/** What was called, in order. */
let calls: string[]

/** A fresh module, since it listens once for the life of the page. */
async function freshModule() {
  vi.resetModules()
  return import('@/services/sceneryChanges')
}

/** Loads the mods and gives the handler that then listens. */
async function startListening(): Promise<Handler> {
  await (await freshModule()).loadModsAndFollowScenery()
  return fakes.listen.mock.calls[0][1]
}

async function settle(): Promise<void> {
  for (let i = 0; i < 20; i++) await Promise.resolve()
}

beforeEach(() => {
  calls = []
  vi.clearAllMocks()
  vi.spyOn(console, 'error').mockImplementation(() => {})
  fakes.isTauri.mockReturnValue(true)
  fakes.listen.mockImplementation(async () => {
    calls.push('listening')
    return () => {}
  })
  fakes.loadMods.mockImplementation(async () => {
    calls.push('loadMods')
  })
  fakes.staleOfficialScenery.mockReset().mockResolvedValue([])
  fakes.reloadOfficialScenery.mockImplementation(async (code) => {
    calls.push(`reload ${code}`)
    return 'changed'
  })
  fakes.followDefaultCamera.mockImplementation((code) => {
    calls.push(`camera ${code}`)
  })
})

describe('loadModsAndFollowScenery', () => {
  it('stands before the mods load, and listens once however often it is called', async () => {
    let listening!: () => void
    const asked = new Promise<void>((resolveAsked) => {
      fakes.listen.mockImplementation(() => {
        resolveAsked()
        return new Promise((resolve) => {
          listening = () => resolve(() => {})
        })
      })
    })
    const { loadModsAndFollowScenery } = await freshModule()
    const loads = [loadModsAndFollowScenery(), loadModsAndFollowScenery()]
    await asked
    await settle()
    expect(fakes.listen).toHaveBeenCalledWith('scenery-changed', expect.any(Function))
    expect(fakes.loadMods).not.toHaveBeenCalled()

    listening()
    await Promise.all(loads)
    expect(fakes.loadMods).toHaveBeenCalled()
    expect(fakes.listen).toHaveBeenCalledTimes(1)
  })

  it('re-reads the airport, then moves the camera', async () => {
    const send = await startListening()
    send({ payload: { code: 'KSFO' } })
    await settle()
    expect(calls).toEqual(['listening', 'loadMods', 'reload KSFO', 'camera KSFO'])
  })

  it('leaves the camera when the re-read brought no change', async () => {
    const send = await startListening()
    fakes.reloadOfficialScenery.mockResolvedValue('none')
    send({ payload: { code: 'KSFO' } })
    await settle()
    expect(fakes.followDefaultCamera).not.toHaveBeenCalled()
  })

  it.each([
    ['installed', true],
    ['changed', false],
    ['removed', false],
  ] as const)('after scenery was %s, lets the view turn: %s', async (change, turnIfUnmoved) => {
    const send = await startListening()
    fakes.reloadOfficialScenery.mockResolvedValue(change)
    send({ payload: { code: 'KSFO' } })
    await settle()
    expect(fakes.followDefaultCamera).toHaveBeenCalledWith('KSFO', { turnIfUnmoved })
  })

  it('re-reads a three-character airport code', async () => {
    const send = await startListening()
    send({ payload: { code: 'KSF' } })
    await settle()
    expect(calls).toEqual(['listening', 'loadMods', 'reload KSF', 'camera KSF'])
  })

  it.each([null, 'KSFO', {}, { code: 7 }, { code: 'KSFO1' }, { code: '../K' }])(
    'logs and ignores a bad payload: %j',
    async (payload) => {
      const send = await startListening()
      send({ payload })
      await settle()
      expect(fakes.reloadOfficialScenery).not.toHaveBeenCalled()
      expect(console.error).toHaveBeenCalledTimes(1)
    },
  )

  it('logs a failed re-read with the code and leaves the camera', async () => {
    const send = await startListening()
    fakes.reloadOfficialScenery.mockRejectedValue(new Error('no answer'))
    send({ payload: { code: 'KSFO' } })
    await settle()
    expect(console.error).toHaveBeenCalledWith(expect.stringContaining('KSFO'), expect.any(Error))
    expect(fakes.followDefaultCamera).not.toHaveBeenCalled()
  })

  it('loads the mods when listening fails', async () => {
    fakes.listen.mockRejectedValue(new Error('not allowed'))
    await (await freshModule()).loadModsAndFollowScenery()
    expect(fakes.loadMods).toHaveBeenCalledTimes(1)
    expect(console.error).toHaveBeenCalledTimes(1)
  })

  it('only loads the mods in a remote browser', async () => {
    fakes.isTauri.mockReturnValue(false)
    await (await freshModule()).loadModsAndFollowScenery()
    expect(fakes.listen).not.toHaveBeenCalled()
    expect(calls).toEqual(['loadMods'])
  })
})

describe('scenery notices', () => {
  it('follows a scenery_changed message, re-reading then moving the camera', async () => {
    const { followNotice } = await freshModule()
    followNotice(JSON.stringify({ type: 'scenery_changed', code: 'KSFO' }))
    await settle()
    expect(calls).toEqual(['reload KSFO', 'camera KSFO'])
  })

  it('ignores another message type silently', async () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {})
    const { followNotice } = await freshModule()
    followNotice(JSON.stringify({ type: 'vnas_state', state: 'connected', code: 'KSFO' }))
    await settle()
    expect(calls).toEqual([])
    expect(console.error).not.toHaveBeenCalled()
    expect(log).not.toHaveBeenCalled()
    log.mockRestore()
  })

  it('ignores a frame that is not JSON silently', async () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {})
    const { followNotice } = await freshModule()
    followNotice('not json')
    await settle()
    expect(calls).toEqual([])
    expect(console.error).not.toHaveBeenCalled()
    expect(log).not.toHaveBeenCalled()
    log.mockRestore()
  })

  it('catches up each stale airport, moving the camera after its re-read', async () => {
    fakes.staleOfficialScenery.mockResolvedValue(['KSFO', 'KLAX'])
    const { catchUpWithScenery } = await freshModule()
    await catchUpWithScenery()
    expect(calls).toEqual(['reload KSFO', 'camera KSFO', 'reload KLAX', 'camera KLAX'])
  })

  it('lets the view turn for each caught-up airport that was installed', async () => {
    fakes.staleOfficialScenery.mockResolvedValue(['KSFO', 'KLAX'])
    fakes.reloadOfficialScenery.mockResolvedValueOnce('installed').mockResolvedValueOnce('changed')
    const { catchUpWithScenery } = await freshModule()
    await catchUpWithScenery()
    expect(fakes.followDefaultCamera.mock.calls).toEqual([
      ['KSFO', { turnIfUnmoved: true }],
      ['KLAX', { turnIfUnmoved: false }],
    ])
  })

  it('does nothing when every registered path matches the host', async () => {
    const { catchUpWithScenery } = await freshModule()
    await catchUpWithScenery()
    expect(fakes.staleOfficialScenery).toHaveBeenCalledTimes(1)
    expect(fakes.reloadOfficialScenery).not.toHaveBeenCalled()
    expect(fakes.followDefaultCamera).not.toHaveBeenCalled()
  })
})
