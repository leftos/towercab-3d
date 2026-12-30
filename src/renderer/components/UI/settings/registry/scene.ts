import GraphicsQualitySelect from '@/components/UI/settings/GraphicsQualitySelect'
import { ActiveRendererPanel } from '@/components/UI/settings/panels/ActiveRendererPanel'
import { deviceInsetValue, deviceSetting, sharedSetting } from '@/components/UI/settings/registry/defineSetting'
import type {
  AllSettings,
  ChoiceSpec,
  DeviceSettings,
  DeviceStore,
  SettingDependency,
  SettingSection,
} from '@/components/UI/settings/registry/types'
import type { Buildings3D, InsetGraphicsSettings } from '@/types/settings'
import { formatTimeHour } from '@/utils/formatting'

/** Where something is drawn: in every view, in the main view alone, or nowhere */
type ViewScope = 'on' | 'main' | 'off'

const VIEW_SCOPES: ChoiceSpec<ViewScope> = {
  kind: 'segmented',
  options: [
    { value: 'on', label: 'On' },
    { value: 'main', label: 'Main Only' },
    { value: 'off', label: 'Off' },
  ],
}

const BUILDINGS_3D: ChoiceSpec<Buildings3D> = {
  kind: 'segmented',
  options: [
    { value: 'all', label: 'All' },
    { value: 'cab', label: 'Tower cab only' },
    { value: 'off', label: 'Off' },
  ],
}

const FRAME_RATES = [
  { value: 30, label: '30 FPS' },
  { value: 60, label: '60 FPS' },
  { value: 120, label: '120 FPS' },
  { value: 144, label: '144 FPS' },
  { value: 0, label: 'Unlimited' },
] as const

const NEEDS_LIGHTING = 'Needs Globe Lighting'
const NEEDS_DARKENING = 'Needs Night-Time Darkening'

function viewScope(main: boolean, insets: boolean): ViewScope {
  if (!main) return 'off'
  return insets ? 'on' : 'main'
}

function updateInsets(store: DeviceStore, changes: Partial<InsetGraphicsSettings>): void {
  store.updateGraphicsSettings({ insetGraphics: { ...store.graphics.insetGraphics, ...changes } })
}

function shadowsScope({ graphics }: DeviceSettings): ViewScope {
  return viewScope(graphics.enableShadows, graphics.insetGraphics.shadows)
}

function setShadowsScope(store: DeviceStore, scope: ViewScope): void {
  store.updateGraphicsSettings({
    enableShadows: scope !== 'off',
    insetGraphics: { ...store.graphics.insetGraphics, shadows: scope === 'on' },
  })
}

const needsBuildings: SettingDependency = {
  met: ({ device }) => device.cesium.buildings3D === 'all',
  reason: 'Needs 3D Buildings set to All',
}

const needsDrawnCab: SettingDependency = {
  met: ({ device }) => device.cesium.buildings3D !== 'off',
  reason: 'Needs 3D Buildings set to All or Tower cab only',
}

const needsLighting: SettingDependency = {
  met: ({ device }) => device.cesium.enableLighting,
  reason: NEEDS_LIGHTING,
}

/** Darkening works only under globe lighting: while both are off, the row names lighting, the outer condition */
const needsDarkening: SettingDependency = {
  met: ({ device }) => device.cesium.enableLighting && device.graphics.enableNightDarkening,
  reason: ({ device }: AllSettings) => (device.cesium.enableLighting ? NEEDS_DARKENING : NEEDS_LIGHTING),
}

const needsShadows: SettingDependency = {
  met: ({ device }) => device.graphics.enableShadows,
  reason: 'Needs Enable Shadows',
}

const PICTURE_QUALITY: SettingSection = {
  title: 'Picture quality',
  items: [
    {
      kind: 'panel',
      id: 'scene.quality.level',
      label: 'Graphics Quality',
      keywords: ['performance', 'fast', 'slow', 'preset', 'fps', 'lag', 'stutter'],
      Component: GraphicsQualitySelect,
    },
    deviceSetting({
      id: 'scene.quality.maxFramerate',
      fileKeys: ['graphics.maxFramerate', 'graphics.insetGraphics.maxFramerate'],
      label: 'Max Framerate',
      hint: 'Limits rendering to reduce GPU usage. Use 60 FPS for most displays.',
      keywords: ['performance', 'lag', 'stutter', 'frame rate'],
      get: (settings) => settings.graphics.maxFramerate ?? 60,
      set: (store, maxFramerate) => store.updateGraphicsSettings({ maxFramerate }),
      control: { kind: 'select', options: FRAME_RATES },
      pair: deviceInsetValue({
        get: (settings) => settings.graphics.insetGraphics.maxFramerate ?? 'match',
        set: (store, maxFramerate) => updateInsets(store, { maxFramerate }),
        control: { kind: 'select', options: [{ value: 'match', label: 'Match Main' }, ...FRAME_RATES] },
      }),
    }),
    deviceSetting({
      id: 'scene.quality.msaa',
      fileKeys: ['graphics.msaaSamples', 'graphics.insetGraphics.msaa'],
      label: 'MSAA Samples',
      hint: 'Multisample anti-aliasing. Higher values reduce jagged edges.',
      keywords: ['antialiasing', 'smooth', 'blurry'],
      get: (settings) => settings.graphics.msaaSamples,
      set: (store, msaaSamples) => store.updateGraphicsSettings({ msaaSamples }),
      control: {
        kind: 'select',
        options: [
          { value: 1, label: 'Off' },
          { value: 2, label: '2x' },
          { value: 4, label: '4x' },
          { value: 8, label: '8x' },
        ],
      },
      pair: deviceInsetValue({
        get: (settings) => settings.graphics.insetGraphics.msaa,
        set: (store, msaa) => updateInsets(store, { msaa }),
        control: {
          kind: 'select',
          options: [
            { value: 'match', label: 'Match Main' },
            { value: 'low', label: '2x' },
            { value: 'medium', label: '4x' },
          ],
        },
      }),
    }),
    sharedSetting({
      id: 'scene.quality.backend',
      fileKeys: 'machine',
      label: 'Graphics Backend',
      hint:
        'GPU API used by the desktop app. Direct3D 11 is the most reliable on Windows. OpenGL and Vulkan can ' +
        'improve shadow precision but may fall back to slow software rendering on some GPUs.',
      keywords: ['driver', 'directx', 'renderer'],
      restart: true,
      get: (settings) => settings.renderingBackend,
      set: (store, renderingBackend) => store.setRenderingBackend(renderingBackend),
      control: {
        kind: 'select',
        options: [
          { value: 'd3d11', label: 'Direct3D 11 (Recommended)' },
          { value: 'auto', label: 'Auto' },
          { value: 'gl', label: 'OpenGL' },
          { value: 'vulkan', label: 'Vulkan (experimental)' },
          { value: 'd3d9', label: 'Direct3D 9 (legacy)' },
        ],
      },
    }),
    {
      kind: 'panel',
      id: 'scene.quality.activeRenderer',
      label: 'Active renderer',
      keywords: ['gpu', 'driver', 'software'],
      unlabelled: true,
      Component: ActiveRendererPanel,
    },
    deviceSetting({
      id: 'scene.quality.ambientOcclusion',
      fileKeys: ['graphics.enableAmbientOcclusion'],
      label: 'Ambient Occlusion (HBAO)',
      hint: 'Darkens creases and corners for depth. Can cause visible banding artifacts - disable if you see dark bands.',
      get: (settings) => settings.graphics.enableAmbientOcclusion,
      set: (store, enableAmbientOcclusion) => store.updateGraphicsSettings({ enableAmbientOcclusion }),
      control: { kind: 'toggle' },
    }),
    deviceSetting({
      id: 'scene.quality.fxaa',
      fileKeys: ['graphics.enableFxaa'],
      label: 'FXAA (Fast Approximate Anti-Aliasing)',
      hint: 'Post-process anti-aliasing. Works with MSAA for smoother edges.',
      advanced: true,
      get: (settings) => settings.graphics.enableFxaa,
      set: (store, enableFxaa) => store.updateGraphicsSettings({ enableFxaa }),
      control: { kind: 'toggle' },
    }),
    deviceSetting({
      id: 'scene.quality.hdr',
      fileKeys: ['graphics.enableHdr'],
      label: 'HDR (High Dynamic Range)',
      hint: 'Enables high dynamic range rendering. May cause color banding on some GPUs.',
      advanced: true,
      get: (settings) => settings.graphics.enableHdr,
      set: (store, enableHdr) => store.updateGraphicsSettings({ enableHdr }),
      control: { kind: 'toggle' },
    }),
    deviceSetting({
      id: 'scene.quality.logDepth',
      fileKeys: ['graphics.enableLogDepth'],
      label: 'Logarithmic Depth Buffer',
      hint: 'Improves depth precision at large distances. Reduces z-fighting artifacts.',
      advanced: true,
      get: (settings) => settings.graphics.enableLogDepth,
      set: (store, enableLogDepth) => store.updateGraphicsSettings({ enableLogDepth }),
      control: { kind: 'toggle' },
    }),
  ],
}

const BUILDINGS: SettingSection = {
  title: 'Buildings',
  items: [
    deviceSetting({
      id: 'scene.buildings.show',
      fileKeys: ['cesium.buildings3D'],
      label: '3D Buildings',
      hint: "Tower cab only draws just the airport's tower and its cab. All may impact performance.",
      keywords: ['houses', 'city', 'terminal', 'tower', 'cab', 'osm', 'openstreetmap'],
      get: (settings) => settings.cesium.buildings3D,
      set: (store, buildings3D) => store.updateCesiumSettings({ buildings3D }),
      control: BUILDINGS_3D,
    }),
    deviceSetting({
      id: 'scene.buildings.insets',
      fileKeys: ['graphics.insetGraphics.buildings'],
      label: 'Buildings in Insets',
      dependsOn: needsBuildings,
      get: (settings) => settings.graphics.insetGraphics.buildings,
      set: (store, buildings) => updateInsets(store, { buildings }),
      control: { kind: 'toggle' },
    }),
    deviceSetting({
      id: 'scene.buildings.cabOutside',
      fileKeys: ['cesium.showCabFromOutside'],
      label: 'Tower Cab From Outside',
      hint: 'Shows the inside of the tower cab through its windows when you look at the tower from outside.',
      keywords: ['glass', 'window', 'interior'],
      dependsOn: needsDrawnCab,
      get: (settings) => settings.cesium.showCabFromOutside,
      set: (store, showCabFromOutside) => store.updateCesiumSettings({ showCabFromOutside }),
      control: { kind: 'toggle' },
    }),
    deviceSetting({
      id: 'scene.buildings.quality',
      fileKeys: ['cesium.buildingQuality'],
      label: 'Building Quality',
      hint: 'Higher quality keeps buildings visible at greater zoom distances but uses more memory.',
      dependsOn: needsBuildings,
      get: (settings) => settings.cesium.buildingQuality ?? 'low',
      set: (store, buildingQuality) => store.updateCesiumSettings({ buildingQuality }),
      control: {
        kind: 'select',
        options: [
          { value: 'low', label: 'Low (save memory)' },
          { value: 'medium', label: 'Medium (balanced)' },
          { value: 'high', label: 'High (stay visible when zoomed out)' },
        ],
      },
    }),
    deviceSetting({
      id: 'scene.buildings.detail',
      fileKeys: ['cesium.buildingEffects'],
      label: 'Building Detail',
      hint: 'Reduced draws distant walls without windows in daylight, which is faster on tablets and phones. Nights look the same.',
      dependsOn: needsBuildings,
      get: (settings) => settings.cesium.buildingEffects,
      set: (store, buildingEffects) => store.updateCesiumSettings({ buildingEffects }),
      control: {
        kind: 'select',
        options: [
          { value: 'full', label: 'Full' },
          { value: 'reduced', label: 'Reduced (plain far walls by day)' },
        ],
      },
    }),
  ],
}

const TERRAIN: SettingSection = {
  title: 'Terrain',
  items: [
    deviceSetting({
      id: 'scene.terrain.quality',
      fileKeys: ['cesium.terrainQuality', 'graphics.insetGraphics.terrain'],
      label: 'Terrain Quality',
      hint: 'Lower quality loads faster. Higher quality shows more detail at distance.',
      keywords: ['ground', 'sharp', 'blurry'],
      get: (settings) => settings.cesium.terrainQuality,
      set: (store, terrainQuality) => store.updateCesiumSettings({ terrainQuality }),
      control: {
        kind: 'select',
        options: [
          { value: 1, label: 'Low' },
          { value: 2, label: 'Medium' },
          { value: 3, label: 'High' },
          { value: 4, label: 'Very High' },
          { value: 5, label: 'Ultra' },
        ],
      },
      pair: deviceInsetValue({
        get: (settings) => settings.graphics.insetGraphics.terrain,
        set: (store, terrain) => updateInsets(store, { terrain }),
        control: {
          kind: 'select',
          options: [
            { value: 'match', label: 'Match Main' },
            { value: 'low', label: 'Low' },
            { value: 'medium', label: 'Medium' },
          ],
        },
      }),
    }),
    deviceSetting({
      id: 'scene.terrain.flatten',
      fileKeys: ['cesium.enableTerrainFlattening'],
      label: 'Flatten Airport Runways',
      hint: 'Flattens runway surfaces to their proper elevations. Prevents aircraft from bouncing on uneven terrain.',
      keywords: ['bumpy'],
      get: (settings) => settings.cesium.enableTerrainFlattening,
      set: (store, enableTerrainFlattening) => store.updateCesiumSettings({ enableTerrainFlattening }),
      control: { kind: 'toggle' },
    }),
    deviceSetting({
      id: 'scene.terrain.preloadTiles',
      fileKeys: ['graphics.insetGraphics.preloadTiles'],
      label: 'Preload Tiles in Insets',
      hint: 'Preload nearby tiles for smoother camera movement in inset viewports.',
      advanced: true,
      get: (settings) => settings.graphics.insetGraphics.preloadTiles,
      set: (store, preloadTiles) => updateInsets(store, { preloadTiles }),
      control: { kind: 'toggle' },
    }),
    deviceSetting({
      id: 'scene.terrain.blendDistance',
      fileKeys: ['cesium.terrainBlendDistance'],
      label: 'Runway Edge Blend Distance',
      hint: 'Smooth transition zone between flat runway and natural terrain. Higher = smoother edges.',
      advanced: true,
      dependsOn: {
        met: ({ device }) => device.cesium.enableTerrainFlattening,
        reason: 'Needs Flatten Airport Runways',
      },
      get: (settings) => settings.cesium.terrainBlendDistance,
      set: (store, terrainBlendDistance) => store.updateCesiumSettings({ terrainBlendDistance }),
      control: { kind: 'slider', min: 25, max: 100, step: 5, unit: 'm' },
    }),
  ],
}

const LIGHTING: SettingSection = {
  title: 'Lighting & atmosphere',
  items: [
    deviceSetting({
      id: 'scene.light.timeMode',
      fileKeys: ['cesium.timeMode'],
      label: 'Time of Day',
      keywords: ['sun', 'night', 'clock'],
      get: (settings) => settings.cesium.timeMode,
      set: (store, timeMode) => store.updateCesiumSettings({ timeMode }),
      control: {
        kind: 'segmented',
        options: [
          { value: 'real', label: 'Real Time' },
          { value: 'fixed', label: 'Fixed Time' },
        ],
      },
    }),
    deviceSetting({
      id: 'scene.light.localTime',
      fileKeys: ['cesium.fixedTimeHour'],
      label: 'Local Time',
      hint: 'The hour the sun is held at.',
      keywords: ['night', 'day', 'clock'],
      dependsOn: {
        met: ({ device }) => device.cesium.timeMode === 'fixed',
        reason: 'Used only with Fixed Time',
      },
      get: (settings) => settings.cesium.fixedTimeHour,
      set: (store, fixedTimeHour) => store.updateCesiumSettings({ fixedTimeHour }),
      control: { kind: 'slider', min: 0, max: 24, step: 0.5, format: formatTimeHour },
    }),
    deviceSetting({
      id: 'scene.light.globe',
      fileKeys: ['cesium.enableLighting'],
      label: 'Globe Lighting',
      hint: 'Enables sun-based lighting on terrain. Affects day/night cycle.',
      get: (settings) => settings.cesium.enableLighting,
      set: (store, enableLighting) => store.updateCesiumSettings({ enableLighting }),
      control: { kind: 'toggle' },
    }),
    deviceSetting({
      id: 'scene.light.groundAtmosphere',
      fileKeys: ['graphics.enableGroundAtmosphere'],
      label: 'Ground Atmosphere',
      hint: 'Adds atmospheric haze effect to distant terrain.',
      get: (settings) => settings.graphics.enableGroundAtmosphere,
      set: (store, enableGroundAtmosphere) => store.updateGraphicsSettings({ enableGroundAtmosphere }),
      control: { kind: 'toggle' },
    }),
    deviceSetting({
      id: 'scene.light.moon',
      fileKeys: ['graphics.showMoon'],
      label: 'Show Moon',
      hint: 'Draws the moon in the sky. Always hidden under overcast clouds.',
      get: (settings) => settings.graphics.showMoon,
      set: (store, showMoon) => store.updateGraphicsSettings({ showMoon }),
      control: { kind: 'toggle' },
    }),
    deviceSetting({
      id: 'scene.light.nightDarkening',
      fileKeys: ['graphics.enableNightDarkening'],
      label: 'Night-Time Darkening',
      hint: 'Darkens satellite imagery at night based on sun position.',
      dependsOn: needsLighting,
      get: (settings) => settings.graphics.enableNightDarkening,
      set: (store, enableNightDarkening) => store.updateGraphicsSettings({ enableNightDarkening }),
      control: { kind: 'toggle' },
    }),
    deviceSetting({
      id: 'scene.light.darkeningIntensity',
      fileKeys: ['graphics.nightDarkeningIntensity'],
      label: 'Darkening Intensity',
      hint: 'Higher values make nights darker.',
      dependsOn: needsDarkening,
      get: (settings) => settings.graphics.nightDarkeningIntensity,
      set: (store, nightDarkeningIntensity) => store.updateGraphicsSettings({ nightDarkeningIntensity }),
      control: { kind: 'slider', min: 0, max: 1, step: 0.1, scale: 100, unit: '%' },
    }),
    deviceSetting({
      id: 'scene.light.aircraftNightVisibility',
      fileKeys: ['graphics.aircraftNightVisibility'],
      label: 'Aircraft Night Visibility',
      hint: 'Boosts aircraft brightness at night. 1.0 = no boost, 1.5 = moderate, 2.0+ = bright.',
      keywords: ['plane', 'dark'],
      dependsOn: needsDarkening,
      get: (settings) => settings.graphics.aircraftNightVisibility,
      set: (store, aircraftNightVisibility) => store.updateGraphicsSettings({ aircraftNightVisibility }),
      control: { kind: 'slider', min: 1, max: 3, step: 0.1, unit: 'x' },
    }),
  ],
}

const SHADOWS: SettingSection = {
  title: 'Shadows',
  items: [
    deviceSetting({
      id: 'scene.shadows.show',
      fileKeys: ['graphics.enableShadows', 'graphics.insetGraphics.shadows'],
      label: 'Enable Shadows',
      hint: 'Aircraft and buildings cast shadows on the ground. High performance impact for insets.',
      get: shadowsScope,
      set: setShadowsScope,
      control: VIEW_SCOPES,
    }),
    deviceSetting({
      id: 'scene.shadows.darkness',
      fileKeys: ['graphics.shadowDarkness'],
      label: 'Shadow Darkness',
      hint: 'Shadow intensity by day, less as the sun sinks. 0% = invisible, 100% = black.',
      dependsOn: needsShadows,
      get: (settings) => settings.graphics.shadowDarkness,
      set: (store, shadowDarkness) => store.updateGraphicsSettings({ shadowDarkness }),
      control: { kind: 'slider', min: 0, max: 1, step: 0.1, scale: 100, unit: '%' },
    }),
    deviceSetting({
      id: 'scene.shadows.buildings',
      fileKeys: ['graphics.buildingShadows'],
      label: 'Building Shadows',
      hint: 'Buildings cast shadows on the ground. When off, only aircraft do.',
      keywords: ['aircraft only'],
      dependsOn: needsShadows,
      get: (settings) => settings.graphics.buildingShadows,
      set: (store, buildingShadows) => store.updateGraphicsSettings({ buildingShadows }),
      control: { kind: 'toggle' },
    }),
    deviceSetting({
      id: 'scene.shadows.soft',
      fileKeys: ['graphics.shadowSoftness'],
      label: 'Soft Shadows',
      hint: 'Blur shadow edges. Disable for sharper (but potentially aliased) shadows.',
      dependsOn: needsShadows,
      get: (settings) => settings.graphics.shadowSoftness,
      set: (store, shadowSoftness) => store.updateGraphicsSettings({ shadowSoftness }),
      control: { kind: 'toggle' },
    }),
    deviceSetting({
      id: 'scene.shadows.mapSize',
      fileKeys: ['graphics.shadowMapSize'],
      label: 'Shadow Map Size',
      hint: 'Shadow texture resolution. Higher = sharper shadows, more VRAM. 8192 uses ~256MB VRAM.',
      dependsOn: needsShadows,
      get: (settings) => settings.graphics.shadowMapSize,
      set: (store, shadowMapSize) => store.updateGraphicsSettings({ shadowMapSize }),
      control: {
        kind: 'select',
        options: [
          { value: 1024, label: '1024 (Low)' },
          { value: 2048, label: '2048 (Medium)' },
          { value: 4096, label: '4096 (High)' },
          { value: 8192, label: '8192 (Ultra)' },
        ],
      },
    }),
    deviceSetting({
      id: 'scene.shadows.maxDistance',
      fileKeys: ['graphics.shadowMaxDistance'],
      label: 'Shadow Max Distance',
      hint: 'Maximum distance for rendering shadows. Higher values reduce banding but may impact performance.',
      dependsOn: needsShadows,
      get: (settings) => settings.graphics.shadowMaxDistance,
      set: (store, shadowMaxDistance) => store.updateGraphicsSettings({ shadowMaxDistance }),
      control: { kind: 'slider', min: 100, max: 20000, step: 100, unit: 'm' },
    }),
    deviceSetting({
      id: 'scene.shadows.fading',
      fileKeys: ['graphics.shadowFadingEnabled'],
      label: 'Shadow Fading',
      hint: 'Start fading shadows earlier before sunset, over the last 6 degrees of the sun instead of 3.',
      advanced: true,
      dependsOn: needsShadows,
      get: (settings) => settings.graphics.shadowFadingEnabled,
      set: (store, shadowFadingEnabled) => store.updateGraphicsSettings({ shadowFadingEnabled }),
      control: { kind: 'toggle' },
    }),
    deviceSetting({
      id: 'scene.shadows.normalOffset',
      fileKeys: ['graphics.shadowNormalOffset'],
      label: 'Normal Offset',
      hint: 'Reduces shadow acne artifacts. Try disabling if you see banding.',
      advanced: true,
      dependsOn: needsShadows,
      get: (settings) => settings.graphics.shadowNormalOffset,
      set: (store, shadowNormalOffset) => store.updateGraphicsSettings({ shadowNormalOffset }),
      control: { kind: 'toggle' },
    }),
    deviceSetting({
      id: 'scene.shadows.depthBias',
      fileKeys: ['graphics.shadowDepthBias'],
      label: 'Shadow Depth Bias',
      hint: 'Reduces shadow banding. Increase if you see striped shadows.',
      keywords: ['stripes'],
      advanced: true,
      dependsOn: needsShadows,
      get: (settings) => settings.graphics.shadowDepthBias,
      set: (store, shadowDepthBias) => store.updateGraphicsSettings({ shadowDepthBias }),
      control: { kind: 'slider', min: 0.00001, max: 0.01, step: 0.00001 },
    }),
    deviceSetting({
      id: 'scene.shadows.offsetFactor',
      fileKeys: ['graphics.shadowPolygonOffsetFactor'],
      label: 'Polygon Offset Factor',
      hint: 'Shadow depth offset multiplier based on polygon slope.',
      advanced: true,
      dependsOn: needsShadows,
      get: (settings) => settings.graphics.shadowPolygonOffsetFactor,
      set: (store, shadowPolygonOffsetFactor) => store.updateGraphicsSettings({ shadowPolygonOffsetFactor }),
      control: { kind: 'slider', min: 0.1, max: 5, step: 0.1 },
    }),
    deviceSetting({
      id: 'scene.shadows.offsetUnits',
      fileKeys: ['graphics.shadowPolygonOffsetUnits'],
      label: 'Polygon Offset Units',
      hint: 'Constant shadow depth offset.',
      advanced: true,
      dependsOn: needsShadows,
      get: (settings) => settings.graphics.shadowPolygonOffsetUnits,
      set: (store, shadowPolygonOffsetUnits) => store.updateGraphicsSettings({ shadowPolygonOffsetUnits }),
      control: { kind: 'slider', min: 0.1, max: 10, step: 0.1 },
    }),
  ],
}

export const SCENE_SECTIONS: readonly SettingSection[] = [PICTURE_QUALITY, BUILDINGS, TERRAIN, LIGHTING, SHADOWS]
