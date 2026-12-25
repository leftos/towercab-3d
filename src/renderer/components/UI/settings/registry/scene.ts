import { deviceInsetValue, deviceSetting } from '@/components/UI/settings/registry/defineSetting'
import type { DeviceSettings, DeviceStore, SettingSection } from '@/components/UI/settings/registry/types'

type ViewScope = 'on' | 'main' | 'off'

function buildingsScope({ cesium, graphics }: DeviceSettings): ViewScope {
  if (!cesium.show3DBuildings) return 'off'
  return graphics.insetGraphics.buildings ? 'on' : 'main'
}

function setBuildingsScope(store: DeviceStore, scope: ViewScope): void {
  store.updateCesiumSettings({ show3DBuildings: scope !== 'off' })
  store.updateGraphicsSettings({ insetGraphics: { ...store.graphics.insetGraphics, buildings: scope === 'on' } })
}

export const SCENE_SECTIONS: readonly SettingSection[] = [
  {
    title: 'Picture quality',
    settings: [
      deviceSetting({
        id: 'scene.quality.msaa',
        label: 'MSAA Samples',
        hint: 'Multisample anti-aliasing. Higher values reduce jagged edges.',
        keywords: ['antialiasing', 'smooth', 'blurry'],
        get: (settings) => settings.graphics.msaaSamples,
        set: (store, msaaSamples) => store.updateGraphicsSettings({ msaaSamples }),
        control: {
          kind: 'select',
          options: [
            { value: 1, label: 'Off' },
            { value: 2, label: '2x' },
            { value: 4, label: '4x' },
            { value: 8, label: '8x' },
          ],
        },
        pair: deviceInsetValue({
          get: (settings) => settings.graphics.insetGraphics.msaa,
          set: (store, msaa) =>
            store.updateGraphicsSettings({ insetGraphics: { ...store.graphics.insetGraphics, msaa } }),
          control: {
            kind: 'select',
            options: [
              { value: 'match', label: 'Match Main' },
              { value: 'low', label: '2x' },
              { value: 'medium', label: '4x' },
            ],
          },
        }),
      }),
    ],
  },
  {
    title: 'Buildings',
    settings: [
      deviceSetting({
        id: 'scene.buildings.show',
        label: 'Show 3D Buildings (OSM)',
        hint: 'Display OpenStreetMap 3D buildings. May impact performance.',
        keywords: ['houses', 'city', 'terminal'],
        get: buildingsScope,
        set: setBuildingsScope,
        control: {
          kind: 'segmented',
          options: [
            { value: 'on', label: 'On' },
            { value: 'main', label: 'Main Only' },
            { value: 'off', label: 'Off' },
          ],
        },
      }),
    ],
  },
  {
    title: 'Shadows',
    settings: [
      deviceSetting({
        id: 'scene.shadows.darkness',
        label: 'Shadow Darkness',
        hint: 'Shadow intensity. 0% = invisible, 100% = black.',
        get: (settings) => settings.graphics.shadowDarkness,
        set: (store, shadowDarkness) => store.updateGraphicsSettings({ shadowDarkness }),
        control: { kind: 'slider', min: 0, max: 1, step: 0.1, scale: 100, unit: '%' },
        dependsOn: { met: ({ device }) => device.graphics.enableShadows, reason: 'Needs Enable Shadows' },
      }),
    ],
  },
]
