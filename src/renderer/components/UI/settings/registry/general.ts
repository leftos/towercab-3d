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
        label: 'Show Aircraft Panel',
        keywords: ['list', 'traffic', 'sidebar'],
        get: (settings) => settings.ui.showAircraftPanel,
        set: (store, showAircraftPanel) => store.updateUISettings({ showAircraftPanel }),
        control: { kind: 'toggle' },
      }),
      deviceSetting({
        id: 'general.panels.aircraftPanelDockSide',
        fileKeys: ['ui.aircraftPanelDockSide'],
        label: 'Aircraft Panel Dock Side',
        hint: 'Which screen edge the aircraft panel anchors to. It collapses to a thin strip on tablet-width views.',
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
        label: 'Aircraft Panel Position',
        Component: ResetPanelPositionPanel,
      },
      deviceSetting({
        id: 'general.panels.dockRunwayPanel',
        fileKeys: ['ui.dockRunwayPanel'],
        label: 'Dock Runway Panel',
        hint: 'Keeps the runway selection panel open after you pick a runway, so you can switch thresholds without reopening it.',
        keywords: ['runways', 'pin'],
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
        label: 'Auto-Switch to Nearest Airport',
        hint: 'Automatically switch to the nearest airport as you move the camera.',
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
        label: 'Import / Export Settings',
        keywords: ['backup', 'restore'],
        tauriOnly: true,
        Component: ImportExportPanel,
      },
      {
        kind: 'panel',
        id: 'general.backup.repairMigration',
        label: 'Repair Settings Migration',
        tauriOnly: true,
        Component: RepairPanel,
      },
    ],
  },
]
