import GraphicsQualitySelect from '@/components/UI/settings/GraphicsQualitySelect'
import { ActiveRendererPanel } from '@/components/UI/settings/panels/ActiveRendererPanel'
import { deviceInsetValue, deviceSetting, sharedSetting } from '@/components/UI/settings/registry/defineSetting'
import type {
  ChoiceSpec,
  DeviceSettings,
  DeviceStore,
  SettingDependency,
  SettingSection,
} from '@/components/UI/settings/registry/types'
import { NIGHT_BRIGHTNESS } from '@/constants'
import type { Buildings3D, InsetGraphicsSettings } from '@/types/settings'
import { formatTimeHour } from '@/utils/formatting'

/** Where something is drawn: in every view, in the main view alone, or nowhere */
type ViewScope = 'on' | 'main' | 'off'

const VIEW_SCOPES: ChoiceSpec<ViewScope> = {
  kind: 'segmented',
  options: [
    { value: 'on', label: 'All views' },
    { value: 'main', label: 'Main view' },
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

const NEEDS_LIGHTING = 'Needs Day and night light'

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
  reason: 'Needs 3D buildings set to All',
}

const needsDrawnCab: SettingDependency = {
  met: ({ device }) => device.cesium.buildings3D !== 'off',
  reason: 'Needs 3D buildings set to All or Tower cab only',
}

const needsLighting: SettingDependency = {
  met: ({ device }) => device.cesium.enableLighting,
  reason: NEEDS_LIGHTING,
}

const needsShadows: SettingDependency = {
  met: ({ device }) => device.graphics.enableShadows,
  reason: 'Needs Shadows',
}

const PICTURE_QUALITY: SettingSection = {
  title: 'Picture quality',
  items: [
    {
      kind: 'panel',
      id: 'scene.quality.level',
      label: 'Graphics quality',
      keywords: ['performance', 'fast', 'slow', 'preset', 'fps', 'lag', 'stutter'],
      Component: GraphicsQualitySelect,
    },
    deviceSetting({
      id: 'scene.quality.maxFramerate',
      fileKeys: ['graphics.maxFramerate', 'graphics.insetGraphics.maxFramerate'],
      label: 'Max framerate',
      hint: 'Caps the frame rate to spare the graphics card. 60 FPS suits most displays.',
      keywords: ['performance', 'lag', 'stutter', 'frame rate', 'gpu'],
      get: (settings) => settings.graphics.maxFramerate ?? 60,
      set: (store, maxFramerate) => store.updateGraphicsSettings({ maxFramerate }),
      control: { kind: 'select', options: FRAME_RATES },
      pair: deviceInsetValue({
        get: (settings) => settings.graphics.insetGraphics.maxFramerate ?? 'match',
        set: (store, maxFramerate) => updateInsets(store, { maxFramerate }),
        control: { kind: 'select', options: [{ value: 'match', label: 'Same as main view' }, ...FRAME_RATES] },
      }),
    }),
    deviceSetting({
      id: 'scene.quality.msaa',
      fileKeys: ['graphics.msaaSamples', 'graphics.insetGraphics.msaa'],
      label: 'Edge smoothing (MSAA)',
      hint: 'Higher makes jagged edges smoother.',
      keywords: ['antialiasing', 'smooth', 'blurry', 'samples', 'multisample', 'anti-aliasing'],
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
            { value: 'match', label: 'Same as main view' },
            { value: 'low', label: '2x' },
            { value: 'medium', label: '4x' },
          ],
        },
      }),
    }),
    sharedSetting({
      id: 'scene.quality.backend',
      fileKeys: 'machine',
      label: 'Graphics backend',
      hint:
        'How the desktop app talks to the graphics card. Direct3D 11 is the most reliable on Windows. OpenGL and Vulkan can ' +
        'draw more precise shadows, but on some graphics cards they fall back to slow software rendering.',
      keywords: ['driver', 'directx', 'renderer', 'gpu', 'api'],
      restart: true,
      get: (settings) => settings.renderingBackend,
      set: (store, renderingBackend) => store.setRenderingBackend(renderingBackend),
      control: {
        kind: 'select',
        options: [
          { value: 'd3d11', label: 'Direct3D 11 (recommended)' },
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
      label: 'Corner shading (HBAO)',
      hint: 'Darkens creases and corners for depth. Turn it off if you see dark bands.',
      keywords: ['ambient occlusion', 'banding'],
      get: (settings) => settings.graphics.enableAmbientOcclusion,
      set: (store, enableAmbientOcclusion) => store.updateGraphicsSettings({ enableAmbientOcclusion }),
      control: { kind: 'toggle' },
    }),
    deviceSetting({
      id: 'scene.quality.fxaa',
      fileKeys: ['graphics.enableFxaa'],
      label: 'Fast edge smoothing (FXAA)',
      hint: 'Smooths edges in the finished picture. It can be used together with Edge smoothing (MSAA).',
      keywords: ['approximate anti-aliasing', 'antialiasing'],
      advanced: true,
      get: (settings) => settings.graphics.enableFxaa,
      set: (store, enableFxaa) => store.updateGraphicsSettings({ enableFxaa }),
      control: { kind: 'toggle' },
    }),
    deviceSetting({
      id: 'scene.quality.hdr',
      fileKeys: ['graphics.enableHdr'],
      label: 'High dynamic range (HDR)',
      hint: 'Can cause color bands on some graphics cards.',
      keywords: ['banding', 'gpu', 'rendering'],
      advanced: true,
      get: (settings) => settings.graphics.enableHdr,
      set: (store, enableHdr) => store.updateGraphicsSettings({ enableHdr }),
      control: { kind: 'toggle' },
    }),
    deviceSetting({
      id: 'scene.quality.logDepth',
      fileKeys: ['graphics.enableLogDepth'],
      label: 'Logarithmic depth buffer',
      hint: 'Stops far surfaces that lie close together from flickering through each other.',
      keywords: ['z-fighting', 'precision'],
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
      label: '3D buildings',
      hint: "“Tower cab only” draws just the airport's tower and its cab. “All” can slow the app down.",
      keywords: ['houses', 'city', 'terminal', 'tower', 'cab', 'osm', 'openstreetmap', 'performance'],
      get: (settings) => settings.cesium.buildings3D,
      set: (store, buildings3D) => store.updateCesiumSettings({ buildings3D }),
      control: BUILDINGS_3D,
    }),
    deviceSetting({
      id: 'scene.buildings.insets',
      fileKeys: ['graphics.insetGraphics.buildings'],
      label: 'Buildings in insets',
      dependsOn: needsBuildings,
      get: (settings) => settings.graphics.insetGraphics.buildings,
      set: (store, buildings) => updateInsets(store, { buildings }),
      control: { kind: 'toggle' },
    }),
    deviceSetting({
      id: 'scene.buildings.cabOutside',
      fileKeys: ['cesium.showCabFromOutside'],
      label: 'Tower cab from outside',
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
      label: 'Building distance',
      hint: 'Higher keeps buildings visible when you zoom out, and uses more memory.',
      keywords: ['quality'],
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
      label: 'Building detail',
      hint: '“Reduced” draws far walls without windows by day, which is faster on tablets and phones. Nights look the same.',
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
      label: 'Terrain quality',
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
          { value: 4, label: 'Very high' },
          { value: 5, label: 'Ultra' },
        ],
      },
      pair: deviceInsetValue({
        get: (settings) => settings.graphics.insetGraphics.terrain,
        set: (store, terrain) => updateInsets(store, { terrain }),
        control: {
          kind: 'select',
          options: [
            { value: 'match', label: 'Same as main view' },
            { value: 'low', label: 'Low' },
            { value: 'medium', label: 'Medium' },
          ],
        },
      }),
    }),
    deviceSetting({
      id: 'scene.terrain.flatten',
      fileKeys: ['cesium.enableTerrainFlattening'],
      label: 'Flattened airport runways',
      hint: 'Levels runways to their real elevations, so aircraft do not bounce on uneven terrain.',
      keywords: ['bumpy', 'flatten'],
      get: (settings) => settings.cesium.enableTerrainFlattening,
      set: (store, enableTerrainFlattening) => store.updateCesiumSettings({ enableTerrainFlattening }),
      control: { kind: 'toggle' },
    }),
    deviceSetting({
      id: 'scene.terrain.preloadTiles',
      fileKeys: ['graphics.insetGraphics.preloadTiles'],
      label: 'Preload tiles in insets',
      hint: "Loads the ground around an inset's view in advance, so its camera moves more smoothly.",
      advanced: true,
      get: (settings) => settings.graphics.insetGraphics.preloadTiles,
      set: (store, preloadTiles) => updateInsets(store, { preloadTiles }),
      control: { kind: 'toggle' },
    }),
    deviceSetting({
      id: 'scene.terrain.blendDistance',
      fileKeys: ['cesium.terrainBlendDistance'],
      label: 'Runway edge blend distance',
      hint: 'The width of the slope between a flattened runway and the natural ground. Higher is smoother.',
      advanced: true,
      dependsOn: {
        met: ({ device }) => device.cesium.enableTerrainFlattening,
        reason: 'Needs Flattened airport runways',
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
      label: 'Time of day',
      keywords: ['sun', 'night', 'clock'],
      get: (settings) => settings.cesium.timeMode,
      set: (store, timeMode) => store.updateCesiumSettings({ timeMode }),
      control: {
        kind: 'segmented',
        options: [
          { value: 'real', label: 'Real time' },
          { value: 'fixed', label: 'Fixed time' },
        ],
      },
    }),
    deviceSetting({
      id: 'scene.light.localTime',
      fileKeys: ['cesium.fixedTimeHour'],
      label: 'Local time',
      hint: 'The hour the sun is held at.',
      keywords: ['night', 'day', 'clock'],
      dependsOn: {
        met: ({ device }) => device.cesium.timeMode === 'fixed',
        reason: 'Needs Time of day set to Fixed time',
      },
      get: (settings) => settings.cesium.fixedTimeHour,
      set: (store, fixedTimeHour) => store.updateCesiumSettings({ fixedTimeHour }),
      control: { kind: 'slider', min: 0, max: 24, step: 0.5, format: formatTimeHour },
    }),
    deviceSetting({
      id: 'scene.light.globe',
      fileKeys: ['cesium.enableLighting'],
      label: 'Day and night light',
      hint: 'Lights the sky, the ground, buildings and aircraft by the height of the sun. Off keeps daylight at every hour.',
      keywords: ['globe lighting', 'sun', 'terrain', 'cycle'],
      get: (settings) => settings.cesium.enableLighting,
      set: (store, enableLighting) => store.updateCesiumSettings({ enableLighting }),
      control: { kind: 'toggle' },
    }),
    deviceSetting({
      id: 'scene.light.groundAtmosphere',
      fileKeys: ['graphics.enableGroundAtmosphere'],
      label: 'Ground haze',
      hint: 'Draws haze over distant ground.',
      keywords: ['atmosphere'],
      get: (settings) => settings.graphics.enableGroundAtmosphere,
      set: (store, enableGroundAtmosphere) => store.updateGraphicsSettings({ enableGroundAtmosphere }),
      control: { kind: 'toggle' },
    }),
    deviceSetting({
      id: 'scene.light.moon',
      fileKeys: ['graphics.showMoon'],
      label: 'Moon',
      hint: 'Overcast clouds always hide it.',
      keywords: ['show', 'sky'],
      get: (settings) => settings.graphics.showMoon,
      set: (store, showMoon) => store.updateGraphicsSettings({ showMoon }),
      control: { kind: 'toggle' },
    }),
    deviceSetting({
      id: 'scene.light.nightBrightness',
      fileKeys: ['graphics.nightBrightness'],
      label: 'Night brightness',
      hint: 'How bright the ground, buildings and aircraft stay at night. Lower is darker.',
      keywords: ['dark', 'darkening', 'dusk', 'plane'],
      dependsOn: needsLighting,
      get: (settings) => settings.graphics.nightBrightness,
      set: (store, nightBrightness) => store.updateGraphicsSettings({ nightBrightness }),
      control: {
        kind: 'slider',
        min: NIGHT_BRIGHTNESS.min,
        max: NIGHT_BRIGHTNESS.max,
        step: 0.01,
        scale: 100,
        unit: '%',
      },
    }),
  ],
}

const SHADOWS: SettingSection = {
  title: 'Shadows',
  items: [
    deviceSetting({
      id: 'scene.shadows.show',
      fileKeys: ['graphics.enableShadows', 'graphics.insetGraphics.shadows'],
      label: 'Shadows',
      hint: 'Aircraft and buildings cast shadows on the ground. Shadows in insets slow the app down a lot.',
      keywords: ['enable', 'performance'],
      get: shadowsScope,
      set: setShadowsScope,
      control: VIEW_SCOPES,
    }),
    deviceSetting({
      id: 'scene.shadows.darkness',
      fileKeys: ['graphics.shadowDarkness'],
      label: 'Shadow darkness',
      hint: 'How dark shadows are by day. They weaken as the sun sinks. 0% is invisible, 100% is black.',
      dependsOn: needsShadows,
      get: (settings) => settings.graphics.shadowDarkness,
      set: (store, shadowDarkness) => store.updateGraphicsSettings({ shadowDarkness }),
      control: { kind: 'slider', min: 0, max: 1, step: 0.1, scale: 100, unit: '%' },
    }),
    deviceSetting({
      id: 'scene.shadows.buildings',
      fileKeys: ['graphics.buildingShadows'],
      label: 'Building shadows',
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
      label: 'Soft shadows',
      hint: 'Blurs the edges of shadows. Off makes them sharper, but they can look jagged.',
      keywords: ['aliased'],
      dependsOn: needsShadows,
      get: (settings) => settings.graphics.shadowSoftness,
      set: (store, shadowSoftness) => store.updateGraphicsSettings({ shadowSoftness }),
      control: { kind: 'toggle' },
    }),
    deviceSetting({
      id: 'scene.shadows.mapSize',
      fileKeys: ['graphics.shadowMapSize'],
      label: 'Shadow sharpness',
      hint: 'Higher is sharper and takes more graphics memory: about 256 MB at 8192.',
      keywords: ['map size', 'resolution', 'vram', 'texture'],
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
      label: 'Shadow distance',
      hint: 'How far away shadows are drawn. Higher shows fewer dark bands but can slow the app down.',
      keywords: ['max', 'performance', 'banding'],
      dependsOn: needsShadows,
      get: (settings) => settings.graphics.shadowMaxDistance,
      set: (store, shadowMaxDistance) => store.updateGraphicsSettings({ shadowMaxDistance }),
      control: { kind: 'slider', min: 100, max: 20000, step: 100, unit: 'm' },
    }),
    deviceSetting({
      id: 'scene.shadows.fading',
      fileKeys: ['graphics.shadowFadingEnabled'],
      label: 'Early shadow fading',
      hint: 'Shadows fade out over the last 6 degrees of the sun before it sets, instead of 3.',
      advanced: true,
      dependsOn: needsShadows,
      get: (settings) => settings.graphics.shadowFadingEnabled,
      set: (store, shadowFadingEnabled) => store.updateGraphicsSettings({ shadowFadingEnabled }),
      control: { kind: 'toggle' },
    }),
    deviceSetting({
      id: 'scene.shadows.normalOffset',
      fileKeys: ['graphics.shadowNormalOffset'],
      label: 'Shadow normal offset',
      hint: 'Removes dark speckles from lit surfaces. Turn it off if you see dark bands.',
      keywords: ['acne', 'banding'],
      advanced: true,
      dependsOn: needsShadows,
      get: (settings) => settings.graphics.shadowNormalOffset,
      set: (store, shadowNormalOffset) => store.updateGraphicsSettings({ shadowNormalOffset }),
      control: { kind: 'toggle' },
    }),
    deviceSetting({
      id: 'scene.shadows.depthBias',
      fileKeys: ['graphics.shadowDepthBias'],
      label: 'Shadow depth bias',
      hint: 'Raise it if you see striped shadows.',
      keywords: ['stripes', 'banding'],
      advanced: true,
      dependsOn: needsShadows,
      get: (settings) => settings.graphics.shadowDepthBias,
      set: (store, shadowDepthBias) => store.updateGraphicsSettings({ shadowDepthBias }),
      control: { kind: 'slider', min: 0.00001, max: 0.01, step: 0.00001 },
    }),
    deviceSetting({
      id: 'scene.shadows.offsetFactor',
      fileKeys: ['graphics.shadowPolygonOffsetFactor'],
      label: 'Polygon offset factor',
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
      label: 'Polygon offset units',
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
