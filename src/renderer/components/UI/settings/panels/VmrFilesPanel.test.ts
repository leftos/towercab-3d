import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  importVmrFiles,
  moveVmrFile,
  removeVmrFile,
  VmrFilesPanelView,
  type VmrFilesPanelViewProps,
} from '@/components/UI/settings/panels/VmrFilesPanel'
import * as fsltlApi from '@/services/fsltlApi'
import { useGlobalSettingsStore } from '@/stores/globalSettingsStore'
import { isTauri } from '@/utils/tauriApi'

vi.mock('@/utils/tauriApi', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/utils/tauriApi')>()),
  isTauri: vi.fn(() => true),
}))

vi.mock('@/services/fsltlApi', () => ({ pickFiles: vi.fn() }))

const VIEW_DEFAULTS: VmrFilesPanelViewProps = {
  vmrFiles: [],
  error: null,
  onImport: vi.fn(),
  onRemove: vi.fn(),
  onMove: vi.fn(),
}

const html = (props: Partial<VmrFilesPanelViewProps> = {}) =>
  renderToStaticMarkup(createElement(VmrFilesPanelView, { ...VIEW_DEFAULTS, ...props }))

interface ParsedButton {
  text: string
  title?: string
  label?: string
  unavailable: boolean
  disabled: boolean
}

const buttons = (markup: string): ParsedButton[] =>
  [...markup.matchAll(/<button([^>]*)>(.*?)<\/button>/g)].map(([, attributes, inner]) => ({
    text: inner.replace(/<[^>]*>/g, ''),
    title: attributes.match(/ title="([^"]*)"/)?.[1],
    label: attributes.match(/ aria-label="([^"]*)"/)?.[1],
    unavailable: attributes.includes('aria-disabled="true"'),
    disabled: attributes.includes('disabled=""'),
  }))

describe('the VMR files panel', () => {
  it('says when no VMR files are imported and offers to import some', () => {
    const markup = html()
    expect(markup).toContain('VMR Files')
    expect(markup).toContain('No VMR files imported')
    expect(markup).toContain('VMR files define custom model matching rules.')
    expect(markup).toMatch(/<p class="drawer-status" role="status"><\/p>/)
    expect(buttons(markup).map(({ text }) => text)).toEqual(['Import VMR Files...'])
  })

  it('lists the files in order with arrows that are off at the ends', () => {
    const files = ['C:/vmr/a.vmr', 'C:\\vmr\\sub\\b.vmr', 'c.vmr']
    const markup = html({ vmrFiles: files })
    expect(markup).not.toContain('No VMR files imported')
    expect(markup).toContain('#1 a.vmr')
    expect(markup).toContain('#2 b.vmr')
    expect(markup).toContain('#3 c.vmr')
    expect(markup).toContain('title="C:/vmr/a.vmr"')
    const listed = buttons(markup)
    expect(listed.map(({ title }) => title)).toEqual([
      'Move up',
      'Move down',
      'Remove VMR file',
      'Move up',
      'Move down',
      'Remove VMR file',
      'Move up',
      'Move down',
      'Remove VMR file',
      undefined,
    ])
    expect(listed.filter(({ title }) => title === 'Move up').map(({ label }) => label)).toEqual([
      'Move up',
      'Move up',
      'Move up',
    ])
    expect(listed.filter(({ title }) => title === 'Move down').map(({ label }) => label)).toEqual([
      'Move down',
      'Move down',
      'Move down',
    ])
    expect(listed.filter(({ title }) => title === 'Move up').map(({ unavailable }) => unavailable)).toEqual([
      true,
      false,
      false,
    ])
    expect(listed.filter(({ title }) => title === 'Move down').map(({ unavailable }) => unavailable)).toEqual([
      false,
      false,
      true,
    ])
    expect(listed.every(({ disabled }) => !disabled)).toBe(true)
    expect(listed.at(-1)?.text).toBe('Import VMR Files...')
  })

  it('shows an error as a status line', () => {
    expect(html({ error: 'Failed to import VMR files' })).toContain(
      '<p class="drawer-status drawer-error" role="status">Failed to import VMR files</p>',
    )
  })
})

describe('the VMR files handlers', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(isTauri).mockReturnValue(true)
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('adds the newly picked files, leaving out ones already in the list', async () => {
    vi.mocked(fsltlApi.pickFiles).mockResolvedValue(['C:/vmr/a.vmr', 'C:/vmr/c.vmr'])
    const update = vi.spyOn(useGlobalSettingsStore.getState(), 'updateMsfsModels').mockResolvedValue(undefined)
    expect(await importVmrFiles(['C:/vmr/a.vmr', 'C:/vmr/b.vmr'])).toBeNull()
    expect(update).toHaveBeenCalledWith({ vmrFiles: ['C:/vmr/a.vmr', 'C:/vmr/b.vmr', 'C:/vmr/c.vmr'] })
  })

  it('saves nothing when the picker is cancelled or every file is already listed', async () => {
    const update = vi.spyOn(useGlobalSettingsStore.getState(), 'updateMsfsModels').mockResolvedValue(undefined)
    vi.mocked(fsltlApi.pickFiles).mockResolvedValue([])
    expect(await importVmrFiles(['C:/vmr/a.vmr'])).toBeNull()
    vi.mocked(fsltlApi.pickFiles).mockResolvedValue(['C:/vmr/a.vmr'])
    expect(await importVmrFiles(['C:/vmr/a.vmr'])).toBeNull()
    expect(update).not.toHaveBeenCalled()
  })

  it('shows why importing failed, with a plain reason for a non-Error', async () => {
    vi.mocked(fsltlApi.pickFiles).mockRejectedValue(new Error('dialog failed'))
    expect(await importVmrFiles([])).toBe('dialog failed')
    vi.mocked(fsltlApi.pickFiles).mockRejectedValue('gone')
    expect(await importVmrFiles([])).toBe('Failed to import VMR files')
  })

  it('shows why saving an imported list failed', async () => {
    vi.mocked(fsltlApi.pickFiles).mockResolvedValue(['a.vmr'])
    vi.spyOn(useGlobalSettingsStore.getState(), 'updateMsfsModels').mockRejectedValue(new Error('disk full'))
    expect(await importVmrFiles([])).toBe('disk full')
  })

  it('moves a file up or down within the list', async () => {
    const update = vi.spyOn(useGlobalSettingsStore.getState(), 'updateMsfsModels').mockResolvedValue(undefined)
    expect(await moveVmrFile(['a.vmr', 'b.vmr', 'c.vmr'], 0, 'down')).toBeNull()
    expect(update).toHaveBeenCalledWith({ vmrFiles: ['b.vmr', 'a.vmr', 'c.vmr'] })
    expect(await moveVmrFile(['a.vmr', 'b.vmr', 'c.vmr'], 2, 'up')).toBeNull()
    expect(update).toHaveBeenLastCalledWith({ vmrFiles: ['a.vmr', 'c.vmr', 'b.vmr'] })
  })

  it('leaves the list alone at either end, or when the save fails', async () => {
    const update = vi.spyOn(useGlobalSettingsStore.getState(), 'updateMsfsModels').mockResolvedValue(undefined)
    expect(await moveVmrFile(['a.vmr', 'b.vmr'], 0, 'up')).toBeNull()
    expect(await moveVmrFile(['a.vmr', 'b.vmr'], 1, 'down')).toBeNull()
    expect(update).not.toHaveBeenCalled()
    update.mockRejectedValue(new Error('save failed'))
    expect(await moveVmrFile(['a.vmr', 'b.vmr'], 0, 'down')).toBe('save failed')
  })

  it('removes a file from the list', async () => {
    const update = vi.spyOn(useGlobalSettingsStore.getState(), 'updateMsfsModels').mockResolvedValue(undefined)
    expect(await removeVmrFile(['a.vmr', 'b.vmr'], 0)).toBeNull()
    expect(update).toHaveBeenCalledWith({ vmrFiles: ['b.vmr'] })
    update.mockRejectedValue(new Error('disk full'))
    expect(await removeVmrFile(['a.vmr', 'b.vmr'], 1)).toBe('disk full')
  })
})
