import { describe, expect, it } from 'vitest'
import { isPanel } from '@/components/UI/settings/registry'
import { GENERAL_SECTIONS } from '@/components/UI/settings/registry/general'

describe('the General page', () => {
  it('has its sections, rows and panels in order', () => {
    expect(GENERAL_SECTIONS.map(({ title, items }) => [title, items.map((item) => item.id)])).toEqual([
      [
        'Panels',
        [
          'general.panels.showAircraftPanel',
          'general.panels.aircraftPanelDockSide',
          'general.panels.resetAircraftPanelPosition',
          'general.panels.dockRunwayPanel',
        ],
      ],
      ['Airports', ['general.airports.autoSwitchNearest']],
      [
        'Updates and backup',
        ['general.updates.check', 'general.backup.importExport', 'general.backup.repairMigration'],
      ],
    ])
  })

  it('has the four panels, and no row that depends on another', () => {
    const items = GENERAL_SECTIONS.flatMap((section) => section.items)
    expect(items.filter(isPanel).map((item) => item.id)).toEqual([
      'general.panels.resetAircraftPanelPosition',
      'general.updates.check',
      'general.backup.importExport',
      'general.backup.repairMigration',
    ])
    expect(items.filter((item) => 'dependsOn' in item)).toEqual([])
  })

  it('shows its updates and backup panels in the desktop app alone', () => {
    const panels = GENERAL_SECTIONS.flatMap((section) => section.items).filter(isPanel)
    expect(panels.filter((panel) => panel.tauriOnly).map((panel) => panel.id)).toEqual([
      'general.updates.check',
      'general.backup.importExport',
      'general.backup.repairMigration',
    ])
  })
})
