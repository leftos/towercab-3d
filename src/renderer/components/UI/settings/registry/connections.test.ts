import { describe, expect, it, vi } from 'vitest'
import { isPanel, SETTINGS } from '@/components/UI/settings/registry'
import { CONNECTIONS_SECTIONS } from '@/components/UI/settings/registry/connections'
import type { AllSettings, SettingDef } from '@/components/UI/settings/registry/types'
import { formatSettingValue } from '@/components/UI/settings/settingFormat'
import { useGlobalSettingsStore } from '@/stores/globalSettingsStore'
import type { GlobalSettings } from '@/types'
import { DEFAULT_GLOBAL_SETTINGS, DEFAULT_IMAGERY_ADJUSTMENTS, DEFAULT_SETTINGS } from '@/types/settings'

const ITEMS = CONNECTIONS_SECTIONS.flatMap((section) => section.items)

const withSource = (dataSource: GlobalSettings['realtraffic']['dataSource']): AllSettings => ({
  device: DEFAULT_SETTINGS,
  shared: { ...DEFAULT_GLOBAL_SETTINGS, realtraffic: { ...DEFAULT_GLOBAL_SETTINGS.realtraffic, dataSource } },
})

function settingById(id: string): SettingDef {
  const def = SETTINGS.find((setting) => setting.id === id)
  if (!def) throw new Error(`no setting ${id}`)
  return def
}

describe('the Connections page', () => {
  it('has its sections, rows and panels in order', () => {
    expect(CONNECTIONS_SECTIONS.map(({ title, items }) => [title, items.map((item) => item.id)])).toEqual([
      ['Cesium Ion', ['connections.cesium.token']],
      [
        'Imagery',
        [
          'connections.imagery.provider',
          'connections.imagery.hueShift',
          'connections.imagery.saturation',
          'connections.imagery.brightness',
          'connections.imagery.contrast',
        ],
      ],
      [
        'Traffic source',
        [
          'connections.traffic.source',
          'connections.realtraffic.license',
          'connections.realtraffic.radius',
          'connections.realtraffic.maxParked',
        ],
      ],
      ['Real-Time Updates (vNAS)', ['connections.vnas.connection', 'connections.vnas.yaatLocalUrl']],
      [
        'Remote Browser Access',
        [
          'connections.server.control',
          'connections.server.autoStart',
          'connections.server.minimizeToTray',
          'connections.server.allowNonLocalClients',
        ],
      ],
    ])
  })

  it('leaves out of a remote browser what needs the host, but never a shared setting', () => {
    expect(ITEMS.filter((item) => item.tauriOnly).map((item) => item.id)).toEqual([
      'connections.cesium.token',
      'connections.realtraffic.license',
      'connections.vnas.connection',
      'connections.vnas.yaatLocalUrl',
      'connections.server.control',
    ])
  })

  it("marks the YAAT Local URL alone as this device's own", () => {
    const marked = ITEMS.filter((item) => !isPanel(item) && item.scope === 'device' && item.deviceBadge)
    expect(marked.map((item) => item.id)).toEqual(['connections.vnas.yaatLocalUrl'])
  })

  it.each([
    ['connections.realtraffic.radius', 'realtraffic', 'Needs the RealTraffic data source'],
    ['connections.realtraffic.maxParked', 'realtraffic', 'Needs the RealTraffic data source'],
    ['connections.vnas.yaatLocalUrl', 'vatsim', 'Needs the VATSIM data source'],
  ] as const)('%s works only with the %s source', (id, source, reason) => {
    const dependsOn = settingById(id).dependsOn
    const other = source === 'vatsim' ? 'realtraffic' : 'vatsim'
    expect(dependsOn?.met(withSource(source))).toBe(true)
    expect(dependsOn?.met(withSource(other))).toBe(false)
    expect(dependsOn?.reason).toBe(reason)
  })

  it.each([
    ['connections.imagery.hueShift', 45, '45°'],
    ['connections.imagery.saturation', 1.05, '105%'],
    ['connections.imagery.brightness', 0.5, '50%'],
    ['connections.imagery.contrast', 1.5, '150%'],
    ['connections.realtraffic.radius', 80, '80 nm'],
    ['connections.realtraffic.maxParked', 0, '0'],
  ])('shows %s of %s as %s', (id, value, text) => {
    expect(formatSettingValue(settingById(id).control, value)).toBe(text)
  })
})

describe('the imagery colours', () => {
  it('are read from and written to the current provider, keeping the other one and the other fields', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const google = { ...DEFAULT_IMAGERY_ADJUSTMENTS, hueShift: 30, contrast: 0.8 }
    useGlobalSettingsStore.setState({
      ...structuredClone(DEFAULT_GLOBAL_SETTINGS),
      imagery: { ...DEFAULT_GLOBAL_SETTINGS.imagery, provider: 'google', googleAdjustments: google },
    })
    const hue = settingById('connections.imagery.hueShift')
    if (hue.scope !== 'shared') throw new Error('the hue is shared')
    expect(hue.get(useGlobalSettingsStore.getState())).toBe(30)

    await hue.set(useGlobalSettingsStore.getState(), 60)
    const { cesiumAdjustments, googleAdjustments } = useGlobalSettingsStore.getState().imagery
    expect(googleAdjustments).toEqual({ ...google, hueShift: 60 })
    expect(cesiumAdjustments).toEqual(DEFAULT_IMAGERY_ADJUSTMENTS)
    vi.restoreAllMocks()
  })
})
