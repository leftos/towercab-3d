/**
 * Device presets: the values a device preset writes into the settings, whether
 * applying it would change anything, what the optimisation window does, and the
 * preset a new install starts at.
 */

import { QUALITY_LEVELS, SETTINGS_PRESETS } from '@/constants'
import type { QualityValues, SettingsPreset } from '@/types'
import { deviceSettingsPreset } from '@/utils/deviceDetection'
import { type QualitySettingsGroups, qualityValuesOf, sameValues, withQualityValues } from '@/utils/qualityLevel'
import { isTauri } from '@/utils/tauriApi'

/**
 * The preset a new install starts at and a reset goes back to: desktop outside a
 * browser and in the desktop app, otherwise the device's preset.
 *
 * @returns The preset a new or reset install takes
 */
export function defaultSettingsPreset(): SettingsPreset {
  if (typeof window === 'undefined' || isTauri()) return 'desktop'
  return deviceSettingsPreset()
}

/**
 * The settings groups after applying a preset: its level's quality values, with
 * the 3D buildings switch left as it is, and its replay length.
 *
 * @param settings - The settings groups to write into
 * @param preset - The preset to apply
 * @returns New settings groups holding the preset's values
 */
export function presetApplied(settings: QualitySettingsGroups, preset: SettingsPreset): QualitySettingsGroups {
  const spec = SETTINGS_PRESETS[preset]
  const level = QUALITY_LEVELS[spec.level]
  const values: QualityValues = {
    ...level,
    cesium: { ...level.cesium, show3DBuildings: settings.cesium.show3DBuildings },
  }
  const next = withQualityValues(settings, values)
  return {
    ...next,
    memory: { ...next.memory, maxReplayDurationMinutes: spec.maxReplayDurationMinutes },
  }
}

/**
 * Whether applying a preset would change the settings: any quality value or the
 * replay length. The 3D buildings switch never counts, since a preset leaves it.
 *
 * @param settings - The settings groups holding the current values
 * @param preset - The preset to test
 * @returns True when applying the preset would change a value
 */
export function presetWouldChange(settings: QualitySettingsGroups, preset: SettingsPreset): boolean {
  const next = presetApplied(settings, preset)
  return (
    settings.memory.maxReplayDurationMinutes !== next.memory.maxReplayDurationMinutes ||
    !sameValues(qualityValuesOf(settings), qualityValuesOf(next))
  )
}

/** What the device optimisation window does when its delay ends */
export type DevicePromptChoice = 'show' | 'skip' | 'none'

/**
 * The device optimisation window's action when its delay ends: none when already
 * dismissed or without touch input; skip when the desktop app runs or applying the
 * preset would change nothing, which sets the dismissed flag so the touch
 * introduction follows; show when the window should appear.
 *
 * @param dismissed - Whether the optimisation prompt was already dismissed
 * @param touchDevice - Whether the device has touch input
 * @param desktopApp - Whether the page runs in the desktop app
 * @param settings - The settings groups holding the current values
 * @param preset - The device preset the window would apply
 * @returns 'show' to show the window, 'skip' to set the dismissed flag, 'none' to do nothing
 */
export function devicePromptChoice(
  dismissed: boolean,
  touchDevice: boolean,
  desktopApp: boolean,
  settings: QualitySettingsGroups,
  preset: SettingsPreset,
): DevicePromptChoice {
  if (dismissed || !touchDevice) return 'none'
  if (desktopApp || !presetWouldChange(settings, preset)) return 'skip'
  return 'show'
}

function antiAliasingWord(msaaSamples: number): string {
  return msaaSamples <= 1 ? 'None' : `${msaaSamples}x MSAA`
}

function terrainWord(terrainQuality: number): string {
  if (terrainQuality <= 1) return 'Low quality'
  if (terrainQuality === 2) return 'Medium quality'
  return 'High quality'
}

function capitalize(word: string): string {
  return word.charAt(0).toUpperCase() + word.slice(1)
}

/**
 * The settings a preset changes, one line per value, for the optimisation prompt:
 * made from the preset's level's values and its replay length.
 *
 * @param preset - The device preset to describe
 * @returns One line per setting the preset sets
 */
export function presetChangesList(preset: SettingsPreset): string[] {
  const spec = SETTINGS_PRESETS[preset]
  const level = QUALITY_LEVELS[spec.level]
  return [
    `Shadows: ${level.graphics.enableShadows ? 'On' : 'Off'}`,
    `Anti-aliasing: ${antiAliasingWord(level.graphics.msaaSamples)}`,
    `Terrain: ${terrainWord(level.cesium.terrainQuality)}`,
    `Tile cache: ${level.memory.inMemoryTileCacheSize} tiles`,
    `Weather quality: ${capitalize(level.weather.stageQuality)}`,
    `3D building detail: ${level.cesium.buildingEffects === 'full' ? 'Full' : 'Reduced'}`,
    `Replay: ${spec.maxReplayDurationMinutes} minutes`,
  ]
}
