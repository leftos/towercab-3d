import { ImportExportPanel } from '@/components/UI/settings/panels/ImportExportPanel'
import { RepairPanel } from '@/components/UI/settings/panels/RepairPanel'
import { ResetPanelPositionPanel } from '@/components/UI/settings/panels/ResetPanelPositionPanel'
import { UpdatesPanel } from '@/components/UI/settings/panels/UpdatesPanel'
import { deviceSetting } from '@/components/UI/settings/registry/defineSetting'
import type { SettingSection } from '@/components/UI/settings/registry/types'

export const GENERAL_SECTIONS: readonly SettingSection[] = [
  {
    title: 'Panels',
    items: [
      deviceSetting({
        id: 'general.panels.showAircraftPanel',
        fileKeys: ['ui.showAircraftPanel'],
        label: 'Aircraft panel',
        keywords: ['list', 'traffic', 'sidebar', 'show'],
        get: (settings) => settings.ui.showAircraftPanel,
        set: (store, showAircraftPanel) => store.updateUISettings({ showAircraftPanel }),
        control: { kind: 'toggle' },
      }),
      deviceSetting({
        id: 'general.panels.aircraftPanelDockSide',
        fileKeys: ['ui.aircraftPanelDockSide'],
        label: 'Aircraft panel side',
        hint: 'The screen edge the panel sits at. On a window as narrow as a tablet it shrinks to a thin strip.',
        keywords: ['dock', 'edge'],
        get: (settings) => settings.ui.aircraftPanelDockSide,
        set: (store, aircraftPanelDockSide) => store.updateUISettings({ aircraftPanelDockSide }),
        control: {
          kind: 'segmented',
          options: [
            { value: 'left', label: 'Left' },
            { value: 'right', label: 'Right' },
          ],
        },
      }),
      {
        kind: 'panel',
        id: 'general.panels.resetAircraftPanelPosition',
        label: 'Aircraft panel position',
        Component: ResetPanelPositionPanel,
      },
      deviceSetting({
        id: 'general.panels.dockRunwayPanel',
        fileKeys: ['ui.dockRunwayPanel'],
        label: 'Pin runway panel',
        hint: 'Keeps the runway selection panel open after you pick a runway, so you can switch thresholds without reopening it.',
        keywords: ['runways', 'pin', 'dock'],
        get: (settings) => settings.ui.dockRunwayPanel,
        set: (store, dockRunwayPanel) => store.updateUISettings({ dockRunwayPanel }),
        control: { kind: 'toggle' },
      }),
    ],
  },
  {
    title: 'Airports',
    items: [
      deviceSetting({
        id: 'general.airports.autoSwitchNearest',
        fileKeys: ['camera.enableAutoAirportSwitch'],
        label: 'Auto-switch to nearest airport',
        hint: 'Selects the airport nearest to the camera as you move it.',
        get: (settings) => settings.camera.enableAutoAirportSwitch,
        set: (store, enableAutoAirportSwitch) => store.updateCameraSettings({ enableAutoAirportSwitch }),
        control: { kind: 'toggle' },
      }),
    ],
  },
  {
    title: 'Updates and backup',
    items: [
      {
        kind: 'panel',
        id: 'general.updates.check',
        label: 'Updates',
        tauriOnly: true,
        Component: UpdatesPanel,
      },
      {
        kind: 'panel',
        id: 'general.backup.importExport',
        label: 'Import / export settings',
        keywords: ['backup', 'restore'],
        tauriOnly: true,
        Component: ImportExportPanel,
      },
      {
        kind: 'panel',
        id: 'general.backup.repairMigration',
        label: 'Repair settings',
        keywords: ['migration', 'upgrade'],
        tauriOnly: true,
        Component: RepairPanel,
      },
    ],
  },
]
