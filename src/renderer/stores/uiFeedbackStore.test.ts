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

describe('the request to open the keyboard cheatsheet', () => {
  it('holds until it is acknowledged', () => {
    expect(store().cheatsheetOpenRequested).toBe(false)
    store().requestOpenCheatsheet()
    expect(store().cheatsheetOpenRequested).toBe(true)
    store().acknowledgeOpenCheatsheet()
    expect(store().cheatsheetOpenRequested).toBe(false)
  })
})

describe('the settings transfer requests', () => {
  beforeEach(() => {
    useUIFeedbackStore.setState({ settingsTransferRequested: null, settingsTransferMessage: null })
  })

  it('holds the import or export asked for until it is acknowledged', () => {
    store().requestSettingsTransfer('import')
    expect(store().settingsTransferRequested).toBe('import')
    store().acknowledgeSettingsTransfer()
    expect(store().settingsTransferRequested).toBeNull()

    store().requestSettingsTransfer('export')
    expect(store().settingsTransferRequested).toBe('export')
  })

  it('holds the message of the last transfer until it is replaced or cleared', () => {
    const success = { kind: 'success', text: 'Settings imported successfully!' } as const
    store().showSettingsTransferMessage(success)
    expect(store().settingsTransferMessage).toEqual(success)
    store().showSettingsTransferMessage(null)
    expect(store().settingsTransferMessage).toBeNull()
  })
})
