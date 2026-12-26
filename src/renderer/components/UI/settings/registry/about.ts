import { AboutPanel } from '@/components/UI/settings/panels/AboutPanel'
import type { SettingSection } from '@/components/UI/settings/registry/types'

export const ABOUT_SECTIONS: readonly SettingSection[] = [
  {
    title: 'About TowerCab 3D',
    items: [
      {
        kind: 'panel',
        id: 'about.app.credits',
        label: 'Version and map credits',
        keywords: ['version', 'credits', 'copyright', 'licence', 'license', 'cesium', 'osm', 'data'],
        unlabelled: true,
        Component: AboutPanel,
      },
    ],
  },
]
