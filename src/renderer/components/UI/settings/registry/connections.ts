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
  reason: 'Needs RealTraffic as the traffic source',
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
        label: 'Cesium Ion token',
        keywords: ['cesium', 'ion', 'access', 'key', 'api'],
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
        label: 'Imagery provider',
        keywords: ['satellite', 'bing', 'google', 'maps', 'api', 'key'],
        Component: ImageryProviderPanel,
      },
      sharedSetting({
        id: 'connections.imagery.hueShift',
        fileKeys: ['imagery.cesiumAdjustments.hueShift', 'imagery.googleAdjustments.hueShift'],
        label: 'Hue shift',
        hint: 'Turns every color around the color wheel. 0° leaves them as they are. Each imagery provider keeps its own colors.',
        keywords: ['satellite', 'tint', 'warmer', 'cooler'],
        get: (settings) => currentAdjustments(settings).hueShift,
        set: (store, hueShift) => adjustImagery(store, { hueShift }),
        control: { kind: 'slider', min: -180, max: 180, step: 5, unit: '°' },
      }),
      sharedSetting({
        id: 'connections.imagery.saturation',
        fileKeys: ['imagery.cesiumAdjustments.saturation', 'imagery.googleAdjustments.saturation'],
        label: 'Saturation',
        keywords: ['gray', 'vivid', 'satellite', 'color'],
        get: (settings) => currentAdjustments(settings).saturation,
        set: (store, saturation) => adjustImagery(store, { saturation }),
        control: { kind: 'slider', min: 0, max: 2, step: 0.05, scale: 100, unit: '%' },
      }),
      sharedSetting({
        id: 'connections.imagery.brightness',
        fileKeys: ['imagery.cesiumAdjustments.brightness', 'imagery.googleAdjustments.brightness'],
        label: 'Brightness',
        keywords: ['dark', 'light', 'satellite'],
        get: (settings) => currentAdjustments(settings).brightness,
        set: (store, brightness) => adjustImagery(store, { brightness }),
        control: { kind: 'slider', min: 0.5, max: 1.5, step: 0.05, scale: 100, unit: '%' },
      }),
      sharedSetting({
        id: 'connections.imagery.contrast',
        fileKeys: ['imagery.cesiumAdjustments.contrast', 'imagery.googleAdjustments.contrast'],
        label: 'Contrast',
        keywords: ['satellite'],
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
        label: 'Traffic source',
        hint: 'VATSIM shows virtual pilots. RealTraffic shows real aircraft from ADS-B (requires a license).',
        keywords: ['data'],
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
        label: 'RealTraffic license key',
        keywords: ['connect', 'disconnect', 'licence', 'ads-b'],
        tauriOnly: true,
        Component: RealTrafficLicensePanel,
      },
      sharedSetting({
        id: 'connections.realtraffic.radius',
        fileKeys: ['realtraffic.radiusNm'],
        label: 'RealTraffic radius',
        hint: 'Aircraft within this distance of the tower are loaded.',
        keywords: ['range', 'distance', 'query'],
        dependsOn: needsRealTraffic,
        get: (settings) => settings.realtraffic.radiusNm,
        set: (store, radiusNm) => store.updateRealTraffic({ radiusNm }),
        control: { kind: 'slider', min: 10, max: 200, step: 1, unit: ' nm' },
      }),
      sharedSetting({
        id: 'connections.realtraffic.maxParked',
        fileKeys: ['realtraffic.maxParkedAircraft'],
        label: 'Max parked aircraft',
        hint: '0 shows none. Active aircraft come first; parked ones fill the places that Max aircraft count leaves.',
        keywords: ['gate', 'limit'],
        dependsOn: needsRealTraffic,
        get: (settings) => settings.realtraffic.maxParkedAircraft,
        set: (store, maxParkedAircraft) => store.updateRealTraffic({ maxParkedAircraft }),
        control: { kind: 'slider', min: 0, max: 200, step: 1 },
      }),
    ],
  },
  {
    title: 'vNAS real-time updates',
    items: [
      {
        kind: 'panel',
        id: 'connections.vnas.connection',
        label: 'vNAS connection',
        keywords: ['connect', 'disconnect', 'environment', 'yaat', 'sweatbox', 'crc'],
        tauriOnly: true,
        Component: VnasConnectionPanel,
      },
      deviceSetting({
        id: 'connections.vnas.yaatLocalUrl',
        fileKeys: 'machine',
        label: 'YAAT Local address',
        hint: 'YAAT Local is in the list of vNAS environments only while a YAAT server answers at this address.',
        keywords: ['url'],
        advanced: true,
        tauriOnly: true,
        dependsOn: {
          met: ({ shared }) => shared.realtraffic.dataSource === 'vatsim',
          reason: 'Needs VATSIM as the traffic source',
        },
        get: (settings) => settings.vnas.yaatLocalUrl,
        set: (store, yaatLocalUrl) => store.updateVnasSettings({ yaatLocalUrl }),
        control: { kind: 'text', placeholder: 'http://localhost:5130' },
      }),
    ],
  },
  {
    title: 'Remote access',
    items: [
      {
        kind: 'panel',
        id: 'connections.server.control',
        label: 'Remote server',
        keywords: ['start', 'stop', 'port', 'url', 'address', 'http', 'ipad', 'tablet', 'phone'],
        tauriOnly: true,
        Component: RemoteServerPanel,
      },
      sharedSetting({
        id: 'connections.server.autoStart',
        fileKeys: 'machine',
        label: 'Start server with the app',
        keywords: ['automatically on launch', 'http', 'browser'],
        get: (settings) => settings.server.enabled,
        set: (store, enabled) => store.updateServer({ enabled }),
        control: { kind: 'toggle' },
      }),
      sharedSetting({
        id: 'connections.server.minimizeToTray',
        fileKeys: 'machine',
        label: 'Close to tray',
        hint: 'While the remote server runs, closing the window keeps the app in the system tray, so remote browsers stay connected.',
        keywords: ['minimize', 'while server is running', 'browser', 'when'],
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
        keywords: ['security', 'remote', 'browser'],
        get: (settings) => settings.server.allowNonLocalClients,
        set: (store, allowNonLocalClients) => store.updateServer({ allowNonLocalClients }),
        control: { kind: 'toggle' },
      }),
    ],
  },
]
