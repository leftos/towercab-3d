import { beforeEach, describe, expect, it, vi } from 'vitest'

/** A Tauri-shaped window before the store modules load; see vnasStore.subscribe.test.ts. */
const { invokeMock } = vi.hoisted(() => {
  const invoke = vi.fn()
  globalThis.window = { __TAURI_INTERNALS__: { invoke } } as unknown as Window & typeof globalThis
  return { invokeMock: invoke }
})

/** Cuts the aircraftTimelineStore → viewportStore → airportStore → vnasStore cycle; see vnasStore.subscribe.test.ts. */
vi.mock('../src/renderer/stores/airportStore', () => ({
  useAirportStore: { getState: () => ({ currentAirport: null }) },
}))

import { useVnasStore } from '../src/renderer/stores/vnasStore'
import type { VnasStatus } from '../src/renderer/types/vnas'

const REFUSAL = 'Already connected to vNAS. Disconnect before signing in again.'

const SESSION_END: VnasStatus['lastSessionEnd'] = { reason: 'ended', forcible: false }

function startFrom(state: VnasStatus['state']): void {
  useVnasStore.setState((store) => ({ status: { ...store.status, state, error: null, lastSessionEnd: SESSION_END } }))
}

describe('vnasStore.startAuth when the host refuses', () => {
  beforeEach(() => {
    invokeMock.mockReset()
    invokeMock.mockImplementation(async (command: string) => {
      if (command === 'vnas_start_auth') {
        throw REFUSAL
      }
      return null
    })
  })

  it.each(['connecting', 'joiningSession', 'waitingForSession', 'subscribing', 'connected'] as const)(
    'keeps the %s state and the last session end',
    async (state) => {
      startFrom(state)

      await expect(useVnasStore.getState().startAuth('live')).rejects.toBe(REFUSAL)

      const status = useVnasStore.getState().status
      expect(status.state).toBe(state)
      expect(status.error).toMatch(new RegExp(`\\w: ${REFUSAL}$`))
      expect(status.lastSessionEnd).toBe(SESSION_END)
    }
  )

  it.each(['disconnected', 'authenticating'] as const)('leaves %s as disconnected', async (state) => {
    startFrom(state)

    await expect(useVnasStore.getState().startAuth('live')).rejects.toBe(REFUSAL)

    const status = useVnasStore.getState().status
    expect(status.state).toBe('disconnected')
    expect(status.error).toMatch(new RegExp(`\\w: ${REFUSAL}$`))
    expect(status.lastSessionEnd).toBeNull()
  })
})
