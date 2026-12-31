import { expect, it, vi } from 'vitest'
import { useSettingsStore } from '@/stores/settingsStore'
import { DEFAULT_SETTINGS } from '@/types/settings'

// The persist middleware attaches `persist` only when `window.localStorage` exists at store creation.
const stored = vi.hoisted(() => {
  const items = new Map<string, string>()
  const localStorage = {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => items.set(key, value),
    removeItem: (key: string) => items.delete(key),
  }
  const window = { localStorage, dispatchEvent: () => true }
  Object.defineProperty(globalThis, 'window', { value: window, configurable: true, writable: true })
  return items
})

it('gives a stored version 54 state the binoculars at 7 times, and leaves its other camera settings', async () => {
  const { binocularStrength: _new, ...camera } = structuredClone(DEFAULT_SETTINGS.camera)
  const state = { ...structuredClone(DEFAULT_SETTINGS), camera: { ...camera, cameraSpeed: 9 } }
  stored.set('settings-store', JSON.stringify({ state, version: 54 }))
  await useSettingsStore.persist.rehydrate()
  expect(useSettingsStore.getState().camera).toEqual({ ...DEFAULT_SETTINGS.camera, cameraSpeed: 9 })
})
