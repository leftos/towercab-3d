import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { isPanel, SETTINGS } from '@/components/UI/settings/registry'
import { MODELS_SECTIONS } from '@/components/UI/settings/registry/models'
import type { AllSettings, DeviceSetting, SharedSetting, SharedStore } from '@/components/UI/settings/registry/types'
import { useSettingsStore } from '@/stores/settingsStore'
import type { AircraftSettings } from '@/types/settings'
import { DEFAULT_GLOBAL_SETTINGS, DEFAULT_SETTINGS } from '@/types/settings'

const needs = (id: string) => `Needs ${SETTINGS.find((setting) => setting.id === id)?.label}`
const ORIENTATION_REASON = needs('models.rendering.orientationEmulation')

function settingById(id: string) {
  const def = SETTINGS.find((setting) => setting.id === id)
  if (!def) throw new Error(`no setting ${id}`)
  return def
}

function deviceSettingById(id: string): DeviceSetting {
  const def = settingById(id)
  if (def.scope !== 'device') throw new Error(`${id} is not a device setting`)
  return def
}

function sharedSettingById(id: string): SharedSetting {
  const def = settingById(id)
  if (def.scope !== 'shared') throw new Error(`${id} is not a shared setting`)
  return def
}

const withAircraft = (aircraft: Partial<AircraftSettings>): AllSettings => ({
  device: { ...DEFAULT_SETTINGS, aircraft: { ...DEFAULT_SETTINGS.aircraft, ...aircraft } },
  shared: DEFAULT_GLOBAL_SETTINGS,
})

/** The reason a row shows while its condition fails, whether fixed or picked from the settings */
function reasonOf(id: string, settings: AllSettings): string | null {
  const dependsOn = settingById(id).dependsOn
  if (!dependsOn || dependsOn.met(settings)) return null
  return typeof dependsOn.reason === 'function' ? dependsOn.reason(settings) : dependsOn.reason
}

beforeEach(() => {
  // The stores warn that this Node run has nothing to save to
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  useSettingsStore.getState().resetToDefaults()
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('the Aircraft models page', () => {
  it('has its sections, rows and panels in order', () => {
    expect(MODELS_SECTIONS.map(({ items }) => items.map((item) => item.id))).toEqual([
      [
        'models.rendering.fsltlBrightness',
        'models.rendering.builtinBrightness',
        'models.rendering.builtinTint',
        'models.rendering.orientationEmulation',
        'models.rendering.orientationIntensity',
        'models.rendering.outlines',
        'models.rendering.pushbackTugs',
      ],
      [
        'models.msfs.modelSources',
        'models.msfs.vmrFiles',
        'models.msfs.textureQuality',
        'models.msfs.cacheLimit',
        'models.msfs.skipGenericVmr',
        'models.msfs.modelCache',
      ],
    ])
  })

  it('shows its three MSFS panels in the desktop app alone', () => {
    const panels = MODELS_SECTIONS.flatMap((section) => section.items).filter(isPanel)
    expect(panels.map((panel) => panel.id)).toEqual([
      'models.msfs.modelSources',
      'models.msfs.vmrFiles',
      'models.msfs.modelCache',
    ])
    expect(panels.filter((panel) => panel.tauriOnly).map((panel) => panel.id)).toEqual(panels.map((panel) => panel.id))
  })

  it('has a dependency on pitch/roll emulation', () => {
    const dependent = MODELS_SECTIONS.flatMap((section) => section.items).filter((item) => 'dependsOn' in item)
    expect(dependent.map((item) => item.id)).toEqual(['models.rendering.orientationIntensity'])
  })

  it.each([
    [{ orientationEmulation: true }, true, null],
    [{ orientationEmulation: false }, false, ORIENTATION_REASON],
  ] as const)('orientation intensity with %j is %s, showing %s', (aircraft, met, reason) => {
    const settings = withAircraft(aircraft)
    expect(settingById('models.rendering.orientationIntensity').dependsOn?.met(settings)).toBe(met)
    expect(reasonOf('models.rendering.orientationIntensity', settings)).toBe(reason)
  })

  const OUTLINES = deviceSettingById('models.rendering.outlines')

  it.each([
    { scope: 'on', main: true, insets: true },
    { scope: 'main', main: true, insets: false },
    { scope: 'off', main: false, insets: false },
  ])('sets aircraft outlines to $scope in one graphics update', ({ scope, main, insets }) => {
    const update = vi.spyOn(useSettingsStore.getState(), 'updateGraphicsSettings')
    OUTLINES.set(useSettingsStore.getState(), scope)
    expect(update).toHaveBeenCalledExactlyOnceWith({
      enableAircraftSilhouettes: main,
      insetGraphics: expect.objectContaining({ silhouettes: insets }),
    })
    expect(OUTLINES.get(useSettingsStore.getState())).toBe(scope)
  })

  it('reads aircraft outlines as off while the main view has none, even if insets do', () => {
    const graphics = useSettingsStore.getState().graphics
    useSettingsStore.getState().updateGraphicsSettings({
      enableAircraftSilhouettes: false,
      insetGraphics: { ...graphics.insetGraphics, silhouettes: true },
    })
    expect(OUTLINES.get(useSettingsStore.getState())).toBe('off')
  })

  it('writes and reads the pushback tugs toggle', () => {
    const toggle = deviceSettingById('models.rendering.pushbackTugs')
    for (const on of [false, true]) {
      toggle.set(useSettingsStore.getState(), on)
      expect(useSettingsStore.getState().graphics.pushbackTugs).toBe(on)
      expect(toggle.get(useSettingsStore.getState())).toBe(on)
    }
  })

  const CACHE_LIMIT = sharedSettingById('models.msfs.cacheLimit')

  it('maps an unlimited cache size limit to unlimited and back', () => {
    const unlimited = {
      ...DEFAULT_GLOBAL_SETTINGS,
      msfsModels: { ...DEFAULT_GLOBAL_SETTINGS.msfsModels, cacheLimitMB: null },
    }
    expect(CACHE_LIMIT.get(unlimited)).toBe('unlimited')
    expect(
      CACHE_LIMIT.get({
        ...DEFAULT_GLOBAL_SETTINGS,
        msfsModels: { ...DEFAULT_GLOBAL_SETTINGS.msfsModels, cacheLimitMB: 2048 },
      }),
    ).toBe(2048)
    const update = vi.fn().mockResolvedValue(undefined)
    const store = { updateMsfsModels: update } as unknown as SharedStore
    void CACHE_LIMIT.set(store, 'unlimited')
    expect(update).toHaveBeenLastCalledWith({ cacheLimitMB: null })
    void CACHE_LIMIT.set(store, 2048)
    expect(update).toHaveBeenLastCalledWith({ cacheLimitMB: 2048 })
  })

  const SKIP_GENERIC = sharedSettingById('models.msfs.skipGenericVmr')

  it('writes skip generic VMR matches to msfsModels', () => {
    const update = vi.fn().mockResolvedValue(undefined)
    const store = { updateMsfsModels: update } as unknown as SharedStore
    void SKIP_GENERIC.set(store, true)
    expect(update).toHaveBeenCalledWith({ skipGenericVmrMatches: true })
  })
})
