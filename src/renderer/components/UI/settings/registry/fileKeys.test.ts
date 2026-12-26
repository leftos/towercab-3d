import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SETTINGS } from '@/components/UI/settings/registry'

vi.mock('@/services/AircraftModelService', () => ({
  aircraftModelService: { clearCache: vi.fn() },
}))

vi.mock('@/services/MSFSModelConversionService', () => ({
  MSFSModelConversionService: { indexSourceOnDemand: vi.fn() },
}))

vi.mock('@/stores/indexingStore', () => ({
  useIndexingStore: {
    getState: () => ({ startIndexing: vi.fn(), updateProgress: vi.fn(), finishIndexing: vi.fn(), cancel: vi.fn() }),
  },
}))

// Switching the source starts and stops the traffic downloads; here it only writes the setting
vi.mock('@/components/UI/settings/trafficSource', () => ({
  switchTrafficSource: vi.fn((store: SharedStore, dataSource: DataSourceType) =>
    store.updateRealTraffic({ dataSource }),
  ),
  connectRealTraffic: vi.fn(),
}))

vi.mock('@/utils/tauriApi', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/utils/tauriApi')>()),
  isTauri: vi.fn(() => false),
}))

import type { ControlSpec, SettingDef, SettingValue, SharedStore } from '@/components/UI/settings/registry/types'
import { currentSettings, type SettingPart, settingParts } from '@/components/UI/settings/settingAccess'
import { useGlobalSettingsStore } from '@/stores/globalSettingsStore'
import { useSettingsStore } from '@/stores/settingsStore'
import type { DataSourceType } from '@/types'
import { DEFAULT_GLOBAL_SETTINGS, DEFAULT_SETTINGS } from '@/types/settings'

/** The settings of one machine, which no settings file holds: the backend, the YAAT address and the server */
const MACHINE_ONLY = [
  'connections.server.allowNonLocalClients',
  'connections.server.autoStart',
  'connections.server.minimizeToTray',
  'connections.vnas.yaatLocalUrl',
  'scene.quality.backend',
]

const SECRETS = ['cesium.cesiumIonToken', 'cesiumIonToken', 'imagery.googleMapsApiKey', 'realtraffic.licenseKey']

const AXES_VALUES = [
  { invertX: false, invertY: false },
  { invertX: true, invertY: false },
  { invertX: false, invertY: true },
]

/** The values the control can set that differ from the given one */
function otherValues(control: ControlSpec, value: SettingValue): SettingValue[] {
  switch (control.kind) {
    case 'toggle':
      return [!value]
    case 'text':
      return [`${value}x`]
    case 'slider':
      return [control.min, control.max].filter((end) => end !== value)
    case 'axes':
      return AXES_VALUES.filter((axes) => JSON.stringify(axes) !== JSON.stringify(value))
    case 'select':
    case 'segmented':
      return control.options.map((option) => option.value).filter((option) => option !== value)
  }
}

const isGroup = (value: unknown): value is object =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

/** Each value under its dotted path, an object's fields one by one down to a value that is no object */
function leaves(path: string, value: unknown): [string, string][] {
  if (!isGroup(value)) return [[path, JSON.stringify(value)]]
  return Object.entries(value).flatMap(([name, held]) => leaves(`${path}.${name}`, held))
}

/** The values of a store's settings, without its actions and its own state */
function valuesByKey(state: object, groups: readonly string[]): Map<string, string> {
  const entries = Object.entries(state).filter(([name]) => groups.includes(name))
  return new Map(entries.flatMap(([name, value]) => leaves(name, value)))
}

function storeValues(def: SettingDef): Map<string, string> {
  return def.scope === 'device'
    ? valuesByKey(useSettingsStore.getState(), Object.keys(DEFAULT_SETTINGS))
    : valuesByKey(useGlobalSettingsStore.getState(), Object.keys(DEFAULT_GLOBAL_SETTINGS))
}

/** Default stores, with the imagery provider that decides which colours the colour settings write */
function startStores(provider: 'cesium' | 'google'): void {
  useSettingsStore.getState().resetToDefaults()
  const shared = structuredClone(DEFAULT_GLOBAL_SETTINGS)
  useGlobalSettingsStore.setState({ ...shared, imagery: { ...shared.imagery, provider } })
}

/** The keys whose value changes when the part is written; a shared write may reach its store a few ticks later */
async function keysWritten(def: SettingDef, part: SettingPart, value: SettingValue): Promise<string[]> {
  const before = storeValues(def)
  void part.write(value)
  await new Promise((done) => setTimeout(done, 0))
  const after = storeValues(def)
  return [...new Set([...before.keys(), ...after.keys()])].filter((key) => before.get(key) !== after.get(key))
}

/** Every key that any other value of any part of the setting writes, with either imagery provider */
async function allKeysWritten(def: SettingDef): Promise<string[]> {
  const written = new Set<string>()
  for (const provider of ['cesium', 'google'] as const) {
    for (const part of settingParts(def)) {
      startStores(provider)
      for (const value of otherValues(part.control, part.read(currentSettings()))) {
        startStores(provider)
        for (const key of await keysWritten(def, part, value)) written.add(key)
      }
    }
  }
  return [...written].sort()
}

beforeEach(() => {
  // The stores warn that this Node run has nothing to save to
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

afterEach(() => {
  vi.restoreAllMocks()
})

const EXPORTED = SETTINGS.filter((def) => def.fileKeys !== 'machine')

describe('the file keys of the settings', () => {
  it.each(EXPORTED.map((def) => [def.id, def] as const))(
    '%s names every key it writes, and no other',
    async (_id, def) => {
      expect(await allKeysWritten(def)).toEqual([...def.fileKeys].sort())
    },
  )

  it('leaves only the settings of one machine out of a settings file', () => {
    const machine = SETTINGS.filter((def) => def.fileKeys === 'machine').map((def) => def.id)
    expect(machine.sort()).toEqual(MACHINE_ONLY)
  })

  // No switch sets another setting's value on purpose, so no share is allowed
  it('gives no two settings one key', () => {
    const holders = new Map<string, string[]>()
    for (const def of EXPORTED) {
      for (const key of def.fileKeys) holders.set(key, [...(holders.get(key) ?? []), def.id])
    }
    expect([...holders].filter(([, ids]) => ids.length > 1)).toEqual([])
  })

  it('names no key or token', () => {
    const keys: string[] = EXPORTED.flatMap((def) => [...def.fileKeys])
    expect(keys.filter((key) => SECRETS.includes(key))).toEqual([])
  })
})
