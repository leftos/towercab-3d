import { describe, expect, it } from 'vitest'
import { SETTINGS } from '@/components/UI/settings/registry'
import { LABELS_SECTIONS } from '@/components/UI/settings/registry/labels'
import type { AllSettings } from '@/components/UI/settings/registry/types'
import { formatSettingValue } from '@/components/UI/settings/settingFormat'
import type { GlobalDisplaySettings } from '@/types'
import { DEFAULT_GLOBAL_SETTINGS, DEFAULT_SETTINGS } from '@/types/settings'

const withDisplay = (display: Partial<GlobalDisplaySettings>): AllSettings => ({
  device: DEFAULT_SETTINGS,
  shared: { ...DEFAULT_GLOBAL_SETTINGS, display: { ...DEFAULT_GLOBAL_SETTINGS.display, ...display } },
})

const needs = (id: string) => `Needs ${SETTINGS.find((setting) => setting.id === id)?.label}`

const settingById = (id: string) => SETTINGS.find((def) => def.id === id)

describe('the Traffic & datablocks page', () => {
  it('has its sections and rows in order', () => {
    expect(LABELS_SECTIONS.map(({ items }) => items.map((item) => item.id))).toEqual([
      [
        'labels.traffic.visibilityRange',
        'labels.traffic.showGround',
        'labels.traffic.showAirborne',
        'labels.traffic.maxAircraft',
        'labels.traffic.dataRadius',
      ],
      [
        'labels.datablocks.mode',
        'labels.datablocks.fontSize',
        'labels.datablocks.leaderLength',
        'labels.datablocks.defaultDirection',
        'labels.datablocks.avoidOverlaps',
        'labels.datablocks.hideOccluded',
        'labels.datablocks.groundLabels',
        'labels.datablocks.groundMinSpeed',
      ],
      ['labels.insets.mode', 'labels.insets.groundLabels', 'labels.insets.edgeMargin'],
    ])
  })

  it('has a dependency on the two ground label rows only', () => {
    const dependent = LABELS_SECTIONS.flatMap(({ items }) => items).filter((item) => 'dependsOn' in item)
    expect(dependent.map((item) => item.id)).toEqual([
      'labels.datablocks.groundLabels',
      'labels.datablocks.groundMinSpeed',
    ])
  })

  it.each([
    { id: 'labels.datablocks.groundLabels', showGroundTraffic: true, groundLabelMode: 'all', met: true },
    { id: 'labels.datablocks.groundLabels', showGroundTraffic: false, groundLabelMode: 'all', met: false },
    { id: 'labels.datablocks.groundMinSpeed', showGroundTraffic: true, groundLabelMode: 'moving', met: true },
    { id: 'labels.datablocks.groundMinSpeed', showGroundTraffic: true, groundLabelMode: 'activeOnly', met: false },
    { id: 'labels.datablocks.groundMinSpeed', showGroundTraffic: false, groundLabelMode: 'moving', met: false },
  ] as const)('$id with ground traffic $showGroundTraffic and labels $groundLabelMode: $met', (row) => {
    const { id, showGroundTraffic, groundLabelMode, met } = row
    expect(settingById(id)?.dependsOn?.met(withDisplay({ showGroundTraffic, groundLabelMode }))).toBe(met)
  })

  it.each([
    { showGroundTraffic: false, groundLabelMode: 'moving', reason: needs('labels.traffic.showGround') },
    { showGroundTraffic: false, groundLabelMode: 'activeOnly', reason: needs('labels.traffic.showGround') },
    {
      showGroundTraffic: true,
      groundLabelMode: 'activeOnly',
      reason: `${needs('labels.datablocks.groundLabels')} set to Above the minimum speed`,
    },
    {
      showGroundTraffic: true,
      groundLabelMode: 'moving',
      reason: `${needs('labels.datablocks.groundLabels')} set to Above the minimum speed`,
    },
  ] as const)(
    'tells minimum speed why with ground traffic $showGroundTraffic and labels $groundLabelMode',
    ({ showGroundTraffic, groundLabelMode, reason: expected }) => {
      const reason = settingById('labels.datablocks.groundMinSpeed')?.dependsOn?.reason
      const settings = withDisplay({ showGroundTraffic, groundLabelMode })
      expect(typeof reason === 'function' ? reason(settings) : reason).toBe(expected)
    },
  )

  it('shows the leader line length in pixels', () => {
    const def = settingById('labels.datablocks.leaderLength')
    expect(def && [0.5, 2, 5].map((value) => formatSettingValue(def.control, value))).toEqual([
      '5 px',
      '20 px',
      '50 px',
    ])
  })
})
