import { beforeEach, describe, expect, it, vi } from 'vitest'

type Handler = (event: { payload: unknown }) => void

const fakes = vi.hoisted(() => ({
  isTauri: vi.fn<() => boolean>(),
  listen: vi.fn<(event: string, handler: (event: { payload: unknown }) => void) => Promise<() => void>>(),
  loadMods: vi.fn<() => Promise<void>>(),
  reloadOfficialScenery: vi.fn<(code: string) => Promise<boolean>>(),
  followDefaultCamera: vi.fn<(code: string) => void>(),
}))
vi.mock('@tauri-apps/api/event', () => ({ listen: fakes.listen }))
vi.mock('@/utils/tauriApi', () => ({ isTauri: fakes.isTauri }))
vi.mock('@/services/ModService', () => ({
  modService: { loadMods: fakes.loadMods, reloadOfficialScenery: fakes.reloadOfficialScenery },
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
  fakes.reloadOfficialScenery.mockImplementation(async (code) => {
    calls.push(`reload ${code}`)
    return true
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
    fakes.reloadOfficialScenery.mockResolvedValue(false)
    send({ payload: { code: 'KSFO' } })
    await settle()
    expect(fakes.followDefaultCamera).not.toHaveBeenCalled()
  })

  it.each([null, 'KSFO', {}, { code: 7 }, { code: 'KSF' }, { code: 'KSFO1' }, { code: '../K' }])(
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
