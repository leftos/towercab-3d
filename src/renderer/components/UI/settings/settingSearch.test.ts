import { describe, expect, it } from 'vitest'
import { deviceSetting } from '@/components/UI/settings/registry/defineSetting'
import type { SettingInfo } from '@/components/UI/settings/registry/types'
import {
  type CatalogEntry,
  catalog,
  groupEntries,
  markedParts,
  type SearchResults,
  searchSettings,
} from '@/components/UI/settings/settingSearch'

const idsOf = ({ plain, expert }: SearchResults) =>
  [...plain, ...expert].flatMap(({ items }) => items.map((item) => item.id))
const find = (query: string, remote = false) => idsOf(searchSettings(catalog(remote), query))

const entry = (info: Partial<SettingInfo>, section = 'Section'): CatalogEntry => ({
  category: 'scene',
  categoryName: 'Scene',
  section,
  item: deviceSetting({
    id: 'test.entry',
    label: 'Entry',
    fileKeys: 'machine',
    ...info,
    get: (settings) => settings.graphics.enableHdr,
    set: (store, enableHdr) => store.updateGraphicsSettings({ enableHdr }),
    control: { kind: 'toggle' },
  }),
})
const matches = (info: Partial<SettingInfo>, query: string) => searchSettings([entry(info)], query).count === 1

/** Each label that a setting or panel no longer has, with its id */
const OLD_LABELS = [
  ['Show Aircraft Panel', 'general.panels.showAircraftPanel'],
  ['Aircraft Panel Dock Side', 'general.panels.aircraftPanelDockSide'],
  ['Dock Runway Panel', 'general.panels.dockRunwayPanel'],
  ['Repair Settings Migration', 'general.backup.repairMigration'],
  ['API Token', 'connections.cesium.token'],
  ['Aircraft Data Source', 'connections.traffic.source'],
  ['Query Radius', 'connections.realtraffic.radius'],
  ['YAAT Local server URL', 'connections.vnas.yaatLocalUrl'],
  ['Start server automatically on app launch', 'connections.server.autoStart'],
  ['Minimize to tray when closing (while server is running)', 'connections.server.minimizeToTray'],
  ['Visibility Range', 'labels.traffic.visibilityRange'],
  ['Show Ground Traffic', 'labels.traffic.showGround'],
  ['Show Airborne Traffic', 'labels.traffic.showAirborne'],
  ['Aircraft Data Radius', 'labels.traffic.dataRadius'],
  ['Datablock Mode', 'labels.datablocks.mode'],
  ['Default Datablock Direction', 'labels.datablocks.defaultDirection'],
  ['Auto-rearrange to Avoid Overlaps', 'labels.datablocks.avoidOverlaps'],
  ['Hide Labels Behind Buildings', 'labels.datablocks.hideOccluded'],
  ['Ground Traffic Labels', 'labels.datablocks.groundLabels'],
  ['Minimum Speed for Labels', 'labels.datablocks.groundMinSpeed'],
  ['Inset Datablock Mode', 'labels.insets.mode'],
  ['Inset Ground Labels', 'labels.insets.groundLabels'],
  ['Edge Visibility Margin', 'labels.insets.edgeMargin'],
  ['Emulate Aircraft Pitch/Roll', 'models.rendering.orientationEmulation'],
  ['Orientation Intensity', 'models.rendering.orientationIntensity'],
  ['MSAA Samples', 'scene.quality.msaa'],
  ['Ambient Occlusion (HBAO)', 'scene.quality.ambientOcclusion'],
  ['FXAA (Fast Approximate Anti-Aliasing)', 'scene.quality.fxaa'],
  ['HDR (High Dynamic Range)', 'scene.quality.hdr'],
  ['Building Quality', 'scene.buildings.quality'],
  ['Flatten Airport Runways', 'scene.terrain.flatten'],
  ['Globe Lighting', 'scene.light.globe'],
  ['Ground Atmosphere', 'scene.light.groundAtmosphere'],
  ['Show Moon', 'scene.light.moon'],
  ['Enable Shadows', 'scene.shadows.show'],
  ['Shadow Map Size', 'scene.shadows.mapSize'],
  ['Shadow Max Distance', 'scene.shadows.maxDistance'],
  ['Shadow Fading', 'scene.shadows.fading'],
  ['Normal Offset', 'scene.shadows.normalOffset'],
  ['Enable Weather Effects', 'weather.report.enableWeatherEffects'],
  ['Interpolate Weather from Nearby Stations', 'weather.report.enableInterpolation'],
  ['Show Cloud Layers', 'weather.clouds.showClouds'],
  ['Cesium Fog (Distance Fade)', 'weather.fog.cesiumFog'],
  ['Babylon Fog (Visual Atmosphere)', 'weather.fog.babylonFog'],
  ['Visibility Scale', 'weather.fog.visibilityScale'],
  ['Show Precipitation (Rain/Snow)', 'weather.precipitation.show'],
  ['Droplets on the glass', 'weather.precipitation.glassDroplets'],
  ['Precipitation Intensity', 'weather.precipitation.intensity'],
  ['Show Lightning (Thunderstorms)', 'weather.precipitation.lightning'],
  ['Camera Lag (Cinematic)', 'camera.camera.lag'],
  ['Tile Cache', 'storage.storage.tileCache'],
  ['Replay Buffer Duration', 'storage.replay.bufferDuration'],
  ['Enable Interpolation Debug Logs', 'developer.debugging.interpolationLogs'],
  ['Enable Debug Coordinate Overlay', 'developer.debugging.coordinateOverlay'],
  ['Import Diagnostic', 'developer.debugging.importDiagnostic'],
] as const

describe('searching the settings', () => {
  it.each(OLD_LABELS)('still finds %s, now under another label', (label, id) => {
    expect(find(label)).toContain(id)
  })

  it('finds a word of the label, in the singular or the plural', () => {
    expect(find('shadow')).toEqual(expect.arrayContaining(['scene.shadows.show', 'scene.shadows.soft']))
    expect(find('shadows')).toEqual(find('shadow'))
  })

  it('finds words only the keywords and the hint have', () => {
    expect(find('fps lag')).toContain('scene.quality.maxFramerate')
  })

  it.each(['osm', 'OpenStreetMap'])('finds 3D Buildings by %s, where its buildings come from', (query) => {
    expect(find(query)).toContain('scene.buildings.show')
  })

  it('finds Tower Cab From Outside by glass', () => {
    expect(find('glass')).toContain('scene.buildings.cabOutside')
  })

  it('finds a panel by its label and its keywords, not by its section', () => {
    expect(find('metar')).toContain('weather.currentReport.metar')
    expect(find('livery folder')).toContain('models.msfs.modelSources')
    expect(find('updates backup')).not.toContain('general.updates.check')
  })

  it("finds the About page's panel by its keywords", () => {
    expect(find('credits')).toContain('about.app.credits')
    expect(find('version')).toContain('about.app.credits')
  })

  it('finds by section and category', () => {
    expect(matches({}, 'section entry')).toBe(true)
    expect(matches({}, 'scene')).toBe(true)
  })

  it('asks for every word typed', () => {
    expect(matches({ label: 'Soft Shadows', hint: 'Blurs edges.' }, 'soft edges')).toBe(true)
    expect(matches({ label: 'Soft Shadows', hint: 'Blurs edges.' }, 'soft clouds')).toBe(false)
  })

  it.each([
    ['Zürich', 'zurich'],
    ['Zurich', 'ZÜRICH'],
    ['Zu\u0308rich', 'Zurich'],
  ])('finds %s with %s, whatever the case and the accents', (label, query) => {
    expect(matches({ label }, query)).toBe(true)
  })

  it('finds a setting that another one disables', () => {
    expect(find('fog intensity')).toContain('weather.fog.intensity')
  })

  it('leaves out in a remote browser what works only in the desktop app, and keeps what is shared', () => {
    expect(find('yaat local')).toContain('connections.vnas.yaatLocalUrl')
    expect(find('yaat local', true)).toEqual([])
    expect(find('hue shift', true)).toContain('connections.imagery.hueShift')
  })

  it('finds nothing for a blank or a wordless query', () => {
    expect(find('  ')).toEqual([])
    expect(find('%')).toEqual([])
  })

  it('puts the better match first, and the expert settings after all others', () => {
    const hint = entry({ id: 'test.hint', hint: 'Needs a shadow.' }, 'One')
    const label = entry({ id: 'test.label', label: 'Shadow' }, 'Two')
    const expert = entry({ id: 'test.expert', label: 'Shadow', advanced: true }, 'Two')
    const results = searchSettings([hint, expert, label], 'shadow')
    expect(results.plain.map(({ section }) => section)).toEqual(['Two', 'One'])
    expect(results.expert.flatMap(({ items }) => items.map(({ id }) => id))).toEqual(['test.expert'])
    expect(results.count).toBe(3)
  })
})

describe('groupEntries', () => {
  it('puts the settings of one section together, in the order they come', () => {
    const groups = groupEntries([entry({ id: 'a' }, 'One'), entry({ id: 'b' }, 'Two'), entry({ id: 'c' }, 'One')])
    expect(groups.map(({ section, items }) => [section, ...items.map(({ id }) => id)])).toEqual([
      ['One', 'a', 'c'],
      ['Two', 'b'],
    ])
  })
})

describe('markedParts', () => {
  const marked = (text: string, query: string) =>
    markedParts(text, query)
      .map(({ text: part, marked: on }) => (on ? `[${part}]` : part))
      .join('')

  it.each([
    ['Soft Shadows', 'shadow', 'Soft [Shadows]'],
    ['Soft Shadows', 'shadows soft', '[Soft] [Shadows]'],
    ['Zürich Apron', 'zurich', '[Zürich] Apron'],
    ['Zu\u0308rich Apron', 'zurich', '[Zu\u0308rich] Apron'],
    ['Max Framerate', 'frame framerate', 'Max [Framerate]'],
    ['Max Framerate', 'x', 'Max Framerate'],
    ['Max Framerate', '', 'Max Framerate'],
  ])('of %s for %s is %s', (text, query, expected) => {
    expect(marked(text, query)).toBe(expected)
  })
})
