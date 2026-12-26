import { Trash2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { ActionButton } from '@/components/UI/settings/ActionButton'
import { useUIFeedbackStore } from '@/stores/uiFeedbackStore'
import '@/components/UI/settings/SettingsDrawer.css'

/** How long the button says it is clearing; CesiumViewer clears the caches and reports no end */
const CLEARING_MS = 2000

export interface ClearCachePanelViewProps {
  clearing: boolean
  onClear: () => void
}

/** Clears the terrain tile caches */
export function ClearCachePanelView({ clearing, onClear }: ClearCachePanelViewProps) {
  return (
    <div className="drawer-row">
      <span className="drawer-label">Clear Terrain Cache</span>
      <div className="drawer-control">
        <ActionButton unavailable={clearing} onClick={onClear}>
          {clearing ? (
            'Clearing...'
          ) : (
            <>
              <Trash2 size={15} aria-hidden="true" />
              Clear Cache
            </>
          )}
        </ActionButton>
      </div>
      <p className="drawer-hint">
        Clears in-memory and disk terrain tile caches. Use this after toggling terrain flattening or if terrain appears
        corrupted.
      </p>
    </div>
  )
}

/** Asks CesiumViewer to clear the terrain caches, and is busy for a moment after each press */
export function ClearCachePanel() {
  const requestClearTerrainCache = useUIFeedbackStore((state) => state.requestClearTerrainCache)
  const [clearing, setClearing] = useState(false)
  useEffect(() => {
    if (!clearing) return
    const timer = setTimeout(() => setClearing(false), CLEARING_MS)
    return () => clearTimeout(timer)
  }, [clearing])
  const onClear = () => {
    setClearing(true)
    requestClearTerrainCache()
  }
  return <ClearCachePanelView clearing={clearing} onClear={onClear} />
}
