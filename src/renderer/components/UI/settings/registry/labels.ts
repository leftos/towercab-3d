import { sharedSetting } from '@/components/UI/settings/registry/defineSetting'
import type { SettingSection } from '@/components/UI/settings/registry/types'

export const LABELS_SECTIONS: readonly SettingSection[] = [
  {
    title: 'Which aircraft are shown',
    settings: [
      sharedSetting({
        id: 'labels.traffic.visibilityRange',
        label: 'Visibility Range',
        hint: 'Maximum range for displaying aircraft and labels around the tower.',
        keywords: ['distance', 'far'],
        get: (settings) => settings.display.labelVisibilityDistance,
        set: (store, labelVisibilityDistance) => store.updateDisplay({ labelVisibilityDistance }),
        control: { kind: 'slider', min: 5, max: 100, step: 1, unit: ' nm' },
      }),
      sharedSetting({
        id: 'labels.traffic.showGround',
        label: 'Show Ground Traffic',
        keywords: ['taxi', 'parked'],
        get: (settings) => settings.display.showGroundTraffic,
        set: (store, showGroundTraffic) => store.updateDisplay({ showGroundTraffic }),
        control: { kind: 'toggle' },
      }),
    ],
  },
]
