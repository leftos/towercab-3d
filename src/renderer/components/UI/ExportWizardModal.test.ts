import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'

vi.mock('@/services/ExportImportService', () => ({ downloadExport: vi.fn(), exportSelectiveData: vi.fn() }))
vi.mock('@/services/SettingsTreeBuilder', () => ({ buildExportTree: vi.fn(), getAllLeafIds: vi.fn() }))

import { ExportNextButton } from '@/components/UI/ExportWizardModal'

describe('the Next button of the export window', () => {
  const button = (hasSelection: boolean) =>
    renderToStaticMarkup(createElement(ExportNextButton, { hasSelection, onNext: vi.fn() }))

  it('is disabled with a reason while nothing is ticked', () => {
    expect(button(false)).toMatch(/ disabled=""/)
    expect(button(false)).toMatch(/ title="[^"]+"/)
  })

  it('works without that reason once something is ticked', () => {
    expect(button(true)).not.toMatch(/ (disabled|title)=/)
  })
})
