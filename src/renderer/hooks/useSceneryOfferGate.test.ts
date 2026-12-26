import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { StateCreator } from 'zustand/vanilla'

/** The real stores, read without React's subscription */
vi.mock('zustand', async () => {
  const { createStore } = await import('zustand/vanilla')
  const bind = (init: StateCreator<unknown>) => {
    const api = createStore<unknown>()(init)
    return Object.assign((selector: (state: unknown) => unknown) => selector(api.getState()), api)
  }
  return { create: (init?: StateCreator<unknown>) => (init ? bind(init) : bind) }
})
vi.mock('@/utils/deviceDetection', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/utils/deviceDetection')>()),
  isTouchDevice: () => false,
}))

import { useSceneryOfferGate } from '@/hooks/useSceneryOfferGate'
import { useAirportStore } from '@/stores/airportStore'
import { useTowerPositioningStore } from '@/stores/towerPositioningStore'
import { useUIFeedbackStore } from '@/stores/uiFeedbackStore'

const prompts = { isTokenPromptOpen: false, isTouchCommandOpen: false }

/** The gate calls only store hooks, so it runs outside a component here */
const gate = (changed: Partial<typeof prompts> = {}) => useSceneryOfferGate({ ...prompts, ...changed })

function nothingOpen(): void {
  useUIFeedbackStore.setState({ openModalCount: 0, barScreen: null, isCommandInputActive: false })
  useTowerPositioningStore.setState({ isActive: false })
  useAirportStore.setState({ isAirportSelectorOpen: false })
}

beforeEach(nothingOpen)

describe('useSceneryOfferGate', () => {
  it('is clear with nothing open', () => {
    expect(gate()).toBe(true)
  })

  it.each<[string, () => boolean]>([
    [
      'an open modal',
      () => {
        useUIFeedbackStore.getState().pushModal()
        return gate()
      },
    ],
    [
      'the command input',
      () => {
        useUIFeedbackStore.getState().setCommandInputActive(true)
        return gate()
      },
    ],
    [
      'the positioning wizard',
      () => {
        useTowerPositioningStore.setState({ isActive: true })
        return gate()
      },
    ],
    ['the token prompt', () => gate({ isTokenPromptOpen: true })],
    ['the touch command input', () => gate({ isTouchCommandOpen: true })],
  ])('is held back by %s, and clear again after', (_name, held) => {
    expect(held()).toBe(false)

    nothingOpen()

    expect(gate()).toBe(true)
  })
})
