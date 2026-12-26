import { type KeyboardEvent, type ReactNode, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { useModalRegistration } from '@/hooks/useModalRegistration'
import { useModSwitches } from '@/hooks/useModSwitches'
import { useTowerPositioningStart } from '@/hooks/useTowerPositioningStart'
import { type ModLoadingResult, modService } from '@/services/ModService'
import { useSceneryStore } from '@/stores/sceneryStore'
import { backdropClose, type ModsMenuItem, type ModsPageId, modsMenuItems, pageAfterKey } from '@/utils/modsScreen'
import { isRemoteMode } from '@/utils/remoteMode'
import ModErrorsPage from './mods/ModErrorsPage'
import OfficialSceneryPage from './mods/OfficialSceneryPage'
import YourModsPage from './mods/YourModsPage'
import './ControlsBar.css'
import './ModsModal.css'

/** What the mods loaded to, or null while they load: the screen can open before they have */
function useModLoadingResult(): ModLoadingResult | null {
  useSyncExternalStore(modService.subscribe, modService.getRegistryVersion, modService.getRegistryVersion)
  return modService.isLoaded() ? modService.getModLoadingResult() : null
}

/** The Mods and Scenery screen; mounted only while it is open */
function ModsModal({ onClose }: { onClose: () => void }) {
  const isRemote = isRemoteMode()
  const [page, setPage] = useState<ModsPageId>(isRemote ? 'mods' : 'official')
  const updateCount = useSceneryStore((state) => state.updateCount())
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
          <ModsMenu items={modsMenuItems(result, isRemote ? null : updateCount)} page={page} onSelect={setPage} />
          {/* Every page stays mounted, so it keeps its open sections and a running update */}
          {!isRemote && (
            <ModsPage id="official" page={page}>
              <OfficialSceneryPage />
            </ModsPage>
          )}
          <ModsPage id="mods" page={page}>
            {result ? (
              <YourModsPage result={result} switches={switches} onPosition={startPositioning} />
            ) : (
              <ModsLoading />
            )}
          </ModsPage>
          <ModsPage id="errors" page={page}>
            {result ? <ModErrorsPage result={result} isRemote={isRemote} /> : <ModsLoading />}
          </ModsPage>
        </div>
      </div>
    </div>
  )
}

/** One page of the screen, which its menu item shows */
function ModsPage({ id, page, children }: { id: ModsPageId; page: ModsPageId; children: ReactNode }) {
  return (
    <div
      className="settings-content mods-page"
      role="tabpanel"
      id={`mods-page-${id}`}
      aria-labelledby={`mods-tab-${id}`}
      hidden={page !== id}
    >
      {children}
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
          {count > 0 && <ModsMenuCount id={id} count={count} />}
        </button>
      ))}
    </div>
  )
}

function ModsMenuCount({ id, count }: Pick<ModsMenuItem, 'id' | 'count'>) {
  if (id !== 'official') return <span className="mods-menu-count">{count}</span>
  return (
    <span className="mods-menu-count updates" title="Updates available">
      {count}
    </span>
  )
}

export default ModsModal
