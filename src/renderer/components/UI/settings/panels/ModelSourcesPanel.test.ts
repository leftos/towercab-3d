import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  type BrowseCommunityCallbacks,
  browseCommunityFolder,
  handleSourceSwitch,
  ModelSourcesPanelView,
  type ModelSourcesPanelViewProps,
  moveModelSource,
  NO_INSTALLATIONS_ERROR,
  toggleModelSource,
  UNREACHABLE_FOLDER_ERROR,
} from '@/components/UI/settings/panels/ModelSourcesPanel'
import { aircraftModelService } from '@/services/AircraftModelService'
import * as fsltlApi from '@/services/fsltlApi'
import { MSFSModelConversionService } from '@/services/MSFSModelConversionService'
import { useGlobalSettingsStore } from '@/stores/globalSettingsStore'
import { isTauri } from '@/utils/tauriApi'

vi.mock('@/utils/tauriApi', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/utils/tauriApi')>()),
  isTauri: vi.fn(() => true),
}))

vi.mock('@/services/fsltlApi', () => ({ pickFolder: vi.fn() }))

vi.mock('@/services/MSFSModelConversionService', () => ({
  MSFSModelConversionService: {
    detectInstallations: vi.fn(),
    getModelCounts: vi.fn(),
    indexSourceOnDemand: vi.fn(),
    getDetectionResult: vi.fn(),
  },
}))

vi.mock('@/services/AircraftModelService', () => ({ aircraftModelService: { clearCache: vi.fn() } }))

const VIEW_DEFAULTS: ModelSourcesPanelViewProps = {
  communityPath: 'C:/Community',
  priority: ['fsltl', 'aig'],
  enableFsltl: true,
  enableAig: true,
  detection: { communityReachable: true, fsltlFound: true, aigFound: true },
  detecting: false,
  progress: { status: '', progress: 0 },
  modelCounts: { fsltl: 12, aig: 5 },
  indexingSource: null,
  error: null,
  macOS: false,
  onBrowse: vi.fn(),
  onMoveSource: vi.fn(),
  onToggleSource: vi.fn(),
}

const html = (props: Partial<ModelSourcesPanelViewProps> = {}) =>
  renderToStaticMarkup(createElement(ModelSourcesPanelView, { ...VIEW_DEFAULTS, ...props }))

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

const arrows = (markup: string) => buttons(markup).filter((button) => button.title?.startsWith('Move'))

const disabledInputs = (markup: string) =>
  [...markup.matchAll(/<input type="checkbox"([^>]*)>/g)].filter(([, attributes]) => /\sdisabled=""/.test(attributes))

interface ParsedSwitch {
  name: string
  disabled: boolean
  unavailable: boolean
}

const switches = (markup: string): ParsedSwitch[] =>
  [...markup.matchAll(/<label class="msfs-source-checkbox">(.*?)<\/label>/g)].map(([, inner]) => ({
    name: inner.match(/<span>([^<]*)<\/span>/)?.[1] ?? '',
    disabled: /<input[^>]*\sdisabled=""/.test(inner),
    unavailable: inner.includes('aria-disabled="true"'),
  }))

describe('the model sources panel', () => {
  it('shows the community folder and no source list until one is chosen', () => {
    const markup = html({ communityPath: null, detection: null, modelCounts: { fsltl: 0, aig: 0 } })
    expect(markup).toContain('MSFS Community folder')
    expect(markup).toContain('Not selected')
    expect(markup).toContain('Select your MSFS Community folder to auto-detect FSLTL and AIG installations.')
    expect(markup).not.toContain('msfs-source-list')
    expect(markup).not.toContain('FSLTL first, then AIG.')
    expect(markup).toMatch(/<p class="drawer-status" role="status"><\/p>/)
    expect(buttons(markup)).toEqual([
      { text: 'Browse...', title: undefined, label: undefined, unavailable: false, disabled: false },
    ])
  })

  it('lists both sources with their counts and order arrows when both are found', () => {
    const markup = html()
    expect(markup).toContain('Model sources')
    expect(markup).not.toContain('FSLTL first, then AIG.')
    expect(markup).toContain('>FSLTL<')
    expect(markup).toContain('>AIG<')
    expect(markup).toMatch(/msfs-source-count[^>]*>[^<]*\b12</)
    expect(markup).toMatch(/msfs-source-count[^>]*>[^<]*\b5</)
    expect(markup).toContain('#1')
    expect(markup).toContain('#2')
    expect(markup).not.toContain('Not installed')
    expect(disabledInputs(markup)).toHaveLength(0)
    expect(
      arrows(markup).map(({ title, label, unavailable, disabled }) => ({ title, label, unavailable, disabled })),
    ).toEqual([
      { title: 'Move up', label: 'Move up', unavailable: true, disabled: false },
      { title: 'Move down', label: 'Move down', unavailable: false, disabled: false },
      { title: 'Move up', label: 'Move up', unavailable: false, disabled: false },
      { title: 'Move down', label: 'Move down', unavailable: true, disabled: false },
    ])
  })

  it('names an installation that was not found and disables its switch', () => {
    const markup = html({ detection: { communityReachable: true, fsltlFound: true, aigFound: false } })
    expect(markup).toMatch(/msfs-source-count[^>]*>[^<]*\b12</)
    expect(markup.match(/Not installed/g)).toHaveLength(1)
    expect(disabledInputs(markup)).toHaveLength(1)
  })

  it('says neither source is installed when none was found', () => {
    const markup = html({
      detection: { communityReachable: true, fsltlFound: false, aigFound: false },
      modelCounts: { fsltl: 0, aig: 0 },
    })
    expect(markup.match(/Not installed/g)).toHaveLength(2)
    expect(disabledInputs(markup)).toHaveLength(2)
  })

  it('says it is detecting with the progress so far, and keeps the button focusable', () => {
    const markup = html({ detecting: true, progress: { status: 'Scanning Community folder...', progress: 20 } })
    expect(buttons(markup)[0]).toMatchObject({ text: 'Detecting...', unavailable: true, disabled: false })
    expect(markup).not.toContain('disabled=""')
    expect(markup).toContain('style="width:20%"')
    expect(markup).toContain('Scanning Community folder... (20%)')
  })

  it('shows which source is indexing and turns its controls off', () => {
    const markup = html({ indexingSource: 'fsltl' })
    expect(markup).toContain('msfs-source-count indexing')
    expect(markup).toMatch(/msfs-source-count indexing">[^<\d]+</)
    expect(markup).toMatch(/msfs-source-count[^>]*>[^<]*\b5</)
    expect(disabledInputs(markup)).toHaveLength(0)
    expect(switches(markup)).toEqual([
      { name: 'FSLTL', disabled: false, unavailable: true },
      { name: 'AIG', disabled: false, unavailable: false },
    ])
    expect(arrows(markup).map(({ unavailable }) => unavailable)).toEqual([true, true, false, true])
  })

  it('keeps a found source switch focusable while indexing and natively disables one not found', () => {
    const markup = html({
      detection: { communityReachable: true, fsltlFound: true, aigFound: false },
      indexingSource: 'fsltl',
    })
    expect(switches(markup)).toEqual([
      { name: 'FSLTL', disabled: false, unavailable: true },
      { name: 'AIG', disabled: true, unavailable: false },
    ])
  })

  it('shows an error as a status line', () => {
    const message = 'No FSLTL or AIG installation found in this folder'
    expect(html({ communityPath: null, error: message })).toContain(
      `<p class="drawer-status drawer-error" role="status">${message}</p>`,
    )
    expect(html({ error: message })).toContain(`<p class="drawer-status drawer-error" role="status">${message}</p>`)
  })

  it('points macOS users at a folder copied from Windows', () => {
    expect(html({ macOS: true })).toMatch(/drawer-hint">[^<]*macOS[^<]*</)
    expect(html({ macOS: true })).not.toContain('Select your MSFS Community folder')
  })
})

describe('the model sources panel with the Community folder out of reach', () => {
  const away = { communityReachable: false, fsltlFound: true, aigFound: false }

  const redLines = (markup: string) => markup.split(UNREACHABLE_FOLDER_ERROR).length - 1

  it('says both sources give converted models only, with usable switches and a red line', () => {
    const markup = html({ detection: away })
    expect(markup.match(/Converted models only/g)).toHaveLength(2)
    expect(markup).not.toContain('Not installed')
    expect(disabledInputs(markup)).toHaveLength(0)
    expect(redLines(markup)).toBe(1)
    expect(markup).toContain(`<p class="drawer-status drawer-error" role="status">${UNREACHABLE_FOLDER_ERROR}</p>`)
  })

  it('says nothing of the folder before while the one chosen in its place is read', () => {
    const markup = html({ detection: away, detecting: true })
    expect(redLines(markup)).toBe(0)
    expect(markup).not.toContain('Converted models only')
  })

  it('has no red line once a folder in reach is detected', () => {
    expect(redLines(html())).toBe(0)
    expect(html()).not.toContain('Converted models only')
  })
})

describe('the source switch handler', () => {
  it('ignores a change while its source is indexing', () => {
    const onToggle = vi.fn()
    handleSourceSwitch('fsltl', true, true, onToggle)
    expect(onToggle).not.toHaveBeenCalled()
  })

  it('passes the new value on when its source is not indexing', () => {
    const onToggle = vi.fn()
    handleSourceSwitch('fsltl', true, false, onToggle)
    expect(onToggle).toHaveBeenCalledWith('fsltl', true)
  })
})

const callbacks = (): BrowseCommunityCallbacks => ({
  setDetecting: vi.fn(),
  setProgress: vi.fn(),
  setDetection: vi.fn(),
  setModelCounts: vi.fn(),
})

const toggleCallbacks = () => ({ setIndexingSource: vi.fn(), setModelCounts: vi.fn() })

describe('the model sources handlers', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(isTauri).mockReturnValue(true)
    vi.spyOn(console, 'log').mockImplementation(() => {})
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('does nothing when no community folder is picked', async () => {
    vi.mocked(fsltlApi.pickFolder).mockResolvedValue(null)
    const update = vi.spyOn(useGlobalSettingsStore.getState(), 'updateMsfsModels')
    const sets = callbacks()
    expect(await browseCommunityFolder(sets)).toBeNull()
    expect(update).not.toHaveBeenCalled()
    expect(sets.setDetecting).toHaveBeenLastCalledWith(false)
    expect(sets.setProgress).toHaveBeenLastCalledWith({ status: '', progress: 0 })
  })

  it('saves the folder, detects with progress and clears the model cache once a source is found', async () => {
    const order: string[] = []
    vi.mocked(fsltlApi.pickFolder).mockResolvedValue('C:/Community')
    const update = vi.spyOn(useGlobalSettingsStore.getState(), 'updateMsfsModels').mockImplementation(async () => {
      order.push('save')
    })
    vi.mocked(MSFSModelConversionService.detectInstallations).mockImplementation(async (_folder, onProgress) => {
      order.push('detect')
      onProgress?.('Scanning Community folder...', 20)
      return { communityReachable: true, fsltlFound: true, aigFound: false }
    })
    vi.mocked(MSFSModelConversionService.getModelCounts).mockReturnValue({ fsltl: 7, aig: 0 })
    vi.mocked(aircraftModelService.clearCache).mockImplementation(() => {
      order.push('clear')
    })
    const sets = callbacks()
    expect(await browseCommunityFolder(sets)).toBeNull()
    expect(update).toHaveBeenCalledWith({ communityPath: 'C:/Community' })
    expect(sets.setDetecting).toHaveBeenCalledWith(true)
    expect(sets.setProgress).toHaveBeenCalledWith({ status: 'Scanning Community folder...', progress: 20 })
    expect(sets.setDetection).toHaveBeenCalledWith({ communityReachable: true, fsltlFound: true, aigFound: false })
    expect(sets.setModelCounts).toHaveBeenCalledWith({ fsltl: 7, aig: 0 })
    expect(order).toEqual(['save', 'detect', 'clear'])
  })

  it('says so when no installation was found, leaving the cache alone', async () => {
    vi.mocked(fsltlApi.pickFolder).mockResolvedValue('C:/Community')
    vi.spyOn(useGlobalSettingsStore.getState(), 'updateMsfsModels').mockResolvedValue(undefined)
    vi.mocked(MSFSModelConversionService.detectInstallations).mockResolvedValue({
      communityReachable: true,
      fsltlFound: false,
      aigFound: false,
    })
    vi.mocked(MSFSModelConversionService.getModelCounts).mockReturnValue({ fsltl: 0, aig: 0 })
    const sets = callbacks()
    expect(await browseCommunityFolder(sets)).toBe(NO_INSTALLATIONS_ERROR)
    expect(aircraftModelService.clearCache).not.toHaveBeenCalled()
    expect(sets.setDetection).toHaveBeenCalledWith({ communityReachable: true, fsltlFound: false, aigFound: false })
  })

  it('says nothing of installations when the chosen folder cannot be reached', async () => {
    vi.mocked(fsltlApi.pickFolder).mockResolvedValue('E:/Community')
    vi.spyOn(useGlobalSettingsStore.getState(), 'updateMsfsModels').mockResolvedValue(undefined)
    const result = { communityReachable: false, fsltlFound: false, aigFound: false }
    vi.mocked(MSFSModelConversionService.detectInstallations).mockResolvedValue(result)
    vi.mocked(MSFSModelConversionService.getModelCounts).mockReturnValue({ fsltl: 0, aig: 0 })
    const sets = callbacks()
    expect(await browseCommunityFolder(sets)).toBeNull()
    expect(sets.setDetection).toHaveBeenCalledWith(result)
  })

  it('shows no error for a source with no converted model while the folder is out of reach', async () => {
    vi.spyOn(useGlobalSettingsStore.getState(), 'updateMsfsModels').mockResolvedValue(undefined)
    vi.mocked(MSFSModelConversionService.getDetectionResult).mockReturnValueOnce({
      communityReachable: false,
      fsltlFound: true,
      aigFound: false,
    })
    vi.mocked(MSFSModelConversionService.getModelCounts).mockReturnValue({ fsltl: 2, aig: 0 })
    vi.mocked(MSFSModelConversionService.indexSourceOnDemand).mockResolvedValue(false)
    expect(await toggleModelSource('aig', true, toggleCallbacks())).toBeNull()
    expect(aircraftModelService.clearCache).not.toHaveBeenCalled()
  })

  it('shows why the folder could not be saved', async () => {
    vi.mocked(fsltlApi.pickFolder).mockResolvedValue('C:/Community')
    vi.spyOn(useGlobalSettingsStore.getState(), 'updateMsfsModels').mockRejectedValue(new Error('disk full'))
    const sets = callbacks()
    expect(await browseCommunityFolder(sets)).toBe('disk full')
    expect(MSFSModelConversionService.detectInstallations).not.toHaveBeenCalled()
    expect(aircraftModelService.clearCache).not.toHaveBeenCalled()
    expect(sets.setDetecting).toHaveBeenLastCalledWith(false)
  })

  it('shows a picker failure, or a plain reason when it is not an Error', async () => {
    vi.mocked(fsltlApi.pickFolder).mockRejectedValue(new Error('dialog failed'))
    expect(await browseCommunityFolder(callbacks())).toBe('dialog failed')
    vi.mocked(fsltlApi.pickFolder).mockRejectedValue('gone')
    expect(await browseCommunityFolder(callbacks())).toMatch(/^(?!gone$)./)
  })

  it('moves a source and saves the new priority order', async () => {
    const update = vi.spyOn(useGlobalSettingsStore.getState(), 'updateMsfsModels').mockResolvedValue(undefined)
    expect(await moveModelSource(['fsltl', 'aig'], 1, 'up')).toBeNull()
    expect(update).toHaveBeenCalledWith({ priority: ['aig', 'fsltl'] })
    expect(aircraftModelService.clearCache).not.toHaveBeenCalled()
    expect(await moveModelSource(['fsltl', 'aig'], 0, 'down')).toBeNull()
    expect(update).toHaveBeenLastCalledWith({ priority: ['aig', 'fsltl'] })
  })

  it('leaves the order alone at either end, or when the save fails', async () => {
    const update = vi.spyOn(useGlobalSettingsStore.getState(), 'updateMsfsModels').mockResolvedValue(undefined)
    expect(await moveModelSource(['fsltl', 'aig'], 0, 'up')).toBeNull()
    expect(await moveModelSource(['fsltl', 'aig'], 1, 'down')).toBeNull()
    expect(update).not.toHaveBeenCalled()
    update.mockRejectedValue(new Error('save failed'))
    expect(await moveModelSource(['fsltl', 'aig'], 0, 'down')).toBe('save failed')
  })

  it('saves a source switch without indexing when the source already has models', async () => {
    const update = vi.spyOn(useGlobalSettingsStore.getState(), 'updateMsfsModels').mockResolvedValue(undefined)
    vi.mocked(MSFSModelConversionService.getModelCounts).mockReturnValue({ fsltl: 5, aig: 5 })
    const sets = toggleCallbacks()
    expect(await toggleModelSource('fsltl', true, sets)).toBeNull()
    expect(update).toHaveBeenCalledWith({ enableFsltl: true })
    expect(await toggleModelSource('aig', false, sets)).toBeNull()
    expect(update).toHaveBeenLastCalledWith({ enableAig: false })
    expect(MSFSModelConversionService.indexSourceOnDemand).not.toHaveBeenCalled()
    expect(aircraftModelService.clearCache).not.toHaveBeenCalled()
  })

  it('indexes a source enabled for the first time and then clears the model cache', async () => {
    const order: string[] = []
    vi.spyOn(useGlobalSettingsStore.getState(), 'updateMsfsModels').mockImplementation(async () => {
      order.push('save')
    })
    vi.mocked(MSFSModelConversionService.getModelCounts)
      .mockReturnValueOnce({ fsltl: 0, aig: 3 })
      .mockReturnValueOnce({ fsltl: 9, aig: 3 })
    vi.mocked(MSFSModelConversionService.indexSourceOnDemand).mockImplementation(async () => {
      order.push('index')
      return true
    })
    vi.mocked(aircraftModelService.clearCache).mockImplementation(() => {
      order.push('clear')
    })
    const sets = toggleCallbacks()
    expect(await toggleModelSource('fsltl', true, sets)).toBeNull()
    expect(order).toEqual(['save', 'index', 'clear'])
    expect(sets.setIndexingSource).toHaveBeenNthCalledWith(1, 'fsltl')
    expect(sets.setIndexingSource).toHaveBeenLastCalledWith(null)
    expect(sets.setModelCounts).toHaveBeenCalledWith({ fsltl: 9, aig: 3 })
  })

  it('shows why indexing a switched-on source failed', async () => {
    vi.spyOn(useGlobalSettingsStore.getState(), 'updateMsfsModels').mockResolvedValue(undefined)
    vi.mocked(MSFSModelConversionService.getModelCounts).mockReturnValue({ fsltl: 0, aig: 3 })
    vi.mocked(MSFSModelConversionService.indexSourceOnDemand).mockRejectedValue(new Error('index exploded'))
    const sets = toggleCallbacks()
    expect(await toggleModelSource('fsltl', true, sets)).toBe('index exploded')
    expect(console.error).toHaveBeenCalled()
    expect(console.log).not.toHaveBeenCalled()
    expect(aircraftModelService.clearCache).not.toHaveBeenCalled()
    expect(sets.setIndexingSource).toHaveBeenLastCalledWith(null)
  })

  it('shows a message when indexing reports failure', async () => {
    vi.spyOn(useGlobalSettingsStore.getState(), 'updateMsfsModels').mockResolvedValue(undefined)
    vi.mocked(MSFSModelConversionService.getModelCounts).mockReturnValue({ fsltl: 0, aig: 3 })
    vi.mocked(MSFSModelConversionService.indexSourceOnDemand).mockResolvedValue(false)
    const sets = toggleCallbacks()
    expect(await toggleModelSource('fsltl', true, sets)).toContain('FSLTL')
    expect(sets.setModelCounts).toHaveBeenCalledWith({ fsltl: 0, aig: 3 })
    expect(aircraftModelService.clearCache).not.toHaveBeenCalled()
    expect(console.log).not.toHaveBeenCalled()
    expect(sets.setIndexingSource).toHaveBeenLastCalledWith(null)
  })

  it('shows a message when indexing reports success but no model was indexed', async () => {
    vi.spyOn(useGlobalSettingsStore.getState(), 'updateMsfsModels').mockResolvedValue(undefined)
    vi.mocked(MSFSModelConversionService.getModelCounts).mockReturnValue({ fsltl: 0, aig: 3 })
    vi.mocked(MSFSModelConversionService.indexSourceOnDemand).mockResolvedValue(true)
    const sets = toggleCallbacks()
    expect(await toggleModelSource('fsltl', true, sets)).toContain('FSLTL')
    expect(aircraftModelService.clearCache).not.toHaveBeenCalled()
    expect(console.log).not.toHaveBeenCalled()
    expect(sets.setIndexingSource).toHaveBeenLastCalledWith(null)
  })

  it('names AIG when AIG indexing fails', async () => {
    vi.spyOn(useGlobalSettingsStore.getState(), 'updateMsfsModels').mockResolvedValue(undefined)
    vi.mocked(MSFSModelConversionService.getModelCounts).mockReturnValue({ fsltl: 2, aig: 0 })
    vi.mocked(MSFSModelConversionService.indexSourceOnDemand).mockResolvedValue(false)
    expect(await toggleModelSource('aig', true, toggleCallbacks())).toContain('AIG')
  })

  it('clears the model cache once when indexing finds models', async () => {
    vi.spyOn(useGlobalSettingsStore.getState(), 'updateMsfsModels').mockResolvedValue(undefined)
    vi.mocked(MSFSModelConversionService.getModelCounts)
      .mockReturnValueOnce({ fsltl: 0, aig: 3 })
      .mockReturnValueOnce({ fsltl: 5, aig: 3 })
    vi.mocked(MSFSModelConversionService.indexSourceOnDemand).mockResolvedValue(true)
    const sets = toggleCallbacks()
    expect(await toggleModelSource('fsltl', true, sets)).toBeNull()
    expect(sets.setModelCounts).toHaveBeenLastCalledWith({ fsltl: 5, aig: 3 })
    expect(aircraftModelService.clearCache).toHaveBeenCalledTimes(1)
    expect(console.log).toHaveBeenCalledWith('[MSFSSettings] Model cache invalidated after fsltl indexing')
  })

  it('names the source when indexing fails with something other than an Error', async () => {
    vi.spyOn(useGlobalSettingsStore.getState(), 'updateMsfsModels').mockResolvedValue(undefined)
    vi.mocked(MSFSModelConversionService.getModelCounts).mockReturnValue({ fsltl: 0, aig: 3 })
    vi.mocked(MSFSModelConversionService.indexSourceOnDemand).mockRejectedValue('boom')
    expect(await toggleModelSource('fsltl', true, toggleCallbacks())).toMatch(/^(?!.*boom).*FSLTL/)
  })

  it('shows why a source switch could not be saved, without indexing', async () => {
    vi.spyOn(useGlobalSettingsStore.getState(), 'updateMsfsModels').mockRejectedValue(new Error('disk full'))
    expect(await toggleModelSource('fsltl', true, toggleCallbacks())).toBe('disk full')
    expect(MSFSModelConversionService.indexSourceOnDemand).not.toHaveBeenCalled()
  })
})
