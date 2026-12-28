import { describe, expect, it } from 'vitest'
import { QUALITY_LEVELS, SETTINGS_PRESETS } from '@/constants'
import type { QualityLevel } from '@/types'
import type { Buildings3D } from '@/types/settings'
import { DEFAULT_SETTINGS } from '@/types/settings'
import { devicePromptChoice, presetApplied, presetChangesList, presetWouldChange } from '@/utils/devicePreset'
import { type QualitySettingsGroups, withQualityValues } from '@/utils/qualityLevel'

/** Settings groups holding a level's quality values with the given replay length */
function levelSettings(level: QualityLevel, replayMinutes: number): QualitySettingsGroups {
  const groups = withQualityValues(DEFAULT_SETTINGS, QUALITY_LEVELS[level])
  return { ...groups, memory: { ...groups.memory, maxReplayDurationMinutes: replayMinutes } }
}

/** Settings groups of a new install for the given preset: its level and its replay length */
function newInstall(preset: keyof typeof SETTINGS_PRESETS): QualitySettingsGroups {
  const spec = SETTINGS_PRESETS[preset]
  return levelSettings(spec.level, spec.maxReplayDurationMinutes)
}

function withBuildings(settings: QualitySettingsGroups, buildings3D: Buildings3D): QualitySettingsGroups {
  return { ...settings, cesium: { ...settings.cesium, buildings3D } }
}

function withMsaa(settings: QualitySettingsGroups, msaaSamples: 1 | 2 | 4 | 8): QualitySettingsGroups {
  return { ...settings, graphics: { ...settings.graphics, msaaSamples } }
}

describe('presetChangesList', () => {
  it('lists the iPad preset values', () => {
    expect(presetChangesList('ipad')).toEqual([
      'Shadows: Off',
      'Anti-aliasing: 2x MSAA',
      'Terrain: Medium quality',
      'Tile cache: 500 tiles',
      'Weather quality: Medium',
      '3D building detail: Reduced',
      'Replay: 5 minutes',
    ])
  })

  it('lists the mobile preset values', () => {
    expect(presetChangesList('mobile')).toEqual([
      'Shadows: Off',
      'Anti-aliasing: None',
      'Terrain: Low quality',
      'Tile cache: 200 tiles',
      'Weather quality: Low',
      '3D building detail: Reduced',
      'Replay: 3 minutes',
    ])
  })
})

describe('devicePromptChoice', () => {
  type Row = [boolean, boolean, boolean, boolean, 'show' | 'skip' | 'none']
  const ROWS: Row[] = [
    [true, true, false, true, 'none'],
    [true, true, false, false, 'none'],
    [true, true, true, true, 'none'],
    [true, true, true, false, 'none'],
    [true, false, false, true, 'none'],
    [true, false, false, false, 'none'],
    [true, false, true, true, 'none'],
    [true, false, true, false, 'none'],
    [false, false, false, true, 'none'],
    [false, false, false, false, 'none'],
    [false, false, true, true, 'none'],
    [false, false, true, false, 'none'],
    [false, true, true, true, 'skip'],
    [false, true, true, false, 'skip'],
    [false, true, false, true, 'show'],
    [false, true, false, false, 'skip'],
  ]

  it.each(ROWS)(
    'with dismissed=%s, touch=%s, desktop app=%s and preset changes=%s returns %s',
    (dismissed, touch, desktopApp, changes, expected) => {
      const settings = changes ? levelSettings('high', 15) : newInstall('ipad')
      expect(devicePromptChoice(dismissed, touch, desktopApp, settings, 'ipad')).toBe(expected)
    },
  )
})

describe('presetApplied', () => {
  it.each(['desktop', 'ipad', 'mobile'] as const)('leaves Tower cab only with the %s preset', (preset) => {
    const applied = presetApplied(withBuildings(newInstall('desktop'), 'cab'), preset)
    expect(applied.cesium.buildings3D).toBe('cab')
  })
})

describe('presetWouldChange', () => {
  it.each(['ipad', 'mobile'] as const)('is false for a new install on the %s preset', (preset) => {
    expect(presetWouldChange(newInstall(preset), preset)).toBe(false)
  })

  it.each(['ipad', 'mobile'] as const)('is false for a new %s install whatever 3D Buildings is set to', (preset) => {
    const settings = newInstall(preset)
    for (const buildings3D of ['all', 'cab', 'off'] as const) {
      expect(presetWouldChange(withBuildings(settings, buildings3D), preset)).toBe(false)
    }
  })

  it('is true for an iPad holding desktop settings', () => {
    expect(presetWouldChange(levelSettings('high', 15), 'ipad')).toBe(true)
  })

  it('is true for Medium with one quality key changed', () => {
    const settings = newInstall('ipad')
    expect(presetWouldChange(withMsaa(settings, 4), 'ipad')).toBe(true)
  })

  it('is true for Medium with 15 minutes of replay', () => {
    expect(presetWouldChange(levelSettings('medium', 15), 'ipad')).toBe(true)
  })

  it.each(['desktop', 'ipad', 'mobile'] as const)('is false after applying the %s preset from any start', (preset) => {
    const starts: QualitySettingsGroups[] = [
      newInstall('ipad'),
      newInstall('mobile'),
      levelSettings('ultra', 30),
      withBuildings(levelSettings('high', 15), 'off'),
      withMsaa(levelSettings('medium', 5), 8),
    ]
    for (const start of starts) {
      expect(presetWouldChange(presetApplied(start, preset), preset)).toBe(false)
    }
  })
})
