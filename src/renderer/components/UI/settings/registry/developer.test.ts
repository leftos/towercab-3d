import { describe, expect, it } from 'vitest'
import { isPanel } from '@/components/UI/settings/registry'
import { DEVELOPER_SECTIONS } from '@/components/UI/settings/registry/developer'

describe('the Developer page', () => {
  it('has its section, rows and panel in order', () => {
    expect(DEVELOPER_SECTIONS.map(({ title, items }) => [title, items.map((item) => item.id)])).toEqual([
      [
        'Debugging',
        [
          'developer.debugging.interpolationLogs',
          'developer.debugging.coordinateOverlay',
          'developer.debugging.importDiagnostic',
        ],
      ],
    ])
  })

  it('has one panel, and no row that depends on another', () => {
    const items = DEVELOPER_SECTIONS.flatMap((section) => section.items)
    expect(items.filter(isPanel).map((item) => item.id)).toEqual(['developer.debugging.importDiagnostic'])
    expect(items.filter((item) => 'dependsOn' in item)).toEqual([])
  })
})
