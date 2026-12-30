import { beforeEach, describe, expect, it, vi } from 'vitest'
import { QUALITY_LEVELS } from '@/constants'
import { useSettingsStore } from '@/stores/settingsStore'
import type { QualityLevel, QualityValues } from '@/types'
import { DEFAULT_SETTINGS } from '@/types/settings'
import { matchQualityLevel, withQualityValues } from '@/utils/qualityLevel'

// The persist middleware attaches `persist` (and its migrate option) only when `window.localStorage` exists at store creation.
vi.hoisted(() => {
  const storage = { getItem: () => null, setItem: () => {}, removeItem: () => {} }
  Object.defineProperty(globalThis, 'window', { value: { localStorage: storage }, configurable: true, writable: true })
})

type MigratedState = typeof DEFAULT_SETTINGS & {
  customQuality?: QualityValues | null
  chosenQualityLevel?: QualityLevel
}

const LEVELS = ['low', 'medium', 'high', 'ultra'] as const

/** Runs the store's own migration; whatever the state was, its graphics lose the old switch */
function migrate(state: object, version = 51): MigratedState {
  const migrateFn = useSettingsStore.persist.getOptions().migrate
  if (!migrateFn) throw new Error('settings store has no migrate function')
  const migrated = migrateFn(structuredClone(state), version) as unknown as MigratedState
  expect(migrated.graphics).not.toHaveProperty('aircraftShadowsOnly')
  return migrated
}

/** The graphics values of a level without the building shadows, which older versions did not have */
function oldGraphics<T extends { buildingShadows: boolean }>(graphics: T): Omit<T, 'buildingShadows'> {
  const { buildingShadows: _new, ...old } = graphics
  return old
}

/** A state with every value of a level, the old switch as given and the graphics `changes` */
function oldState(level: QualityLevel, aircraftShadowsOnly: boolean, changes: object = {}) {
  const groups = structuredClone(withQualityValues(DEFAULT_SETTINGS, QUALITY_LEVELS[level]))
  const graphics = { ...oldGraphics(groups.graphics), ...changes, aircraftShadowsOnly }
  return { ...structuredClone(DEFAULT_SETTINGS), ...groups, graphics }
}

describe('building shadows of a version 51 state', () => {
  it.each([
    ['low', false],
    ['medium', false],
    ['high', true],
    ['ultra', true],
  ] as const)('with every value of %s are %s, and it still matches the level', (level, expected) => {
    const migrated = migrate(oldState(level, true))
    expect(migrated.graphics.buildingShadows).toBe(expected)
    expect(matchQualityLevel(migrated)).toBe(level)
  })

  it.each([
    ['on', true, false],
    ['off', false, true],
  ] as const)(
    'with a mix of its own and the old switch %s are %s to %s, and nothing else changes',
    (_name, old, expected) => {
      const state = oldState('high', old, { msaaSamples: 2 })
      const { aircraftShadowsOnly: _old, ...graphics } = state.graphics
      expect(migrate(state)).toEqual({ ...state, graphics: { ...graphics, buildingShadows: expected } })
    },
  )

  it('are on for High but for the old switch, which was off, and it matches High', () => {
    const migrated = migrate(oldState('high', false))
    expect(migrated.graphics.buildingShadows).toBe(true)
    expect(matchQualityLevel(migrated)).toBe('high')
  })

  it.each([true, false])('stay %s where the state has them and no old switch', (buildingShadows) => {
    const state = structuredClone(DEFAULT_SETTINGS)
    const current = { ...state, graphics: { ...state.graphics, buildingShadows } }
    expect(migrate(current)).toEqual(current)
  })
})

describe('building shadows of older states', () => {
  /** A state at a level as version 44 stored it, with the 3D buildings switch of its time */
  function v44State(level: QualityLevel) {
    const state = oldState(level, true)
    const { buildings3D, ...cesium } = state.cesium
    return { ...state, cesium: { ...cesium, show3DBuildings: buildings3D === 'all' } }
  }

  it.each(LEVELS)('of version 44 are those of its level %s, which is its chosen level', (level) => {
    const migrated = migrate(v44State(level), 44)
    expect(migrated.chosenQualityLevel).toBe(level)
    expect(migrated.graphics.buildingShadows).toBe(QUALITY_LEVELS[level].graphics.buildingShadows)
    expect(matchQualityLevel(migrated)).toBe(level)
  })

  it.each([true, false])('of a flat version 1 state with the old switch %s are on or off', (aircraftShadowsOnly) => {
    const { graphics } = migrate({ cesiumIonToken: '', aircraftShadowsOnly }, 1)
    expect(typeof graphics.buildingShadows).toBe('boolean')
  })
})

describe('building shadows of the set kept for Custom', () => {
  it.each([
    ['on', true, false],
    ['off', false, true],
  ] as const)('take the opposite of its old switch, which was %s', (_name, aircraftShadowsOnly, expected) => {
    const low = structuredClone(QUALITY_LEVELS.low)
    const customQuality = { ...low, graphics: { ...oldGraphics(low.graphics), aircraftShadowsOnly } }
    const migrated = migrate({ ...oldState('high', true), customQuality })
    const graphics = { ...low.graphics, buildingShadows: expected }
    expect(migrated.customQuality).toStrictEqual({ ...low, graphics })
  })

  it('leave a state without a kept set as it is', () => {
    expect(migrate({ ...oldState('high', true), customQuality: null })).toHaveProperty('customQuality', null)
    expect(migrate(oldState('high', true))).not.toHaveProperty('customQuality')
  })
})

describe('building shadows of an import into the store', () => {
  beforeEach(() => useSettingsStore.getState().resetToDefaults())

  const imported = (file: object) => {
    expect(useSettingsStore.getState().importSettings(JSON.stringify(file))).toBe(true)
    return useSettingsStore.getState().graphics
  }

  it.each([
    [true, false],
    [false, true],
    ['yes', DEFAULT_SETTINGS.graphics.buildingShadows],
  ])('with the old switch %j are %s, in groups or flat', (aircraftShadowsOnly, expected) => {
    for (const file of [{ graphics: { aircraftShadowsOnly } }, { cesiumIonToken: '', aircraftShadowsOnly }]) {
      useSettingsStore.getState().updateGraphicsSettings({ buildingShadows: !expected })
      const graphics = imported(file)
      expect(graphics.buildingShadows).toBe(expected)
      expect(graphics).not.toHaveProperty('aircraftShadowsOnly')
    }
  })
})
