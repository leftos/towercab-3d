import { ModelCachePanel } from '@/components/UI/settings/panels/ModelCachePanel'
import { ModelSourcesPanel } from '@/components/UI/settings/panels/ModelSourcesPanel'
import { VmrFilesPanel } from '@/components/UI/settings/panels/VmrFilesPanel'
import { deviceSetting, sharedSetting } from '@/components/UI/settings/registry/defineSetting'
import type { DeviceSettings, DeviceStore, SettingSection } from '@/components/UI/settings/registry/types'
import { MSFS_CACHE_LIMIT } from '@/types'

type OutlineScope = 'on' | 'main' | 'off'

function outlinesScope({ graphics }: DeviceSettings): OutlineScope {
  if (!graphics.enableAircraftSilhouettes) return 'off'
  return graphics.insetGraphics.silhouettes ? 'on' : 'main'
}

function setOutlinesScope(store: DeviceStore, scope: OutlineScope): void {
  store.updateGraphicsSettings({
    enableAircraftSilhouettes: scope !== 'off',
    insetGraphics: { ...store.graphics.insetGraphics, silhouettes: scope === 'on' },
  })
}

export const MODELS_SECTIONS: readonly SettingSection[] = [
  {
    title: 'Look and motion',
    items: [
      deviceSetting({
        id: 'models.rendering.fsltlBrightness',
        fileKeys: ['graphics.fsltlModelBrightness'],
        label: 'FSLTL model brightness',
        hint: 'For FSLTL models and those your VMR files choose. 100% keeps the livery colors.',
        keywords: ['aircraft', 'plane', 'dark', 'light', 'livery', 'rendering'],
        get: (settings) => settings.graphics.fsltlModelBrightness,
        set: (store, fsltlModelBrightness) => store.updateGraphicsSettings({ fsltlModelBrightness }),
        control: { kind: 'slider', min: 0.5, max: 3, step: 0.1, scale: 100, unit: '%' },
      }),
      deviceSetting({
        id: 'models.rendering.builtinBrightness',
        fileKeys: ['graphics.builtinModelBrightness'],
        label: 'Built-in model brightness',
        hint: 'For the FR24 models that come with the app.',
        keywords: ['aircraft', 'plane', 'dark', 'light', 'rendering'],
        get: (settings) => settings.graphics.builtinModelBrightness,
        set: (store, builtinModelBrightness) => store.updateGraphicsSettings({ builtinModelBrightness }),
        control: { kind: 'slider', min: 0.5, max: 3, step: 0.1, scale: 100, unit: '%' },
      }),
      deviceSetting({
        id: 'models.rendering.builtinTint',
        fileKeys: ['graphics.builtinModelTintColor'],
        label: 'Built-in model tint',
        hint: 'Light blue stands out against the terrain.',
        keywords: ['colour', 'color', 'rendering'],
        get: (settings) => settings.graphics.builtinModelTintColor,
        set: (store, builtinModelTintColor) => store.updateGraphicsSettings({ builtinModelTintColor }),
        control: {
          kind: 'select',
          options: [
            { value: 'white', label: 'White (original)' },
            { value: 'lightBlue', label: 'Light blue' },
            { value: 'tan', label: 'Tan/beige' },
            { value: 'yellow', label: 'Yellow' },
            { value: 'orange', label: 'Orange' },
            { value: 'lightGray', label: 'Light gray' },
          ],
        },
      }),
      deviceSetting({
        id: 'models.rendering.orientationEmulation',
        fileKeys: ['aircraft.orientationEmulation'],
        label: 'Aircraft pitch and roll',
        hint: 'Tilts aircraft by how fast they climb, descend and turn.',
        keywords: ['bank', 'tilt', 'motion', 'emulate', 'rendering'],
        get: (settings) => settings.aircraft.orientationEmulation,
        set: (store, orientationEmulation) => store.updateAircraftSettings({ orientationEmulation }),
        control: { kind: 'toggle' },
      }),
      deviceSetting({
        id: 'models.rendering.orientationIntensity',
        fileKeys: ['aircraft.orientationIntensity'],
        label: 'Pitch and roll strength',
        hint: '100% is realistic. Lower is subtler, higher is exaggerated.',
        keywords: ['orientation intensity', 'emulate', 'rendering'],
        dependsOn: {
          met: ({ device }) => device.aircraft.orientationEmulation,
          reason: 'Needs Aircraft pitch and roll',
        },
        get: (settings) => settings.aircraft.orientationIntensity,
        set: (store, orientationIntensity) => store.updateAircraftSettings({ orientationIntensity }),
        control: { kind: 'slider', min: 0.25, max: 1.5, step: 0.05, scale: 100, unit: '%' },
      }),
      deviceSetting({
        id: 'models.rendering.outlines',
        fileKeys: ['graphics.enableAircraftSilhouettes', 'graphics.insetGraphics.silhouettes'],
        label: 'Aircraft outlines',
        hint:
          'Draws black edges on the built-in (FR24) models. Takes about 20% of the graphics card; Built-in model tint ' +
          'is the faster way to make them stand out.',
        keywords: ['silhouette', 'edge', 'performance', 'gpu', 'cost', 'rendering'],
        get: outlinesScope,
        set: setOutlinesScope,
        control: {
          kind: 'segmented',
          options: [
            { value: 'on', label: 'All views' },
            { value: 'main', label: 'Main view' },
            { value: 'off', label: 'Off' },
          ],
        },
      }),
      deviceSetting({
        id: 'models.rendering.pushbackTugs',
        fileKeys: ['graphics.pushbackTugs'],
        label: 'Pushback tugs',
        hint: 'Draws a tug at the nose of airliners being pushed back. Needs vNAS or RealTraffic data.',
        keywords: ['tug', 'pushback', 'tractor', 'gate', 'towbar'],
        get: (settings) => settings.graphics.pushbackTugs,
        set: (store, pushbackTugs) => store.updateGraphicsSettings({ pushbackTugs }),
        control: { kind: 'toggle' },
      }),
    ],
  },
  {
    title: 'MSFS aircraft models',
    items: [
      {
        kind: 'panel',
        id: 'models.msfs.modelSources',
        label: 'Model sources',
        keywords: ['community', 'folder', 'fsltl', 'aig', 'livery', 'priority'],
        tauriOnly: true,
        unlabelled: true,
        Component: ModelSourcesPanel,
      },
      {
        kind: 'panel',
        id: 'models.msfs.vmrFiles',
        label: 'VMR files',
        keywords: ['custom', 'matching', 'priority'],
        tauriOnly: true,
        Component: VmrFilesPanel,
      },
      sharedSetting({
        id: 'models.msfs.textureQuality',
        fileKeys: ['msfsModels.textureScale'],
        label: 'Texture quality',
        hint: 'For converted models. Lower takes less disk space and memory.',
        keywords: ['livery', 'sharp', 'blurry', 'resolution'],
        get: (settings) => settings.msfsModels.textureScale,
        set: (store, textureScale) => store.updateMsfsModels({ textureScale }),
        control: {
          kind: 'select',
          options: [
            { value: 'full', label: 'Full 4K (largest files)' },
            { value: '2k', label: '2K (high quality)' },
            { value: '1k', label: '1K (balanced, recommended)' },
            { value: '512', label: '512 px (smallest files)' },
          ],
        },
      }),
      sharedSetting({
        id: 'models.msfs.cacheLimit',
        fileKeys: ['msfsModels.cacheLimitMB'],
        label: 'Cache size limit',
        hint: 'When the cache grows past this size, the models unused for longest are removed.',
        get: (settings) => (settings.msfsModels.cacheLimitMB === null ? 'unlimited' : settings.msfsModels.cacheLimitMB),
        set: (store, cacheLimitMB) =>
          store.updateMsfsModels({ cacheLimitMB: cacheLimitMB === 'unlimited' ? null : cacheLimitMB }),
        control: {
          kind: 'select',
          options: [
            { value: MSFS_CACHE_LIMIT.MIN_MB, label: '500 MB' },
            { value: 1024, label: '1 GB' },
            { value: 2048, label: '2 GB' },
            { value: MSFS_CACHE_LIMIT.DEFAULT_MB, label: '5 GB (default)' },
            { value: 10240, label: '10 GB' },
            { value: MSFS_CACHE_LIMIT.MAX_MB, label: '20 GB' },
            { value: 'unlimited', label: 'Unlimited' },
          ],
        },
      }),
      sharedSetting({
        id: 'models.msfs.skipGenericVmr',
        fileKeys: ['msfsModels.skipGenericVmrMatches'],
        label: 'Skip generic VMR matches',
        hint: 'Ignores rules that map to generic white models, so an airline-liveried model is found and scaled instead.',
        advanced: true,
        get: (settings) => settings.msfsModels.skipGenericVmrMatches,
        set: (store, skipGenericVmrMatches) => store.updateMsfsModels({ skipGenericVmrMatches }),
        control: { kind: 'toggle' },
      }),
      {
        kind: 'panel',
        id: 'models.msfs.modelCache',
        label: 'Model cache',
        keywords: ['directory', 'convert', 'disk'],
        tauriOnly: true,
        Component: ModelCachePanel,
      },
    ],
  },
]
