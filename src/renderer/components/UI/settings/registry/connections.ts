import { CesiumTokenPanel } from '@/components/UI/settings/panels/CesiumTokenPanel'
import { ImageryProviderPanel } from '@/components/UI/settings/panels/ImageryProviderPanel'
import { RealTrafficLicensePanel } from '@/components/UI/settings/panels/RealTrafficLicensePanel'
import { RemoteServerPanel } from '@/components/UI/settings/panels/RemoteServerPanel'
import { VnasConnectionPanel } from '@/components/UI/settings/panels/VnasConnectionPanel'
import { deviceSetting, sharedSetting } from '@/components/UI/settings/registry/defineSetting'
import type { SettingDependency, SettingSection, SharedStore } from '@/components/UI/settings/registry/types'
import { setMinimizeToTray } from '@/components/UI/settings/remoteServer'
import { switchTrafficSource } from '@/components/UI/settings/trafficSource'
import type { GlobalSettings } from '@/types'
import type { ImageryAdjustments } from '@/types/settings'

const needsRealTraffic: SettingDependency = {
  met: ({ shared }) => shared.realtraffic.dataSource === 'realtraffic',
  reason: 'Needs the RealTraffic data source',
}

/** The colours of the current provider's imagery; each provider keeps its own */
function currentAdjustments({ imagery }: GlobalSettings): ImageryAdjustments {
  return imagery.provider === 'google' ? imagery.googleAdjustments : imagery.cesiumAdjustments
}

function adjustImagery(store: SharedStore, change: Partial<ImageryAdjustments>): Promise<void> {
  const adjusted = { ...currentAdjustments(store), ...change }
  return store.updateImagery(
    store.imagery.provider === 'google' ? { googleAdjustments: adjusted } : { cesiumAdjustments: adjusted },
  )
}

export const CONNECTIONS_SECTIONS: readonly SettingSection[] = [
  {
    title: 'Cesium Ion',
    items: [
      {
        kind: 'panel',
        id: 'connections.cesium.token',
        label: 'API Token',
        keywords: ['cesium', 'ion', 'access', 'key'],
        tauriOnly: true,
        Component: CesiumTokenPanel,
      },
    ],
  },
  {
    title: 'Imagery',
    items: [
      {
        kind: 'panel',
        id: 'connections.imagery.provider',
        label: 'Imagery Provider',
        keywords: ['satellite', 'bing', 'google', 'maps', 'api', 'key'],
        Component: ImageryProviderPanel,
      },
      sharedSetting({
        id: 'connections.imagery.hueShift',
        fileKeys: ['imagery.cesiumAdjustments.hueShift', 'imagery.googleAdjustments.hueShift'],
        label: 'Hue Shift',
        hint: 'Shifts colors warmer (positive) or cooler (negative). Each imagery provider keeps its own colors.',
        keywords: ['satellite', 'tint'],
        get: (settings) => currentAdjustments(settings).hueShift,
        set: (store, hueShift) => adjustImagery(store, { hueShift }),
        control: { kind: 'slider', min: -180, max: 180, step: 5, unit: '°' },
      }),
      sharedSetting({
        id: 'connections.imagery.saturation',
        fileKeys: ['imagery.cesiumAdjustments.saturation', 'imagery.googleAdjustments.saturation'],
        label: 'Saturation',
        hint: 'How intense the colors of the satellite imagery are.',
        keywords: ['gray', 'vivid'],
        get: (settings) => currentAdjustments(settings).saturation,
        set: (store, saturation) => adjustImagery(store, { saturation }),
        control: { kind: 'slider', min: 0, max: 2, step: 0.05, scale: 100, unit: '%' },
      }),
      sharedSetting({
        id: 'connections.imagery.brightness',
        fileKeys: ['imagery.cesiumAdjustments.brightness', 'imagery.googleAdjustments.brightness'],
        label: 'Brightness',
        hint: 'Overall brightness of the satellite imagery.',
        keywords: ['dark', 'light'],
        get: (settings) => currentAdjustments(settings).brightness,
        set: (store, brightness) => adjustImagery(store, { brightness }),
        control: { kind: 'slider', min: 0.5, max: 1.5, step: 0.05, scale: 100, unit: '%' },
      }),
      sharedSetting({
        id: 'connections.imagery.contrast',
        fileKeys: ['imagery.cesiumAdjustments.contrast', 'imagery.googleAdjustments.contrast'],
        label: 'Contrast',
        hint: 'Contrast between the light and dark areas of the satellite imagery.',
        get: (settings) => currentAdjustments(settings).contrast,
        set: (store, contrast) => adjustImagery(store, { contrast }),
        control: { kind: 'slider', min: 0.5, max: 1.5, step: 0.05, scale: 100, unit: '%' },
      }),
    ],
  },
  {
    title: 'Traffic source',
    items: [
      sharedSetting({
        id: 'connections.traffic.source',
        fileKeys: ['realtraffic.dataSource'],
        label: 'Aircraft Data Source',
        hint: 'VATSIM shows virtual pilots. RealTraffic shows real aircraft from ADS-B (requires a license).',
        get: (settings) => settings.realtraffic.dataSource,
        set: switchTrafficSource,
        control: {
          kind: 'segmented',
          options: [
            { value: 'vatsim', label: 'VATSIM' },
            { value: 'realtraffic', label: 'RealTraffic' },
          ],
        },
      }),
      {
        kind: 'panel',
        id: 'connections.realtraffic.license',
        label: 'RealTraffic License Key',
        keywords: ['connect', 'disconnect', 'licence', 'ads-b'],
        tauriOnly: true,
        Component: RealTrafficLicensePanel,
      },
      sharedSetting({
        id: 'connections.realtraffic.radius',
        fileKeys: ['realtraffic.radiusNm'],
        label: 'Query Radius',
        hint: 'Aircraft within this radius of the tower will be fetched.',
        keywords: ['range', 'distance'],
        dependsOn: needsRealTraffic,
        get: (settings) => settings.realtraffic.radiusNm,
        set: (store, radiusNm) => store.updateRealTraffic({ radiusNm }),
        control: { kind: 'slider', min: 10, max: 200, step: 1, unit: ' nm' },
      }),
      sharedSetting({
        id: 'connections.realtraffic.maxParked',
        fileKeys: ['realtraffic.maxParkedAircraft'],
        label: 'Max Parked Aircraft',
        hint:
          'Parked aircraft to include (0 = disabled). Active aircraft have priority; parked fill remaining ' +
          'display slots.',
        keywords: ['gate', 'limit'],
        dependsOn: needsRealTraffic,
        get: (settings) => settings.realtraffic.maxParkedAircraft,
        set: (store, maxParkedAircraft) => store.updateRealTraffic({ maxParkedAircraft }),
        control: { kind: 'slider', min: 0, max: 200, step: 1 },
      }),
    ],
  },
  {
    title: 'Real-Time Updates (vNAS)',
    items: [
      {
        kind: 'panel',
        id: 'connections.vnas.connection',
        label: 'vNAS Connection',
        keywords: ['connect', 'disconnect', 'environment', 'yaat', 'sweatbox', 'crc'],
        tauriOnly: true,
        Component: VnasConnectionPanel,
      },
      deviceSetting({
        id: 'connections.vnas.yaatLocalUrl',
        fileKeys: 'machine',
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
  {
    title: 'Remote Browser Access',
    items: [
      {
        kind: 'panel',
        id: 'connections.server.control',
        label: 'Remote Server',
        keywords: ['start', 'stop', 'port', 'url', 'address', 'http', 'ipad', 'tablet', 'phone'],
        tauriOnly: true,
        Component: RemoteServerPanel,
      },
      sharedSetting({
        id: 'connections.server.autoStart',
        fileKeys: 'machine',
        label: 'Start server automatically on app launch',
        hint: 'When enabled, the HTTP server will start automatically when TowerCab 3D opens.',
        get: (settings) => settings.server.enabled,
        set: (store, enabled) => store.updateServer({ enabled }),
        control: { kind: 'toggle' },
      }),
      sharedSetting({
        id: 'connections.server.minimizeToTray',
        fileKeys: 'machine',
        label: 'Minimize to tray when closing (while server is running)',
        hint:
          'When enabled, closing the window minimizes to the system tray instead of quitting, so remote clients ' +
          'stay connected.',
        get: (settings) => settings.server.minimizeToTray,
        set: setMinimizeToTray,
        control: { kind: 'toggle' },
      }),
      sharedSetting({
        id: 'connections.server.allowNonLocalClients',
        fileKeys: 'machine',
        label: 'Allow devices outside the local network',
        hint:
          'Off: only devices on your local network can connect. Turn on only if you reach TowerCab 3D through a VPN ' +
          'or the internet: anyone who can reach this port can then connect.',
        keywords: ['security', 'remote'],
        get: (settings) => settings.server.allowNonLocalClients,
        set: (store, allowNonLocalClients) => store.updateServer({ allowNonLocalClients }),
        control: { kind: 'toggle' },
      }),
    ],
  },
]
