import { ClearCachePanel } from '@/components/UI/settings/panels/ClearCachePanel'
import { ReplayPanel } from '@/components/UI/settings/panels/ReplayPanel'
import { deviceInsetValue, deviceSetting } from '@/components/UI/settings/registry/defineSetting'
import type { SettingSection } from '@/components/UI/settings/registry/types'

export const STORAGE_SECTIONS: readonly SettingSection[] = [
  {
    title: 'Storage',
    items: [
      deviceSetting({
        id: 'storage.storage.tileCache',
        fileKeys: ['memory.inMemoryTileCacheSize', 'graphics.insetGraphics.cache'],
        label: 'Map tiles in memory',
        hint: 'More tiles make panning smoother and use more memory.',
        keywords: ['memory', 'terrain', 'imagery', 'performance', 'cache', 'ram'],
        get: (settings) => settings.memory.inMemoryTileCacheSize,
        set: (store, inMemoryTileCacheSize) => store.updateMemorySettings({ inMemoryTileCacheSize }),
        control: { kind: 'slider', min: 50, max: 5000, step: 50, unit: ' tiles' },
        pair: deviceInsetValue({
          get: (settings) => settings.graphics.insetGraphics.cache,
          set: (store, cache) =>
            store.updateGraphicsSettings({ insetGraphics: { ...store.graphics.insetGraphics, cache } }),
          control: {
            kind: 'select',
            options: [
              { value: 'match', label: 'Same as main view' },
              { value: 'minimal', label: '50 tiles' },
              { value: 'standard', label: '200 tiles' },
            ],
          },
        }),
      }),
      {
        kind: 'panel',
        id: 'storage.storage.clearTerrainCache',
        label: 'Clear terrain cache',
        keywords: ['disk', 'tiles', 'corrupted', 'flattening'],
        Component: ClearCachePanel,
      },
    ],
  },
  {
    title: 'Replay',
    items: [
      deviceSetting({
        id: 'storage.replay.bufferDuration',
        fileKeys: ['memory.maxReplayDurationMinutes'],
        label: 'Replay length',
        hint: 'How far back you can scrub.',
        keywords: ['record', 'rewind', 'memory', 'buffer duration'],
        get: (settings) => settings.memory.maxReplayDurationMinutes,
        set: (store, maxReplayDurationMinutes) => store.updateMemorySettings({ maxReplayDurationMinutes }),
        control: { kind: 'slider', min: 1, max: 60, step: 1, unit: ' min' },
      }),
      {
        kind: 'panel',
        id: 'storage.replay.file',
        label: 'Replay file',
        keywords: ['export', 'import', 'recording', 'snapshots'],
        Component: ReplayPanel,
      },
    ],
  },
]
