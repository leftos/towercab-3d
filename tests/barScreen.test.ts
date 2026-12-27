import { beforeEach, describe, expect, it } from 'vitest'
import { useUIFeedbackStore } from '@/stores/uiFeedbackStore'

describe('the screens opened from the controls bar', () => {
  const { openBarScreen, closeBarScreen, toggleBarSettings } = useUIFeedbackStore.getState()
  const open = () => useUIFeedbackStore.getState().barScreen

  beforeEach(closeBarScreen)

  it('opening Mods and Scenery closes Settings, and the other way round', () => {
    openBarScreen('settings')
    openBarScreen('mods')
    expect(open()).toBe('mods')
    openBarScreen('settings')
    expect(open()).toBe('settings')
  })

  it('the Settings button closes Settings when it is open, and else opens it in place of Mods and Scenery', () => {
    openBarScreen('mods')
    toggleBarSettings()
    expect(open()).toBe('settings')
    toggleBarSettings()
    expect(open()).toBeNull()
  })
})
