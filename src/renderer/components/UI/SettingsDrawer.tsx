import { Power, X } from 'lucide-react'
import { useMemo, useRef, useState } from 'react'
import { CategoryPage } from '@/components/UI/settings/CategoryPage'
import { changedCategories } from '@/components/UI/settings/changedFilter'
import { useChangedIds, useWaitingIds } from '@/components/UI/settings/changedHooks'
import { DrawerOptions } from '@/components/UI/settings/DrawerOptions'
import { DRAWER_CATEGORIES, DrawerRail } from '@/components/UI/settings/DrawerRail'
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
import { REGISTRY_PAGES, type RegistryPageId } from '@/components/UI/settings/registry/pages'
import { restartNow, restartText } from '@/components/UI/settings/restartWait'
import { SearchField } from '@/components/UI/settings/SearchField'
import { catalog, isExpert } from '@/components/UI/settings/settingSearch'
import { useSettingsStore } from '@/stores/settingsStore'
import { isRemoteMode } from '@/utils/remoteMode'
import './ControlsBar.css'
import './SettingsDrawer.css'

interface SettingsDrawerProps {
  isOpen: boolean
  onClose: () => void
}

interface PanelProps {
  category: RegistryPageId
  onSelect: (id: RegistryPageId) => void
  onClose: () => void
}

/** What the drawer shows, what its search and filter look through, and the actions that change it */
function useDrawerView(onSelect: (id: RegistryPageId) => void) {
  const [view, setView] = useState(CLOSED_VIEW)
  const updateUISettings = useSettingsStore((state) => state.updateUISettings)
  const entries = useMemo(() => catalog(isRemoteMode()), [])
  const defs = useMemo(() => settingsOf([{ title: 'All', items: entries.map(({ item }) => item) }]), [entries])
  const changed = useChangedIds(defs)
  const categoriesChanged = useMemo(() => changedCategories(entries, changed), [entries, changed])
  const openPlace: OpenPlace = (category, item) => {
    if (isExpert(item)) updateUISettings({ showAdvancedSettings: true })
    onSelect(category)
    setView(openedPlace(item.id))
  }
  return {
    view,
    kind: bodyKind(view),
    entries,
    changedCount: changed.length,
    categoriesChanged,
    openPlace,
    openCategory: (id: RegistryPageId) => {
      onSelect(id)
      setView(CLOSED_VIEW)
    },
    type: (query: string) => setView(typedQuery(query)),
    toggleChanged: () => setView(toggledChanged),
  }
}

interface DrawerBodyProps {
  category: RegistryPageId
  drawer: ReturnType<typeof useDrawerView>
}

/** The search results, the changed settings or the category's page under its name */
function DrawerBody({ category, drawer }: DrawerBodyProps) {
  const { view, kind, entries, openPlace } = drawer
  if (kind === 'search') return <SearchPage entries={entries} query={view.query} onOpen={openPlace} />
  if (kind === 'changed') return <ChangedPage entries={entries} onOpen={openPlace} />
  return (
    <>
      <h2 className="drawer-page-title">{DRAWER_CATEGORIES.find((c) => c.id === category)?.name}</h2>
      <CategoryPage sections={REGISTRY_PAGES[category]} />
    </>
  )
}

/** Restarts the app; shown only while a changed setting waits for that */
function RestartButton() {
  const count = useWaitingIds().length
  if (count === 0) return null
  return (
    <button type="button" className="drawer-wait" onClick={restartNow}>
      <Power aria-hidden="true" size={15} />
      <span>{restartText(count)}</span>
    </button>
  )
}

/** The drawer itself, mounted only while it is open */
function DrawerPanel({ category, onSelect, onClose }: PanelProps) {
  const drawerRef = useRef<HTMLElement>(null)
  const { width, maxWidth, fillsWindow, gripHandlers } = useDrawerResize()
  useDrawerWidthToken(width, fillsWindow)
  useDrawerFocus(drawerRef)
  useDrawerEscape(drawerRef, onClose)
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
      <DrawerRail
        current={drawer.kind === 'page' ? category : null}
        changed={drawer.categoriesChanged}
        onSelect={drawer.openCategory}
      />
      <div className="settings-drawer-main">
        <header className="settings-drawer-header">
          <strong>Settings</strong>
          <RestartButton />
          <button
            type="button"
            className="settings-drawer-close"
            title="Close"
            aria-label="Close settings"
            onClick={onClose}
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
          <DrawerBody category={category} drawer={drawer} />
        </div>
      </div>
    </aside>
  )
}

/** The settings, docked to the right edge beside a scene that stays live */
function SettingsDrawer({ isOpen, onClose }: SettingsDrawerProps) {
  const [category, setCategory] = useState<RegistryPageId>('connections')
  return isOpen && <DrawerPanel category={category} onSelect={setCategory} onClose={onClose} />
}

export default SettingsDrawer
