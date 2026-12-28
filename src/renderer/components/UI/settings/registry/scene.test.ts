import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ActiveRendererPanelView } from '@/components/UI/settings/panels/ActiveRendererPanel'
import { isPanel, SETTINGS } from '@/components/UI/settings/registry'
import { SCENE_SECTIONS } from '@/components/UI/settings/registry/scene'
import type { AllSettings, DeviceSetting } from '@/components/UI/settings/registry/types'
import { formatSettingValue } from '@/components/UI/settings/settingFormat'
import { QUALITY_LEVELS } from '@/constants'
import { useSettingsStore } from '@/stores/settingsStore'
import type { Buildings3D, CesiumSettings, GraphicsSettings } from '@/types/settings'
import { DEFAULT_GLOBAL_SETTINGS, DEFAULT_SETTINGS } from '@/types/settings'
import { matchQualityLevel, withQualityValues } from '@/utils/qualityLevel'

const ITEMS = SCENE_SECTIONS.flatMap((section) => section.items)

const BUILDING_ROWS = ['scene.buildings.insets', 'scene.buildings.quality', 'scene.buildings.detail']
const CAB_OUTSIDE = 'scene.buildings.cabOutside'
const BUILDING_SECTION = ['scene.buildings.show', BUILDING_ROWS[0], CAB_OUTSIDE, ...BUILDING_ROWS.slice(1)]
const NIGHT_ROWS = ['scene.light.darkeningIntensity', 'scene.light.aircraftNightVisibility']
const SHADOW_ROWS = [
  'scene.shadows.darkness',
  'scene.shadows.aircraftOnly',
  'scene.shadows.soft',
  'scene.shadows.mapSize',
  'scene.shadows.maxDistance',
  'scene.shadows.fading',
  'scene.shadows.normalOffset',
  'scene.shadows.depthBias',
  'scene.shadows.offsetFactor',
  'scene.shadows.offsetUnits',
]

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

interface SceneChange {
  cesium?: Partial<CesiumSettings>
  graphics?: Partial<GraphicsSettings>
}

const withScene = ({ cesium, graphics }: SceneChange): AllSettings => ({
  device: {
    ...DEFAULT_SETTINGS,
    cesium: { ...DEFAULT_SETTINGS.cesium, ...cesium },
    graphics: { ...DEFAULT_SETTINGS.graphics, ...graphics },
  },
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

describe('the Scene page', () => {
  it('has its sections, rows and panels in order', () => {
    expect(SCENE_SECTIONS.map(({ title, items }) => [title, items.map((item) => item.id)])).toEqual([
      [
        'Picture quality',
        [
          'scene.quality.level',
          'scene.quality.maxFramerate',
          'scene.quality.msaa',
          'scene.quality.backend',
          'scene.quality.activeRenderer',
          'scene.quality.ambientOcclusion',
          'scene.quality.fxaa',
          'scene.quality.hdr',
          'scene.quality.logDepth',
        ],
      ],
      ['Buildings', BUILDING_SECTION],
      [
        'Terrain',
        ['scene.terrain.quality', 'scene.terrain.flatten', 'scene.terrain.preloadTiles', 'scene.terrain.blendDistance'],
      ],
      [
        'Lighting & atmosphere',
        [
          'scene.light.timeMode',
          'scene.light.localTime',
          'scene.light.globe',
          'scene.light.groundAtmosphere',
          'scene.light.moon',
          'scene.light.nightDarkening',
          ...NIGHT_ROWS,
        ],
      ],
      ['Shadows', ['scene.shadows.show', ...SHADOW_ROWS]],
    ])
  })

  it('shows its two panels in a remote browser too', () => {
    const panels = ITEMS.filter(isPanel)
    expect(panels.map(({ id, label }) => [id, label])).toEqual([
      ['scene.quality.level', 'Graphics Quality'],
      ['scene.quality.activeRenderer', 'Active renderer'],
    ])
    expect(panels.some((panel) => panel.tauriOnly)).toBe(false)
  })

  it('marks the advanced rows', () => {
    const advanced = ITEMS.filter((item) => !isPanel(item) && item.advanced).map((item) => item.id)
    expect(advanced).toEqual([
      'scene.quality.fxaa',
      'scene.quality.hdr',
      'scene.quality.logDepth',
      'scene.terrain.preloadTiles',
      'scene.terrain.blendDistance',
      'scene.shadows.fading',
      'scene.shadows.normalOffset',
      'scene.shadows.depthBias',
      'scene.shadows.offsetFactor',
      'scene.shadows.offsetUnits',
    ])
  })

  it('has one setting that needs a restart, the shared graphics backend', () => {
    const restart = ITEMS.filter((item) => !isPanel(item) && item.restart).map((item) => item.id)
    expect(restart).toEqual(['scene.quality.backend'])
    expect(settingById('scene.quality.backend').scope).toBe('shared')
  })
})

describe('the rows of the Scene page that depend on another', () => {
  it('are these and no others', () => {
    const dependent = ITEMS.filter((item) => 'dependsOn' in item).map((item) => item.id)
    expect(dependent).toEqual([
      ...BUILDING_SECTION.slice(1),
      'scene.terrain.blendDistance',
      'scene.light.localTime',
      'scene.light.nightDarkening',
      ...NIGHT_ROWS,
      ...SHADOW_ROWS,
    ])
  })

  const insets = (on: boolean) => ({ ...DEFAULT_SETTINGS.graphics.insetGraphics, buildings: on, shadows: on })
  const night = (lighting: boolean, darkening: boolean): SceneChange => ({
    cesium: { enableLighting: lighting },
    graphics: { enableNightDarkening: darkening },
  })
  const buildings = (buildings3D: Buildings3D, inInsets: boolean): SceneChange => ({
    cesium: { buildings3D },
    graphics: { insetGraphics: insets(inInsets) },
  })
  const shadows = (main: boolean, inInsets: boolean): SceneChange => ({
    graphics: { enableShadows: main, insetGraphics: insets(inInsets) },
  })

  it.each<[string, string[], SceneChange, string | null]>([
    ['all 3D buildings', BUILDING_ROWS, buildings('all', true), null],
    ['all 3D buildings in the main view only', BUILDING_ROWS, buildings('all', false), null],
    ['the tower cab only', BUILDING_ROWS, buildings('cab', true), 'Needs 3D Buildings set to All'],
    ['3D buildings off', BUILDING_ROWS, buildings('off', false), 'Needs 3D Buildings set to All'],
    ['flattening on', ['scene.terrain.blendDistance'], { cesium: { enableTerrainFlattening: true } }, null],
    [
      'flattening off',
      ['scene.terrain.blendDistance'],
      { cesium: { enableTerrainFlattening: false } },
      'Needs Flatten Airport Runways',
    ],
    ['a fixed time', ['scene.light.localTime'], { cesium: { timeMode: 'fixed' } }, null],
    ['the real time', ['scene.light.localTime'], { cesium: { timeMode: 'real' } }, 'Used only with Fixed Time'],
    ['lighting on', ['scene.light.nightDarkening'], night(true, false), null],
    ['lighting off', ['scene.light.nightDarkening'], night(false, true), 'Needs Globe Lighting'],
    ['lighting and darkening on', NIGHT_ROWS, night(true, true), null],
    ['lighting on and darkening off', NIGHT_ROWS, night(true, false), 'Needs Night-Time Darkening'],
    ['lighting off and darkening on', NIGHT_ROWS, night(false, true), 'Needs Globe Lighting'],
    ['lighting and darkening off', NIGHT_ROWS, night(false, false), 'Needs Globe Lighting'],
    ['shadows on', SHADOW_ROWS, shadows(true, true), null],
    ['shadows in the main view only', SHADOW_ROWS, shadows(true, false), null],
    ['shadows off', SHADOW_ROWS, shadows(false, false), 'Needs Enable Shadows'],
  ])('with %s, %j show the right reason', (_state, ids, change, reason) => {
    const settings = withScene(change)
    expect(ids.map((id) => [id, reasonOf(id, settings)])).toEqual(ids.map((id) => [id, reason]))
  })
})

describe('the values of the Scene page', () => {
  const scopes = [
    { scope: 'on', main: true, insets: true },
    { scope: 'main', main: true, insets: false },
    { scope: 'off', main: false, insets: false },
  ]

  it.each(scopes)('sets shadows to $scope in one graphics update', ({ scope, main, insets }) => {
    const def = deviceSettingById('scene.shadows.show')
    const update = vi.spyOn(useSettingsStore.getState(), 'updateGraphicsSettings')
    def.set(useSettingsStore.getState(), scope)
    expect(update).toHaveBeenCalledExactlyOnceWith({
      enableShadows: main,
      insetGraphics: { ...DEFAULT_SETTINGS.graphics.insetGraphics, shadows: insets },
    })
    expect(def.get(useSettingsStore.getState())).toBe(scope)
  })

  it('offers All, Tower cab only and Off for 3D buildings', () => {
    const { label, control } = settingById('scene.buildings.show')
    expect(label).toBe('3D Buildings')
    expect(control).toEqual({
      kind: 'segmented',
      options: [
        { value: 'all', label: 'All' },
        { value: 'cab', label: 'Tower cab only' },
        { value: 'off', label: 'Off' },
      ],
    })
  })

  it.each([
    ['all', false],
    ['all', true],
    ['cab', false],
    ['cab', true],
    ['off', false],
    ['off', true],
  ])('sets 3D buildings to %s and leaves the insets switch at %s', (value, inInsets) => {
    const def = deviceSettingById('scene.buildings.show')
    const { graphics, updateGraphicsSettings, updateCesiumSettings } = useSettingsStore.getState()
    updateGraphicsSettings({ insetGraphics: { ...graphics.insetGraphics, buildings: inInsets } })
    updateCesiumSettings({ buildings3D: value === 'off' ? 'all' : 'off' })
    def.set(useSettingsStore.getState(), value)
    const now = useSettingsStore.getState()
    expect([now.cesium.buildings3D, now.graphics.insetGraphics.buildings]).toEqual([value, inInsets])
    expect(def.get(now)).toBe(value)
  })

  it.each([true, false])('sets the buildings in insets to %s and nothing else', (value) => {
    const def = deviceSettingById('scene.buildings.insets')
    const { graphics, updateGraphicsSettings } = useSettingsStore.getState()
    updateGraphicsSettings({ insetGraphics: { ...graphics.insetGraphics, buildings: !value } })
    const before = useSettingsStore.getState()
    def.set(before, value)
    const now = useSettingsStore.getState()
    expect(now.cesium).toEqual(before.cesium)
    expect(now.graphics).toEqual({
      ...before.graphics,
      insetGraphics: { ...before.graphics.insetGraphics, buildings: value },
    })
    expect([def.label, def.get(now)]).toEqual(['Buildings in Insets', value])
  })

  it.each([true, false])('sets the tower cab from outside to %s and nothing else', (value) => {
    const def = deviceSettingById(CAB_OUTSIDE)
    useSettingsStore.getState().updateCesiumSettings({ showCabFromOutside: !value })
    const before = useSettingsStore.getState()
    def.set(before, value)
    const now = useSettingsStore.getState()
    expect(now.cesium).toEqual({ ...before.cesium, showCabFromOutside: value })
    expect(now.graphics).toEqual(before.graphics)
    expect([def.label, def.get(now)]).toEqual(['Tower Cab From Outside', value])
  })

  it.each<[Buildings3D, string | null]>([
    ['all', null],
    ['cab', null],
    ['off', 'Needs 3D Buildings set to All or Tower cab only'],
  ])('blocks the tower cab from outside at %s buildings only when they are off', (buildings3D, reason) => {
    expect(reasonOf(CAB_OUTSIDE, withScene({ cesium: { buildings3D } }))).toBe(reason)
  })

  it('leaves every quality level matching with the tower cab from outside on', () => {
    expect(DEFAULT_SETTINGS.cesium.showCabFromOutside).toBe(false)
    for (const level of ['low', 'medium', 'high', 'ultra'] as const) {
      const groups = withQualityValues(DEFAULT_SETTINGS, QUALITY_LEVELS[level])
      const on = { ...groups, cesium: { ...groups.cesium, showCabFromOutside: true } }
      expect(matchQualityLevel(on)).toBe(level)
    }
  })

  it('reads shadows as off while the main view has none, even if insets do', () => {
    const { graphics, updateGraphicsSettings } = useSettingsStore.getState()
    updateGraphicsSettings({ enableShadows: false, insetGraphics: { ...graphics.insetGraphics, shadows: true } })
    expect(deviceSettingById('scene.shadows.show').get(useSettingsStore.getState())).toBe('off')
  })

  it('writes the local time as a clock does', () => {
    const { control } = settingById('scene.light.localTime')
    expect(formatSettingValue(control, 13.5)).toBe('13:30')
  })

  it('names the five levels of the terrain quality', () => {
    const { control } = settingById('scene.terrain.quality')
    expect([1, 2, 3, 4, 5].map((level) => formatSettingValue(control, level))).toEqual([
      'Low',
      'Medium',
      'High',
      'Very High',
      'Ultra',
    ])
  })
})

describe('the active renderer', () => {
  const html = (renderer: string) => renderToStaticMarkup(createElement(ActiveRendererPanelView, { renderer }))

  it('is left out until the renderer is known', () => {
    expect(html('')).toBe('')
  })

  it('names a graphics card without a warning', () => {
    expect(html('ANGLE (NVIDIA GeForce)')).toContain('Active renderer: ANGLE (NVIDIA GeForce)')
    expect(html('ANGLE (NVIDIA GeForce)')).not.toContain('software rendering')
  })

  it.each(['Microsoft Basic Render Driver', 'Google SwiftShader', 'llvmpipe'])('warns of %s', (renderer) => {
    expect(html(renderer)).toContain(`Active renderer: ${renderer}`)
    expect(html(renderer)).toContain('software rendering detected; your GPU is not being used.')
  })
})
