import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { changedCategories, resetChanged, resettable } from '@/components/UI/settings/changedFilter'
import { SETTINGS } from '@/components/UI/settings/registry'
import type { SettingDef } from '@/components/UI/settings/registry/types'
import { changedIdsReader } from '@/components/UI/settings/settingAccess'
import { catalog } from '@/components/UI/settings/settingSearch'
import { useGlobalSettingsStore } from '@/stores/globalSettingsStore'
import { useSettingsStore } from '@/stores/settingsStore'
import { DEFAULT_GLOBAL_SETTINGS } from '@/types/settings'

const settingById = (id: string): SettingDef => {
  const def = SETTINGS.find((setting) => setting.id === id)
  if (!def) throw new Error(`no setting ${id}`)
  return def
}
const HDR = settingById('scene.quality.hdr')
const DARKNESS = settingById('scene.shadows.darkness')
const BACKEND = settingById('scene.quality.backend')
const HUE = settingById('connections.imagery.hueShift')
const SATURATION = settingById('connections.imagery.saturation')

const idsOf = (defs: readonly SettingDef[]) => defs.map((def) => def.id)
const hdr = () => useSettingsStore.getState().graphics.enableHdr
const backend = () => useGlobalSettingsStore.getState().renderingBackend

beforeEach(() => {
  // The stores warn that this Node run has nothing to save to
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  useSettingsStore.getState().resetToDefaults()
  useGlobalSettingsStore.setState(structuredClone(DEFAULT_GLOBAL_SETTINGS))
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('the reset of a section in the changed settings', () => {
  function changeAll() {
    useSettingsStore.getState().updateGraphicsSettings({ enableHdr: !hdr() })
    useGlobalSettingsStore.setState({ renderingBackend: 'gl' })
  }

  it('touches the changed settings it is given and no other', () => {
    const before = hdr()
    changeAll()
    useSettingsStore.getState().updateGraphicsSettings({ shadowDarkness: 0.6 })
    expect(idsOf(resettable([HDR, BACKEND, HUE], false))).toEqual([HDR.id, BACKEND.id])
    resetChanged([HDR, BACKEND, HUE], false)
    expect(hdr()).toBe(before)
    expect(backend()).toBe(DEFAULT_GLOBAL_SETTINGS.renderingBackend)
    expect(useSettingsStore.getState().graphics.shadowDarkness).toBe(0.6)
  })

  it('leaves shared settings alone in a remote browser', () => {
    const before = hdr()
    changeAll()
    expect(idsOf(resettable([HDR, BACKEND], true))).toEqual([HDR.id])
    resetChanged([HDR, BACKEND], true)
    expect(hdr()).toBe(before)
    expect(backend()).toBe('gl')
  })

  it('puts back a changed setting that another one disables', () => {
    useSettingsStore.getState().updateGraphicsSettings({ enableShadows: false, shadowDarkness: 0.6 })
    resetChanged([DARKNESS], false)
    expect(useSettingsStore.getState().graphics.shadowDarkness).toBe(0.3)
  })

  it('puts back every one of several values the store keeps together', () => {
    const { imagery } = useGlobalSettingsStore.getState()
    useGlobalSettingsStore.setState({
      imagery: { ...imagery, cesiumAdjustments: { ...imagery.cesiumAdjustments, hueShift: 45, saturation: 2 } },
    })
    resetChanged([HUE, SATURATION], false)
    expect(useGlobalSettingsStore.getState().imagery).toEqual(DEFAULT_GLOBAL_SETTINGS.imagery)
  })
})

describe('the categories with changed settings', () => {
  const entries = catalog(false)
  const changedNow = () => changedCategories(entries, changedIdsReader(SETTINGS)())

  it('are none while everything is at its default', () => {
    expect([...changedNow()]).toEqual([])
  })

  it('are only those that hold a changed setting, never Mods or About', () => {
    useSettingsStore.getState().updateGraphicsSettings({ enableHdr: !hdr() })
    expect([...changedNow()]).toEqual(['scene'])
    const { imagery } = useGlobalSettingsStore.getState()
    useGlobalSettingsStore.setState({
      imagery: { ...imagery, cesiumAdjustments: { ...imagery.cesiumAdjustments, hueShift: 45 } },
    })
    expect([...changedNow()].sort()).toEqual(['connections', 'scene'])
    const all = changedCategories(entries, idsOf(SETTINGS))
    expect([...all].filter((id: string) => id === 'mods' || id === 'about')).toEqual([])
  })
})
