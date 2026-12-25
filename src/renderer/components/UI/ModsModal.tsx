import { type KeyboardEvent, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { useModalRegistration } from '@/hooks/useModalRegistration'
import { useModSwitches } from '@/hooks/useModSwitches'
import { useTowerPositioningStart } from '@/hooks/useTowerPositioningStart'
import { type ModLoadingResult, modService } from '@/services/ModService'
import { backdropClose, type ModsMenuItem, type ModsPageId, modsMenuItems, pageAfterKey } from '@/utils/modsScreen'
import { isRemoteMode } from '@/utils/remoteMode'
import ModErrorsPage from './mods/ModErrorsPage'
import YourModsPage from './mods/YourModsPage'
import './ControlsBar.css'
import './ModsModal.css'

/** What the mods loaded to, or null while they load: the screen can open before they have */
function useModLoadingResult(): ModLoadingResult | null {
  useSyncExternalStore(modService.subscribe, modService.getRegistryVersion)
  return modService.isLoaded() ? modService.getModLoadingResult() : null
}

/** The Mods and Scenery screen; mounted only while it is open */
function ModsModal({ onClose }: { onClose: () => void }) {
  const [page, setPage] = useState<ModsPageId>('mods')
  const result = useModLoadingResult()
  const switches = useModSwitches()
  const startPositioning = useTowerPositioningStart(onClose)
  useModalRegistration(onClose)

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: modal overlay backdrop
    <div
      className="settings-modal-overlay mods-overlay"
      role="presentation"
      onClick={() => backdropClose(switches.hasPending, onClose)}
    >
      {/* biome-ignore lint/a11y/useKeyWithClickEvents: stops click propagation to overlay */}
      <div
        className="settings-modal mods-modal"
        role="dialog"
        aria-modal="true"
        aria-label="Mods and Scenery"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="settings-header">
          <h2>Mods and Scenery</h2>
          <button type="button" className="close-button" onClick={onClose} aria-label="Close">
            &times;
          </button>
        </div>
        <div className="mods-body">
          <ModsMenu items={modsMenuItems(result)} page={page} onSelect={setPage} />
          {/* Both pages stay mounted, so a page keeps its open sections and a running update */}
          <div
            className="settings-content mods-page"
            role="tabpanel"
            id="mods-page-mods"
            aria-labelledby="mods-tab-mods"
            hidden={page !== 'mods'}
          >
            {result ? (
              <YourModsPage result={result} switches={switches} onPosition={startPositioning} />
            ) : (
              <ModsLoading />
            )}
          </div>
          <div
            className="settings-content mods-page"
            role="tabpanel"
            id="mods-page-errors"
            aria-labelledby="mods-tab-errors"
            hidden={page !== 'errors'}
          >
            {result ? <ModErrorsPage result={result} isRemote={isRemoteMode()} /> : <ModsLoading />}
          </div>
        </div>
      </div>
    </div>
  )
}

function ModsLoading() {
  return (
    <p className="mods-hint" role="status">
      The mods are still loading.
    </p>
  )
}

interface ModsMenuProps {
  items: ModsMenuItem[]
  page: ModsPageId
  onSelect: (page: ModsPageId) => void
}

/** The menu on the left; it has the focus when the screen opens, and Up and Down change the page */
function ModsMenu({ items, page, onSelect }: ModsMenuProps) {
  const selectedRef = useRef<HTMLButtonElement>(null)

  // biome-ignore lint/correctness/useExhaustiveDependencies: the focus follows the selected page
  useEffect(() => {
    selectedRef.current?.focus()
  }, [page])

  const handleKeyDown = (e: KeyboardEvent) => {
    const next = pageAfterKey(items, page, e.key)
    if (!next) return
    e.preventDefault()
    onSelect(next)
  }

  return (
    <div className="mods-menu" role="tablist" aria-orientation="vertical" aria-label="Mods and Scenery">
      {items.map(({ id, label, count }) => (
        <button
          key={id}
          ref={id === page ? selectedRef : undefined}
          type="button"
          role="tab"
          id={`mods-tab-${id}`}
          aria-controls={`mods-page-${id}`}
          aria-selected={id === page}
          tabIndex={id === page ? 0 : -1}
          className={`mods-menu-item ${id === page ? 'active' : ''}`}
          onClick={() => onSelect(id)}
          onKeyDown={handleKeyDown}
        >
          {label}
          {count > 0 && <span className="mods-menu-count">{count}</span>}
        </button>
      ))}
    </div>
  )
}

export default ModsModal
