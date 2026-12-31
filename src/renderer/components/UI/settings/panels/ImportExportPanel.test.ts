import { createElement, isValidElement, type ReactElement, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  ELECTRON_MIGRATION_FAILED_TEXT,
  ELECTRON_MIGRATION_MISSING_TEXT,
  electronMigrationMessage,
  ImportExportPanel,
  ImportExportPanelView,
  type ImportExportPanelViewProps,
  SETTINGS_IMPORTED_TEXT,
} from '@/components/UI/settings/panels/ImportExportPanel'
import { useUIFeedbackStore } from '@/stores/uiFeedbackStore'

interface ElementProps {
  children?: ReactNode
  disabled?: boolean
  onClick?: () => void
}

function elementsOf(root: ReactNode): ReactElement<ElementProps>[] {
  if (Array.isArray(root)) return root.flatMap(elementsOf)
  if (!isValidElement(root)) return []
  const element = root as ReactElement<ElementProps>
  if (typeof element.type === 'function') {
    return elementsOf((element.type as (props: ElementProps) => ReactNode)(element.props))
  }
  return [element, ...elementsOf(element.props.children)]
}

const view = (message: ImportExportPanelViewProps['message'], openers = { onExport: vi.fn(), onImport: vi.fn() }) =>
  createElement(ImportExportPanelView, { message, ...openers })

describe('the import / export settings panel', () => {
  afterEach(() => {
    useUIFeedbackStore.getState().showSettingsTransferMessage(null)
    vi.restoreAllMocks()
  })

  it('offers export and import, with an empty status line', () => {
    const markup = renderToStaticMarkup(view(null))
    expect(markup).toContain('Import / export settings')
    expect(markup).toContain('Save your settings to a file, or bring them in from one.')
    expect(markup).toContain('Export settings')
    expect(markup).toContain('Import settings')
    expect(markup).toMatch(/role="status"[^>]*><\/p>|<p[^>]*role="status"[^>]*><\/p>/)
    expect(markup).not.toContain(SETTINGS_IMPORTED_TEXT)
  })

  it('shows an import result as a status message', () => {
    const markup = renderToStaticMarkup(view({ kind: 'success', text: SETTINGS_IMPORTED_TEXT }))
    expect(markup).toContain('role="status"')
    expect(markup).toContain(SETTINGS_IMPORTED_TEXT)
    expect(markup).toContain('drawer-ok')
  })

  it('shows a failed electron migration as an error status message', () => {
    const markup = renderToStaticMarkup(view({ kind: 'error', text: 'no settings found' }))
    expect(markup).toContain('no settings found')
    expect(markup).toContain('drawer-error')
  })

  it('asks to open the export modal and the import modal', () => {
    const openers = { onExport: vi.fn(), onImport: vi.fn() }
    const buttons = elementsOf(view(null, openers)).filter((element) => element.type === 'button')
    buttons[0].props.onClick?.()
    buttons[1].props.onClick?.()
    expect(openers.onExport).toHaveBeenCalledOnce()
    expect(openers.onImport).toHaveBeenCalledOnce()
  })

  it('draws the panel for the store, with nothing to report yet', () => {
    const markup = renderToStaticMarkup(createElement(ImportExportPanel))
    expect(markup).toContain('Export settings')
    expect(markup).toContain('Import settings')
    expect(markup).toContain('role="status"')
  })
})

describe('the Electron migration message', () => {
  it.each([
    ['found', { success: true, settingsFound: true }, { kind: 'success', text: SETTINGS_IMPORTED_TEXT }],
    ['missing', { success: true, settingsFound: false }, { kind: 'error', text: ELECTRON_MIGRATION_MISSING_TEXT }],
    ['unreadable', { success: false, settingsFound: false }, { kind: 'error', text: ELECTRON_MIGRATION_FAILED_TEXT }],
  ])('fits settings that are %s', (_case, migration, message) => {
    expect(message.text).toMatch(/\S/)
    expect(electronMigrationMessage(migration)).toEqual(message)
  })
})

describe('the import / export settings panel with its store', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('shows on the desktop', () => {
    const markup = renderToStaticMarkup(createElement(ImportExportPanel))
    expect(markup).toContain('Export settings')
    expect(markup).toContain('Import settings')
  })
})
