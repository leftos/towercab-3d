import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SETTINGS } from '@/components/UI/settings/registry'
import { deviceSetting } from '@/components/UI/settings/registry/defineSetting'
import type { SettingDef } from '@/components/UI/settings/registry/types'
import { createRestartWait, restartNow, restartText } from '@/components/UI/settings/restartWait'
import { type AuthResult, realTrafficService } from '@/services/RealTrafficService'
import { useGlobalSettingsStore } from '@/stores/globalSettingsStore'
import { takeAsKnown } from '@/stores/hostSettings'
import { useRealTrafficStore } from '@/stores/realTrafficStore'
import { useSettingsStore } from '@/stores/settingsStore'
import { useUIFeedbackStore } from '@/stores/uiFeedbackStore'
import { useUpdateStore } from '@/stores/updateStore'
import { scheduleGlobalSync } from '@/stores/viewport'
import { DEFAULT_GLOBAL_SETTINGS } from '@/types/settings'
import { isRemoteMode } from '@/utils/remoteMode'
import { globalSettingsApi, isInsetContext, isTauri } from '@/utils/tauriApi'

const restartHost = vi.hoisted(() => vi.fn<() => Promise<void>>())

vi.mock('@tauri-apps/api/core', () => ({
  invoke: (command: string) =>
    command === 'restart_app' ? restartHost() : Promise.reject(new Error(`unexpected command ${command}`)),
}))

vi.mock('@/services/AircraftModelService', () => ({ aircraftModelService: { clearCache: vi.fn() } }))
vi.mock('@/services/MSFSModelConversionService', () => ({
  MSFSModelConversionService: { indexSourceOnDemand: vi.fn() },
}))
vi.mock('@/stores/indexingStore', () => ({
  useIndexingStore: {
    getState: () => ({ startIndexing: vi.fn(), updateProgress: vi.fn(), finishIndexing: vi.fn(), cancel: vi.fn() }),
  },
}))

vi.mock('@/utils/remoteMode', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/utils/remoteMode')>()),
  isRemoteMode: vi.fn(() => false),
}))

vi.mock('@/utils/tauriApi', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/utils/tauriApi')>()),
  isInsetContext: vi.fn(() => false),
  isTauri: vi.fn(() => true),
}))

const BACKEND = 'scene.quality.backend'
const MSAA: SettingDef = deviceSetting({
  id: 'test.msaa',
  label: 'MSAA',
  fileKeys: 'machine',
  restart: true,
  get: (settings) => settings.graphics.msaaSamples,
  set: (store, msaaSamples) => store.updateGraphicsSettings({ msaaSamples }),
  control: {
    kind: 'select',
    options: [
      { value: 4, label: '4x' },
      { value: 8, label: '8x' },
    ],
  },
})
const SECRET: SettingDef = deviceSetting({
  id: 'test.secret',
  label: 'Secret',
  fileKeys: 'machine',
  restart: true,
  get: (settings) => settings.vnas.yaatLocalCid,
  set: (store, yaatLocalCid) => store.updateVnasSettings({ yaatLocalCid }),
  control: { kind: 'text', secret: true },
})
const DEFS = [...SETTINGS, MSAA]

/** What the window's session storage holds */
let stored: Map<string, string>

/** The warnings about the stored start values; the stores' own, that this run has nothing to save to, are left out */
const startWarnings = () =>
  vi.mocked(console.warn).mock.calls.filter(([text]) => /app start|start value/.test(String(text)))

/** Loads the shared settings, as the first good read does */
const load = (renderingBackend: 'd3d11' | 'gl' = 'd3d11') =>
  useGlobalSettingsStore.setState({ renderingBackend, initialized: true })
const setBackend = (renderingBackend: 'd3d11' | 'gl') => useGlobalSettingsStore.setState({ renderingBackend })
const setMsaa = (msaaSamples: 4 | 8) => useSettingsStore.getState().updateGraphicsSettings({ msaaSamples })

/** What a page that has just been loaded makes */
function freshPage(defs: readonly SettingDef[] = DEFS) {
  const wait = createRestartWait(defs)
  wait.begin()
  return wait
}

beforeEach(() => {
  stored = new Map()
  vi.stubGlobal('sessionStorage', {
    getItem: (key: string) => stored.get(key) ?? null,
    setItem: (key: string, value: string) => stored.set(key, value),
  })
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  vi.spyOn(console, 'log').mockImplementation(() => {})
  vi.spyOn(globalSettingsApi, 'write').mockResolvedValue(undefined)
  vi.mocked(isRemoteMode).mockReturnValue(false)
  vi.mocked(isInsetContext).mockReturnValue(false)
  vi.mocked(isTauri).mockReturnValue(true)
  restartHost.mockReset().mockResolvedValue(undefined)
  useSettingsStore.getState().resetToDefaults()
  setMsaa(4)
  useGlobalSettingsStore.setState({ ...structuredClone(DEFAULT_GLOBAL_SETTINGS), initialized: false })
  takeAsKnown(DEFAULT_GLOBAL_SETTINGS)
  useRealTrafficStore.setState({
    status: 'disconnected',
    isPro: false,
    error: null,
    isPolling: false,
    pollingTimeout: null,
    isLoading: false,
  })
  vi.mocked(console.warn).mockClear()
})

afterEach(() => {
  useRealTrafficStore.getState().stopPolling()
  useUIFeedbackStore.getState().clearFeedback()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('the settings that wait for a restart', () => {
  it('are none when the loaded value differs from the default', () => {
    const wait = freshPage()
    load('gl')
    expect(wait.waitingIds()).toEqual([])
  })

  it('are those whose value differs from the one at the start, until it is put back', () => {
    const wait = freshPage()
    load('gl')
    setBackend('d3d11')
    expect(wait.waitingIds()).toEqual([BACKEND])
    setMsaa(8)
    expect(wait.waitingIds()).toEqual([BACKEND, MSAA.id])
    setBackend('gl')
    expect(wait.waitingIds()).toEqual([MSAA.id])
    setMsaa(4)
    expect(wait.waitingIds()).toEqual([])
  })

  it('take the start values also when the shared settings have loaded before', () => {
    load('gl')
    const wait = freshPage()
    expect(wait.waitingIds()).toEqual([])
    setBackend('d3d11')
    expect(wait.waitingIds()).toEqual([BACKEND])
  })

  it('leave out a changed setting that works at once', () => {
    const wait = freshPage()
    load()
    const { graphics, updateGraphicsSettings } = useSettingsStore.getState()
    updateGraphicsSettings({ enableHdr: !graphics.enableHdr })
    expect(wait.waitingIds()).toEqual([])
  })

  it('count an import and a repair like any change', async () => {
    const wait = freshPage()
    load('gl')
    await useGlobalSettingsStore.getState().setRenderingBackend('d3d11')
    expect(wait.waitingIds()).toEqual([BACKEND])
  })

  it('are the same array until one of them changes', () => {
    const wait = freshPage()
    load()
    setBackend('gl')
    const before = wait.waitingIds()
    useSettingsStore.getState().updateUISettings({ aircraftPanelWidth: 333 })
    expect(wait.waitingIds()).toBe(before)
  })
})

describe('a reload of the page', () => {
  /** Changes both settings, then loads the page again with the changed values */
  function reloadAfterChanges() {
    freshPage()
    load()
    setBackend('gl')
    setMsaa(8)
    useGlobalSettingsStore.setState({ initialized: false })
    return freshPage()
  }

  it('keeps the start values, those of settings that load later too', () => {
    const wait = reloadAfterChanges()
    expect(wait.waitingIds()).toEqual([MSAA.id])
    load('gl')
    expect(wait.waitingIds()).toEqual([BACKEND, MSAA.id])
    expect(startWarnings()).toEqual([])
  })

  it('that ends before the shared settings have loaded loses no start value', () => {
    reloadAfterChanges()
    const wait = freshPage()
    load('gl')
    expect(wait.waitingIds()).toEqual([BACKEND, MSAA.id])
  })

  it.each([
    ['no JSON', '{'],
    ['no object', '[1]'],
    ['values of another kind', JSON.stringify({ [BACKEND]: [5], [MSAA.id]: '4' })],
    ['too few values', JSON.stringify({ [BACKEND]: [], [MSAA.id]: [] })],
  ])('reads the values afresh, with a warning, when the entry holds %s', (_name, entry) => {
    freshPage()
    const [key] = stored.keys()
    stored.set(key, entry)
    const wait = freshPage()
    load('gl')
    expect(startWarnings()).not.toEqual([])
    expect(wait.waitingIds()).toEqual([])
    setBackend('d3d11')
    setMsaa(8)
    expect(wait.waitingIds()).toEqual([BACKEND, MSAA.id])

    vi.mocked(console.warn).mockClear()
    const next = freshPage()
    expect(next.waitingIds()).toEqual([BACKEND, MSAA.id])
    expect(startWarnings()).toEqual([])
  })

  it('still knows what waits when the storage refuses every call', () => {
    const refuse = () => {
      throw new Error('denied')
    }
    vi.stubGlobal('sessionStorage', { getItem: refuse, setItem: refuse })
    const wait = freshPage()
    load()
    setBackend('gl')
    expect(wait.waitingIds()).toEqual([BACKEND])
    expect(startWarnings()).not.toEqual([])
  })
})

describe('where nothing can be restarted', () => {
  it.each([
    ['a remote browser', () => vi.mocked(isRemoteMode).mockReturnValue(true)],
    ['an inset frame', () => vi.mocked(isInsetContext).mockReturnValue(true)],
  ])('nothing waits in %s, and nothing is stored', (_name, enter) => {
    enter()
    const wait = freshPage()
    load()
    setBackend('gl')
    setMsaa(8)
    expect(wait.waitingIds()).toEqual([])
    expect(stored.size).toBe(0)
  })
})

describe('a secret setting that waits for a restart', () => {
  it('keeps its start value out of session storage and waits when it is changed', () => {
    const startValue = 'secret-start-value-1234'
    useSettingsStore.getState().updateVnasSettings({ yaatLocalCid: startValue })
    freshPage([...DEFS, SECRET])
    const [key] = stored.keys()
    const held = JSON.parse(stored.get(key) ?? '{}')
    held[SECRET.id] = ['older-secret-value']
    stored.set(key, JSON.stringify(held))
    const wait = freshPage([...DEFS, SECRET])
    expect(wait.waitingIds()).toEqual([])
    expect([...stored.values()].join('\n')).not.toContain(startValue)
    expect([...stored.values()].join('\n')).not.toContain('older-secret-value')
    useSettingsStore.getState().updateVnasSettings({ yaatLocalCid: 'secret-new-value-5678' })
    expect(wait.waitingIds()).toEqual([SECRET.id])
    expect([...stored.values()].join('\n')).not.toContain('secret-new-value-5678')
  })
})

describe('restartText', () => {
  it('counts one change and several', () => {
    expect(restartText(1)).toBe('1 change waits for a restart. Restart now')
    expect(restartText(2)).toBe('2 changes wait for a restart. Restart now')
  })
})

describe('restartNow', () => {
  const feedback = () => useUIFeedbackStore.getState().feedback
  const FAILED = { message: 'Could not restart the app', type: 'error' }

  /** Lets everything that waits on no timer and no held promise end */
  const settle = () => new Promise((resolve) => setTimeout(resolve, 0))

  const chooseSource = (dataSource: 'vatsim' | 'realtraffic') =>
    useGlobalSettingsStore.setState((state) => ({
      realtraffic: { ...state.realtraffic, dataSource, licenseKey: 'RT-KEY' },
    }))

  /** RealTraffic chosen and signed in, with a server that lets the app sign out and in again */
  function signedIn(isPolling: boolean) {
    chooseSource('realtraffic')
    useRealTrafficStore.setState({ status: 'connected', isPolling })
    return {
      deauthenticate: vi.spyOn(realTrafficService, 'deauthenticate').mockResolvedValue(true),
      authenticate: vi
        .spyOn(realTrafficService, 'authenticate')
        .mockResolvedValue({ success: true, isPro: false, trafficRateLimit: 1000 }),
    }
  }

  const FAILURES: [string, () => void][] = [
    [
      'the settings cannot be saved',
      () => vi.mocked(globalSettingsApi.write).mockRejectedValue(new Error('disk full')),
    ],
    ['the host cannot restart', () => restartHost.mockRejectedValue(new Error('refused'))],
  ]

  /** Ends each save a test holds; with the waits run out, a failed test leaves no restart running for the next */
  const held: (() => void)[] = []

  /** Holds the next save until the function it gives is called */
  function holdNextSave(): () => void {
    let release: () => void = () => {}
    const slow = new Promise<void>((resolve) => {
      release = resolve
    })
    held.push(release)
    vi.mocked(globalSettingsApi.write).mockReturnValueOnce(slow)
    return release
  }

  afterEach(async () => {
    for (const release of held.splice(0)) release()
    if (vi.isFakeTimers()) await vi.advanceTimersByTimeAsync(20000)
    vi.useRealTimers()
    await settle()
    useUpdateStore.getState().reset()
  })

  it('restarts only once the latest settings are saved', async () => {
    load()
    setBackend('gl')
    const order: string[] = []
    vi.mocked(globalSettingsApi.write).mockImplementation(async () => {
      for (let turn = 0; turn < 20; turn++) await new Promise((resolve) => setTimeout(resolve, 0))
      order.push('saved')
    })
    restartHost.mockImplementation(async () => {
      order.push('restart')
    })
    await restartNow()
    expect(globalSettingsApi.write).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ renderingBackend: 'gl' }),
      { renderingBackend: 'gl' },
    )
    expect(order).toEqual(['saved', 'restart'])
    expect(feedback()).toBeNull()
  })

  it('writes nothing over settings that have not been read', async () => {
    await restartNow()
    expect(globalSettingsApi.write).not.toHaveBeenCalled()
    expect(restartHost).toHaveBeenCalledOnce()
  })

  it('says so when the restart fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    restartHost.mockRejectedValue(new Error('refused'))
    load()
    await restartNow()
    expect(feedback()).toEqual(FAILED)
  })

  it('says so, and does not restart, when the settings cannot be saved', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.mocked(globalSettingsApi.write).mockRejectedValue(new Error('disk full'))
    load()
    setBackend('gl')
    await restartNow()
    expect(restartHost).not.toHaveBeenCalled()
    expect(error).toHaveBeenCalledOnce()
    expect(feedback()).toEqual(FAILED)
  })

  it('writes a viewport change still inside its debounce', async () => {
    load()
    const viewports = useGlobalSettingsStore.getState().viewports
    const changed = { ...viewports, orbitSettings: { ...viewports.orbitSettings, distance: 4500 } }
    scheduleGlobalSync(() => {
      useGlobalSettingsStore.setState({ viewports: changed })
    })
    await restartNow()
    expect(globalSettingsApi.write).toHaveBeenCalledWith(expect.objectContaining({ viewports: changed }), {
      viewports: { orbitSettings: { distance: 4500 } },
    })
  })

  it('waits for a model update that is still saving and writes its change', async () => {
    vi.stubGlobal('window', { dispatchEvent: vi.fn() })
    load()
    const write = vi.mocked(globalSettingsApi.write)
    const release = holdNextSave()
    const updating = useGlobalSettingsStore.getState().updateMsfsModels({ textureScale: '2k' })
    for (let turn = 0; turn < 10; turn++) await Promise.resolve()
    setBackend('gl')
    const restarting = restartNow()
    for (let turn = 0; turn < 10; turn++) await Promise.resolve()
    expect(restartHost).not.toHaveBeenCalled()
    expect(write).toHaveBeenCalledOnce()
    release()
    await updating
    await restarting
    expect(write).toHaveBeenCalledTimes(2)
    expect(write.mock.calls[1]?.[0]).toEqual(
      expect.objectContaining({
        renderingBackend: 'gl',
        msfsModels: expect.objectContaining({ textureScale: '2k' }),
      }),
    )
    expect(write.mock.calls.map(([, changes]) => changes)).toEqual([
      { msfsModels: { textureScale: '2k' } },
      { renderingBackend: 'gl' },
    ])
    expect(restartHost).toHaveBeenCalledOnce()
  })

  it('gives up after 10000 ms when a model update never saves', async () => {
    vi.useFakeTimers()
    vi.stubGlobal('window', { dispatchEvent: vi.fn() })
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {})
    load()
    const { authenticate } = signedIn(true)
    const release = holdNextSave()
    const updating = useGlobalSettingsStore.getState().updateMsfsModels({ textureScale: '2k' })
    for (let turn = 0; turn < 10; turn++) await Promise.resolve()
    const restarting = restartNow()
    await vi.advanceTimersByTimeAsync(9999)
    expect(feedback()).toBeNull()
    await vi.advanceTimersByTimeAsync(1)
    await restarting
    expect(restartHost).not.toHaveBeenCalled()
    expect(feedback()).toEqual(FAILED)
    expect(authenticate).toHaveBeenCalledWith('RT-KEY')
    expect(useRealTrafficStore.getState().isPolling).toBe(true)
    expect(errors).toHaveBeenCalled()
    release()
    await updating
  })

  it('signs out, then writes, then restarts', async () => {
    load()
    const { deauthenticate } = signedIn(false)
    const order: string[] = []
    vi.mocked(globalSettingsApi.write).mockImplementation(async () => {
      order.push('write')
    })
    deauthenticate.mockImplementation(async () => {
      order.push('signOut')
      return true
    })
    restartHost.mockImplementation(async () => {
      order.push('restart')
    })
    await restartNow()
    expect(order).toEqual(['signOut', 'write', 'restart'])
  })

  it('goes on without the sign-out when that takes more than 3000 ms', async () => {
    vi.useFakeTimers()
    load()
    signedIn(true).deauthenticate.mockReturnValue(new Promise<boolean>(() => {}))
    const restarting = restartNow()
    await vi.advanceTimersByTimeAsync(2999)
    expect(globalSettingsApi.write).not.toHaveBeenCalled()
    expect(restartHost).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1)
    await restarting
    expect(globalSettingsApi.write).toHaveBeenCalledOnce()
    expect(restartHost).toHaveBeenCalledOnce()
  })

  describe.each(FAILURES)('when %s', (_name, fail) => {
    beforeEach(() => {
      vi.spyOn(console, 'error').mockImplementation(() => {})
      load()
      fail()
    })

    it.each([true, false])('signs in again, polling as before: %s', async (isPolling) => {
      const { authenticate } = signedIn(isPolling)
      await restartNow()
      await settle()
      expect(feedback()).toEqual(FAILED)
      expect(authenticate).toHaveBeenCalledExactlyOnceWith('RT-KEY')
      expect(useRealTrafficStore.getState().status).toBe('connected')
      expect(useRealTrafficStore.getState().isPolling).toBe(isPolling)
    })

    it.each(['disconnected', 'connecting'] as const)('does not sign in when it was %s', async (status) => {
      const { authenticate } = signedIn(false)
      useRealTrafficStore.setState({ status })
      await restartNow()
      await settle()
      expect(feedback()).toEqual(FAILED)
      expect(authenticate).not.toHaveBeenCalled()
    })
  })

  it('does not sign in again when another source was chosen before the failure', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    load()
    const { authenticate } = signedIn(true)
    restartHost.mockImplementationOnce(async () => {
      chooseSource('vatsim')
      throw new Error('refused')
    })
    await restartNow()
    await settle()
    expect(feedback()).toEqual(FAILED)
    expect(authenticate).not.toHaveBeenCalled()
  })

  describe('while RealTraffic signs in again after a failed restart', () => {
    let endSignIn: (result: AuthResult) => void
    let service: ReturnType<typeof signedIn>
    const signInResult: AuthResult = { success: true, isPro: false, trafficRateLimit: 1000 }

    beforeEach(async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {})
      load()
      service = signedIn(true)
      service.authenticate.mockReturnValueOnce(
        new Promise<AuthResult>((resolve) => {
          endSignIn = resolve
        }),
      )
      restartHost.mockRejectedValueOnce(new Error('refused'))
    })

    afterEach(async () => {
      endSignIn(signInResult)
      await settle()
    })

    it('a second press starts a new restart at once', async () => {
      const first = restartNow()
      await settle()
      expect(service.authenticate).toHaveBeenCalledOnce()
      expect(feedback()).toEqual(FAILED)
      const second = restartNow()
      expect(second).not.toBe(first)
      await second
      expect(restartHost).toHaveBeenCalledTimes(2)
    })

    it('a switch to another source disconnects the new session and polls nothing', async () => {
      void restartNow()
      await settle()
      expect(service.deauthenticate).toHaveBeenCalledOnce()
      chooseSource('vatsim')
      endSignIn(signInResult)
      await settle()
      expect(service.deauthenticate).toHaveBeenCalledTimes(2)
      expect(useRealTrafficStore.getState().status).toBe('disconnected')
      expect(useRealTrafficStore.getState().isPolling).toBe(false)
    })
  })

  it('logs a sign-in after a failed restart that throws', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    load()
    const failure = new Error('no answer')
    signedIn(true).authenticate.mockRejectedValueOnce(failure)
    restartHost.mockRejectedValueOnce(new Error('refused'))
    await restartNow()
    await settle()
    expect(feedback()).toEqual(FAILED)
    expect(error).toHaveBeenCalledWith('[Settings] Could not sign in to RealTraffic again:', failure)
  })

  describe('when RealTraffic is connected while model settings are still saving', () => {
    const write = () => vi.mocked(globalSettingsApi.write)
    const changeModels = (textureScale: '2k' | '512' = '2k') => {
      void useGlobalSettingsStore.getState().updateMsfsModels({ textureScale })
    }

    beforeEach(() => {
      vi.stubGlobal('window', { dispatchEvent: vi.fn() })
      load()
    })

    it('signs that session out as well before the write', async () => {
      const { deauthenticate } = signedIn(true)
      const endSave = holdNextSave()
      changeModels()
      await settle()
      const order: string[] = []
      write().mockImplementation(async () => {
        order.push('write')
      })
      deauthenticate.mockImplementation(async () => {
        order.push('signOut')
        return true
      })
      restartHost.mockImplementation(async () => {
        order.push('restart')
      })
      const restarting = restartNow()
      await settle()
      useRealTrafficStore.setState({ status: 'connected' })
      setBackend('gl')
      order.push('model save ends')
      endSave()
      await restarting
      expect(order).toEqual(['signOut', 'model save ends', 'signOut', 'write', 'restart'])
    })

    it('waits for a model update that starts during the second sign-out', async () => {
      const { deauthenticate } = signedIn(true)
      const endFirstSave = holdNextSave()
      changeModels()
      await settle()
      const restarting = restartNow()
      await settle()
      let endSignOut: (done: boolean) => void = () => {}
      deauthenticate.mockReturnValueOnce(
        new Promise<boolean>((resolve) => {
          endSignOut = resolve
        }),
      )
      useRealTrafficStore.setState({ status: 'connected' })
      endFirstSave()
      await settle()
      const endSecondSave = holdNextSave()
      changeModels('512')
      endSignOut(true)
      await settle()
      expect(write()).toHaveBeenCalledTimes(2)
      expect(restartHost).not.toHaveBeenCalled()
      setBackend('gl')
      endSecondSave()
      await restarting
      expect(write()).toHaveBeenCalledTimes(3)
      expect(restartHost).toHaveBeenCalledOnce()
    })

    it('signs out only once when no new session came', async () => {
      const { deauthenticate } = signedIn(true)
      const endSave = holdNextSave()
      changeModels()
      await settle()
      const restarting = restartNow()
      await settle()
      endSave()
      await restarting
      expect(deauthenticate).toHaveBeenCalledOnce()
      expect(restartHost).toHaveBeenCalledOnce()
    })

    it('signs in again when the wait after the second sign-out runs out', async () => {
      vi.useFakeTimers()
      vi.spyOn(console, 'error').mockImplementation(() => {})
      const { deauthenticate, authenticate } = signedIn(false)
      const endFirstSave = holdNextSave()
      changeModels()
      await vi.advanceTimersByTimeAsync(0)
      const restarting = restartNow()
      await vi.advanceTimersByTimeAsync(6000)
      deauthenticate.mockImplementationOnce(async () => {
        holdNextSave()
        changeModels('512')
        return true
      })
      useRealTrafficStore.setState({ status: 'connected', isPolling: true })
      endFirstSave()
      await vi.advanceTimersByTimeAsync(9999)
      expect(feedback()).toBeNull()
      expect(restartHost).not.toHaveBeenCalled()
      await vi.advanceTimersByTimeAsync(1)
      await restarting
      expect(deauthenticate).toHaveBeenCalledTimes(2)
      expect(restartHost).not.toHaveBeenCalled()
      expect(feedback()).toEqual(FAILED)
      expect(authenticate).toHaveBeenCalledExactlyOnceWith('RT-KEY')
      expect(useRealTrafficStore.getState().isPolling).toBe(true)
    })
  })

  it.each([
    ['connected', true],
    ['connecting', false],
    ['error', false],
  ] as const)('leaves a sign-in of the user alone that is %s when the restart fails', async (status, isPolling) => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    load()
    const { authenticate } = signedIn(true)
    restartHost.mockImplementationOnce(async () => {
      useRealTrafficStore.setState({ status, isPolling })
      throw new Error('refused')
    })
    await restartNow()
    await settle()
    expect(feedback()).toEqual(FAILED)
    expect(authenticate).not.toHaveBeenCalled()
    expect(useRealTrafficStore.getState().status).toBe(status)
    expect(useRealTrafficStore.getState().isPolling).toBe(isPolling)
  })

  it('signs in again after a failed restart when the settings were never read', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const { authenticate } = signedIn(true)
    restartHost.mockRejectedValueOnce(new Error('refused'))
    await restartNow()
    await settle()
    expect(globalSettingsApi.write).not.toHaveBeenCalled()
    expect(feedback()).toEqual(FAILED)
    expect(authenticate).toHaveBeenCalledWith('RT-KEY')
    expect(useRealTrafficStore.getState().isPolling).toBe(true)
  })

  it('leaves the update store alone when the restart fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    useUpdateStore.setState({ status: 'ready', error: null })
    const updateState = useUpdateStore.getState()
    load()
    restartHost.mockRejectedValueOnce(new Error('refused'))
    await restartNow()
    expect(useUpdateStore.getState()).toEqual(updateState)
    expect(feedback()).toEqual(FAILED)
  })

  it('joins a second press to the one running and tries again after a failure', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    load()
    setBackend('gl')
    const release = holdNextSave()
    restartHost.mockRejectedValueOnce(new Error('refused'))
    const first = restartNow()
    const second = restartNow()
    expect(second).toBe(first)
    release()
    await first
    await second
    expect(globalSettingsApi.write).toHaveBeenCalledOnce()
    expect(restartHost).toHaveBeenCalledOnce()
    expect(feedback()).toEqual(FAILED)
    useUIFeedbackStore.getState().clearFeedback()
    setBackend('d3d11')
    restartHost.mockResolvedValueOnce(undefined)
    await restartNow()
    expect(globalSettingsApi.write).toHaveBeenCalledTimes(2)
    expect(restartHost).toHaveBeenCalledTimes(2)
    expect(feedback()).toBeNull()
  })
})
