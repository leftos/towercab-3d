import { useEffect, useState } from 'react'
import { ActionButton } from '@/components/UI/settings/ActionButton'
import { runPanelAction, trackPanelLoad } from '@/components/UI/settings/panels/panelAction'
import * as fsltlApi from '@/services/fsltlApi'
import type { MSFSDetectionResult } from '@/services/MSFSModelConversionService'
import { useGlobalSettingsStore, useMsfsModelSettings } from '@/stores/globalSettingsStore'
import type { MSFSModelSource } from '@/types'
import { isMacOS } from '@/utils/deviceDetection'
import { isTauri } from '@/utils/tauriApi'
import '@/components/UI/FSLTLImportPanel.css'
import '@/components/UI/settings/SettingsDrawer.css'

export type MoveDirection = 'up' | 'down'

export interface IndexProgress {
  status: string
  progress: number
}

export interface ModelSourceCounts {
  fsltl: number
  aig: number
}

export const NO_INSTALLATIONS_ERROR = 'No FSLTL or AIG installation found in this folder'

export const UNREACHABLE_FOLDER_ERROR =
  'This folder cannot be reached. Models converted before are still drawn. Connect the drive and restart the app, or choose another folder.'

function messageOf(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback
}

/** A source switch ignores a change while its source is indexing */
export function handleSourceSwitch(
  source: MSFSModelSource,
  enabled: boolean,
  indexing: boolean,
  onToggle: (source: MSFSModelSource, enabled: boolean) => void,
): void {
  if (indexing) return
  onToggle(source, enabled)
}

function communityHint(macOS: boolean): string {
  return macOS
    ? 'MSFS does not run on macOS. Choose a folder with FSLTL or AIG models copied from the MSFS Community folder ' +
        'of a Windows PC; the app finds and converts them.'
    : 'Select your MSFS Community folder to auto-detect FSLTL and AIG installations.'
}

function DetectionProgress({ progress }: { progress: IndexProgress }) {
  return (
    <div className="msfs-indexing-progress">
      <div className="msfs-progress-bar">
        <div className="msfs-progress-fill" style={{ width: `${progress.progress}%` }} />
      </div>
      <span className="msfs-progress-text">
        {progress.status} ({progress.progress}%)
      </span>
    </div>
  )
}

function StatusLine({ error }: { error: string | null }) {
  return (
    <p className={error ? 'drawer-status drawer-error' : 'drawer-status'} role="status">
      {error}
    </p>
  )
}

interface SourceRowProps {
  source: MSFSModelSource
  index: number
  last: boolean
  enabled: boolean
  found: boolean
  count: number
  indexing: boolean
  /** The Community folder is out of reach: only converted models are there, and the switch works either way */
  convertedOnly: boolean
  onMove: (index: number, direction: MoveDirection) => void
  onToggle: (source: MSFSModelSource, enabled: boolean) => void
}

function sourceCountText({ convertedOnly, found, indexing, count }: SourceRowProps): string {
  if (!found && !convertedOnly) return 'Not installed'
  if (indexing) return 'Reading...'
  return convertedOnly ? 'Converted models only' : `Models: ${count}`
}

function SourceRow(props: SourceRowProps) {
  const { source, index, last, enabled, found, indexing, convertedOnly, onMove, onToggle } = props
  const upUnavailable = index === 0 || indexing
  const downUnavailable = last || indexing
  return (
    <div className="msfs-source-item">
      <div className="msfs-source-arrows">
        <button
          type="button"
          className="msfs-arrow-btn"
          title="Move up"
          aria-label="Move up"
          aria-disabled={upUnavailable || undefined}
          onClick={() => {
            if (!upUnavailable) onMove(index, 'up')
          }}
        >
          ▲
        </button>
        <button
          type="button"
          className="msfs-arrow-btn"
          title="Move down"
          aria-label="Move down"
          aria-disabled={downUnavailable || undefined}
          onClick={() => {
            if (!downUnavailable) onMove(index, 'down')
          }}
        >
          ▼
        </button>
      </div>
      <label className="msfs-source-checkbox">
        <input
          type="checkbox"
          checked={enabled}
          onChange={(event) => handleSourceSwitch(source, event.target.checked, indexing, onToggle)}
          disabled={!found && !convertedOnly}
          aria-disabled={indexing || undefined}
        />
        <span>{source.toUpperCase()}</span>
      </label>
      <span className={`msfs-source-count ${indexing ? 'indexing' : ''}`}>{sourceCountText(props)}</span>
      <span className="msfs-source-priority">#{index + 1}</span>
    </div>
  )
}

export interface ModelSourcesPanelViewProps {
  communityPath: string | null
  priority: readonly MSFSModelSource[]
  enableFsltl: boolean
  enableAig: boolean
  detection: MSFSDetectionResult | null
  detecting: boolean
  progress: IndexProgress
  modelCounts: ModelSourceCounts
  indexingSource: MSFSModelSource | null
  error: string | null
  macOS: boolean
  onBrowse: () => void
  onMoveSource: (index: number, direction: MoveDirection) => void
  onToggleSource: (source: MSFSModelSource, enabled: boolean) => void
}

type CommunityFolderRowProps = Pick<
  ModelSourcesPanelViewProps,
  'communityPath' | 'detecting' | 'progress' | 'error' | 'macOS' | 'onBrowse'
> & { unreachable: boolean }

/** The chosen Community folder, with why it cannot be used under it */
function CommunityFolderRow(props: CommunityFolderRowProps) {
  const { communityPath, detecting, progress, error, macOS, onBrowse, unreachable } = props
  return (
    <div className="drawer-row">
      <span className="drawer-label">MSFS Community folder</span>
      <div className="drawer-control">
        <div className="fsltl-path-row">
          <span className="fsltl-path" title={communityPath || ''}>
            {communityPath || 'Not selected'}
          </span>
          <ActionButton unavailable={detecting} onClick={onBrowse}>
            {detecting ? 'Detecting...' : 'Browse...'}
          </ActionButton>
        </div>
        {detecting && progress.status && <DetectionProgress progress={progress} />}
      </div>
      <p className="drawer-hint">{communityHint(macOS)}</p>
      {!communityPath && <StatusLine error={error} />}
      {unreachable && <StatusLine error={UNREACHABLE_FOLDER_ERROR} />}
    </div>
  )
}

/** The community folder, its detection progress, and the sources in priority order */
export function ModelSourcesPanelView(props: ModelSourcesPanelViewProps) {
  const {
    communityPath,
    priority,
    enableFsltl,
    enableAig,
    detection,
    detecting,
    modelCounts,
    indexingSource,
    error,
    onMoveSource,
    onToggleSource,
  } = props
  // While a folder is read, the detection at hand is still the one of the folder before
  const convertedOnly = Boolean(communityPath) && !detecting && detection?.communityReachable === false
  return (
    <>
      <CommunityFolderRow {...props} unreachable={convertedOnly} />
      {communityPath && (
        <div className="drawer-row">
          <span className="drawer-label">Model sources</span>
          <div className="drawer-control">
            <div className="msfs-source-list">
              {priority.map((source, index) => {
                const found = source === 'fsltl' ? (detection?.fsltlFound ?? false) : (detection?.aigFound ?? false)
                return (
                  <SourceRow
                    key={source}
                    source={source}
                    index={index}
                    last={index === priority.length - 1}
                    enabled={source === 'fsltl' ? enableFsltl : enableAig}
                    found={found}
                    count={source === 'fsltl' ? modelCounts.fsltl : modelCounts.aig}
                    indexing={indexingSource === source}
                    convertedOnly={convertedOnly}
                    onMove={onMoveSource}
                    onToggle={onToggleSource}
                  />
                )
              })}
            </div>
          </div>
          <p className="drawer-hint">The source at the top is tried first.</p>
          <StatusLine error={error} />
        </div>
      )}
    </>
  )
}

export interface BrowseCommunityCallbacks {
  setDetecting: (detecting: boolean) => void
  setProgress: (progress: IndexProgress) => void
  setDetection: (result: MSFSDetectionResult | null) => void
  setModelCounts: (counts: ModelSourceCounts) => void
}

/** Picks a Community folder, saves it, and detects and indexes the installations it holds */
export async function browseCommunityFolder(callbacks: BrowseCommunityCallbacks): Promise<string | null> {
  if (!isTauri()) return null
  try {
    const folder = await fsltlApi.pickFolder()
    if (!folder) return null
    await useGlobalSettingsStore.getState().updateMsfsModels({ communityPath: folder })
    callbacks.setDetecting(true)
    const { MSFSModelConversionService } = await import('@/services/MSFSModelConversionService')
    const result = await MSFSModelConversionService.detectInstallations(folder, (status, progress) => {
      callbacks.setProgress({ status, progress: progress ?? 0 })
    })
    callbacks.setDetection(result)
    callbacks.setModelCounts(MSFSModelConversionService.getModelCounts())
    if (result.fsltlFound || result.aigFound) {
      const { aircraftModelService } = await import('@/services/AircraftModelService')
      aircraftModelService.clearCache()
      console.log('[MSFSSettings] Model cache invalidated - aircraft will re-match with MSFS models')
    }
    // Out of reach, nothing found says nothing of what is installed
    if (result.communityReachable && !result.fsltlFound && !result.aigFound) return NO_INSTALLATIONS_ERROR
    return null
  } catch (err) {
    return messageOf(err, 'Could not use that folder. Choose it again.')
  } finally {
    callbacks.setDetecting(false)
    callbacks.setProgress({ status: '', progress: 0 })
  }
}

/** Moves a source up or down in the priority order */
export async function moveModelSource(
  priority: readonly MSFSModelSource[],
  index: number,
  direction: MoveDirection,
): Promise<string | null> {
  const newIndex = direction === 'up' ? index - 1 : index + 1
  if (newIndex < 0 || newIndex >= priority.length) return null
  const updated = [...priority]
  const [item] = updated.splice(index, 1)
  updated.splice(newIndex, 0, item)
  try {
    await useGlobalSettingsStore.getState().updateMsfsModels({ priority: updated })
    return null
  } catch (err) {
    return messageOf(err, 'Could not save the order of the model sources')
  }
}

export interface ToggleSourceCallbacks {
  setIndexingSource: (source: MSFSModelSource | null) => void
  setModelCounts: (counts: ModelSourceCounts) => void
}

function indexUnavailableMessage(source: MSFSModelSource): string {
  const name = source === 'fsltl' ? 'FSLTL' : 'AIG'
  return `No ${name} models could be read. Check that ${name} is installed in the Community folder.`
}

async function indexSourceIfNeeded(source: MSFSModelSource, callbacks: ToggleSourceCallbacks): Promise<string | null> {
  const { MSFSModelConversionService } = await import('@/services/MSFSModelConversionService')
  const counts = MSFSModelConversionService.getModelCounts()
  const needsIndexing = source === 'fsltl' ? counts.fsltl === 0 : counts.aig === 0
  if (!needsIndexing) return null
  callbacks.setIndexingSource(source)
  try {
    const indexed = await MSFSModelConversionService.indexSourceOnDemand(source)
    const updated = MSFSModelConversionService.getModelCounts()
    callbacks.setModelCounts(updated)
    const indexedCount = source === 'fsltl' ? updated.fsltl : updated.aig
    if (!indexed || indexedCount === 0) {
      // Out of reach, a source may have no converted model; the red line under the folder says why
      const isUnreachable = MSFSModelConversionService.getDetectionResult()?.communityReachable === false
      return isUnreachable ? null : indexUnavailableMessage(source)
    }
    const { aircraftModelService } = await import('@/services/AircraftModelService')
    aircraftModelService.clearCache()
    console.log(`[MSFSSettings] Model cache invalidated after ${source} indexing`)
    return null
  } catch (err) {
    console.error(`[MSFSSettings] Failed to index ${source}:`, err)
    return messageOf(err, `Could not read the ${source.toUpperCase()} models`)
  } finally {
    callbacks.setIndexingSource(null)
  }
}

/** Saves a source switch and indexes the source when it is enabled with no models yet */
export async function toggleModelSource(
  source: MSFSModelSource,
  enabled: boolean,
  callbacks: ToggleSourceCallbacks,
): Promise<string | null> {
  try {
    const updates = source === 'fsltl' ? { enableFsltl: enabled } : { enableAig: enabled }
    await useGlobalSettingsStore.getState().updateMsfsModels(updates)
    if (enabled) return await indexSourceIfNeeded(source, callbacks)
    return null
  } catch (err) {
    return messageOf(err, 'Could not save the model source')
  }
}

async function loadDetection(
  setDetection: (result: MSFSDetectionResult | null) => void,
  setCounts: (counts: ModelSourceCounts) => void,
) {
  const { MSFSModelConversionService } = await import('@/services/MSFSModelConversionService')
  const cached = MSFSModelConversionService.getDetectionResult()
  if (cached) setDetection(cached)
  setCounts(MSFSModelConversionService.getModelCounts())
}

/** Reads the MSFS settings, detection state and indexing state for its view */
export function ModelSourcesPanel() {
  const settings = useMsfsModelSettings()
  const [detection, setDetection] = useState<MSFSDetectionResult | null>(null)
  const [detecting, setDetecting] = useState(false)
  const [progress, setProgress] = useState<IndexProgress>({ status: '', progress: 0 })
  const [modelCounts, setModelCounts] = useState<ModelSourceCounts>({ fsltl: 0, aig: 0 })
  const [indexingSource, setIndexingSource] = useState<MSFSModelSource | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!isTauri()) return
    let active = true
    void trackPanelLoad(
      'ModelSourcesPanel',
      loadDetection(
        (result) => {
          if (active) setDetection(result)
        },
        (counts) => {
          if (active) setModelCounts(counts)
        },
      ),
    )
    return () => {
      active = false
    }
  }, [])

  const browse = () =>
    runPanelAction(setError, () => browseCommunityFolder({ setDetecting, setProgress, setDetection, setModelCounts }))
  const move = (index: number, direction: MoveDirection) =>
    runPanelAction(setError, () => moveModelSource(settings.priority, index, direction))
  const toggle = (source: MSFSModelSource, enabled: boolean) =>
    runPanelAction(setError, () => toggleModelSource(source, enabled, { setIndexingSource, setModelCounts }))

  return (
    <ModelSourcesPanelView
      communityPath={settings.communityPath}
      priority={settings.priority}
      enableFsltl={settings.enableFsltl}
      enableAig={settings.enableAig}
      detection={detection}
      detecting={detecting}
      progress={progress}
      modelCounts={modelCounts}
      indexingSource={indexingSource}
      error={error}
      macOS={isMacOS()}
      onBrowse={() => void browse()}
      onMoveSource={(index, direction) => void move(index, direction)}
      onToggleSource={(source, enabled) => void toggle(source, enabled)}
    />
  )
}
