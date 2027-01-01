import { describe, expect, it, vi } from 'vitest'
import { withVisibleFog } from '@/stores/fogSettingsMigration'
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

const weather = () => useSettingsStore.getState().weather

function expectNoOldKeys(value: object): void {
  expect(value).not.toHaveProperty('showBabylonFog')
  expect(value).not.toHaveProperty('cloudOpacity')
}

describe('withVisibleFog', () => {
  it.each([false, true])('brings an old %s over under the new name', (value) => {
    expect(withVisibleFog({ showBabylonFog: value, showClouds: false })).toEqual({ showFog: value, showClouds: false })
  })

  it.each([false, true])('keeps the new key at %s over the old one', (value) => {
    expect(withVisibleFog({ showFog: value, showBabylonFog: !value })).toEqual({ showFog: value })
  })

  it('takes cloudOpacity out', () => {
    expect(withVisibleFog({ cloudOpacity: 0.4, showClouds: true })).toEqual({ showClouds: true })
  })

  it('leaves a group with neither key as it is', () => {
    expect(withVisibleFog({ showClouds: false, fogIntensity: 1.5 })).toEqual({ showClouds: false, fogIntensity: 1.5 })
  })

  it.each([undefined, null])('gives %s back as it is', (group) => {
    expect(withVisibleFog(group)).toBe(group)
  })
})

it('loads a stored version 53 state with its fog setting under the new name', async () => {
  const { showFog: _new, ...rest } = structuredClone(DEFAULT_SETTINGS.weather)
  const old = { ...rest, showBabylonFog: false, cloudOpacity: 0.4 }
  stored.set(
    'settings-store',
    JSON.stringify({ state: { ...structuredClone(DEFAULT_SETTINGS), weather: old }, version: 53 }),
  )
  await useSettingsStore.persist.rehydrate()
  const persisted = JSON.parse(stored.get('settings-store') ?? '{}')
  expect(persisted.version).toBe(56)
  expect(persisted.state.weather.showFog).toBe(false)
  expectNoOldKeys(persisted.state.weather)
  expect(weather().showFog).toBe(false)
  expectNoOldKeys(weather())
})

it('imports a grouped file with the old fog key', () => {
  useSettingsStore.getState().resetToDefaults()
  expect(useSettingsStore.getState().importSettings(JSON.stringify({ weather: { showBabylonFog: false } }))).toBe(true)
  expect(weather().showFog).toBe(false)
  expectNoOldKeys(weather())
})
