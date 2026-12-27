import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  cancelSceneryInstall,
  getSceneryStatus,
  installScenery,
  listenToScenery,
  refreshSceneryList,
  removeScenery,
  sceneryCard,
} from './SceneryService'

type Listener = (event: { payload: unknown }) => void

const host = vi.hoisted(() => ({
  isTauri: true,
  invoke: vi.fn<(command: string, args?: Record<string, unknown>) => Promise<unknown>>(),
  listen: vi.fn<(event: string, listener: unknown) => Promise<() => void>>(),
  convertFileSrc: (path: string) => `http://asset.localhost/${encodeURIComponent(path)}`,
}))

vi.mock('@/utils/tauriApi', () => ({ isTauri: () => host.isTauri }))
vi.mock('@tauri-apps/api/core', () => ({ invoke: host.invoke, convertFileSrc: host.convertFileSrc }))
vi.mock('@tauri-apps/api/event', () => ({ listen: host.listen }))

/** The listeners that stand, by event */
const listeners = new Map<string, Listener>()

function emit(event: string, payload: unknown) {
  listeners.get(event)?.({ payload })
}

beforeEach(() => {
  listeners.clear()
  host.isTauri = true
  host.invoke.mockReset().mockResolvedValue(undefined)
  host.listen.mockReset().mockImplementation(async (event, listener) => {
    listeners.set(event, listener as Listener)
    return () => listeners.delete(event)
  })
})

const EVENTS = ['scenery-progress', 'scenery-download-ended', 'scenery-changed']

function heardEvents() {
  return { onProgress: vi.fn(), onEnded: vi.fn(), onChanged: vi.fn() }
}

describe('listenToScenery', () => {
  const progress = { code: 'KSFO', progress: 20, doneBytes: 20, totalBytes: 100 }
  const failure = { code: 'KSFO', error: { kind: 'damaged', message: 'A downloaded scenery file is damaged' } }

  it('passes each event on to its own handler, until it is told to stop', async () => {
    const heard = heardEvents()
    const stop = await listenToScenery(heard)
    expect([...listeners.keys()].sort()).toEqual([...EVENTS].sort())
    emit('scenery-progress', progress)
    emit('scenery-download-ended', failure)
    emit('scenery-download-ended', { code: 'KLAX', error: null })
    emit('scenery-changed', { code: 'KOAK' })
    expect(heard.onProgress.mock.calls).toEqual([[progress]])
    expect(heard.onEnded.mock.calls).toEqual([[failure], [{ code: 'KLAX', error: null }]])
    expect(heard.onChanged.mock.calls).toEqual([[{ code: 'KOAK' }]])

    stop()
    expect(listeners.size).toBe(0)
  })

  it.each([
    ['scenery-progress', null],
    ['scenery-progress', { code: 'KSFO', progress: 20, doneBytes: 20 }],
    ['scenery-progress', { ...progress, doneBytes: '20' }],
    ['scenery-download-ended', { code: 'KSFO' }],
    ['scenery-download-ended', { code: 'KSFO', error: 'damaged' }],
    ['scenery-download-ended', { code: 'KSFO', error: { kind: 'damaged' } }],
    ['scenery-download-ended', { error: null }],
    ['scenery-changed', 'KSFO'],
    ['scenery-changed', { code: 7 }],
  ])('logs and drops a %s event with the payload %j', async (event, payload) => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {})
    const heard = heardEvents()
    await listenToScenery(heard)
    emit(event, payload)
    expect(logged).toHaveBeenCalledExactlyOnceWith(expect.stringContaining(event), payload)
    for (const handler of Object.values(heard)) expect(handler).not.toHaveBeenCalled()
    logged.mockRestore()
  })

  it.each(EVENTS)('leaves no listener behind when %s cannot be listened to', async (refused) => {
    const stand = host.listen.getMockImplementation()!
    const failed = new Error('no listener')
    host.listen.mockImplementation((event, listener) =>
      event === refused ? Promise.reject(failed) : stand(event, listener),
    )
    await expect(listenToScenery(heardEvents())).rejects.toBe(failed)
    expect(host.listen).toHaveBeenCalledTimes(3)
    expect(listeners.size).toBe(0)
  })
})

describe('installScenery', () => {
  it.each([
    { kind: 'damaged', message: 'A downloaded scenery file is damaged' },
    { kind: 'cancelled', message: 'The download was cancelled' },
  ])('passes the error $kind on', async (error) => {
    host.invoke.mockRejectedValue(error)
    await expect(installScenery('KSFO')).rejects.toMatchObject(error)
  })

  it('registers no listener of its own', async () => {
    await installScenery('KSFO')
    expect(host.invoke).toHaveBeenCalledExactlyOnceWith('scenery_install', { code: 'KSFO' })
    expect(host.listen).not.toHaveBeenCalled()
  })
})

/** An install that was just asked for, so the host does not know of it yet */
function installInTheGap() {
  const install = installScenery('KSFO')
  // Each test looks at the outcome later; until then a failure is not unhandled
  install.catch(() => {})
  return install
}

describe('before the host is called', () => {
  it('a cancel ends the install', async () => {
    const install = installInTheGap()
    await cancelSceneryInstall('KSFO')
    await expect(install).rejects.toMatchObject({ kind: 'cancelled', message: 'The download was cancelled' })
    expect(host.invoke).not.toHaveBeenCalled()

    // The next install is a new one
    await installScenery('KSFO')
    expect(host.invoke).toHaveBeenCalledExactlyOnceWith('scenery_install', { code: 'KSFO' })
  })

  it('a remove ends the install, and goes to the host', async () => {
    const install = installInTheGap()
    await removeScenery('KSFO')
    await expect(install).rejects.toMatchObject({ kind: 'cancelled' })
    expect(host.invoke.mock.calls).toEqual([['scenery_remove', { code: 'KSFO' }]])
  })

  it('a cancel of another airport changes nothing', async () => {
    const install = installInTheGap()
    await cancelSceneryInstall('KLAX')
    await install
    expect(host.invoke).toHaveBeenCalledWith('scenery_install', { code: 'KSFO' })
  })

  it('a second install is refused and the first goes on', async () => {
    const install = installInTheGap()
    await expect(installScenery('KSFO')).rejects.toMatchObject({ kind: 'alreadyDownloading' })
    await install
    expect(host.invoke).toHaveBeenCalledExactlyOnceWith('scenery_install', { code: 'KSFO' })
  })
})

describe('the calls to the host', () => {
  const code = { code: 'KSFO' }
  it.each([
    ['status', () => getSceneryStatus(), ['scenery_status']],
    ['refresh', () => refreshSceneryList(), ['scenery_refresh']],
    ['install', () => installScenery('KSFO'), ['scenery_install', code]],
    ['cancel', () => cancelSceneryInstall('KSFO'), ['scenery_cancel', code]],
    ['remove', () => removeScenery('KSFO'), ['scenery_remove', code]],
    ['card', () => sceneryCard('KSFO'), ['scenery_card', code]],
  ])('%s has its exact name and arguments', async (_name, call, expected) => {
    host.invoke.mockResolvedValue('the answer')
    await call()
    // An absent argument and an undefined one are the same to the host
    expect(host.invoke.mock.calls.map((args) => args.filter((arg) => arg !== undefined))).toEqual([expected])
  })

  it('a cancel once the host was called, or after the end, goes to the host', async () => {
    let end = () => {}
    const called = new Promise<void>((resolve) => {
      host.invoke.mockImplementationOnce(() => {
        resolve()
        return new Promise<void>((finish) => {
          end = finish
        })
      })
    })
    const install = installScenery('KSFO')
    await called
    await cancelSceneryInstall('KSFO')
    expect(host.invoke).toHaveBeenLastCalledWith('scenery_cancel', code)
    end()
    await install
    await cancelSceneryInstall('KSFO')
    expect(host.invoke).toHaveBeenCalledTimes(3)
  })
})

describe('sceneryCard', () => {
  it('gives an address the page can show for the file the host names', async () => {
    host.invoke.mockResolvedValue('C:\\scenery\\cards\\KSFO-ab.webp')
    await expect(sceneryCard('KSFO')).resolves.toBe('http://asset.localhost/C%3A%5Cscenery%5Ccards%5CKSFO-ab.webp')
  })

  it('passes the error of the host on', async () => {
    const error = { kind: 'notListed', message: 'The airport is not in the scenery list' }
    host.invoke.mockRejectedValue(error)
    await expect(sceneryCard('KSFO')).rejects.toMatchObject(error)
  })
})

describe('in a remote browser', () => {
  it.each([
    ['status', () => getSceneryStatus()],
    ['refresh', () => refreshSceneryList()],
    ['install', () => installScenery('KSFO')],
    ['listen', () => listenToScenery(heardEvents())],
    ['cancel', () => cancelSceneryInstall('KSFO')],
    ['remove', () => removeScenery('KSFO')],
    ['card', () => sceneryCard('KSFO')],
  ])('%s is not available and never calls the host', async (_name, call) => {
    host.isTauri = false
    await expect(call()).rejects.toMatchObject({ kind: 'notAvailable' })
    expect(host.invoke).not.toHaveBeenCalled()
    expect(host.listen).not.toHaveBeenCalled()
  })
})
