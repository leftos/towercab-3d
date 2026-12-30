import { DiagnosticPanel } from '@/components/UI/settings/DiagnosticPanel'
import { deviceSetting } from '@/components/UI/settings/registry/defineSetting'
import type { SettingSection } from '@/components/UI/settings/registry/types'

export const DEVELOPER_SECTIONS: readonly SettingSection[] = [
  {
    title: 'Debugging',
    items: [
      deviceSetting({
        id: 'developer.debugging.interpolationLogs',
        fileKeys: ['advanced.enableInterpolationDebugLogs'],
        label: 'Interpolation logs',
        hint: 'Logs detailed interpolation data to the browser console for the followed aircraft.',
        keywords: ['enable', 'debug'],
        advanced: true,
        get: (settings) => settings.advanced.enableInterpolationDebugLogs,
        set: (store, enableInterpolationDebugLogs) => store.updateAdvancedSettings({ enableInterpolationDebugLogs }),
        control: { kind: 'toggle' },
      }),
      deviceSetting({
        id: 'developer.debugging.coordinateOverlay',
        fileKeys: ['advanced.enableDebugCoordinateOverlay'],
        label: 'Coordinate overlay',
        hint: 'Shows a panel with camera coordinates. Click anywhere to copy terrain coordinates to clipboard.',
        keywords: ['enable', 'debug'],
        advanced: true,
        get: (settings) => settings.advanced.enableDebugCoordinateOverlay,
        set: (store, enableDebugCoordinateOverlay) => store.updateAdvancedSettings({ enableDebugCoordinateOverlay }),
        control: { kind: 'toggle' },
      }),
      {
        kind: 'panel',
        id: 'developer.debugging.importDiagnostic',
        label: 'Import diagnostic file',
        keywords: ['replay', 'timeline', 'tc3d-diag'],
        Component: DiagnosticPanel,
      },
    ],
  },
]
