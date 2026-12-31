/**
 * Registers the tile caching service worker.
 * The service worker intercepts tile requests at the HTTP layer,
 * completely transparent to Cesium, avoiding any interference with
 * Cesium's request throttling mechanism.
 */
export async function registerTileCacheServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (!('serviceWorker' in navigator)) {
    console.warn('Service workers not supported in this environment')
    return null
  }

  try {
    // Service worker is in public folder
    // In dev: served from root (/)
    // In prod: served relative to the HTML file (./)
    const swUrl = import.meta.env.DEV ? '/service-worker.js' : './service-worker.js'
    const scope = import.meta.env.DEV ? '/' : './'

    const registration = await navigator.serviceWorker.register(swUrl, {
      scope,
    })

    // Wait for the service worker to be ready
    await navigator.serviceWorker.ready

    return registration
  } catch (error) {
    console.error('[TileCache] Service worker registration failed:', error)
    return null
  }
}

/** Takes away the service worker an earlier page of this origin registered and the tiles it kept: they would be a second copy. */
export async function unregisterTileCacheServiceWorker(): Promise<void> {
  if (!('serviceWorker' in navigator)) return
  try {
    const registrations = await navigator.serviceWorker.getRegistrations()
    await Promise.all(registrations.map((registration) => registration.unregister()))
    if ('caches' in window) await caches.delete('cesium-tiles-v1')
  } catch (error) {
    console.error('[TileCache] Service worker removal failed:', error)
  }
}

/**
 * Clears the tile cache via the service worker.
 */
export async function clearServiceWorkerCache(): Promise<boolean> {
  if (!navigator.serviceWorker.controller) {
    // No active service worker, try clearing caches directly
    if ('caches' in window) {
      try {
        await caches.delete('cesium-tiles-v1')
        return true
      } catch {
        return false
      }
    }
    return false
  }

  return new Promise((resolve) => {
    const controller = navigator.serviceWorker.controller
    if (!controller) {
      console.warn('No service worker controller available')
      resolve(false)
      return
    }

    const channel = new MessageChannel()
    channel.port1.onmessage = (event) => {
      resolve(event.data.success)
    }

    controller.postMessage({ type: 'CLEAR_CACHE' }, [channel.port2])

    // Timeout after 5 seconds
    setTimeout(() => resolve(false), 5000)
  })
}
