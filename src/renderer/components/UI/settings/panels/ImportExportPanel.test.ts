import { createElement, isValidElement, type ReactElement, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  electronMigrationMessage,
  ImportExportPanel,
  ImportExportPanelView,
  type ImportExportPanelViewProps,
} from '@/components/UI/settings/panels/ImportExportPanel'
import { useUIFeedbackStore } from '@/stores/uiFeedbackStore'
import { isRemoteMode } from '@/utils/remoteMode'

vi.mock('@/utils/remoteMode', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/utils/remoteMode')>()),
  isRemoteMode: vi.fn(() => false),
}))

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

const SUCCESS = 'Settings imported successfully!'
const ELECTRON_ERROR =
  'Could not find Electron settings to migrate. Make sure you have run the Electron version of TowerCab on this computer.'

const view = (message: ImportExportPanelViewProps['message'], openers = { onExport: vi.fn(), onImport: vi.fn() }) =>
  createElement(ImportExportPanelView, { message, ...openers })

describe('the import / export settings panel', () => {
  afterEach(() => {
    useUIFeedbackStore.getState().showSettingsTransferMessage(null)
    vi.restoreAllMocks()
  })

  it('offers export and import, with an empty status line', () => {
    const markup = renderToStaticMarkup(view(null))
    expect(markup).toContain('Import / Export Settings')
    expect(markup).toContain('Save your settings to a file, or bring them in from one.')
    expect(markup).toContain('Export Settings')
    expect(markup).toContain('Import Settings')
    expect(markup).toMatch(/role="status"[^>]*><\/p>|<p[^>]*role="status"[^>]*><\/p>/)
    expect(markup).not.toContain(SUCCESS)
  })

  it('shows an import result as a status message', () => {
    const markup = renderToStaticMarkup(view({ kind: 'success', text: SUCCESS }))
    expect(markup).toContain('role="status"')
    expect(markup).toContain(SUCCESS)
    expect(markup).toContain('drawer-ok')
  })

  it('shows a failed electron migration as an error status message', () => {
    const markup = renderToStaticMarkup(view({ kind: 'error', text: ELECTRON_ERROR }))
    expect(markup).toContain(ELECTRON_ERROR)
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
    expect(markup).toContain('Export Settings')
    expect(markup).toContain('Import Settings')
    expect(markup).toContain('role="status"')
  })
})

describe('the Electron migration message', () => {
  it('reports success when settings were found', () => {
    expect(electronMigrationMessage(true)).toEqual({ kind: 'success', text: SUCCESS })
  })

  it('reports an error when no settings were found', () => {
    expect(electronMigrationMessage(false)).toEqual({ kind: 'error', text: ELECTRON_ERROR })
  })
})

describe('the import / export settings panel in a remote browser', () => {
  afterEach(() => {
    vi.mocked(isRemoteMode).mockReturnValue(false)
    vi.restoreAllMocks()
  })

  it('is hidden in a remote browser', () => {
    vi.mocked(isRemoteMode).mockReturnValue(true)
    expect(renderToStaticMarkup(createElement(ImportExportPanel))).toBe('')
  })

  it('shows on the desktop', () => {
    const markup = renderToStaticMarkup(createElement(ImportExportPanel))
    expect(markup).toContain('Export Settings')
    expect(markup).toContain('Import Settings')
  })
})
