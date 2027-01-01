import { afterEach, expect, it, vi } from 'vitest'

/** The desktop app's page before its modules load, which read it */
const tauri = vi.hoisted(() => {
  const listeners = { addEventListener: () => {}, removeEventListener: () => {} }
  const localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} }
  const location = { search: '', href: 'http://localhost/', origin: 'http://localhost' }
  globalThis.window = { ...listeners, location, localStorage, __TAURI__: {} } as unknown as Window & typeof globalThis
  Object.assign(globalThis, { localStorage })
  return { listening: new Set<(event: { payload: unknown }) => void>() }
})

vi.mock('@tauri-apps/api/event', () => ({
  listen: async (event: string, handler: (event: { payload: unknown }) => void) => {
    if (event === 'model-cache-generation') tauri.listening.add(handler)
    return () => tauri.listening.delete(handler)
  },
}))
vi.mock('react', async (importOriginal) => {
  const { reactFake } = await import('@/hooks/hookRenderer.testing')
  return {
    ...(await importOriginal<typeof import('react')>()),
    ...reactFake,
    useCallback: (callback: unknown) => callback,
  }
})
vi.mock('zustand', async () => {
  const { createStore } = await import('zustand/vanilla')
  const make = (init: Parameters<typeof createStore>[0]) => {
    const store = createStore(init)
    return Object.assign((select: (state: unknown) => unknown = (state) => state) => select(store.getState()), store)
  }
  return { createStore, create: (init?: Parameters<typeof createStore>[0]) => (init ? make(init) : make) }
})
vi.mock('@/hooks/useTabletDockBehavior', () => ({ useTabletDockBehavior: () => {} }))
vi.mock('@/hooks/useSceneryOfferGate', () => ({ useSceneryOfferGate: () => false }))
vi.mock('@/hooks/usePresenceWebSocket', () => ({ usePresenceWebSocket: () => {} }))
vi.mock('@/hooks/useVnasEvents', () => ({ useVnasEvents: () => {}, startVatsimFeed: () => {} }))
vi.mock('@/hooks/useAircraftInterpolation', () => ({ useAircraftInterpolation: () => {} }))
vi.mock('@/hooks/useRemoteObservations', () => ({
  useRemoteObservations: () => {},
  requestRemoteAirportChange: () => {},
}))
vi.mock('@/hooks/useRemoteVnasSubscription', () => ({ useRemoteVnasSubscription: () => {} }))
vi.mock('@/hooks/useAirportSyncListener', () => ({ useAirportSyncListener: () => {} }))
vi.mock('@/hooks/useVnasSubscription', () => ({ useVnasSubscription: () => {} }))
vi.mock('@/services/SettingsSharedWorkerService', () => ({ settingsSharedWorkerService: { initialize: () => {} } }))
vi.mock('@/services/RealTrafficService', () => ({ realTrafficService: { deauthenticate: async () => {} } }))
vi.mock('@/utils/fileLogger', () => ({ stopFileLogging: async () => {} }))
vi.mock('@/stores/globalSettingsStore', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/stores/globalSettingsStore')>()),
  initializeGlobalSettings: () => new Promise<void>(() => {}), // the loading steps are not under test
}))

import App from '@/App'
import { hookState } from '@/hooks/hookRenderer.testing'
import { MSFSModelConversionService } from '@/services/MSFSModelConversionService'

afterEach(() => {
  hookState.unmount()
  hookState.reset()
  vi.restoreAllMocks()
})

it('hands the host numbers of its model cache on while the app is mounted, over one listener', async () => {
  const hostGeneration = vi.spyOn(MSFSModelConversionService, 'hostGeneration').mockImplementation(() => {})
  hookState.begin()
  App()
  hookState.runEffects()
  await vi.waitFor(() => expect(tauri.listening.size).toBe(1))

  for (const handler of tauri.listening) handler({ payload: { generation: 7 } })
  expect(hostGeneration.mock.calls).toEqual([[7]])

  hookState.unmount()
  expect(tauri.listening.size).toBe(0)
})
