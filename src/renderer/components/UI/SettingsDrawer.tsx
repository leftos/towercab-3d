import { X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { CategoryPage } from '@/components/UI/settings/CategoryPage'
import { DRAWER_CATEGORIES, type DrawerCategoryId, DrawerRail } from '@/components/UI/settings/DrawerRail'
import {
  useDrawerEscape,
  useDrawerFocus,
  useDrawerResize,
  useDrawerShortcut,
  useDrawerWidthToken,
} from '@/components/UI/settings/drawerHooks'
import { DRAWER_MIN_WIDTH } from '@/components/UI/settings/drawerRules'
import { REGISTRY_PAGES } from '@/components/UI/settings/registry/pages'
import { useUIFeedbackStore } from '@/stores/uiFeedbackStore'
import SettingsAboutTab from './SettingsAboutTab'
import SettingsAdvancedTab from './SettingsAdvancedTab'
import SettingsAircraftLabelsTab from './SettingsAircraftLabelsTab'
import SettingsConfigurationTab from './SettingsConfigurationTab'
import SettingsControlsCameraTab from './SettingsControlsCameraTab'
import SettingsGraphicsWeatherTab from './SettingsGraphicsWeatherTab'
import SettingsModsTab from './SettingsModsTab'
import SettingsPerformanceTab from './SettingsPerformanceTab'
import './ControlsBar.css'
import './SettingsDrawer.css'

interface SettingsDrawerProps {
  isOpen: boolean
  onClose: () => void
  onShowImportModal: () => void
  onShowExportModal: () => void
  importStatus: 'idle' | 'success' | 'error'
}

type PageProps = Omit<SettingsDrawerProps, 'isOpen'> & { onRestartNeeded: () => void }

type PanelProps = PageProps & { category: DrawerCategoryId; onSelect: (id: DrawerCategoryId) => void }

function DrawerPage({ category, ...props }: PageProps & { category: DrawerCategoryId }) {
  switch (category) {
    case 'configuration':
      return (
        <SettingsConfigurationTab
          onShowImportModal={props.onShowImportModal}
          onShowExportModal={props.onShowExportModal}
          importStatus={props.importStatus}
        />
      )
    case 'labels':
    case 'developer':
      return <CategoryPage sections={REGISTRY_PAGES[category]} />
    case 'aircraft':
      return <SettingsAircraftLabelsTab />
    case 'graphics':
      return <SettingsGraphicsWeatherTab onRestartNeeded={props.onRestartNeeded} />
    case 'controls':
      return <SettingsControlsCameraTab />
    case 'performance':
      return <SettingsPerformanceTab />
    case 'mods':
      return <SettingsModsTab onRequestClose={props.onClose} />
    case 'advanced':
      return <SettingsAdvancedTab />
    case 'about':
      return <SettingsAboutTab />
  }
}

/** The drawer itself, mounted only while it is open */
function DrawerPanel({ category, onSelect, ...page }: PanelProps) {
  const drawerRef = useRef<HTMLElement>(null)
  const { width, maxWidth, fillsWindow, gripHandlers } = useDrawerResize()
  useDrawerWidthToken(width, fillsWindow)
  useDrawerFocus(drawerRef)
  useDrawerEscape(drawerRef, page.onClose)
  useDrawerShortcut(drawerRef)
  const title = DRAWER_CATEGORIES.find((c) => c.id === category)?.name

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
      <DrawerRail current={category} onSelect={onSelect} />
      <div className="settings-drawer-main">
        <header className="settings-drawer-header">
          <h2>{title}</h2>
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
        <div key={category} className="settings-drawer-body">
          <DrawerPage category={category} {...page} />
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
  const [category, setCategory] = useState<DrawerCategoryId>('configuration')
  const [showRestartDialog, setShowRestartDialog] = useState(false)

  return (
    <>
      {isOpen && (
        <DrawerPanel
          {...page}
          category={category}
          onSelect={setCategory}
          onRestartNeeded={() => setShowRestartDialog(true)}
        />
      )}
      {showRestartDialog && <RestartDialog onClose={() => setShowRestartDialog(false)} />}
    </>
  )
}

export default SettingsDrawer
