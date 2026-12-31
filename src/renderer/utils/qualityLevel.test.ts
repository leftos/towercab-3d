import { describe, expect, it } from 'vitest'
import { QUALITY_LEVELS } from '@/constants'
import type { Buildings3D, QualityLevel, QualityValues } from '@/types/settings'
import { DEFAULT_SETTINGS } from '@/types/settings'
import { matchQualityLevel, type QualitySettingsGroups, qualityValuesOf, withQualityValues } from '@/utils/qualityLevel'

type Node = Record<string, unknown>

/** A value that differs from `value` and keeps its primitive kind */
function alternate(value: unknown): unknown {
  if (typeof value === 'boolean') return !value
  if (typeof value === 'number') return value + 1
  return `${String(value)}-changed`
}

/** Dotted paths to every leaf of a table level, derived from the level itself */
function leafPaths(node: Node, prefix: string[] = []): string[][] {
  return Object.entries(node).flatMap(([key, value]) =>
    typeof value === 'object' && value !== null ? leafPaths(value as Node, [...prefix, key]) : [[...prefix, key]],
  )
}

function getAt(node: Node, path: string[]): unknown {
  return path.reduce<unknown>((current, key) => (current as Node)[key], node)
}

function setAt(node: Node, path: string[], value: unknown): void {
  const parent = path.slice(0, -1).reduce<Node>((current, key) => current[key] as Node, node)
  parent[path[path.length - 1]] = value
}

const LEVEL_NAMES = Object.keys(QUALITY_LEVELS) as QualityLevel[]

describe('matchQualityLevel', () => {
  it.each(LEVEL_NAMES)('reads %s when that level is written over the defaults', (level) => {
    const settings = withQualityValues(DEFAULT_SETTINGS, QUALITY_LEVELS[level])
    expect(matchQualityLevel(settings)).toBe(level)
  })

  it('reads High for the defaults with all 3D buildings, and Custom with the tower cab only or none', () => {
    const buildings = (buildings3D: Buildings3D): QualitySettingsGroups => ({
      graphics: DEFAULT_SETTINGS.graphics,
      cesium: { ...DEFAULT_SETTINGS.cesium, buildings3D },
      weather: DEFAULT_SETTINGS.weather,
      memory: DEFAULT_SETTINGS.memory,
    })
    expect(matchQualityLevel(buildings('all'))).toBe('high')
    expect(matchQualityLevel(buildings('cab'))).toBe('custom')
    expect(matchQualityLevel(buildings('off'))).toBe('custom')
  })

  it.each([
    ['low', 'off'],
    ['medium', 'all'],
    ['high', 'all'],
    ['ultra', 'all'],
  ] as const)('sets 3D buildings at %s to %s', (level, buildings3D) => {
    expect(QUALITY_LEVELS[level].cesium.buildings3D).toBe(buildings3D)
  })

  it('reads Custom for High with any single table key changed, and High with it changed back', () => {
    const paths = leafPaths(QUALITY_LEVELS.high as unknown as Node)
    expect(paths.length).toBeGreaterThan(0)
    for (const path of paths) {
      const mutated = structuredClone(QUALITY_LEVELS.high) as unknown as Node
      const original = getAt(mutated, path)
      setAt(mutated, path, alternate(original))
      const changed = withQualityValues(DEFAULT_SETTINGS, mutated as unknown as QualityValues)
      expect(matchQualityLevel(changed), path.join('.')).toBe('custom')
      setAt(mutated, path, original)
      const restored = withQualityValues(DEFAULT_SETTINGS, mutated as unknown as QualityValues)
      expect(matchQualityLevel(restored), path.join('.')).toBe('high')
    }
  })

  it('keeps the name when a key the table does not set changes', () => {
    const high = withQualityValues(DEFAULT_SETTINGS, QUALITY_LEVELS.high)
    const settings: QualitySettingsGroups = {
      ...high,
      graphics: {
        ...high.graphics,
        maxFramerate: 144,
        insetGraphics: { ...high.graphics.insetGraphics, maxFramerate: 60, buildings: true },
      },
      weather: { ...high.weather, precipitationIntensity: 1.8 },
      memory: { ...high.memory, maxReplayDurationMinutes: 30 },
    }
    expect(matchQualityLevel(settings)).toBe('high')
  })

  it('defines four levels that differ from each other', () => {
    for (const a of LEVEL_NAMES) {
      for (const b of LEVEL_NAMES) {
        if (a !== b) expect(QUALITY_LEVELS[a], `${a} vs ${b}`).not.toEqual(QUALITY_LEVELS[b])
      }
    }
  })
})

describe('qualityValuesOf', () => {
  it('picks only the keys the table sets', () => {
    const picked = qualityValuesOf({
      ...DEFAULT_SETTINGS,
      graphics: { ...DEFAULT_SETTINGS.graphics, maxFramerate: 144 },
    })
    expect(picked).toEqual({
      ...QUALITY_LEVELS.high,
      cesium: { ...QUALITY_LEVELS.high.cesium, buildings3D: 'off' },
    })
  })
})

describe('withQualityValues', () => {
  it.each(LEVEL_NAMES)('writing %s keeps the frame rate limits, inset buildings and replay length', (level) => {
    const base: QualitySettingsGroups = {
      ...DEFAULT_SETTINGS,
      graphics: {
        ...DEFAULT_SETTINGS.graphics,
        maxFramerate: 144,
        insetGraphics: { ...DEFAULT_SETTINGS.graphics.insetGraphics, maxFramerate: 30, buildings: true },
      },
      weather: { ...DEFAULT_SETTINGS.weather, precipitationIntensity: 1.8 },
      memory: { ...DEFAULT_SETTINGS.memory, maxReplayDurationMinutes: 30 },
    }
    const written = withQualityValues(base, QUALITY_LEVELS[level])
    expect(written.graphics.maxFramerate).toBe(144)
    expect(written.graphics.insetGraphics).toMatchObject({ maxFramerate: 30, buildings: true })
    expect(written.weather.precipitationIntensity).toBe(1.8)
    expect(written.memory.maxReplayDurationMinutes).toBe(30)
  })

  it('changes neither argument', () => {
    const settings = withQualityValues(DEFAULT_SETTINGS, QUALITY_LEVELS.low)
    const values = structuredClone(QUALITY_LEVELS.ultra)
    const settingsBefore = structuredClone(settings)
    const valuesBefore = structuredClone(values)
    withQualityValues(settings, values)
    expect(settings).toEqual(settingsBefore)
    expect(values).toEqual(valuesBefore)
  })
})
