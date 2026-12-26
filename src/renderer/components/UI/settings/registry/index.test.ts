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

import type { ControlSpec, SettingValue, SharedStore } from '@/components/UI/settings/registry/types'
import {
  currentSettings,
  isChanged,
  referenceSettings,
  resetSetting,
  settingParts,
} from '@/components/UI/settings/settingAccess'
import { useGlobalSettingsStore } from '@/stores/globalSettingsStore'
import { useSettingsStore } from '@/stores/settingsStore'
import type { DataSourceType, QualityLevel } from '@/types'
import { DEFAULT_GLOBAL_SETTINGS, DEFAULT_SETTINGS } from '@/types/settings'
import { matchQualityLevel } from '@/utils/qualityLevel'

const LEVELS: readonly QualityLevel[] = ['low', 'medium', 'high', 'ultra']
const BY_ID = SETTINGS.map((def) => [def.id, def] as const)

/** Whether a control can show the value: inside a slider's range, or among the options */
function accepts(control: ControlSpec, value: SettingValue): boolean {
  switch (control.kind) {
    case 'toggle':
      return typeof value === 'boolean'
    case 'text':
      return typeof value === 'string'
    case 'slider':
      return typeof value === 'number' && value >= control.min && value <= control.max
    case 'axes':
      return typeof value === 'object'
    case 'select':
    case 'segmented':
      return control.options.some((option) => option.value === value)
  }
}

const AXES_VALUES = [
  { invertX: false, invertY: false },
  { invertX: true, invertY: false },
  { invertX: false, invertY: true },
  { invertX: true, invertY: true },
]

/** The values the control can set that differ from the given one: a slider's ends, every other option */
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

/** A shared setting may reach its store a few microtasks after its write is called */
function settle(): Promise<void> {
  return new Promise((done) => setTimeout(done, 0))
}

beforeEach(() => {
  // The stores warn that this Node run has nothing to save to
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  useSettingsStore.getState().resetToDefaults()
  useGlobalSettingsStore.setState(structuredClone(DEFAULT_GLOBAL_SETTINGS))
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('the settings registry', () => {
  it('gives every setting its own dotted id', () => {
    const ids = SETTINGS.map((def) => def.id)
    expect(new Set(ids).size).toBe(ids.length)
    for (const id of ids) expect(id).toMatch(/^[a-z][A-Za-z0-9]*(\.[a-z][A-Za-z0-9]*)+$/)
  })

  it('holds settings of both stores', () => {
    expect(new Set(SETTINGS.map((def) => def.scope))).toEqual(new Set(['device', 'shared']))
  })

  it.each(BY_ID)('%s has its default, and its value at every level, inside its range or options', (_id, def) => {
    const untouched = [
      { device: DEFAULT_SETTINGS, shared: DEFAULT_GLOBAL_SETTINGS },
      ...LEVELS.map((level) => referenceSettings(level)),
    ]
    for (const settings of untouched) {
      for (const part of settingParts(def)) {
        const value = part.read(settings)
        expect(accepts(part.control, value), `${def.id}: ${value}`).toBe(true)
      }
    }
  })

  it.each(BY_ID)('%s reads back what it writes', async (_id, def) => {
    for (const part of settingParts(def)) {
      for (const next of otherValues(part.control, part.read(currentSettings()))) {
        void part.write(next)
        await settle()
        expect(part.read(currentSettings())).toBe(next)
      }
    }
  })

  it.each(BY_ID)('%s is changed once written and unchanged once reset', async (_id, def) => {
    const changed = () => isChanged(def, currentSettings(), referenceSettings('high'))
    expect(changed()).toBe(false)
    for (const part of settingParts(def)) {
      for (const next of otherValues(part.control, part.read(currentSettings()))) {
        void part.write(next)
        await settle()
        expect(changed()).toBe(true)
        resetSetting(def)
        await settle()
        expect(changed()).toBe(false)
      }
    }
  })

  it.each(LEVELS)('shows %s again once every row is reset', async (level) => {
    useSettingsStore.getState().applyQualityLevel(level)
    for (const def of SETTINGS) {
      for (const part of settingParts(def)) {
        void part.write(otherValues(part.control, part.read(currentSettings()))[0])
      }
    }
    await settle()
    expect(matchQualityLevel(useSettingsStore.getState())).toBe('custom')

    for (const def of SETTINGS) resetSetting(def)
    await settle()
    expect(matchQualityLevel(useSettingsStore.getState())).toBe(level)
  })
})
