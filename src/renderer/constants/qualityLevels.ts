import type { QualityLevel, QualityValues, SettingsPreset } from '@/types/settings'

/**
 * Settings values of each graphics quality level.
 *
 * A level sets the keys listed here and nothing else: the maximum frame rate,
 * the replay length and the inset buildings switch are the user's own.
 */
export const QUALITY_LEVELS: Record<QualityLevel, QualityValues> = {
  low: {
    graphics: {
      msaaSamples: 1,
      enableFxaa: false,
      enableHdr: false,
      enableAmbientOcclusion: false,
      enableAircraftSilhouettes: false,
      enableShadows: false,
      shadowMapSize: 1024,
      shadowMaxDistance: 10000,
      shadowSoftness: true,
      aircraftShadowsOnly: true,
      insetGraphics: {
        msaa: 'match',
        terrain: 'match',
        cache: 'match',
        preloadTiles: false,
        shadows: false,
        silhouettes: false,
      },
    },
    cesium: {
      show3DBuildings: false,
      terrainQuality: 1,
      buildingQuality: 'low',
      buildingEffects: 'reduced',
    },
    weather: {
      stageQuality: 'low',
    },
    memory: {
      inMemoryTileCacheSize: 200,
    },
  },
  medium: {
    graphics: {
      msaaSamples: 2,
      enableFxaa: true,
      enableHdr: false,
      enableAmbientOcclusion: false,
      enableAircraftSilhouettes: false,
      enableShadows: false,
      shadowMapSize: 1024,
      shadowMaxDistance: 10000,
      shadowSoftness: true,
      aircraftShadowsOnly: true,
      insetGraphics: {
        msaa: 'low',
        terrain: 'match',
        cache: 'match',
        preloadTiles: false,
        shadows: false,
        silhouettes: false,
      },
    },
    cesium: {
      show3DBuildings: true,
      terrainQuality: 2,
      buildingQuality: 'low',
      buildingEffects: 'reduced',
    },
    weather: {
      stageQuality: 'medium',
    },
    memory: {
      inMemoryTileCacheSize: 500,
    },
  },
  high: {
    graphics: {
      msaaSamples: 4,
      enableFxaa: true,
      enableHdr: false,
      enableAmbientOcclusion: false,
      enableAircraftSilhouettes: false,
      enableShadows: true,
      shadowMapSize: 2048,
      shadowMaxDistance: 10000,
      shadowSoftness: true,
      aircraftShadowsOnly: true,
      insetGraphics: {
        msaa: 'low',
        terrain: 'match',
        cache: 'match',
        preloadTiles: false,
        shadows: false,
        silhouettes: false,
      },
    },
    cesium: {
      show3DBuildings: true,
      terrainQuality: 3,
      buildingQuality: 'low',
      buildingEffects: 'full',
    },
    weather: {
      stageQuality: 'high',
    },
    memory: {
      inMemoryTileCacheSize: 2000,
    },
  },
  ultra: {
    graphics: {
      msaaSamples: 8,
      enableFxaa: true,
      enableHdr: false,
      enableAmbientOcclusion: false,
      enableAircraftSilhouettes: false,
      enableShadows: true,
      shadowMapSize: 4096,
      shadowMaxDistance: 10000,
      shadowSoftness: true,
      aircraftShadowsOnly: true,
      insetGraphics: {
        msaa: 'medium',
        terrain: 'match',
        cache: 'match',
        preloadTiles: true,
        shadows: true,
        silhouettes: false,
      },
    },
    cesium: {
      show3DBuildings: true,
      terrainQuality: 4,
      buildingQuality: 'high',
      buildingEffects: 'full',
    },
    weather: {
      stageQuality: 'high',
    },
    memory: {
      inMemoryTileCacheSize: 4000,
    },
  },
}

/**
 * Device presets: the graphics quality level and the replay length each device
 * class takes.
 *
 * A preset writes its level's values except the 3D buildings switch, which stays
 * as the user had it, and sets the replay length.
 */
export const SETTINGS_PRESETS: Record<SettingsPreset, { level: QualityLevel; maxReplayDurationMinutes: number }> = {
  desktop: { level: 'high', maxReplayDurationMinutes: 15 },
  ipad: { level: 'medium', maxReplayDurationMinutes: 5 },
  mobile: { level: 'low', maxReplayDurationMinutes: 3 },
}
