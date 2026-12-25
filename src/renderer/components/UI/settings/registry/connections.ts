import { deviceSetting } from '@/components/UI/settings/registry/defineSetting'
import type { SettingSection } from '@/components/UI/settings/registry/types'

export const CONNECTIONS_SECTIONS: readonly SettingSection[] = [
  {
    title: 'Real-Time Updates (vNAS)',
    settings: [
      deviceSetting({
        id: 'connections.vnas.yaatLocalUrl',
        label: 'YAAT Local server URL',
        hint: 'Offered as an environment only when a local YAAT dev server answers here.',
        advanced: true,
        tauriOnly: true,
        dependsOn: {
          met: ({ shared }) => shared.realtraffic.dataSource === 'vatsim',
          reason: 'Needs the VATSIM data source',
        },
        get: (settings) => settings.vnas.yaatLocalUrl,
        set: (store, yaatLocalUrl) => store.updateVnasSettings({ yaatLocalUrl }),
        control: { kind: 'text', placeholder: 'http://localhost:5130' },
      }),
    ],
  },
]
