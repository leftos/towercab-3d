import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import './assets/styles/global.css'
import { initFileLogging } from './utils/fileLogger'
import { registerTileCacheServiceWorker, unregisterTileCacheServiceWorker } from './utils/serviceWorkerRegistration'
import { installWebCacheShim, isLoopbackPage } from './utils/webCacheShim'

if (__WEB_CACHE__) installWebCacheShim(window, __WEB_CACHE__)

// Initialize file logging FIRST, before anything else
// This must happen synchronously to catch all early logs
initFileLogging().catch(() => {
  // Ignore errors - logging is optional
})

// Suppress Cesium render loop console spam
// Cesium logs on every requestAnimationFrame which clutters the console
const originalLog = console.log
console.log = (...args: unknown[]) => {
  // Filter out Cesium render loop logs (typically just "requestAnimationFrame" or empty)
  if (args.length === 0) return
  if (args.length === 1 && args[0] === 'requestAnimationFrame') return
  originalLog.apply(console, args)
}

// Error boundary to catch and display errors
interface ErrorBoundaryState {
  hasError: boolean
  error: Error | null
}

class ErrorBoundary extends React.Component<{ children: React.ReactNode }, ErrorBoundaryState> {
  constructor(props: { children: React.ReactNode }) {
    super(props)
    this.state = { hasError: false, error: null }
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, error }
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo) {
    // Serialize error properly for remote logging (Error objects don't serialize to JSON well)
    const errorName = error?.name ?? 'Unknown'
    const errorMessage = error?.message ?? String(error)
    const errorStack = error?.stack ?? 'No stack trace'
    console.error('[ErrorBoundary] Caught error:', errorName, '-', errorMessage)
    console.error('[ErrorBoundary] Stack:', errorStack)
    console.error('[ErrorBoundary] Component stack:', errorInfo.componentStack)
  }

  render() {
    if (this.state.hasError) {
      return (
        <div
          style={{
            padding: '20px',
            backgroundColor: '#1a1a2e',
            color: '#ff6b6b',
            fontFamily: 'monospace',
            height: '100vh',
            overflow: 'auto',
          }}
        >
          <h1>TowerCab 3D stopped because of an error. Restart the app, or reload the page in a browser.</h1>
          <pre style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>{this.state.error?.message}</pre>
          <h2>Details for a bug report</h2>
          <pre style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word', fontSize: '12px' }}>
            {this.state.error?.stack}
          </pre>
        </div>
      )
    }
    return this.props.children
  }
}

// Register service worker for tile caching
// This caches tiles at the HTTP layer, transparent to Cesium. A development server's web cache takes its place.
if (__WEB_CACHE__ && isLoopbackPage(window.location.href)) unregisterTileCacheServiceWorker()
else registerTileCacheServiceWorker()

// Wait for self-hosted webfonts to be ready before mounting React. The datablocks and
// AircraftTimelineModal render text via the 2D canvas API, which does NOT pick up
// CSS-loaded webfonts unless the FontFaceSet API has loaded them. Awaiting here
// guarantees Geist + Geist Mono are available from the first paint. Falls back gracefully
// on timeout so a corrupt font file can't block app boot.
async function bootstrap() {
  try {
    await Promise.race([
      Promise.all([
        document.fonts.load('400 12px "Geist"'),
        document.fonts.load('500 12px "Geist"'),
        document.fonts.load('400 12px "Geist Mono"'),
        document.fonts.load('700 12px "Geist Mono"'),
      ]),
      new Promise((resolve) => setTimeout(resolve, 1500)),
    ])
  } catch {
    // System fallback stack will pick up — non-fatal
  }

  ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
    <React.StrictMode>
      <ErrorBoundary>
        <App />
      </ErrorBoundary>
    </React.StrictMode>,
  )
}

bootstrap()
