import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  defaultBuildingEffects,
  defaultWeatherQuality,
  SETTINGS_PRESETS,
  useSettingsStore,
} from '@/stores/settingsStore'
import { DEFAULT_SETTINGS } from '@/types/settings'
import { deviceSettingsPreset } from '@/utils/deviceDetection'

// The persist middleware attaches `persist` (and its migrate option) only when `window.localStorage` exists at store creation.
const storageState = vi.hoisted(() => {
  const items = new Map<string, string>()
  const storage: Storage = {
    getItem: (key) => items.get(key) ?? null,
    setItem: (key, value) => {
      items.set(key, String(value))
    },
    removeItem: (key) => {
      items.delete(key)
    },
    clear: () => items.clear(),
    key: (index) => [...items.keys()][index] ?? null,
    get length() {
      return items.size
    },
  }
  Object.defineProperty(globalThis, 'window', { value: { localStorage: storage }, configurable: true, writable: true })
  return { items, storage }
})

interface DeviceStub {
  userAgent: string
  maxTouchPoints: number
  hardwareConcurrency: number
  innerWidth: number
  touch: boolean
  /** Whether the page runs inside the Tauri desktop app */
  tauri?: boolean
}

const DESKTOP: DeviceStub = {
  userAgent:
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0 Safari/537.36',
  maxTouchPoints: 0,
  hardwareConcurrency: 16,
  innerWidth: 1920,
  touch: false,
}

const IPAD: DeviceStub = {
  userAgent:
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15',
  maxTouchPoints: 5,
  hardwareConcurrency: 8,
  innerWidth: 1366,
  touch: true,
}

const IPAD_MINI: DeviceStub = {
  ...IPAD,
  innerWidth: 744,
}

const OLD_IPAD: DeviceStub = {
  userAgent: 'Mozilla/5.0 (iPad; CPU OS 12_5 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148',
  maxTouchPoints: 5,
  hardwareConcurrency: 4,
  innerWidth: 768,
  touch: true,
}

const LOW_POWER_IPAD: DeviceStub = {
  ...IPAD,
  hardwareConcurrency: 2,
}

const ANDROID_TABLET: DeviceStub = {
  userAgent:
    'Mozilla/5.0 (Linux; Android 14; SM-X710) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0 Safari/537.36',
  maxTouchPoints: 5,
  hardwareConcurrency: 8,
  innerWidth: 1340,
  touch: true,
}

const MAC: DeviceStub = {
  userAgent:
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0 Safari/537.36',
  maxTouchPoints: 0,
  hardwareConcurrency: 16,
  innerWidth: 1920,
  touch: false,
}

const PHONE: DeviceStub = {
  userAgent:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
  maxTouchPoints: 5,
  hardwareConcurrency: 6,
  innerWidth: 390,
  touch: true,
}

const LOW_END_TABLET: DeviceStub = {
  userAgent:
    'Mozilla/5.0 (Linux; Android 13; SM-X200) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0 Safari/537.36',
  maxTouchPoints: 5,
  hardwareConcurrency: 2,
  innerWidth: 1340,
  touch: true,
}

const TOUCH_LAPTOP: DeviceStub = {
  userAgent: DESKTOP.userAgent,
  maxTouchPoints: 10,
  hardwareConcurrency: 8,
  innerWidth: 1920,
  touch: true,
}

function stubDevice(device: DeviceStub): void {
  vi.stubGlobal('navigator', {
    userAgent: device.userAgent,
    maxTouchPoints: device.maxTouchPoints,
    hardwareConcurrency: device.hardwareConcurrency,
    platform: device.userAgent.includes('Macintosh') ? 'MacIntel' : 'Win32',
  })
  vi.stubGlobal('window', {
    innerWidth: device.innerWidth,
    localStorage: storageState.storage,
    ...(device.touch ? { ontouchstart: null } : {}),
    ...(device.tauri ? { __TAURI__: {} } : {}),
  })
}

/** A settings state as version 38 persisted it: no `weather.stageQuality` */
function v38State(): Record<string, unknown> {
  const { stageQuality: _dropped, ...weather } = DEFAULT_SETTINGS.weather
  return { ...structuredClone(DEFAULT_SETTINGS), weather: { ...weather, fogIntensity: 1.6 } }
}

/** A settings state as version 39 persisted it: no `cesium.buildingEffects` */
function v39State(): Record<string, unknown> {
  const { buildingEffects: _dropped, ...cesium } = DEFAULT_SETTINGS.cesium
  return { ...structuredClone(DEFAULT_SETTINGS), cesium: { ...cesium, terrainQuality: 2 } }
}

function migrate(state: unknown, version: number): typeof DEFAULT_SETTINGS {
  const migrateFn = useSettingsStore.persist.getOptions().migrate
  if (!migrateFn) throw new Error('settings store has no migrate function')
  return migrateFn(state, version) as typeof DEFAULT_SETTINGS
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('deviceSettingsPreset', () => {
  it.each([
    ['a desktop', 'desktop', DESKTOP],
    ['an iPad', 'ipad', IPAD],
    ['an iPad mini', 'ipad', IPAD_MINI],
    ['an old iPad', 'ipad', OLD_IPAD],
    ['a low-power iPad', 'ipad', LOW_POWER_IPAD],
    ['a phone', 'mobile', PHONE],
    ['a low-end touch tablet', 'mobile', LOW_END_TABLET],
    ['an Android tablet', 'mobile', ANDROID_TABLET],
    ['a touch laptop', 'ipad', TOUCH_LAPTOP],
    ['a Mac without touch', 'desktop', MAC],
  ] as const)('maps %s to the %s preset', (_name, expected, device) => {
    stubDevice(device)
    expect(deviceSettingsPreset()).toBe(expected)
  })
})

describe('defaultWeatherQuality', () => {
  it.each([
    ['an iPad', 'ipad', IPAD],
    ['a phone', 'mobile', PHONE],
  ] as const)('stays High in the desktop app on %s', (_name, deviceClass, device) => {
    stubDevice({ ...device, tauri: true })
    expect(deviceSettingsPreset()).toBe(deviceClass)
    expect(defaultWeatherQuality()).toBe('high')
  })

  it.each([
    ['a desktop', 'high', DESKTOP],
    ['an iPad', 'medium', IPAD],
    ['a phone', 'low', PHONE],
  ] as const)('gives a remote browser on %s the %s preset', (_name, expected, device) => {
    stubDevice(device)
    expect(defaultWeatherQuality()).toBe(expected)
  })
})

describe('defaultBuildingEffects', () => {
  it.each([
    ['an iPad', IPAD],
    ['a phone', PHONE],
  ] as const)('stays Full in the desktop app on %s', (_name, device) => {
    stubDevice({ ...device, tauri: true })
    expect(deviceSettingsPreset()).not.toBe('desktop')
    expect(defaultBuildingEffects()).toBe('full')
  })

  it.each([
    ['a desktop', 'full', DESKTOP],
    ['an iPad', 'reduced', IPAD],
    ['a phone', 'reduced', PHONE],
  ] as const)('gives a remote browser on %s the %s preset', (_name, expected, device) => {
    stubDevice(device)
    expect(defaultBuildingEffects()).toBe(expected)
  })
})

describe('SETTINGS_PRESETS weather quality', () => {
  it('gives desktop High, iPad Medium and phones Low', () => {
    expect(SETTINGS_PRESETS.desktop.weather.stageQuality).toBe('high')
    expect(SETTINGS_PRESETS.ipad.weather.stageQuality).toBe('medium')
    expect(SETTINGS_PRESETS.mobile.weather.stageQuality).toBe('low')
  })
})

describe('SETTINGS_PRESETS building effects', () => {
  it('gives desktop Full, iPad and phones Reduced', () => {
    expect(SETTINGS_PRESETS.desktop.cesium?.buildingEffects).toBe('full')
    expect(SETTINGS_PRESETS.ipad.cesium?.buildingEffects).toBe('reduced')
    expect(SETTINGS_PRESETS.mobile.cesium?.buildingEffects).toBe('reduced')
  })
})

describe('applyPreset', () => {
  it('sets the iPad weather quality and keeps the other weather settings', () => {
    useSettingsStore.getState().updateWeatherSettings({ stageQuality: 'high', fogIntensity: 1.7, showClouds: false })
    useSettingsStore.getState().applyPreset('ipad')
    const { weather } = useSettingsStore.getState()
    expect(weather.stageQuality).toBe('medium')
    expect(weather.fogIntensity).toBe(1.7)
    expect(weather.showClouds).toBe(false)
  })
})

describe('resetToDefaults', () => {
  it('resets the weather quality to the device default in a remote browser', () => {
    stubDevice(IPAD)
    useSettingsStore.getState().updateWeatherSettings({ stageQuality: 'high', fogIntensity: 1.7 })
    useSettingsStore.getState().resetToDefaults()
    const { weather } = useSettingsStore.getState()
    expect(weather.stageQuality).toBe('medium')
    expect(weather.fogIntensity).toBe(DEFAULT_SETTINGS.weather.fogIntensity)
  })

  it('resets the building effects to the device default in a remote browser', () => {
    stubDevice(IPAD)
    useSettingsStore.getState().updateCesiumSettings({ buildingEffects: 'full' })
    useSettingsStore.getState().resetToDefaults()
    expect(useSettingsStore.getState().cesium.buildingEffects).toBe('reduced')
  })
})

describe('applyPreset building effects', () => {
  it.each(['desktop', 'ipad', 'mobile'] as const)(
    'leaves show3DBuildings as the user set it when applying the %s preset',
    (preset) => {
      useSettingsStore.getState().updateCesiumSettings({ show3DBuildings: true })
      useSettingsStore.getState().applyPreset(preset)
      expect(useSettingsStore.getState().cesium.show3DBuildings).toBe(true)

      useSettingsStore.getState().updateCesiumSettings({ show3DBuildings: false })
      useSettingsStore.getState().applyPreset(preset)
      expect(useSettingsStore.getState().cesium.show3DBuildings).toBe(false)
    },
  )
})

describe('settings migration to version 39', () => {
  it('defaults new installs to High', () => {
    expect(DEFAULT_SETTINGS.weather.stageQuality).toBe('high')
  })

  it.each([
    ['a desktop', 'high', DESKTOP],
    ['an iPad', 'medium', IPAD],
    ['a phone', 'low', PHONE],
  ] as const)('gives a version 38 install on %s the %s weather quality', (_name, expected, device) => {
    stubDevice(device)
    const migrated = migrate(v38State(), 38)
    expect(migrated.weather.stageQuality).toBe(expected)
    expect(migrated.weather.fogIntensity).toBe(1.6)
  })

  it('keeps High for a touch-screen desktop in the desktop app', () => {
    stubDevice({ ...TOUCH_LAPTOP, tauri: true })
    expect(deviceSettingsPreset()).toBe('ipad')
    expect(migrate(v38State(), 38).weather.stageQuality).toBe('high')
  })

  it('leaves a version 39 weather quality alone', () => {
    stubDevice(PHONE)
    const state = {
      ...structuredClone(DEFAULT_SETTINGS),
      weather: { ...DEFAULT_SETTINGS.weather, stageQuality: 'high' },
    }
    expect(migrate(state, 39).weather.stageQuality).toBe('high')
  })
})

describe('settings migration to version 40', () => {
  it.each([
    ['a desktop', 'full', DESKTOP],
    ['an iPad', 'reduced', IPAD],
    ['a phone', 'reduced', PHONE],
  ] as const)('gives a version 39 install on %s the %s building effects', (_name, expected, device) => {
    stubDevice(device)
    const migrated = migrate(v39State(), 39)
    expect(migrated.cesium.buildingEffects).toBe(expected)
    expect(migrated.cesium.terrainQuality).toBe(2)
  })

  it('keeps Full for a touch-screen desktop in the desktop app', () => {
    stubDevice({ ...TOUCH_LAPTOP, tauri: true })
    expect(deviceSettingsPreset()).toBe('ipad')
    expect(migrate(v39State(), 39).cesium.buildingEffects).toBe('full')
  })

  it("leaves a version 40 user's building effects alone", () => {
    stubDevice(PHONE)
    const state = {
      ...structuredClone(DEFAULT_SETTINGS),
      cesium: { ...DEFAULT_SETTINGS.cesium, buildingEffects: 'full' },
    }
    expect(migrate(state, 40).cesium.buildingEffects).toBe('full')
  })
})

describe('settings migration to version 12 tile cache', () => {
  function v11State(inMemoryTileCacheSize: unknown): Record<string, unknown> {
    return {
      ...structuredClone(DEFAULT_SETTINGS),
      memory: { ...DEFAULT_SETTINGS.memory, inMemoryTileCacheSize },
    }
  }

  it.each([
    ['abc', 'abc'],
    [499, 499],
    [500, 2000],
  ] as const)('turns a version 11 tile cache size of %s into %s', (stored, expected) => {
    stubDevice(IPAD)
    expect(migrate(v11State(stored), 11).memory.inMemoryTileCacheSize).toBe(expected)
  })
})

describe('weather quality validation to version 41', () => {
  const INVALID = [undefined, null, 7, 'ultra', 'constructor', '__proto__'] as const

  function storedWeather(stageQuality: unknown): Record<string, unknown> {
    const weather: Record<string, unknown> = { ...structuredClone(DEFAULT_SETTINGS.weather) }
    if (stageQuality === undefined) {
      delete weather.stageQuality
    } else {
      weather.stageQuality = stageQuality
    }
    return weather
  }

  const v40State = (stageQuality: unknown) => ({
    ...structuredClone(DEFAULT_SETTINGS),
    weather: storedWeather(stageQuality),
  })
  const importWeather = (stageQuality: unknown) => JSON.stringify({ weather: storedWeather(stageQuality) })

  it.each(['low', 'medium', 'high'] as const)('keeps a stored %s weather quality on an iPad', (quality) => {
    stubDevice(IPAD)
    expect(migrate(v40State(quality), 40).weather.stageQuality).toBe(quality)
    expect(useSettingsStore.getState().importSettings(importWeather(quality))).toBe(true)
    expect(useSettingsStore.getState().weather.stageQuality).toBe(quality)
  })

  it.each(INVALID)('gives an iPad Medium for a stored weather quality of %s', (stored) => {
    stubDevice(IPAD)
    expect(migrate(v40State(stored), 40).weather.stageQuality).toBe('medium')
    expect(useSettingsStore.getState().importSettings(importWeather(stored))).toBe(true)
    expect(useSettingsStore.getState().weather.stageQuality).toBe('medium')
  })

  it.each(INVALID)('gives the desktop app High for a stored weather quality of %s', (stored) => {
    stubDevice({ ...IPAD, tauri: true })
    expect(migrate(v40State(stored), 40).weather.stageQuality).toBe('high')
    expect(useSettingsStore.getState().importSettings(importWeather(stored))).toBe(true)
    expect(useSettingsStore.getState().weather.stageQuality).toBe('high')
  })

  it('leaves the weather settings alone on an import without a weather group', () => {
    stubDevice(IPAD)
    useSettingsStore.getState().updateWeatherSettings({ stageQuality: 'low' })
    expect(useSettingsStore.getState().importSettings(JSON.stringify({ cesium: { terrainQuality: 2 } }))).toBe(true)
    expect(useSettingsStore.getState().weather.stageQuality).toBe('low')
  })
})

describe('settings migration to version 42 inset terrain and cache', () => {
  type StoredInset = Partial<typeof DEFAULT_SETTINGS.graphics.insetGraphics>

  function groupedState(insetGraphics?: StoredInset): Record<string, unknown> {
    const { insetGraphics: _dropped, ...graphics } = structuredClone(DEFAULT_SETTINGS.graphics)
    return {
      ...structuredClone(DEFAULT_SETTINGS),
      graphics: insetGraphics ? { ...graphics, insetGraphics } : graphics,
    }
  }

  const storedInset = (overrides: StoredInset): StoredInset => ({
    ...DEFAULT_SETTINGS.graphics.insetGraphics,
    ...overrides,
  })

  it('defaults new installs to Match Main', () => {
    expect(DEFAULT_SETTINGS.graphics.insetGraphics).toMatchObject({ terrain: 'match', cache: 'match' })
  })

  it.each([
    ['a version 41 state with low and minimal', 41, groupedState(storedInset({ terrain: 'low', cache: 'minimal' }))],
    [
      'a version 41 state with medium and standard',
      41,
      groupedState(storedInset({ terrain: 'medium', cache: 'standard' })),
    ],
    ['a version 41 state without inset settings', 41, groupedState()],
    ['a version 1 flat state', 1, { cesiumIonToken: '', terrainQuality: 2 }],
    ['a version 31 performance mode state', 31, groupedState(storedInset({ enabled: false }))],
  ] as const)('moves %s to Match Main', (_name, version, state) => {
    stubDevice(DESKTOP)
    const { insetGraphics } = migrate(state, version).graphics
    expect(insetGraphics).toMatchObject({ terrain: 'match', cache: 'match' })
  })

  it('leaves the other inset settings alone', () => {
    stubDevice(DESKTOP)
    const stored = storedInset({ buildings: true, msaa: 'medium', terrain: 'low', cache: 'minimal' })
    expect(migrate(groupedState(stored), 41).graphics.insetGraphics).toEqual({
      ...stored,
      terrain: 'match',
      cache: 'match',
    })
  })

  it('leaves a version 42 choice alone', () => {
    stubDevice(DESKTOP)
    const stored = storedInset({ terrain: 'low', cache: 'minimal' })
    expect(migrate(groupedState(stored), 42).graphics.insetGraphics).toEqual(stored)
  })

  it('keeps the low and minimal an imported settings file names', () => {
    stubDevice(DESKTOP)
    const imported = groupedState(storedInset({ terrain: 'low', cache: 'minimal' }))
    expect(useSettingsStore.getState().importSettings(JSON.stringify(imported))).toBe(true)
    expect(useSettingsStore.getState().graphics.insetGraphics).toMatchObject({ terrain: 'low', cache: 'minimal' })
  })
})

describe('new install building effects', () => {
  it.each([
    ['an iPad', 'reduced', IPAD],
    ['a desktop browser', 'full', DESKTOP],
  ] as const)('starts a new install on %s at %s', async (_name, expected, device) => {
    stubDevice(device)
    storageState.items.clear()
    vi.resetModules()
    const fresh = await import('@/stores/settingsStore')
    expect(fresh.useSettingsStore.getState().cesium.buildingEffects).toBe(expected)
  })
})

describe('new install weather quality', () => {
  it('gives a new install on an iPad Medium and stores it', async () => {
    stubDevice(IPAD)
    storageState.items.clear()
    vi.resetModules()
    const fresh = await import('@/stores/settingsStore')
    expect(fresh.useSettingsStore.getState().weather.stageQuality).toBe('medium')
    const stored = storageState.items.get('settings-store')
    expect(stored).toBeDefined()
    const persisted = JSON.parse(stored ?? '{}')
    expect(persisted.version).toBe(42)
    expect(persisted.state.weather.stageQuality).toBe('medium')
  })

  it('keeps the stored default when a later load reports a phone', async () => {
    stubDevice(IPAD)
    storageState.items.clear()
    vi.resetModules()
    await import('@/stores/settingsStore')
    expect(storageState.items.has('settings-store')).toBe(true)

    stubDevice(PHONE)
    vi.resetModules()
    const phoneLoad = await import('@/stores/settingsStore')
    expect(phoneLoad.useSettingsStore.getState().weather.stageQuality).toBe('medium')
  })

  it('stores nothing in the desktop app', async () => {
    stubDevice({ ...IPAD, tauri: true })
    storageState.items.clear()
    vi.resetModules()
    const fresh = await import('@/stores/settingsStore')
    expect(fresh.useSettingsStore.getState().weather.stageQuality).toBe('high')
    expect(storageState.items.has('settings-store')).toBe(false)
  })
})

describe('storing first defaults when storage is unavailable', () => {
  it('loads the store with this device defaults and warns when reading localStorage throws', async () => {
    stubDevice(IPAD)
    storageState.items.clear()
    vi.stubGlobal('window', {
      innerWidth: IPAD.innerWidth,
      ontouchstart: null,
      get localStorage(): Storage {
        throw new Error('SecurityError: site data is blocked')
      },
    })
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      vi.resetModules()
      const fresh = await import('@/stores/settingsStore')
      expect(fresh.useSettingsStore.getState().weather.stageQuality).toBe('medium')
      expect(fresh.useSettingsStore.getState().cesium.buildingEffects).toBe('reduced')
      expect(warn).toHaveBeenCalledTimes(1)
      expect(warn).toHaveBeenCalledWith('[Settings] First defaults were not stored:', expect.any(Error))
    } finally {
      warn.mockRestore()
    }
  })

  it('loads the store with this device defaults and warns when writing localStorage throws', async () => {
    stubDevice(IPAD)
    storageState.items.clear()
    const storage: Storage = {
      getItem: () => null,
      setItem: () => {
        throw new Error('QuotaExceededError')
      },
      removeItem: () => {},
      clear: () => {},
      key: () => null,
      length: 0,
    }
    vi.stubGlobal('window', {
      innerWidth: IPAD.innerWidth,
      ontouchstart: null,
      localStorage: storage,
    })
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      vi.resetModules()
      const fresh = await import('@/stores/settingsStore')
      expect(fresh.useSettingsStore.getState().weather.stageQuality).toBe('medium')
      expect(fresh.useSettingsStore.getState().cesium.buildingEffects).toBe('reduced')
      expect(warn).toHaveBeenCalledTimes(1)
      expect(warn).toHaveBeenCalledWith('[Settings] First defaults were not stored:', expect.any(Error))
    } finally {
      warn.mockRestore()
    }
  })
})

describe('old flat settings migration building effects', () => {
  it('gives a flat settings import on an iPad Reduced', () => {
    stubDevice(IPAD)
    expect(useSettingsStore.getState().importSettings(JSON.stringify({ cesiumIonToken: '' }))).toBe(true)
    expect(useSettingsStore.getState().cesium.buildingEffects).toBe('reduced')
  })
})

describe('old flat settings migration weather quality', () => {
  it('gives a flat settings import on an iPad Medium', () => {
    stubDevice(IPAD)
    expect(useSettingsStore.getState().importSettings(JSON.stringify({ cesiumIonToken: '' }))).toBe(true)
    expect(useSettingsStore.getState().weather.stageQuality).toBe('medium')
  })
})

describe('persisted version 39 building effects', () => {
  it("gives the device's building effects when rehydrated through the persist layer", async () => {
    stubDevice(IPAD)
    storageState.storage.setItem('settings-store', JSON.stringify({ state: v39State(), version: 39 }))
    await useSettingsStore.persist.rehydrate()
    const { cesium } = useSettingsStore.getState()
    expect(cesium.buildingEffects).toBe('reduced')
    expect(cesium.terrainQuality).toBe(2)
  })
})
