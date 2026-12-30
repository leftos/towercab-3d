import { useRef, useState } from 'react'
import { runPanelAction } from '@/components/UI/settings/panels/panelAction'
import * as fsltlApi from '@/services/fsltlApi'
import { useGlobalSettingsStore, useMsfsModelSettings } from '@/stores/globalSettingsStore'
import { isTauri } from '@/utils/tauriApi'
import '@/components/UI/FSLTLImportPanel.css'
import '@/components/UI/settings/SettingsDrawer.css'

type MoveDirection = 'up' | 'down'

function messageOf(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback
}

function getFilename(path: string): string {
  const parts = path.replace(/\\/g, '/').split('/')
  return parts[parts.length - 1]
}

interface VmrFileRowProps {
  file: string
  index: number
  last: boolean
  onMove: (index: number, direction: MoveDirection) => void
  onRemove: (index: number) => void
}

function VmrFileRow({ file, index, last, onMove, onRemove }: VmrFileRowProps) {
  const upUnavailable = index === 0
  return (
    <div className="msfs-vmr-item">
      <div className="msfs-vmr-arrows">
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
          aria-disabled={last || undefined}
          onClick={() => {
            if (!last) onMove(index, 'down')
          }}
        >
          ▼
        </button>
      </div>
      <span className="msfs-vmr-name" title={file}>
        #{index + 1} {getFilename(file)}
      </span>
      <button
        type="button"
        className="msfs-vmr-remove"
        onClick={() => onRemove(index)}
        title="Remove VMR file"
        aria-label="Remove VMR file"
      >
        ×
      </button>
    </div>
  )
}

export interface VmrFilesPanelViewProps {
  vmrFiles: readonly string[]
  error: string | null
  onImport: () => void
  onRemove: (index: number) => void
  onMove: (index: number, direction: MoveDirection) => void
}

/** The imported VMR files in priority order, with their order arrows and remove buttons */
export function VmrFilesPanelView({ vmrFiles, error, onImport, onRemove, onMove }: VmrFilesPanelViewProps) {
  const importButtonRef = useRef<HTMLButtonElement>(null)
  const remove = (index: number) => {
    onRemove(index)
    importButtonRef.current?.focus()
  }
  return (
    <div className="drawer-row">
      <span className="drawer-label">VMR files</span>
      <div className="drawer-control">
        {vmrFiles.length > 0 ? (
          <div className="msfs-vmr-list">
            {vmrFiles.map((file, index) => (
              <VmrFileRow
                key={file}
                file={file}
                index={index}
                last={index === vmrFiles.length - 1}
                onMove={onMove}
                onRemove={remove}
              />
            ))}
          </div>
        ) : (
          <p className="msfs-vmr-empty">No VMR files imported</p>
        )}
        <button ref={importButtonRef} type="button" className="drawer-button" onClick={onImport}>
          Import VMR files...
        </button>
      </div>
      <p className="drawer-hint">VMR files hold your own rules for which model an aircraft gets.</p>
      <p className={error ? 'drawer-status drawer-error' : 'drawer-status'} role="status">
        {error}
      </p>
    </div>
  )
}

/** Adds the picked VMR files that are not listed yet */
export async function importVmrFiles(current: readonly string[]): Promise<string | null> {
  if (!isTauri()) return null
  try {
    const files = await fsltlApi.pickFiles('VMR files', ['vmr'])
    if (!files || files.length === 0) return null
    const existing = new Set(current)
    const toAdd = files.filter((file) => !existing.has(file))
    if (toAdd.length === 0) return null
    await useGlobalSettingsStore.getState().updateMsfsModels({ vmrFiles: [...current, ...toAdd] })
    return null
  } catch (err) {
    return messageOf(err, 'Could not import the VMR files')
  }
}

/** Moves a VMR file up or down in the priority order */
export async function moveVmrFile(
  files: readonly string[],
  index: number,
  direction: MoveDirection,
): Promise<string | null> {
  const newIndex = direction === 'up' ? index - 1 : index + 1
  if (newIndex < 0 || newIndex >= files.length) return null
  const updated = [...files]
  const [item] = updated.splice(index, 1)
  updated.splice(newIndex, 0, item)
  try {
    await useGlobalSettingsStore.getState().updateMsfsModels({ vmrFiles: updated })
    return null
  } catch (err) {
    return messageOf(err, 'Could not save the order of the VMR files')
  }
}

/** Takes a VMR file out of the list */
export async function removeVmrFile(files: readonly string[], index: number): Promise<string | null> {
  const updated = files.filter((_, i) => i !== index)
  try {
    await useGlobalSettingsStore.getState().updateMsfsModels({ vmrFiles: updated })
    return null
  } catch (err) {
    return messageOf(err, 'Could not remove the VMR file')
  }
}

/** Reads the MSFS settings for its view */
export function VmrFilesPanel() {
  const settings = useMsfsModelSettings()
  const vmrFiles = settings.vmrFiles ?? []
  const [error, setError] = useState<string | null>(null)
  const run = (action: () => Promise<string | null>) => runPanelAction(setError, action)
  return (
    <VmrFilesPanelView
      vmrFiles={vmrFiles}
      error={error}
      onImport={() => void run(() => importVmrFiles(vmrFiles))}
      onRemove={(index) => void run(() => removeVmrFile(vmrFiles, index))}
      onMove={(index, direction) => void run(() => moveVmrFile(vmrFiles, index, direction))}
    />
  )
}
