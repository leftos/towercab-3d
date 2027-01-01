import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { QUALITY_LEVELS, SETTINGS_PRESETS } from '@/constants'
import type { QualityLevel, QualityValues } from '@/types'
import { DEFAULT_SETTINGS } from '@/types/settings'
import { deviceSettingsPreset } from '@/utils/deviceDetection'
import { presetWouldChange } from '@/utils/devicePreset'
import { matchQualityLevel, qualityValuesOf, withQualityValues } from '@/utils/qualityLevel'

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

type SettingsStoreModule = typeof import('@/stores/settingsStore')

// Loaded here once, so that the tests' own loads find every module warm
await import('@/stores/settingsStore')

let defaultBuildingEffects: SettingsStoreModule['defaultBuildingEffects']
let defaultWeatherQuality: SettingsStoreModule['defaultWeatherQuality']
let settingsAtLevel: SettingsStoreModule['settingsAtLevel']
let useSettingsStore: SettingsStoreModule['useSettingsStore']

/** Loads the store as a page on the device does, with nothing stored; without a device, as a run outside a browser */
async function openPage(device?: DeviceStub): Promise<void> {
  if (device) stubDevice(device)
  storageState.items.clear()
  vi.resetModules()
  const page = await import('@/stores/settingsStore')
  defaultBuildingEffects = page.defaultBuildingEffects
  defaultWeatherQuality = page.defaultWeatherQuality
  settingsAtLevel = page.settingsAtLevel
  useSettingsStore = page.useSettingsStore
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

beforeEach(() => openPage())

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
  ] as const)('stays High in the desktop app on %s', async (_name, deviceClass, device) => {
    await openPage({ ...device, tauri: true })
    expect(deviceSettingsPreset()).toBe(deviceClass)
    expect(defaultWeatherQuality()).toBe('high')
  })

  it.each([
    ['a desktop', 'high', DESKTOP],
    ['an iPad', 'medium', IPAD],
    ['a phone', 'low', PHONE],
  ] as const)('gives a remote browser on %s the %s preset', async (_name, expected, device) => {
    await openPage(device)
    expect(defaultWeatherQuality()).toBe(expected)
  })
})

describe('defaultBuildingEffects', () => {
  it.each([
    ['an iPad', IPAD],
    ['a phone', PHONE],
  ] as const)('stays Full in the desktop app on %s', async (_name, device) => {
    await openPage({ ...device, tauri: true })
    expect(deviceSettingsPreset()).not.toBe('desktop')
    expect(defaultBuildingEffects()).toBe('full')
  })

  it.each([
    ['a desktop', 'full', DESKTOP],
    ['an iPad', 'reduced', IPAD],
    ['a phone', 'reduced', PHONE],
  ] as const)('gives a remote browser on %s the %s preset', async (_name, expected, device) => {
    await openPage(device)
    expect(defaultBuildingEffects()).toBe(expected)
  })
})

describe('SETTINGS_PRESETS weather quality', () => {
  it('gives desktop High, iPad Medium and phones Low', () => {
    expect(SETTINGS_PRESETS.desktop.level).toBe('high')
    expect(SETTINGS_PRESETS.ipad.level).toBe('medium')
    expect(SETTINGS_PRESETS.mobile.level).toBe('low')
    expect(QUALITY_LEVELS[SETTINGS_PRESETS.desktop.level].weather.stageQuality).toBe('high')
    expect(QUALITY_LEVELS[SETTINGS_PRESETS.ipad.level].weather.stageQuality).toBe('medium')
    expect(QUALITY_LEVELS[SETTINGS_PRESETS.mobile.level].weather.stageQuality).toBe('low')
  })
})

describe('SETTINGS_PRESETS building effects', () => {
  it('gives desktop Full, iPad and phones Reduced', () => {
    expect(QUALITY_LEVELS[SETTINGS_PRESETS.desktop.level].cesium.buildingEffects).toBe('full')
    expect(QUALITY_LEVELS[SETTINGS_PRESETS.ipad.level].cesium.buildingEffects).toBe('reduced')
    expect(QUALITY_LEVELS[SETTINGS_PRESETS.mobile.level].cesium.buildingEffects).toBe('reduced')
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
  it('resets the weather quality to the device default in a remote browser', async () => {
    await openPage(IPAD)
    useSettingsStore.getState().updateWeatherSettings({ stageQuality: 'high', fogIntensity: 1.7 })
    useSettingsStore.getState().resetToDefaults()
    const { weather } = useSettingsStore.getState()
    expect(weather.stageQuality).toBe('medium')
    expect(weather.fogIntensity).toBe(DEFAULT_SETTINGS.weather.fogIntensity)
  })

  it('resets the building effects to the device default in a remote browser', async () => {
    await openPage(IPAD)
    useSettingsStore.getState().updateCesiumSettings({ buildingEffects: 'full' })
    useSettingsStore.getState().resetToDefaults()
    expect(useSettingsStore.getState().cesium.buildingEffects).toBe('reduced')
  })
})

describe('applyPreset building effects', () => {
  it.each(['desktop', 'ipad', 'mobile'] as const)(
    'leaves 3D Buildings as the user set it when applying the %s preset',
    (preset) => {
      for (const buildings3D of ['all', 'cab', 'off'] as const) {
        useSettingsStore.getState().updateCesiumSettings({ buildings3D })
        useSettingsStore.getState().applyPreset(preset)
        expect(useSettingsStore.getState().cesium.buildings3D).toBe(buildings3D)
      }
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
  ] as const)('gives a version 38 install on %s the %s weather quality', async (_name, expected, device) => {
    await openPage(device)
    const migrated = migrate(v38State(), 38)
    expect(migrated.weather.stageQuality).toBe(expected)
    expect(migrated.weather.fogIntensity).toBe(1.6)
  })

  it('keeps High for a touch-screen desktop in the desktop app', async () => {
    await openPage({ ...TOUCH_LAPTOP, tauri: true })
    expect(deviceSettingsPreset()).toBe('ipad')
    expect(migrate(v38State(), 38).weather.stageQuality).toBe('high')
  })

  it('leaves a version 39 weather quality alone', async () => {
    await openPage(PHONE)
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
  ] as const)('gives a version 39 install on %s the %s building effects', async (_name, expected, device) => {
    await openPage(device)
    const migrated = migrate(v39State(), 39)
    expect(migrated.cesium.buildingEffects).toBe(expected)
    expect(migrated.cesium.terrainQuality).toBe(2)
  })

  it('keeps Full for a touch-screen desktop in the desktop app', async () => {
    await openPage({ ...TOUCH_LAPTOP, tauri: true })
    expect(deviceSettingsPreset()).toBe('ipad')
    expect(migrate(v39State(), 39).cesium.buildingEffects).toBe('full')
  })

  it("leaves a version 40 user's building effects alone", async () => {
    await openPage(PHONE)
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
  ] as const)('turns a version 11 tile cache size of %s into %s', async (stored, expected) => {
    await openPage(IPAD)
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

  it.each(['low', 'medium', 'high'] as const)('keeps a stored %s weather quality on an iPad', async (quality) => {
    await openPage(IPAD)
    expect(migrate(v40State(quality), 40).weather.stageQuality).toBe(quality)
    expect(useSettingsStore.getState().importSettings(importWeather(quality))).toBe(true)
    expect(useSettingsStore.getState().weather.stageQuality).toBe(quality)
  })

  it.each(INVALID)('gives an iPad Medium for a stored weather quality of %s', async (stored) => {
    await openPage(IPAD)
    expect(migrate(v40State(stored), 40).weather.stageQuality).toBe('medium')
    expect(useSettingsStore.getState().importSettings(importWeather(stored))).toBe(true)
    expect(useSettingsStore.getState().weather.stageQuality).toBe('medium')
  })

  it.each(INVALID)('gives the desktop app High for a stored weather quality of %s', async (stored) => {
    await openPage({ ...IPAD, tauri: true })
    expect(migrate(v40State(stored), 40).weather.stageQuality).toBe('high')
    expect(useSettingsStore.getState().importSettings(importWeather(stored))).toBe(true)
    expect(useSettingsStore.getState().weather.stageQuality).toBe('high')
  })

  it('leaves the weather settings alone on an import without a weather group', async () => {
    await openPage(IPAD)
    useSettingsStore.getState().updateWeatherSettings({ stageQuality: 'low' })
    expect(useSettingsStore.getState().importSettings(JSON.stringify({ cesium: { terrainQuality: 2 } }))).toBe(true)
    expect(useSettingsStore.getState().weather.stageQuality).toBe('low')
  })
})

describe('settings migration to version 43 droplets on the glass', () => {
  /** A settings state as version 42 persisted it: no `weather.showGlassDroplets` */
  function v42State(): Record<string, unknown> {
    const { showGlassDroplets: _dropped, ...weather } = DEFAULT_SETTINGS.weather
    return { ...structuredClone(DEFAULT_SETTINGS), weather: { ...weather, showPrecipitation: false } }
  }

  it('turns the droplets on for a version 42 install and leaves its other weather settings alone', () => {
    stubDevice(DESKTOP)
    expect(useSettingsStore.persist.getOptions().version).toBe(56)
    expect(migrate(v42State(), 42).weather).toEqual({ ...DEFAULT_SETTINGS.weather, showPrecipitation: false })
    expect(DEFAULT_SETTINGS.weather.showGlassDroplets).toBe(true)
  })

  it('turns them on for a version 1 flat state', () => {
    stubDevice(DESKTOP)
    expect(migrate({ cesiumIonToken: '', terrainQuality: 2 }, 1).weather.showGlassDroplets).toBe(true)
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
  ] as const)('moves %s to Match Main', async (_name, version, state) => {
    await openPage(DESKTOP)
    const { insetGraphics } = migrate(state, version).graphics
    expect(insetGraphics).toMatchObject({ terrain: 'match', cache: 'match' })
  })

  it('leaves the other inset settings alone', async () => {
    await openPage(DESKTOP)
    const stored = storedInset({ buildings: true, msaa: 'medium', terrain: 'low', cache: 'minimal' })
    expect(migrate(groupedState(stored), 41).graphics.insetGraphics).toEqual({
      ...stored,
      terrain: 'match',
      cache: 'match',
    })
  })

  it('leaves a version 42 choice alone', async () => {
    await openPage(DESKTOP)
    const stored = storedInset({ terrain: 'low', cache: 'minimal' })
    expect(migrate(groupedState(stored), 42).graphics.insetGraphics).toEqual(stored)
  })

  it('keeps the low and minimal an imported settings file names', async () => {
    await openPage(DESKTOP)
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
    expect(persisted.version).toBe(56)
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

describe('new install quality level', () => {
  it.each([
    ['high', 'all', 'the desktop app', { ...DESKTOP, tauri: true }],
    ['high', 'all', 'the desktop app on a touch laptop', { ...TOUCH_LAPTOP, tauri: true }],
    ['medium', 'all', 'a remote browser on an iPad', IPAD],
    ['low', 'off', 'a remote browser on a phone', PHONE],
  ] as const)('starts a new install at %s with 3D buildings %s in %s', async (level, buildings, _name, device) => {
    stubDevice(device)
    storageState.items.clear()
    vi.resetModules()
    const fresh = await import('@/stores/settingsStore')
    const state = fresh.useSettingsStore.getState()
    expect(matchQualityLevel(state)).toBe(level)
    expect(state.cesium.buildings3D).toBe(buildings)
  })
})

describe('new install replay length', () => {
  it.each([
    [15, 'the desktop app', { ...DESKTOP, tauri: true }],
    [15, 'the desktop app on an iPad', { ...IPAD, tauri: true }],
    [15, 'the desktop app on a touch laptop', { ...TOUCH_LAPTOP, tauri: true }],
    [15, 'a desktop browser', DESKTOP],
    [5, 'a remote browser on a touch laptop', TOUCH_LAPTOP],
    [5, 'a remote browser on an iPad', IPAD],
    [3, 'a remote browser on a phone', PHONE],
  ] as const)('starts a new install at %s minutes in %s', async (minutes, _name, device) => {
    stubDevice(device)
    storageState.items.clear()
    vi.resetModules()
    const fresh = await import('@/stores/settingsStore')
    expect(fresh.useSettingsStore.getState().memory.maxReplayDurationMinutes).toBe(minutes)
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
    await openPage(IPAD)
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
  it('gives a flat settings import on an iPad Reduced', async () => {
    await openPage(IPAD)
    expect(useSettingsStore.getState().importSettings(JSON.stringify({ cesiumIonToken: '' }))).toBe(true)
    expect(useSettingsStore.getState().cesium.buildingEffects).toBe('reduced')
  })
})

describe('old flat settings migration weather quality', () => {
  it('gives a flat settings import on an iPad Medium', async () => {
    await openPage(IPAD)
    expect(useSettingsStore.getState().importSettings(JSON.stringify({ cesiumIonToken: '' }))).toBe(true)
    expect(useSettingsStore.getState().weather.stageQuality).toBe('medium')
  })
})

describe('persisted version 39 building effects', () => {
  it("gives the device's building effects when rehydrated through the persist layer", async () => {
    await openPage(IPAD)
    storageState.storage.setItem('settings-store', JSON.stringify({ state: v39State(), version: 39 }))
    await useSettingsStore.persist.rehydrate()
    const { cesium } = useSettingsStore.getState()
    expect(cesium.buildingEffects).toBe('reduced')
    expect(cesium.terrainQuality).toBe(2)
  })
})

function startAt(level: QualityLevel, customQuality: QualityValues | null = null): void {
  useSettingsStore.setState({ ...withQualityValues(DEFAULT_SETTINGS, QUALITY_LEVELS[level]), customQuality })
}

function qualityGroups() {
  const { graphics, cesium, weather, memory, customQuality } = useSettingsStore.getState()
  return structuredClone({ graphics, cesium, weather, memory, customQuality })
}

describe('applyQualityLevel', () => {
  it('keeps a hand-made set when picking Low and brings every quality value back when picking Custom', () => {
    startAt('high')
    useSettingsStore.getState().updateGraphicsSettings({ enableShadows: false, msaaSamples: 2 })
    const handMade = qualityValuesOf(useSettingsStore.getState())
    expect(matchQualityLevel(useSettingsStore.getState())).toBe('custom')

    useSettingsStore.getState().applyQualityLevel('low')
    expect(matchQualityLevel(useSettingsStore.getState())).toBe('low')
    expect(useSettingsStore.getState().customQuality).toEqual(handMade)

    useSettingsStore.getState().applyQualityLevel('custom')
    expect(qualityValuesOf(useSettingsStore.getState())).toEqual(handMade)
    expect(matchQualityLevel(useSettingsStore.getState())).toBe('custom')
    expect(useSettingsStore.getState().customQuality).toEqual(handMade)
  })

  it('keeps the hand-made set through Low then High and restores it on Custom', () => {
    startAt('high')
    useSettingsStore.getState().updateGraphicsSettings({ enableShadows: false })
    const handMade = qualityValuesOf(useSettingsStore.getState())

    useSettingsStore.getState().applyQualityLevel('low')
    useSettingsStore.getState().applyQualityLevel('high')
    expect(matchQualityLevel(useSettingsStore.getState())).toBe('high')
    expect(useSettingsStore.getState().customQuality).toEqual(handMade)

    useSettingsStore.getState().applyQualityLevel('custom')
    expect(qualityValuesOf(useSettingsStore.getState())).toEqual(handMade)
  })

  it('keeps High with one key changed by hand when Ultra is picked', () => {
    startAt('high')
    useSettingsStore.getState().updateGraphicsSettings({ msaaSamples: 1 })
    const handMade = qualityValuesOf(useSettingsStore.getState())
    expect(matchQualityLevel(useSettingsStore.getState())).toBe('custom')

    useSettingsStore.getState().applyQualityLevel('ultra')
    expect(matchQualityLevel(useSettingsStore.getState())).toBe('ultra')
    expect(useSettingsStore.getState().customQuality).toEqual(handMade)
    expect(useSettingsStore.getState().customQuality?.graphics.msaaSamples).toBe(1)
    expect(useSettingsStore.getState().customQuality?.graphics.shadowMapSize).toBe(
      QUALITY_LEVELS.high.graphics.shadowMapSize,
    )
  })

  it('persists the kept set after picking a level from a hand-made set', () => {
    startAt('high')
    useSettingsStore.getState().updateGraphicsSettings({ enableShadows: false })
    const handMade = qualityValuesOf(useSettingsStore.getState())
    useSettingsStore.getState().applyQualityLevel('low')

    const stored = storageState.storage.getItem('settings-store')
    expect(stored).not.toBeNull()
    const persisted = JSON.parse(stored ?? '{}')
    expect(persisted.version).toBe(56)
    expect(persisted.state.customQuality).toEqual(handMade)
  })

  it('changes nothing when Custom is picked with no kept set', () => {
    startAt('high')
    const before = qualityGroups()
    useSettingsStore.getState().applyQualityLevel('custom')
    expect(qualityGroups()).toEqual(before)
    expect(matchQualityLevel(useSettingsStore.getState())).toBe('high')
    expect(useSettingsStore.getState().customQuality).toBeNull()
  })

  it('changes nothing when Custom is picked while Custom is shown, even with an older set kept', () => {
    startAt('high', QUALITY_LEVELS.low)
    useSettingsStore.getState().updateGraphicsSettings({ enableHdr: true })
    const before = qualityGroups()
    expect(matchQualityLevel(useSettingsStore.getState())).toBe('custom')

    useSettingsStore.getState().applyQualityLevel('custom')
    expect(qualityGroups()).toEqual(before)
    expect(useSettingsStore.getState().customQuality).toEqual(QUALITY_LEVELS.low)
    expect(useSettingsStore.getState().graphics.enableHdr).toBe(true)
  })

  it.each(['low', 'medium', 'high', 'ultra'] as const)(
    'picking %s keeps the frame rate limits, the inset buildings switch and the replay length',
    (level) => {
      startAt('high')
      const { graphics } = useSettingsStore.getState()
      useSettingsStore.getState().updateGraphicsSettings({
        maxFramerate: 144,
        insetGraphics: { ...graphics.insetGraphics, maxFramerate: 60, buildings: true },
      })
      useSettingsStore.getState().updateMemorySettings({ maxReplayDurationMinutes: 30 })

      useSettingsStore.getState().applyQualityLevel(level)
      const state = useSettingsStore.getState()
      expect(state.graphics.maxFramerate).toBe(144)
      expect(state.graphics.insetGraphics).toMatchObject({ maxFramerate: 60, buildings: true })
      expect(state.memory.maxReplayDurationMinutes).toBe(30)
    },
  )
})

describe('applyPreset quality level', () => {
  it.each([
    ['desktop', 15],
    ['ipad', 5],
    ['mobile', 3],
  ] as const)('gives the %s preset a %s minute replay length', (preset, minutes) => {
    startAt('ultra')
    useSettingsStore.getState().applyPreset(preset)
    expect(useSettingsStore.getState().memory.maxReplayDurationMinutes).toBe(minutes)
  })

  it('keeps a hand-made set when a preset is applied', () => {
    startAt('high')
    useSettingsStore.getState().updateGraphicsSettings({ enableShadows: false })
    const handMade = qualityValuesOf(useSettingsStore.getState())

    useSettingsStore.getState().applyPreset('ipad')
    const state = useSettingsStore.getState()
    expect(matchQualityLevel(state)).toBe('medium')
    expect(state.customQuality).toEqual(handMade)
    expect(state.cesium.buildings3D).toBe('all')

    state.applyQualityLevel('custom')
    expect(qualityValuesOf(useSettingsStore.getState())).toEqual(handMade)
  })

  it('leaves an older kept set alone when a preset is applied from a named level', () => {
    startAt('high', QUALITY_LEVELS.ultra)
    useSettingsStore.getState().applyPreset('ipad')
    const state = useSettingsStore.getState()
    expect(matchQualityLevel(state)).toBe('medium')
    expect(state.customQuality).toEqual(QUALITY_LEVELS.ultra)
  })
})

describe('resetToDefaults quality level', () => {
  it.each([
    ['medium', 'all', 'an iPad remote browser', IPAD],
    ['low', 'off', 'a phone remote browser', PHONE],
    ['high', 'all', 'an iPad in the desktop app', { ...IPAD, tauri: true }],
  ] as const)(
    'resets to %s with 3D buildings %s in %s and clears the kept set',
    async (level, buildings, _name, device) => {
      await openPage(device)
      useSettingsStore.setState({ customQuality: QUALITY_LEVELS.ultra })
      useSettingsStore.getState().resetToDefaults()
      const state = useSettingsStore.getState()
      expect(matchQualityLevel(state)).toBe(level)
      expect(state.cesium.buildings3D).toBe(buildings)
      expect(state.customQuality).toBeNull()
    },
  )
})

describe('resetToDefaults replay length', () => {
  it.each([
    [15, 'the desktop app', { ...DESKTOP, tauri: true }],
    [15, 'the desktop app on an iPad', { ...IPAD, tauri: true }],
    [15, 'the desktop app on a touch laptop', { ...TOUCH_LAPTOP, tauri: true }],
    [15, 'a desktop browser', DESKTOP],
    [5, 'a remote browser on a touch laptop', TOUCH_LAPTOP],
    [5, 'a remote browser on an iPad', IPAD],
    [3, 'a remote browser on a phone', PHONE],
  ] as const)('resets the replay length to %s minutes in %s', async (minutes, _name, device) => {
    await openPage(device)
    useSettingsStore.getState().updateMemorySettings({ maxReplayDurationMinutes: minutes === 15 ? 3 : 15 })
    useSettingsStore.getState().resetToDefaults()
    expect(useSettingsStore.getState().memory.maxReplayDurationMinutes).toBe(minutes)
  })
})

describe('presetWouldChange after applyPreset', () => {
  it.each(['desktop', 'ipad', 'mobile'] as const)('is false after applying the %s preset from any start', (preset) => {
    for (const level of ['low', 'medium', 'high', 'ultra'] as const) {
      startAt(level)
      useSettingsStore.getState().updateMemorySettings({ maxReplayDurationMinutes: 30 })
      useSettingsStore.getState().applyPreset(preset)
      expect(presetWouldChange(useSettingsStore.getState(), preset)).toBe(false)
    }
  })

  it.each(['desktop', 'ipad', 'mobile'] as const)(
    'is false after applying the %s preset over a hand-made set',
    (preset) => {
      startAt('ultra')
      useSettingsStore.getState().updateGraphicsSettings({ enableShadows: false })
      useSettingsStore.getState().applyPreset(preset)
      expect(presetWouldChange(useSettingsStore.getState(), preset)).toBe(false)
    },
  )
})

describe('customQuality on import', () => {
  it('leaves the kept set alone on an import', () => {
    startAt('high', QUALITY_LEVELS.low)
    const imported = JSON.stringify(settingsAtLevel('high'))
    expect(useSettingsStore.getState().importSettings(imported)).toBe(true)
    expect(useSettingsStore.getState().customQuality).toEqual(QUALITY_LEVELS.low)
  })
})

describe('graphics quality on a version 42 state', () => {
  function v42State(): Record<string, unknown> {
    const { buildings3D: _buildings, ...cesium } = DEFAULT_SETTINGS.cesium
    return { ...structuredClone(DEFAULT_SETTINGS), cesium: { ...cesium, show3DBuildings: false } }
  }

  it('keeps every value of a version 42 state with buildings off and reads Custom', () => {
    const state = v42State()
    const migrated = migrate(state, 42)
    expect(migrated).toEqual({ ...state, cesium: DEFAULT_SETTINGS.cesium, chosenQualityLevel: 'high' })
    expect(matchQualityLevel(migrated)).toBe('custom')
  })

  it('keeps customQuality null after rehydrating a state that has none', async () => {
    useSettingsStore.setState({ customQuality: null })
    storageState.storage.setItem('settings-store', JSON.stringify({ state: v42State(), version: 42 }))
    await useSettingsStore.persist.rehydrate()
    const state = useSettingsStore.getState()
    expect(state.customQuality).toBeNull()
    expect(matchQualityLevel(state)).toBe('custom')
  })

  it('brings a stored customQuality back after a rehydrate', async () => {
    const kept = structuredClone(QUALITY_LEVELS.low)
    const state = { ...v42State(), customQuality: kept }
    storageState.storage.setItem('settings-store', JSON.stringify({ state, version: 42 }))
    await useSettingsStore.persist.rehydrate()
    expect(useSettingsStore.getState().customQuality).toEqual(kept)
  })
})

describe('the settings drawer width on a version 45 state', () => {
  function v45State(): Record<string, unknown> {
    const { settingsDrawerWidth: _width, ...ui } = structuredClone(DEFAULT_SETTINGS.ui)
    return { ...structuredClone(DEFAULT_SETTINGS), ui: { ...ui, settingsModalPosition: { x: 12, y: -30 } } }
  }

  it('drops the old window position, adds the default width and keeps the rest', () => {
    const migrated = migrate(v45State(), 45)
    expect(migrated.ui).not.toHaveProperty('settingsModalPosition')
    expect(migrated.ui.settingsDrawerWidth).toBe(420)
    expect(migrated.ui).toEqual(DEFAULT_SETTINGS.ui)
  })

  it('is stored at the current version after a rehydrate', async () => {
    storageState.storage.setItem('settings-store', JSON.stringify({ state: v45State(), version: 45 }))
    await useSettingsStore.persist.rehydrate()
    const persisted = JSON.parse(storageState.storage.getItem('settings-store') ?? '{}')
    expect(persisted.version).toBe(56)
    expect(persisted.state.ui).not.toHaveProperty('settingsModalPosition')
    expect(persisted.state.ui.settingsDrawerWidth).toBe(420)
  })
})

describe('the Show advanced switch on a version 47 state', () => {
  function v47State(): Record<string, unknown> {
    const { showAdvancedSettings: _shown, ...ui } = structuredClone(DEFAULT_SETTINGS.ui)
    return { ...structuredClone(DEFAULT_SETTINGS), ui: { ...ui, settingsDrawerWidth: 500 } }
  }

  it('is added switched off, and the rest is kept', () => {
    expect(migrate(v47State(), 47).ui).toEqual({
      ...DEFAULT_SETTINGS.ui,
      settingsDrawerWidth: 500,
      showAdvancedSettings: false,
    })
  })

  it.each([
    ['stays on for a stored version 47 state that has it on', { showAdvancedSettings: true }, true],
    ['is switched off for a stored version 47 state without it', {}, false],
  ] as const)('%s', async (_name, stored, expected) => {
    useSettingsStore.getState().updateUISettings({ showAdvancedSettings: !expected })
    const base = v47State()
    const state = { ...base, ui: { ...(base.ui as object), ...stored } }
    storageState.storage.setItem('settings-store', JSON.stringify({ state, version: 47 }))
    await useSettingsStore.persist.rehydrate()
    const persisted = JSON.parse(storageState.storage.getItem('settings-store') ?? '{}')
    expect(persisted.version).toBe(56)
    expect(persisted.state.ui.showAdvancedSettings).toBe(expected)
    expect(useSettingsStore.getState().ui.showAdvancedSettings).toBe(expected)
  })

  it('keeps the choice of a state at the current version', async () => {
    const state = { ...v47State(), ui: { ...DEFAULT_SETTINGS.ui, showAdvancedSettings: true } }
    storageState.storage.setItem('settings-store', JSON.stringify({ state, version: 56 }))
    await useSettingsStore.persist.rehydrate()
    expect(useSettingsStore.getState().ui.showAdvancedSettings).toBe(true)
  })
})

describe('the pushback tugs', () => {
  it('are added switched off to a stored version 55 state, which keeps its other graphics settings', async () => {
    const { pushbackTugs: _tugs, ...graphics } = structuredClone(DEFAULT_SETTINGS.graphics)
    const chosen = { ...graphics, shadowDarkness: 0.6, showMoon: false }
    const state = { ...structuredClone(DEFAULT_SETTINGS), graphics: chosen }
    useSettingsStore.getState().updateGraphicsSettings({ pushbackTugs: true })
    storageState.storage.setItem('settings-store', JSON.stringify({ state, version: 55 }))
    await useSettingsStore.persist.rehydrate()
    const persisted = JSON.parse(storageState.storage.getItem('settings-store') ?? '{}')
    expect(persisted.version).toBe(56)
    expect(persisted.state.graphics).toEqual({ ...chosen, pushbackTugs: false })
    expect(useSettingsStore.getState().graphics.pushbackTugs).toBe(false)
  })
})

describe('the tower cab from outside', () => {
  it('is added switched off to a stored version 49 state', async () => {
    const { showCabFromOutside: _shown, ...cesium } = structuredClone(DEFAULT_SETTINGS.cesium)
    const state = { ...structuredClone(DEFAULT_SETTINGS), cesium }
    useSettingsStore.getState().updateCesiumSettings({ showCabFromOutside: true })
    storageState.storage.setItem('settings-store', JSON.stringify({ state, version: 49 }))
    await useSettingsStore.persist.rehydrate()
    const persisted = JSON.parse(storageState.storage.getItem('settings-store') ?? '{}')
    expect(persisted.version).toBe(56)
    expect(persisted.state.cesium.showCabFromOutside).toBe(false)
  })
})

describe('hiding the labels of aircraft behind buildings', () => {
  it('is on in a new install', () => {
    expect(DEFAULT_SETTINGS.aircraft.hideOccludedLabels).toBe(true)
  })

  it('is added switched on to a stored version 50 state, which keeps its other label settings', async () => {
    const { hideOccludedLabels: _hidden, ...aircraft } = structuredClone(DEFAULT_SETTINGS.aircraft)
    const chosen = { ...aircraft, datablockFontSize: 17, maxAircraftDisplay: 40 }
    const state = { ...structuredClone(DEFAULT_SETTINGS), aircraft: chosen }
    useSettingsStore.getState().updateAircraftSettings({ hideOccludedLabels: false })
    storageState.storage.setItem('settings-store', JSON.stringify({ state, version: 50 }))
    await useSettingsStore.persist.rehydrate()
    const persisted = JSON.parse(storageState.storage.getItem('settings-store') ?? '{}')
    expect(persisted.version).toBe(56)
    expect(persisted.state.aircraft).toEqual({ ...chosen, hideOccludedLabels: true })
  })
})

describe('the camera near plane, which is no setting any more', () => {
  const oldGraphics = () => ({
    ...structuredClone(DEFAULT_SETTINGS.graphics),
    shadowDarkness: 0.6,
    cameraNearPlane: 2.5,
  })
  const v46State = () => ({
    ...structuredClone(DEFAULT_SETTINGS),
    graphics: oldGraphics(),
    customQuality: null,
    chosenQualityLevel: 'high',
  })
  const importedGraphics = (file: object) => {
    expect(useSettingsStore.getState().importSettings(JSON.stringify(file))).toBe(true)
    return useSettingsStore.getState().graphics
  }

  it('is the only thing a version 46 state loses', () => {
    const state = v46State()
    const { cameraNearPlane: _near, ...graphics } = state.graphics
    expect(migrate(v46State(), 46)).toEqual({ ...state, graphics })
  })

  it('is stored without it at the current version after a rehydrate', async () => {
    storageState.storage.setItem('settings-store', JSON.stringify({ state: v46State(), version: 46 }))
    await useSettingsStore.persist.rehydrate()
    const persisted = JSON.parse(storageState.storage.getItem('settings-store') ?? '{}')
    expect(persisted.version).toBe(56)
    expect(persisted.state.graphics).not.toHaveProperty('cameraNearPlane')
    expect(persisted.state.graphics.shadowDarkness).toBe(0.6)
  })

  it('leaves a version 46 state without a graphics group on the defaults', () => {
    const { graphics: _graphics, ...state } = v46State()
    const migrated = migrate(state, 46)
    expect(migrated.graphics).toEqual(DEFAULT_SETTINGS.graphics)
    expect(migrated.graphics).not.toHaveProperty('cameraNearPlane')
  })

  it('does not come back with an old export file', () => {
    const graphics = importedGraphics({ graphics: oldGraphics() })
    expect(graphics).not.toHaveProperty('cameraNearPlane')
    expect(graphics.shadowDarkness).toBe(0.6)
  })

  it('does not come back with an export file from before the groups', () => {
    const graphics = importedGraphics({ cesiumIonToken: '', cameraNearPlane: 2.5, shadowDarkness: 0.6 })
    expect(graphics).not.toHaveProperty('cameraNearPlane')
    expect(graphics.shadowDarkness).toBe(0.6)
  })
})

const LEVELS = ['low', 'medium', 'high', 'ultra'] as const

const LEVEL_OF_DEVICE = [
  ['high', 'the desktop app on an iPad', { ...IPAD, tauri: true }],
  ['medium', 'a remote browser on an iPad', IPAD],
  ['low', 'a remote browser on a phone', PHONE],
] as const

describe('chosenQualityLevel', () => {
  const chosen = () => useSettingsStore.getState().chosenQualityLevel

  it.each(LEVELS)('is %s after picking that level', (level) => {
    useSettingsStore.setState({ chosenQualityLevel: level === 'high' ? 'low' : 'high' })
    useSettingsStore.getState().applyQualityLevel(level)
    expect(chosen()).toBe(level)
  })

  it('stays when a single setting is changed and when Custom is picked', () => {
    startAt('high')
    useSettingsStore.getState().applyQualityLevel('medium')
    useSettingsStore.getState().updateGraphicsSettings({ msaaSamples: 8 })
    expect(chosen()).toBe('medium')

    useSettingsStore.getState().applyQualityLevel('low')
    useSettingsStore.getState().applyQualityLevel('custom')
    expect(matchQualityLevel(useSettingsStore.getState())).toBe('custom')
    expect(chosen()).toBe('low')
  })

  it.each([
    ['desktop', 'high'],
    ['ipad', 'medium'],
    ['mobile', 'low'],
  ] as const)('takes the level of the %s preset', (preset, level) => {
    useSettingsStore.setState({ chosenQualityLevel: 'ultra' })
    useSettingsStore.getState().applyPreset(preset)
    expect(chosen()).toBe(level)
  })

  it.each(LEVEL_OF_DEVICE)('is %s on a new install and after a reset in %s', async (level, _name, device) => {
    stubDevice(device)
    storageState.items.clear()
    vi.resetModules()
    const fresh = (await import('@/stores/settingsStore')).useSettingsStore
    expect(fresh.getState().chosenQualityLevel).toBe(level)

    fresh.setState({ chosenQualityLevel: 'ultra' })
    fresh.getState().resetToDefaults()
    expect(fresh.getState().chosenQualityLevel).toBe(level)
  })

  it('is persisted and comes back after a rehydrate', async () => {
    useSettingsStore.setState({ chosenQualityLevel: 'low' })
    useSettingsStore.getState().applyQualityLevel('ultra')
    const stored = storageState.storage.getItem('settings-store') ?? ''
    expect(JSON.parse(stored).state.chosenQualityLevel).toBe('ultra')

    useSettingsStore.setState({ chosenQualityLevel: 'low' })
    storageState.storage.setItem('settings-store', stored)
    await useSettingsStore.persist.rehydrate()
    expect(chosen()).toBe('ultra')
  })

  it('becomes the level an import matches', () => {
    useSettingsStore.getState().applyQualityLevel('medium')
    expect(useSettingsStore.getState().importSettings(JSON.stringify(settingsAtLevel('low')))).toBe(true)
    expect(chosen()).toBe('low')
  })

  it("stays on an import of a mix of the user's own", () => {
    const low = settingsAtLevel('low')
    const mixed = { ...low, graphics: { ...low.graphics, msaaSamples: 8 } }
    useSettingsStore.getState().applyQualityLevel('medium')
    expect(useSettingsStore.getState().importSettings(JSON.stringify(mixed))).toBe(true)
    expect(matchQualityLevel(useSettingsStore.getState())).toBe('custom')
    expect(chosen()).toBe('medium')
  })
})

describe('settings migration to version 45', () => {
  const migratedLevel = (state: unknown) =>
    (migrate(state, 43) as unknown as { chosenQualityLevel: QualityLevel }).chosenQualityLevel

  it.each(LEVELS)('gives a user whose values match %s that level', async (level) => {
    await openPage(IPAD)
    const groups = withQualityValues(DEFAULT_SETTINGS, QUALITY_LEVELS[level])
    expect(migratedLevel({ ...structuredClone(DEFAULT_SETTINGS), ...groups })).toBe(level)
  })

  it.each(LEVEL_OF_DEVICE)('gives %s to a user with a mix of their own in %s', async (level, _name, device) => {
    await openPage(device)
    const graphics = { ...DEFAULT_SETTINGS.graphics, enableHdr: true }
    expect(migratedLevel({ ...structuredClone(DEFAULT_SETTINGS), graphics })).toBe(level)
  })

  it('matches the values as repaired when a stored state lacks one', async () => {
    await openPage(IPAD)
    const groups = withQualityValues(DEFAULT_SETTINGS, QUALITY_LEVELS.high)
    const { enableFxaa: _dropped, ...graphics } = groups.graphics
    expect(migratedLevel({ ...structuredClone(DEFAULT_SETTINGS), ...groups, graphics })).toBe('high')
  })

  it('gives a stored version 43 state, which has the droplets but no chosen level, the level it matches', async () => {
    await openPage(DESKTOP)
    useSettingsStore.setState({ chosenQualityLevel: 'ultra' })
    const state = { ...structuredClone(DEFAULT_SETTINGS), ...withQualityValues(DEFAULT_SETTINGS, QUALITY_LEVELS.low) }
    storageState.storage.setItem('settings-store', JSON.stringify({ state, version: 43 }))
    await useSettingsStore.persist.rehydrate()
    expect(useSettingsStore.getState().chosenQualityLevel).toBe('low')
  })

  it('takes a stored version 42 state to version 56 with the droplets at their default and a chosen level', async () => {
    await openPage(DESKTOP)
    useSettingsStore.setState({ chosenQualityLevel: 'ultra' })
    const groups = withQualityValues(DEFAULT_SETTINGS, QUALITY_LEVELS.low)
    const { showGlassDroplets: _dropped, ...weather } = groups.weather
    const state = { ...structuredClone(DEFAULT_SETTINGS), ...groups, weather }
    storageState.storage.setItem('settings-store', JSON.stringify({ state, version: 42 }))
    await useSettingsStore.persist.rehydrate()
    const persisted = JSON.parse(storageState.storage.getItem('settings-store') ?? '{}')
    expect(persisted.version).toBe(56)
    expect(persisted.state.weather.showGlassDroplets).toBe(DEFAULT_SETTINGS.weather.showGlassDroplets)
    expect(persisted.state.chosenQualityLevel).toBe('low')
  })

  it('takes a stored version 44 state to version 56 with a chosen level and its scenery answers', async () => {
    await openPage(DESKTOP)
    useSettingsStore.setState({ chosenQualityLevel: 'ultra' })
    const answered = { sceneryBannerDismissed: ['KSFO'], sceneryAnnounced: ['KSFO', 'KMRY'] }
    const groups = withQualityValues(DEFAULT_SETTINGS, QUALITY_LEVELS.low)
    const state = { ...structuredClone(DEFAULT_SETTINGS), ...groups, ui: { ...DEFAULT_SETTINGS.ui, ...answered } }
    expect(state).not.toHaveProperty('chosenQualityLevel')
    storageState.storage.setItem('settings-store', JSON.stringify({ state, version: 44 }))
    await useSettingsStore.persist.rehydrate()
    const persisted = JSON.parse(storageState.storage.getItem('settings-store') ?? '{}')
    expect(persisted.version).toBe(56)
    expect(persisted.state.chosenQualityLevel).toBe('low')
    expect(persisted.state.ui).toMatchObject(answered)
    expect(useSettingsStore.getState().ui).toMatchObject(answered)
  })
})

describe('settingsAtLevel', () => {
  it.each(LEVEL_OF_DEVICE)('holds what a reset writes, at %s in %s', async (level, _name, device) => {
    await openPage(device)
    useSettingsStore.getState().resetToDefaults()
    expect(useSettingsStore.getState()).toMatchObject(settingsAtLevel(level))
  })

  it.each(LEVELS)('holds the values of %s and the defaults of the rest', async (level) => {
    await openPage(DESKTOP)
    const settings = settingsAtLevel(level)
    expect(matchQualityLevel(settings)).toBe(level)
    expect(settings.camera).toEqual(DEFAULT_SETTINGS.camera)
    expect(settings.graphics.shadowDarkness).toBe(DEFAULT_SETTINGS.graphics.shadowDarkness)
  })
})

describe('the defaults of this device', () => {
  it('stay those of the loaded page when the window crosses a width limit', async () => {
    await openPage(IPAD)
    stubDevice(PHONE)
    expect(deviceSettingsPreset()).toBe('mobile')
    expect(settingsAtLevel('high').memory.maxReplayDurationMinutes).toBe(SETTINGS_PRESETS.ipad.maxReplayDurationMinutes)

    useSettingsStore.getState().applyQualityLevel('ultra')
    useSettingsStore.getState().resetToDefaults()
    expect(useSettingsStore.getState().chosenQualityLevel).toBe('medium')
    expect(useSettingsStore.getState()).toMatchObject(settingsAtLevel('medium'))
  })
})

describe('answered scenery prompts', () => {
  const answered = { sceneryBannerDismissed: ['KSFO'], sceneryAnnounced: ['KSFO', 'KMRY'] }
  const answer = () => useSettingsStore.getState().updateUISettings(answered)

  it.each<[string, object]>([
    ['a file with only a theme', { ui: { theme: 'light' } }],
    ['a file without a ui group', { cesium: { terrainQuality: 2 } }],
    ['a file with other values', { ui: { theme: 'light', sceneryBannerDismissed: ['KOAK'], sceneryAnnounced: null } }],
    ['an old flat file', { cesiumIonToken: '' }],
  ])('stay through an import of %s', (_name, imported) => {
    answer()

    expect(useSettingsStore.getState().importSettings(JSON.stringify(imported))).toBe(true)

    expect(useSettingsStore.getState().ui).toMatchObject(answered)
  })

  it('stay through a reset, which does reset the touch tour', () => {
    answer()
    useSettingsStore.getState().updateUISettings({ touchOnboardingCompleted: true })

    useSettingsStore.getState().resetToDefaults()

    expect(useSettingsStore.getState().ui).toMatchObject({ ...answered, touchOnboardingCompleted: false })
  })
})

describe('scenery prompts on a version 42 state', () => {
  async function rehydrateUi(stored: Record<string, unknown>) {
    const ui: Record<string, unknown> = {
      ...structuredClone(DEFAULT_SETTINGS.ui),
      theme: 'light',
      aircraftPanelWidth: 333,
    }
    delete ui.sceneryBannerDismissed
    delete ui.sceneryAnnounced
    const state = { ...structuredClone(DEFAULT_SETTINGS), ui: { ...ui, ...stored } }
    storageState.storage.setItem('settings-store', JSON.stringify({ state, version: 42 }))
    await useSettingsStore.persist.rehydrate()
    return { before: ui, after: useSettingsStore.getState().ui }
  }

  it('adds both fields and keeps the other ui fields', async () => {
    const { before, after } = await rehydrateUi({})
    expect(after).toEqual({ ...before, sceneryBannerDismissed: [], sceneryAnnounced: null })
  })

  it.each<[string, unknown, string[], string[] | null]>([
    ['keeps only the strings of an array', ['KSFO', 3], ['KSFO'], ['KSFO']],
    ['drops a string that is not an array', 'KSFO', [], null],
    ['keeps valid values', ['KSFO', 'KMRY'], ['KSFO', 'KMRY'], ['KSFO', 'KMRY']],
    ['keeps empty arrays', [], [], []],
  ])('%s', async (_name, stored, dismissed, announced) => {
    const { after } = await rehydrateUi({ sceneryBannerDismissed: stored, sceneryAnnounced: stored })
    expect(after.sceneryBannerDismissed).toEqual(dismissed)
    expect(after.sceneryAnnounced).toEqual(announced)
  })
})

describe('3D buildings before the choice of three', () => {
  /** A state with the old switch as given, or without it */
  function oldState(old: { show3DBuildings?: unknown }, level: QualityLevel = 'high') {
    const state = structuredClone(withQualityValues(DEFAULT_SETTINGS, QUALITY_LEVELS[level]))
    const { buildings3D: _buildings, ...cesium } = state.cesium
    const insetGraphics = { ...state.graphics.insetGraphics, buildings: true }
    return {
      ...structuredClone(DEFAULT_SETTINGS),
      ...state,
      cesium: { ...cesium, ...old },
      graphics: { ...state.graphics, insetGraphics },
    }
  }
  const imported = (file: object) => {
    expect(useSettingsStore.getState().importSettings(JSON.stringify(file))).toBe(true)
    return useSettingsStore.getState().cesium
  }

  it.each([
    ['on', { show3DBuildings: true }, 'all'],
    ['off', { show3DBuildings: false }, 'off'],
    ['missing', {}, 'off'],
    ['a string', { show3DBuildings: 'yes' }, 'off'],
  ] as const)('a version 48 state with the switch %s reads as the new value', (_name, old, expected) => {
    const migrated = migrate(oldState(old), 48)
    expect(migrated.cesium.buildings3D).toBe(expected)
    expect(migrated.cesium).not.toHaveProperty('show3DBuildings')
    expect(migrated.graphics.insetGraphics.buildings).toBe(true)
  })

  /** A hand-made set as version 48 kept it, with the old switch as given */
  function oldKeptSet(show3DBuildings: unknown) {
    const { cesium, ...rest } = structuredClone(QUALITY_LEVELS.low)
    const { buildings3D: _buildings, ...others } = cesium
    return { ...rest, cesium: { ...others, show3DBuildings } }
  }

  it.each([
    ['on', true, 'all'],
    ['off', false, 'off'],
    ['a string', 'yes', 'off'],
  ] as const)('the kept set of a version 48 state with the switch %s is converted too', (_name, old, expected) => {
    const migrated = migrate({ ...oldState({ show3DBuildings: true }), customQuality: oldKeptSet(old) }, 48)
    const { cesium } = QUALITY_LEVELS.low
    expect(migrated).toHaveProperty('customQuality', {
      ...QUALITY_LEVELS.low,
      cesium: { ...cesium, buildings3D: expected },
    })
  })

  it('a version 48 state without a kept set stays without one', () => {
    const migrated = migrate({ ...oldState({ show3DBuildings: true }), customQuality: null }, 48)
    expect(migrated).toHaveProperty('customQuality', null)
  })

  it('Custom brings the kept choice back after the upgrade, without the old switch', async () => {
    const state = { ...oldState({ show3DBuildings: false }, 'low'), customQuality: oldKeptSet(true) }
    storageState.storage.setItem('settings-store', JSON.stringify({ state, version: 48 }))
    await useSettingsStore.persist.rehydrate()
    expect(useSettingsStore.getState().cesium.buildings3D).toBe('off')
    useSettingsStore.getState().applyQualityLevel('custom')
    expect(useSettingsStore.getState().cesium.buildings3D).toBe('all')
    expect(useSettingsStore.getState().cesium).not.toHaveProperty('show3DBuildings')
  })

  it.each([
    ['medium', true],
    ['low', false],
  ] as const)('a version 44 state at %s keeps that as its chosen level', (level, show3DBuildings) => {
    expect(migrate(oldState({ show3DBuildings }, level), 44)).toHaveProperty('chosenQualityLevel', level)
  })

  it('a flat version 1 state with the switch on reads as All after every step', () => {
    const migrated = migrate({ cesiumIonToken: '', show3DBuildings: true }, 1)
    expect(migrated.cesium.buildings3D).toBe('all')
    expect(migrated.cesium).not.toHaveProperty('show3DBuildings')
  })

  it.each([
    ['the old switch on', { show3DBuildings: true }, 'all'],
    ['the old switch off', { show3DBuildings: false }, 'off'],
    ['Tower cab only', { buildings3D: 'cab' }, 'cab'],
    ['an unknown value', { buildings3D: 'x' }, 'off'],
  ] as const)('a grouped import with %s sets it', (_name, cesium, expected) => {
    useSettingsStore.getState().updateCesiumSettings({ buildings3D: expected === 'all' ? 'off' : 'all' })
    const now = imported({ cesium })
    expect(now.buildings3D).toBe(expected)
    expect(now).not.toHaveProperty('show3DBuildings')
  })

  it.each([
    [true, 'all'],
    ['yes', 'off'],
  ])('a flat import with the old switch %j sets %s', (show3DBuildings, expected) => {
    expect(imported({ cesiumIonToken: '', show3DBuildings }).buildings3D).toBe(expected)
  })
})
