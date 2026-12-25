import { beforeEach, describe, expect, it } from 'vitest'
import { useUIFeedbackStore } from '@/stores/uiFeedbackStore'

const store = () => useUIFeedbackStore.getState()

describe('isInputBlocked', () => {
  beforeEach(() =>
    useUIFeedbackStore.setState({ isCommandInputActive: false, openModalCount: 0, isSettingsFocused: false }),
  )

  it('is false with no command, modal or settings focus', () => {
    expect(store().isInputBlocked()).toBe(false)
  })

  it('is true while a command is typed', () => {
    store().setCommandInputActive(true)
    expect(store().isInputBlocked()).toBe(true)
    store().setCommandInputActive(false)
    expect(store().isInputBlocked()).toBe(false)
  })

  it('is true until the last open modal closes', () => {
    store().pushModal()
    store().pushModal()
    store().popModal()
    expect(store().isInputBlocked()).toBe(true)
    store().popModal()
    expect(store().isInputBlocked()).toBe(false)
  })

  it('is true while the settings drawer has the focus', () => {
    store().setSettingsFocused(true)
    expect(store().isInputBlocked()).toBe(true)
    store().setSettingsFocused(false)
    expect(store().isInputBlocked()).toBe(false)
  })
})
