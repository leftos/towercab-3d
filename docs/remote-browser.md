# Remote Browser Side

This document covers the frontend in a remote browser: mode detection, the API layer, airport links, touch input and device presets. It is part of [Remote access architecture](./remote-access-architecture.md).

## Mode Detection

The frontend detects whether it's running in Tauri (desktop) or remote (browser) mode:

```typescript
// src/renderer/utils/remoteMode.ts

export function isRemoteMode(): boolean {
  return !('__TAURI__' in window) && !('__TAURI_INTERNALS__' in window)
}

export function isTauriMode(): boolean {
  return ('__TAURI__' in window) || ('__TAURI_INTERNALS__' in window)
}

export function getApiBaseUrl(): string {
  if (isRemoteMode()) {
    return window.location.origin  // e.g., http://192.168.1.100:8765
  }
  return 'http://localhost:8765'   // Vite dev server on 5173, backend on 8765
}
```

**Why this works:**
- **Tauri desktop app**: Injects `__TAURI__` and `__TAURI_INTERNALS__` globals
- **Browser via HTTP**: Neither global exists when loaded from the HTTP server

## API Abstraction Layer

The `tauriApi.ts` module provides a unified interface that branches based on mode:

```
┌─────────────────────────────────────────────────────────────────────┐
│ tauriApi.ts - Unified API Layer                                     │
├─────────────────────────────────────────────────────────────────────┤
│                                                                     │
│  modApi                                                             │
│  ├─ readModManifest()    → Tauri: invoke() | Browser: fetch()      │
│  ├─ readTowerPositions() → Tauri: invoke() | Browser: fetch()      │
│  └─ updateTowerPosition()→ Tauri: invoke() | Browser: PUT          │
│                                                                     │
│  globalSettingsApi                                                  │
│  ├─ read()  → Tauri: invoke() | Browser: GET /api/global-settings  │
│  └─ write() → Tauri: invoke() | Browser: POST /api/global-settings │
│              (BLOCKED in inset iframes to prevent corruption)      │
│                                                                     │
│  httpServerApi (Tauri only)                                         │
│  ├─ start(port) → ServerStatus                                     │
│  ├─ stop()                                                          │
│  └─ getStatus() → ServerStatus                                     │
│                                                                     │
│  convertToAssetUrl(filePath, type)                                  │
│  ├─ Tauri: asset://localhost/path/to/file.glb                      │
│  └─ Browser: /api/msfs/modelname.glb or /api/mods/aircraft/...     │
│                                                                     │
└─────────────────────────────────────────────────────────────────────┘
```

`shellApi.openExternal` opens a URL in the system browser on the desktop and in a new tab in a remote browser; the map credit strip's links use it, so remote browsers show and follow the same strip as the desktop.

### Inset Iframe Protection

Inset viewports (see `inset-architecture.md`) run in isolated iframes. These must NOT write to global settings:

```typescript
// src/renderer/utils/tauriApi.ts

export function isInsetContext(): boolean {
  const params = new URLSearchParams(window.location.search)
  return params.has('viewportId') && params.has('parentOrigin')
}

// In globalSettingsApi.write():
if (isInsetContext()) {
  console.log('[globalSettingsApi] Blocked write from inset context')
  return  // Silently fail - insets receive settings via SharedWorker
}
```

## Airport Links and the View After a Reload

A remote browser keeps the airport on screen in its address (`?airport=KJFK`, and `&bookmark=3` once a bookmark is loaded): `airportStore.selectAirport` and `viewportStore.loadBookmark` write it through `utils/urlParams.ts`. Closing the airport clears it. The desktop app and inset iframes leave the address alone.

Under an address with a bookmark, `App.tsx` stores the active view's camera in `localStorage` (`tc3d-url-cam:{ICAO}:{slot}`). The write waits until the camera has been still for two seconds, and leaving the page flushes it.

The address's airport is placed at once, not flown to, and so is the first airport a browser takes over from its host.

When a page loads on an address with a bookmark, that stored camera wins, and without one the bookmark is loaded. Without a bookmark the airport opens with the view the browser keeps of it in `viewport-store`, else its saved default view ([camera-and-viewports.md](architecture/camera-and-viewports.md), "Views Each Device Keeps").

## Touch Input Handling

The `useTouchInput` hook enables camera control on touch devices:

### Gesture Mapping

| Gesture | 3D/Tower View | Top-Down View | Orbit Follow |
|---------|---------------|---------------|--------------|
| Single-finger drag | Rotate camera | Pan map | Rotate orbit |
| Two-finger pinch | Zoom (FOV) | Altitude adjust | Distance adjust |
| Two-finger twist | Rotate heading | Rotate heading | Rotate heading |

### Implementation

```typescript
// src/renderer/hooks/useTouchInput.ts

export function useTouchInput(
  viewer: Cesium.Viewer | null,
  viewportId: string,
  options: UseTouchInputOptions = {}
): void {
  useEffect(() => {
    if (!isInputEnabled) return
    if (!viewer || viewer.isDestroyed()) return
    if (!isTouchDevice()) return  // Only enable on touch devices

    const handler = new Cesium.ScreenSpaceEventHandler(viewer.canvas)

    // Single-finger drag → camera rotation
    handler.setInputAction((movement) => {
      const deltaX = movement.endPosition.x - movement.startPosition.x
      const deltaY = movement.endPosition.y - movement.startPosition.y

      adjustHeading(viewportId, -deltaX * sensitivity)
      adjustPitch(viewportId, -deltaY * sensitivity)
    }, Cesium.ScreenSpaceEventType.MOUSE_MOVE)

    // Cesium's PINCH_MOVE format (different from documented TwoPointMotionEvent)
    handler.setInputAction((pinch: CesiumPinchMoveEvent) => {
      const prevDist = pinch.distance.startPosition.y
      const currDist = pinch.distance.endPosition.y
      const zoomDelta = (currDist - prevDist) * 0.5

      adjustFov(viewportId, -zoomDelta)
    }, Cesium.ScreenSpaceEventType.PINCH_MOVE)
  }, [viewer, viewportId, isInputEnabled])
}
```

### Smart Follow-Break Logic

```typescript
// Prevent accidental follow-break during pinch-to-zoom
const accumulatedMovementRef = useRef(0)

// On drag
accumulatedMovementRef.current += Math.sqrt(deltaX * deltaX + deltaY * deltaY)

// Only break follow after significant intentional movement
if (accumulatedMovementRef.current > 15 && !pinchStateRef.current.wasMultiTouch) {
  onBreakTowerFollow?.()
}
```

## Device Optimization

Remote clients auto-detect device capabilities and suggest optimized settings. `deviceSettingsPreset` gives every iPad the iPad preset, whatever its size or tier; another touch device that is low tier or mobile gets the mobile preset. A browser stores its first defaults at once (`storeFirstDefaults`), so they do not change between visits.

```typescript
// Device tier detection
function getDevicePerformanceTier(): 'high' | 'medium' | 'low' {
  const memory = navigator.deviceMemory ?? 4  // GB
  const cores = navigator.hardwareConcurrency ?? 4

  if (memory < 4 || cores < 4) return 'low'
  if (memory >= 8 && cores >= 8) return 'high'
  return 'medium'
}

// Presets
const MOBILE_PRESET = {
  shadows: false,
  msaa: 1,
  terrainQuality: 'low',
  tileCache: 200
}

const IPAD_PRESET = {
  shadows: false,
  msaa: 2,
  terrainQuality: 'medium',
  tileCache: 500
}
```
