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
    title: 'Aircraft rendering',
    items: [
      deviceSetting({
        id: 'models.rendering.fsltlBrightness',
        fileKeys: ['graphics.fsltlModelBrightness'],
        label: 'FSLTL Model Brightness',
        hint: 'Brightness for imported FSLTL models. 100% preserves livery colors.',
        keywords: ['aircraft', 'plane', 'dark', 'light', 'livery'],
        get: (settings) => settings.graphics.fsltlModelBrightness,
        set: (store, fsltlModelBrightness) => store.updateGraphicsSettings({ fsltlModelBrightness }),
        control: { kind: 'slider', min: 0.5, max: 3, step: 0.1, scale: 100, unit: '%' },
      }),
      deviceSetting({
        id: 'models.rendering.builtinBrightness',
        fileKeys: ['graphics.builtinModelBrightness'],
        label: 'Built-in Model Brightness',
        hint: 'Brightness for built-in (FR24) models.',
        keywords: ['aircraft', 'plane', 'dark', 'light'],
        get: (settings) => settings.graphics.builtinModelBrightness,
        set: (store, builtinModelBrightness) => store.updateGraphicsSettings({ builtinModelBrightness }),
        control: { kind: 'slider', min: 0.5, max: 3, step: 0.1, scale: 100, unit: '%' },
      }),
      deviceSetting({
        id: 'models.rendering.builtinTint',
        fileKeys: ['graphics.builtinModelTintColor'],
        label: 'Built-in Model Tint',
        hint: 'Tint color for built-in models. Light Blue contrasts with terrain for better visibility.',
        keywords: ['colour', 'color'],
        get: (settings) => settings.graphics.builtinModelTintColor,
        set: (store, builtinModelTintColor) => store.updateGraphicsSettings({ builtinModelTintColor }),
        control: {
          kind: 'select',
          options: [
            { value: 'white', label: 'White (Original)' },
            { value: 'lightBlue', label: 'Light Blue' },
            { value: 'tan', label: 'Tan/Beige' },
            { value: 'yellow', label: 'Yellow' },
            { value: 'orange', label: 'Orange' },
            { value: 'lightGray', label: 'Light Gray' },
          ],
        },
      }),
      deviceSetting({
        id: 'models.rendering.orientationEmulation',
        fileKeys: ['aircraft.orientationEmulation'],
        label: 'Emulate Aircraft Pitch/Roll',
        hint: 'Tilts aircraft based on climb/descent and turn rates.',
        keywords: ['bank', 'tilt', 'motion'],
        get: (settings) => settings.aircraft.orientationEmulation,
        set: (store, orientationEmulation) => store.updateAircraftSettings({ orientationEmulation }),
        control: { kind: 'toggle' },
      }),
      deviceSetting({
        id: 'models.rendering.orientationIntensity',
        fileKeys: ['aircraft.orientationIntensity'],
        label: 'Orientation Intensity',
        hint: '100% = realistic. Lower for subtle, higher for exaggerated motion.',
        dependsOn: {
          met: ({ device }) => device.aircraft.orientationEmulation,
          reason: 'Needs Emulate Aircraft Pitch/Roll',
        },
        get: (settings) => settings.aircraft.orientationIntensity,
        set: (store, orientationIntensity) => store.updateAircraftSettings({ orientationIntensity }),
        control: { kind: 'slider', min: 0.25, max: 1.5, step: 0.05, scale: 100, unit: '%' },
      }),
      deviceSetting({
        id: 'models.rendering.outlines',
        fileKeys: ['graphics.enableAircraftSilhouettes', 'graphics.insetGraphics.silhouettes'],
        label: 'Aircraft Outlines',
        hint: 'Adds black edge outlines to built-in (FR24) aircraft models. High GPU cost (~20%) - use Built-in Model Tint instead for better performance.',
        keywords: ['silhouette', 'edge'],
        get: outlinesScope,
        set: setOutlinesScope,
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
    title: 'MSFS aircraft models',
    items: [
      {
        kind: 'panel',
        id: 'models.msfs.modelSources',
        label: 'Model Sources',
        keywords: ['community', 'folder', 'fsltl', 'aig', 'livery', 'priority'],
        tauriOnly: true,
        unlabelled: true,
        Component: ModelSourcesPanel,
      },
      {
        kind: 'panel',
        id: 'models.msfs.vmrFiles',
        label: 'VMR Files',
        keywords: ['custom', 'matching', 'priority'],
        tauriOnly: true,
        Component: VmrFilesPanel,
      },
      sharedSetting({
        id: 'models.msfs.textureQuality',
        fileKeys: ['msfsModels.textureScale'],
        label: 'Texture Quality',
        hint: 'Texture resolution for converted models. Lower settings reduce file size and memory usage.',
        keywords: ['livery', 'sharp', 'blurry'],
        get: (settings) => settings.msfsModels.textureScale,
        set: (store, textureScale) => store.updateMsfsModels({ textureScale }),
        control: {
          kind: 'select',
          options: [
            { value: 'full', label: 'Full (4K) - Largest files' },
            { value: '2k', label: '2K - High quality' },
            { value: '1k', label: '1K - Balanced (recommended)' },
            { value: '512', label: '512px - Smallest files' },
          ],
        },
      }),
      sharedSetting({
        id: 'models.msfs.cacheLimit',
        fileKeys: ['msfsModels.cacheLimitMB'],
        label: 'Cache Size Limit',
        hint: 'Oldest models are automatically removed when the cache exceeds this limit.',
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
        label: 'Model Cache',
        keywords: ['directory', 'convert', 'disk'],
        tauriOnly: true,
        unlabelled: true,
        Component: ModelCachePanel,
      },
    ],
  },
]
