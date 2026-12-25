import { X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { CategoryPage } from '@/components/UI/settings/CategoryPage'
import { useChangedIds } from '@/components/UI/settings/changedHooks'
import { DrawerOptions } from '@/components/UI/settings/DrawerOptions'
import { DRAWER_CATEGORIES, type DrawerCategoryId, DrawerRail } from '@/components/UI/settings/DrawerRail'
import {
  useDrawerEscape,
  useDrawerFocus,
  useDrawerPlace,
  useDrawerResize,
  useDrawerShortcut,
  useDrawerWidthToken,
} from '@/components/UI/settings/drawerHooks'
import { DRAWER_MIN_WIDTH } from '@/components/UI/settings/drawerRules'
import { bodyKind, CLOSED_VIEW, openedPlace, toggledChanged, typedQuery } from '@/components/UI/settings/drawerView'
import { settingsOf } from '@/components/UI/settings/pageRules'
import { ChangedPage, type OpenPlace, SearchPage } from '@/components/UI/settings/ResultsPage'
import { REGISTRY_PAGES } from '@/components/UI/settings/registry/pages'
import { SearchField } from '@/components/UI/settings/SearchField'
import { catalog, isExpert } from '@/components/UI/settings/settingSearch'
import { useSettingsStore } from '@/stores/settingsStore'
import { useUIFeedbackStore } from '@/stores/uiFeedbackStore'
import { isRemoteMode } from '@/utils/remoteMode'
import SettingsAboutTab from './SettingsAboutTab'
import SettingsModsTab from './SettingsModsTab'
import './ControlsBar.css'
import './SettingsDrawer.css'

interface SettingsDrawerProps {
  isOpen: boolean
  onClose: () => void
}

type PageProps = Omit<SettingsDrawerProps, 'isOpen'>

type PanelProps = PageProps & { category: DrawerCategoryId; onSelect: (id: DrawerCategoryId) => void }

function DrawerPage({ category, ...props }: PageProps & { category: DrawerCategoryId }) {
  switch (category) {
    case 'connections':
    case 'labels':
    case 'models':
    case 'scene':
    case 'developer':
    case 'weather':
    case 'camera':
    case 'storage':
    case 'general':
      return <CategoryPage sections={REGISTRY_PAGES[category]} />
    case 'mods':
      return <SettingsModsTab onRequestClose={props.onClose} />
    case 'about':
      return <SettingsAboutTab />
  }
}

/** What the drawer shows, what its search and filter look through, and the actions that change it */
function useDrawerView(onSelect: (id: DrawerCategoryId) => void) {
  const [view, setView] = useState(CLOSED_VIEW)
  const updateUISettings = useSettingsStore((state) => state.updateUISettings)
  const entries = useMemo(() => catalog(isRemoteMode()), [])
  const defs = useMemo(() => settingsOf([{ title: 'All', items: entries.map(({ item }) => item) }]), [entries])
  const changedCount = useChangedIds(defs).length
  const openPlace: OpenPlace = (category, item) => {
    if (isExpert(item)) updateUISettings({ showAdvancedSettings: true })
    onSelect(category)
    setView(openedPlace(item.id))
  }
  return {
    view,
    kind: bodyKind(view),
    entries,
    changedCount,
    openPlace,
    openCategory: (id: DrawerCategoryId) => {
      onSelect(id)
      setView(CLOSED_VIEW)
    },
    type: (query: string) => setView(typedQuery(query)),
    toggleChanged: () => setView(toggledChanged),
  }
}

type DrawerBodyProps = PageProps & { category: DrawerCategoryId; drawer: ReturnType<typeof useDrawerView> }

/** The search results, the changed settings or the category's page under its name */
function DrawerBody({ category, drawer, onClose }: DrawerBodyProps) {
  const { view, kind, entries, openPlace } = drawer
  if (kind === 'search') return <SearchPage entries={entries} query={view.query} onOpen={openPlace} />
  if (kind === 'changed') return <ChangedPage entries={entries} onOpen={openPlace} />
  return (
    <>
      <h2 className="drawer-page-title">{DRAWER_CATEGORIES.find((c) => c.id === category)?.name}</h2>
      <DrawerPage category={category} onClose={onClose} />
    </>
  )
}

/** The drawer itself, mounted only while it is open */
function DrawerPanel({ category, onSelect, ...page }: PanelProps) {
  const drawerRef = useRef<HTMLElement>(null)
  const { width, maxWidth, fillsWindow, gripHandlers } = useDrawerResize()
  useDrawerWidthToken(width, fillsWindow)
  useDrawerFocus(drawerRef)
  useDrawerEscape(drawerRef, page.onClose)
  useDrawerShortcut(drawerRef)
  const bodyRef = useRef<HTMLDivElement>(null)
  const drawer = useDrawerView(onSelect)
  useDrawerPlace(bodyRef, drawer.view)
  const pageKey = drawer.kind === 'page' ? category : drawer.kind

  return (
    <aside
      ref={drawerRef}
      className={`settings-drawer ${fillsWindow ? 'fills-window' : ''}`}
      aria-label="Settings"
      style={{ width }}
    >
      {!fillsWindow && (
        // biome-ignore lint/a11y/useSemanticElements: an hr cannot be a focusable resize handle
        <div
          className="settings-drawer-grip"
          role="separator"
          tabIndex={0}
          title="Drag to resize"
          aria-label="Drawer width"
          aria-orientation="vertical"
          aria-valuenow={Math.round(width)}
          aria-valuemin={DRAWER_MIN_WIDTH}
          aria-valuemax={Math.round(maxWidth)}
          {...gripHandlers}
        />
      )}
      <DrawerRail current={drawer.kind === 'page' ? category : null} onSelect={drawer.openCategory} />
      <div className="settings-drawer-main">
        <header className="settings-drawer-header">
          <strong>Settings</strong>
          <button
            type="button"
            className="settings-drawer-close"
            title="Close"
            aria-label="Close settings"
            onClick={page.onClose}
          >
            <X aria-hidden="true" size={18} />
          </button>
        </header>
        <SearchField value={drawer.view.query} onChange={drawer.type} />
        <DrawerOptions
          changedCount={drawer.changedCount}
          changedOnly={drawer.view.changedOnly}
          onToggleChanged={drawer.toggleChanged}
        />
        <div key={pageKey} ref={bodyRef} className="settings-drawer-body">
          <DrawerBody category={category} drawer={drawer} {...page} />
        </div>
      </div>
    </aside>
  )
}

function RestartDialog({ onClose }: { onClose: () => void }) {
  const pushModal = useUIFeedbackStore((state) => state.pushModal)
  const popModal = useUIFeedbackStore((state) => state.popModal)

  useEffect(() => {
    pushModal()
    return () => popModal()
  }, [pushModal, popModal])

  // Consumed, so that the press which closes the dialog does not also reach the camera
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.stopImmediatePropagation()
      onClose()
    }
    window.addEventListener('keydown', handleKeyDown, true)
    return () => window.removeEventListener('keydown', handleKeyDown, true)
  }, [onClose])

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: modal overlay backdrop
    <div className="modal-overlay" role="presentation" onClick={onClose}>
      {/* biome-ignore lint/a11y/useKeyWithClickEvents: stops click propagation to overlay */}
      <div className="restart-dialog" role="dialog" onClick={(e) => e.stopPropagation()}>
        <h3>Restart Required</h3>
        <p>This change will take effect the next time you start the app.</p>
        <div className="modal-buttons">
          <button type="button" className="modal-button accent" onClick={onClose}>
            OK
          </button>
        </div>
      </div>
    </div>
  )
}

/** The settings, docked to the right edge beside a scene that stays live, and the restart notice they raise */
function SettingsDrawer({ isOpen, ...page }: SettingsDrawerProps) {
  const [category, setCategory] = useState<DrawerCategoryId>('connections')
  const [showRestartDialog, setShowRestartDialog] = useState(false)
  const restartNoticeRequested = useUIFeedbackStore((state) => state.restartNoticeRequested)
  const acknowledgeRestartNotice = useUIFeedbackStore((state) => state.acknowledgeRestartNotice)

  useEffect(() => {
    if (!restartNoticeRequested) return
    setShowRestartDialog(true)
    acknowledgeRestartNotice()
  }, [restartNoticeRequested, acknowledgeRestartNotice])

  return (
    <>
      {isOpen && <DrawerPanel {...page} category={category} onSelect={setCategory} />}
      {showRestartDialog && <RestartDialog onClose={() => setShowRestartDialog(false)} />}
    </>
  )
}

export default SettingsDrawer
