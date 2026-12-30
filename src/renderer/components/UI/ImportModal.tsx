import { useEffect, useMemo, useRef, useState } from 'react'
import SettingsTreeView from '@/components/UI/SettingsTreeView'
import { type ImportResult, importData, readImportFile } from '@/services/ExportImportService'
import { buildImportTree, getAllLeafIds } from '@/services/SettingsTreeBuilder'
import type { ExportData, SelectiveExportData } from '@/types/exportImport'
import './ImportModal.css'

interface ImportModalProps {
  onClose: () => void
  onSuccess: () => void
  onElectronImport: () => Promise<void>
}

type ImportStep = 'source' | 'select' | 'complete'

const CLOSE_DELAY_MS = 2000

/** The action that leaves the step or the window, or nothing to do while an import runs */
export function unlessImporting(isImporting: boolean, leave: () => void): () => void {
  return isImporting ? () => {} : leave
}

/** Whether the window closes by itself: a message that something was left out stays until it was read */
export function closesByItself(result: ImportResult | null): boolean {
  return result?.success === true && result.complete
}

interface ImportCloseButtonProps {
  isImporting: boolean
  onClose: () => void
}

export function ImportCloseButton({ isImporting, onClose }: ImportCloseButtonProps) {
  return (
    <button type="button" className="close-button" onClick={onClose} disabled={isImporting}>
      &times;
    </button>
  )
}

/** Why the Import button is off */
export const IMPORT_BLOCKED = {
  emptyFile: 'This file holds nothing that can be imported',
  nothingTicked: 'Tick something to import first',
}

interface ImportActionsProps {
  isImporting: boolean
  /** The ids of all the file holds that an import can take */
  leafIds: readonly string[]
  /** The ticked ids, some of which may be of a file chosen before */
  selectedIds: ReadonlySet<string>
  onBack: () => void
  onImport: () => void
}

export function ImportActions({ isImporting, leafIds, selectedIds, onBack, onImport }: ImportActionsProps) {
  const hasSelection = leafIds.some((id) => selectedIds.has(id))
  const blocked = leafIds.length === 0 ? IMPORT_BLOCKED.emptyFile : IMPORT_BLOCKED.nothingTicked
  const reason = hasSelection ? undefined : blocked
  return (
    <div className="import-actions">
      <button type="button" className="control-button" onClick={onBack} disabled={isImporting}>
        Back
      </button>
      <button
        type="button"
        className="control-button primary"
        onClick={onImport}
        disabled={!hasSelection || isImporting}
        title={reason}
      >
        Import
      </button>
    </div>
  )
}

function ImportModal({ onClose, onSuccess, onElectronImport }: ImportModalProps) {
  const [step, setStep] = useState<ImportStep>('source')
  const [error, setError] = useState<string | null>(null)
  const [exportData, setExportData] = useState<ExportData | SelectiveExportData | null>(null)
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())
  const [mergeMode, setMergeMode] = useState<'replace' | 'merge'>('merge')
  const [isImporting, setIsImporting] = useState(false)
  const [importResult, setImportResult] = useState<ImportResult | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

  const leave = unlessImporting(isImporting, onClose)

  // The parent hands over new callbacks on every render, which must neither restart nor outdate the timer
  const finish = useRef(() => {})
  useEffect(() => {
    finish.current = () => {
      onSuccess()
      onClose()
    }
  })

  const isClosing = closesByItself(importResult)
  useEffect(() => {
    if (!isClosing) return
    const timer = setTimeout(() => finish.current(), CLOSE_DELAY_MS)
    return () => clearTimeout(timer)
  }, [isClosing])

  const treeNodes = useMemo(() => (exportData ? buildImportTree(exportData) : []), [exportData])

  // Get all leaf IDs for default selection
  const allLeafIds = useMemo(() => getAllLeafIds(treeNodes), [treeNodes])

  const handleFileSelect = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    if (!file) return

    try {
      setError(null)
      const data = await readImportFile(file)
      setExportData(data)
      // Selection will be set after tree is built (via useEffect)
      setStep('select')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not read the file. Choose it again.')
    }

    // Reset file input
    if (fileInputRef.current) {
      fileInputRef.current.value = ''
    }
  }

  // Select all items by default when tree changes
  useEffect(() => {
    if (allLeafIds.length > 0 && step === 'select') {
      setSelectedIds(new Set(allLeafIds))
    }
  }, [allLeafIds, step])

  const handleImport = async () => {
    if (!exportData || isImporting) return

    setError(null)
    setIsImporting(true)
    const result = await importData(exportData, { selectedIds, mergeMode })
    setIsImporting(false)

    if (result.success) {
      setImportResult(result)
      setStep('complete')
    } else {
      setError(result.message)
    }
  }

  const handleElectronImport = async () => {
    try {
      setError(null)
      await onElectronImport()
      onClose()
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Could not import the settings of the old Electron version. Try again.',
      )
    }
  }

  // Close modal on Escape key
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') unlessImporting(isImporting, onClose)()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [isImporting, onClose])

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: modal overlay backdrop
    <div className="settings-modal-overlay" role="presentation" onClick={leave}>
      {/* biome-ignore lint/a11y/useKeyWithClickEvents: stops click propagation to overlay */}
      <div className="settings-modal import-modal" role="dialog" onClick={(e) => e.stopPropagation()}>
        <div className="settings-header">
          <h2>
            {step === 'source' && 'Import settings'}
            {step === 'select' && 'Contents of the file'}
            {step === 'complete' && 'Import finished'}
          </h2>
          <ImportCloseButton isImporting={isImporting} onClose={leave} />
        </div>

        <div className="settings-content">
          {step === 'source' && (
            <div className="settings-section">
              <h3>Source</h3>
              <p className="setting-hint" style={{ marginBottom: '12px' }}>
                If you used the old Electron version, its settings were imported at the first start. Here you can import
                them again, or import a file.
              </p>

              <div className="setting-item">
                <button type="button" className="control-button import-source-button" onClick={handleElectronImport}>
                  <svg
                    aria-hidden="true"
                    width="18"
                    height="18"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                  >
                    <rect x="2" y="3" width="20" height="14" rx="2" ry="2" />
                    <line x1="8" y1="21" x2="16" y2="21" />
                    <line x1="12" y1="17" x2="12" y2="21" />
                  </svg>
                  Import from the old Electron version
                </button>
                <p className="setting-hint" style={{ marginTop: '8px' }}>
                  Reads the settings that version left behind.
                </p>
              </div>

              <div className="setting-item" style={{ marginTop: '16px' }}>
                <button
                  type="button"
                  className="control-button import-source-button"
                  onClick={() => fileInputRef.current?.click()}
                >
                  <svg
                    aria-hidden="true"
                    width="18"
                    height="18"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                  >
                    <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                    <polyline points="14 2 14 8 20 8" />
                    <line x1="12" y1="18" x2="12" y2="12" />
                    <line x1="9" y1="15" x2="15" y2="15" />
                  </svg>
                  Import from a file
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".json"
                  onChange={handleFileSelect}
                  style={{ display: 'none' }}
                />
                <p className="setting-hint" style={{ marginTop: '8px' }}>
                  A file made with Export settings, named towercab-export- and its date.
                </p>
              </div>

              {error && <div className="import-error">{error}</div>}
            </div>
          )}

          {step === 'select' && exportData && (
            <>
              <div className="import-tree-section">
                <p className="step-description">
                  Untick what to leave out. What stays ticked replaces what you have now, layouts and default views too.
                  Bookmarks follow the choice below.
                </p>
                <SettingsTreeView
                  nodes={treeNodes}
                  selectedIds={selectedIds}
                  onSelectionChange={setSelectedIds}
                  mode="import"
                  maxHeight="280px"
                />
              </div>

              <div className="settings-section">
                <h3>Bookmarks</h3>
                <div className="setting-item">
                  <div className="radio-group-vertical">
                    <label>
                      <input
                        type="radio"
                        name="mergeMode"
                        value="merge"
                        checked={mergeMode === 'merge'}
                        onChange={() => setMergeMode('merge')}
                      />
                      Merge: keep your bookmarks and add the file&apos;s. Where both use a slot, the file&apos;s
                      bookmark wins.
                    </label>
                    <label>
                      <input
                        type="radio"
                        name="mergeMode"
                        value="replace"
                        checked={mergeMode === 'replace'}
                        onChange={() => setMergeMode('replace')}
                      />
                      Replace: an airport&apos;s bookmarks in the file take the place of all of yours there.
                    </label>
                  </div>
                </div>
              </div>

              <ImportActions
                isImporting={isImporting}
                leafIds={allLeafIds}
                selectedIds={selectedIds}
                onBack={unlessImporting(isImporting, () => setStep('source'))}
                onImport={handleImport}
              />

              {error && <div className="import-error">{error}</div>}
            </>
          )}

          {step === 'complete' && (
            <div className="import-success">
              <svg
                aria-hidden="true"
                width="48"
                height="48"
                viewBox="0 0 24 24"
                fill="none"
                stroke="#4caf50"
                strokeWidth="2"
              >
                <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" />
                <polyline points="22 4 12 14.01 9 11.01" />
              </svg>
              <p>{importResult?.message}</p>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

export default ImportModal
