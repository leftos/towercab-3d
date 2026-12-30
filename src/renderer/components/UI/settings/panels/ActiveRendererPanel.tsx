import { useEffect, useState } from 'react'
import { performanceMonitor } from '@/utils/performanceMonitor'
import '@/components/UI/settings/SettingsDrawer.css'

/** Names of renderers that draw on the processor because no graphics card is in use */
const SOFTWARE_RENDERER_PATTERN = /basic render driver|swiftshader|software|warp|llvmpipe/i

const POLL_MS = 1000

/** What draws the scene at the moment, with a warning when it is not the graphics card */
export function ActiveRendererPanelView({ renderer }: { renderer: string }) {
  if (!renderer) return null
  const software = SOFTWARE_RENDERER_PATTERN.test(renderer)
  const warning =
    '. This is slow software rendering: your graphics card is not used. Choose another Graphics backend and restart the app.'
  return (
    <div className="drawer-row">
      <p className={software ? 'drawer-status drawer-error' : 'drawer-status'}>
        {`Active renderer: ${renderer}${software ? warning : ''}`}
      </p>
    </div>
  )
}

/** Reads the renderer's name again and again while it is on screen, since the main view reports it late */
export function ActiveRendererPanel() {
  const [renderer, setRenderer] = useState(() => performanceMonitor.getMetrics().gpuRenderer)
  useEffect(() => {
    const poll = setInterval(() => setRenderer(performanceMonitor.getMetrics().gpuRenderer), POLL_MS)
    return () => clearInterval(poll)
  }, [])
  return <ActiveRendererPanelView renderer={renderer} />
}
