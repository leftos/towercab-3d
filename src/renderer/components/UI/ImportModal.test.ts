import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import {
  closesByItself,
  IMPORT_BLOCKED,
  ImportActions,
  ImportCloseButton,
  unlessImporting,
} from '@/components/UI/ImportModal'

vi.mock('@/services/ExportImportService', () => ({ importData: vi.fn(), readImportFile: vi.fn() }))
vi.mock('@/services/SettingsTreeBuilder', () => ({ buildImportTree: vi.fn(), getAllLeafIds: vi.fn() }))

const result = { success: true, complete: true, message: '', importedAirports: [] }

describe('leaving the import window', () => {
  it('does nothing while an import runs', () => {
    const leave = vi.fn()
    unlessImporting(true, leave)()
    expect(leave).not.toHaveBeenCalled()
    unlessImporting(false, leave)()
    expect(leave).toHaveBeenCalledOnce()
  })

  it('happens by itself only when everything was imported', () => {
    expect(closesByItself(null)).toBe(false)
    expect(closesByItself(result)).toBe(true)
    expect(closesByItself({ ...result, complete: false })).toBe(false)
    expect(closesByItself({ ...result, success: false })).toBe(false)
  })
})

describe('the buttons of the import window', () => {
  const disabledCount = (markup: string) => markup.match(/ disabled=""/g)?.length ?? 0
  const actionsFor = (isImporting: boolean, leafIds: string[], ticked: string[]) =>
    renderToStaticMarkup(
      createElement(ImportActions, {
        isImporting,
        leafIds,
        selectedIds: new Set(ticked),
        onBack: vi.fn(),
        onImport: vi.fn(),
      }),
    )
  const actions = (isImporting: boolean, hasSelection: boolean) =>
    actionsFor(isImporting, ['a', 'b'], hasSelection ? ['b'] : [])
  const close = (isImporting: boolean) =>
    renderToStaticMarkup(createElement(ImportCloseButton, { isImporting, onClose: vi.fn() }))

  it('are all disabled while an import runs', () => {
    expect(disabledCount(actions(true, true))).toBe(2)
    expect(disabledCount(close(true))).toBe(1)
  })

  it('work otherwise, but for the import of nothing', () => {
    expect(disabledCount(actions(false, true))).toBe(0)
    expect(disabledCount(actions(false, false))).toBe(1)
    expect(disabledCount(close(false))).toBe(0)
  })

  it.each([
    ['an empty file', [], [], IMPORT_BLOCKED.emptyFile],
    ['an empty file after one with ticks', [], ['old'], IMPORT_BLOCKED.emptyFile],
    ['nothing ticked', ['a', 'b'], [], IMPORT_BLOCKED.nothingTicked],
    ['something ticked', ['a', 'b'], ['b'], undefined],
  ])('are off with the reason of %s', (_case, leafIds, ticked, reason) => {
    for (const isImporting of [false, true]) {
      const title = actionsFor(isImporting, leafIds, ticked).match(/ title="([^"]*)"/)?.[1]
      expect(title).toBe(reason)
    }
    expect(disabledCount(actionsFor(false, leafIds, ticked))).toBe(reason ? 1 : 0)
  })
})
