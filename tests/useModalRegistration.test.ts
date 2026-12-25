import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

/** Mounts the hook without a DOM: effects run at once and keep their cleanups. */
const react = vi.hoisted(() => ({ cleanups: [] as (() => void)[] }))

vi.mock('react', () => ({
  useEffect: (effect: () => () => void) => {
    react.cleanups.push(effect())
  },
}))

import { useModalRegistration } from '@/hooks/useModalRegistration'
import { useUIFeedbackStore } from '@/stores/uiFeedbackStore'

function unmount(): void {
  for (const cleanup of react.cleanups.splice(0)) cleanup()
}

function press(key: string): void {
  window.dispatchEvent(Object.assign(new Event('keydown'), { key }))
}

describe('useModalRegistration', () => {
  beforeEach(() => {
    vi.stubGlobal('window', new EventTarget())
  })

  afterEach(() => {
    unmount()
    vi.unstubAllGlobals()
  })

  it('blocks the shortcuts under the modal while it is open, and only then', () => {
    const { isInputBlocked } = useUIFeedbackStore.getState()
    useModalRegistration(() => {})
    expect(isInputBlocked()).toBe(true)

    unmount()
    expect(isInputBlocked()).toBe(false)
  })

  it('leaves a modal opened under it on the stack', () => {
    useUIFeedbackStore.getState().pushModal()
    useModalRegistration(() => {})
    unmount()
    expect(useUIFeedbackStore.getState().openModalCount).toBe(1)
    useUIFeedbackStore.getState().popModal()
  })

  it('closes on Escape, not on another key, and no longer once closed', () => {
    const onClose = vi.fn()
    useModalRegistration(onClose)
    press('a')
    expect(onClose).not.toHaveBeenCalled()
    press('Escape')
    expect(onClose).toHaveBeenCalledTimes(1)

    unmount()
    press('Escape')
    expect(onClose).toHaveBeenCalledTimes(1)
  })
})
