import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  cancelSceneryInstall,
  getSceneryStatus,
  installScenery,
  refreshSceneryList,
  removeScenery,
  type SceneryProgress,
  sceneryCard,
} from './SceneryService'

type Listener = (event: { payload: SceneryProgress }) => void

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

function emitProgress(code: string, progress: number) {
  listeners.get('scenery-progress')?.({ payload: { code, progress, doneBytes: progress, totalBytes: 100 } })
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

describe('installScenery', () => {
  it('listens before it calls the host, and no longer after success', async () => {
    let listening = false
    host.invoke.mockImplementation(async () => {
      listening = listeners.has('scenery-progress')
    })
    await installScenery('KSFO', () => {})
    expect(host.invoke).toHaveBeenCalledExactlyOnceWith('scenery_install', { code: 'KSFO' })
    expect(listening).toBe(true)
    expect(listeners.size).toBe(0)
  })

  it.each([
    { kind: 'damaged', message: 'A downloaded scenery file is damaged' },
    { kind: 'cancelled', message: 'The download was cancelled' },
  ])('passes the error $kind on and stops listening', async (error) => {
    host.invoke.mockRejectedValue(error)
    await expect(installScenery('KSFO', () => {})).rejects.toMatchObject(error)
    expect(host.listen).toHaveBeenCalledOnce()
    expect(listeners.size).toBe(0)
  })

  it('passes on the progress of its own airport alone', async () => {
    const seen: SceneryProgress[] = []
    host.invoke.mockImplementation(async () => {
      emitProgress('KLAX', 10)
      emitProgress('KSFO', 20)
    })
    await installScenery('KSFO', (progress) => seen.push(progress))
    expect(seen).toEqual([{ code: 'KSFO', progress: 20, doneBytes: 20, totalBytes: 100 }])
  })
})

/** An install whose listener is asked for, but does not stand yet; `register` lets it */
async function installInTheGap() {
  let register = () => {}
  const asked = new Promise<void>((resolve) => {
    host.listen.mockImplementationOnce((event, listener) => {
      resolve()
      return new Promise((stand) => {
        register = () => {
          listeners.set(event, listener as Listener)
          stand(() => listeners.delete(event))
        }
      })
    })
  })
  const install = installScenery('KSFO', () => {})
  // Each test looks at the outcome later; until then a failure is not unhandled
  install.catch(() => {})
  await asked
  return { install, register: () => register() }
}

describe('before the host is called', () => {
  it('a cancel ends the install at once, and the late listener goes', async () => {
    const { install, register } = await installInTheGap()
    await cancelSceneryInstall('KSFO')
    register()
    await expect(install).rejects.toMatchObject({ kind: 'cancelled', message: 'The download was cancelled' })
    expect(host.invoke).not.toHaveBeenCalledWith('scenery_install', expect.anything())
    expect(listeners.size).toBe(0)

    // The next install is a new one
    await installScenery('KSFO', () => {})
    expect(host.invoke).toHaveBeenCalledWith('scenery_install', { code: 'KSFO' })
  })

  it('a remove ends the install without its listener, and goes to the host', async () => {
    const { install, register } = await installInTheGap()
    await removeScenery('KSFO')
    const ended = vi.fn()
    install.then(ended, ended)
    // As many turns as anything pending could need
    for (let turn = 0; turn < 20; turn++) await Promise.resolve()
    expect(ended).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ kind: 'cancelled' }))
    expect(host.invoke.mock.calls).toEqual([['scenery_remove', { code: 'KSFO' }]])
    register()
  })

  it('a cancel of another airport changes nothing', async () => {
    const { install, register } = await installInTheGap()
    await cancelSceneryInstall('KLAX')
    register()
    await install
    expect(host.invoke).toHaveBeenLastCalledWith('scenery_install', { code: 'KSFO' })
  })

  it('a second install is refused and the first goes on', async () => {
    const { install, register } = await installInTheGap()
    await expect(installScenery('KSFO')).rejects.toMatchObject({ kind: 'alreadyDownloading' })
    register()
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
    const install = installScenery('KSFO', () => {})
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
    ['install', () => installScenery('KSFO', () => {})],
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
