import * as Cesium from 'cesium'
import { useCallback, useEffect, useRef } from 'react'
import { useUIFeedbackStore } from '@/stores/uiFeedbackStore'
import type { ImageryAdjustments, ImageryProviderType } from '@/types'
import { attachGoogleCopyright } from '@/utils/googleCredits'
import { createImagerySwitch, type ImagerySwitch } from '@/utils/imagerySwitch'

export interface ImagerySettings {
  /** Selected imagery provider */
  provider: ImageryProviderType
  /** Google Maps API key (required when provider is 'google') */
  googleMapsApiKey: string
  /** Cesium Ion token (required when provider is 'cesium') */
  cesiumIonToken: string
  /** Per-provider color adjustments */
  cesiumAdjustments: ImageryAdjustments
  googleAdjustments: ImageryAdjustments
}

/**
 * Ties Google's copyright line to the imagery on screen.
 *
 * @returns a function to call at the start of each provider switch. It removes the current line and returns a
 *   function that shows the line for a Google provider, and does nothing once a later switch has started, the
 *   viewer is gone, or for an inset.
 */
function useGoogleCopyright(viewer: Cesium.Viewer | null, isInset: boolean) {
  const detachRef = useRef<(() => void) | null>(null)
  const switchRef = useRef<object | null>(null)

  const beginSwitch = useCallback(() => {
    const thisSwitch = {}
    switchRef.current = thisSwitch
    detachRef.current?.()
    detachRef.current = null

    return (googleProvider: Cesium.Google2DImageryProvider) => {
      if (!viewer || viewer.isDestroyed() || isInset || switchRef.current !== thisSwitch) return
      detachRef.current = attachGoogleCopyright(viewer, googleProvider)
    }
  }, [viewer, isInset])

  useEffect(() => {
    if (!viewer) return
    return () => {
      switchRef.current = null
      detachRef.current?.()
      detachRef.current = null
    }
  }, [viewer])

  return beginSwitch
}

/**
 * Creates Google's 2D satellite imagery layer.
 */
async function createGoogleLayer(apiKey: string) {
  Cesium.GoogleMaps.defaultApiKey = apiKey
  const provider = await Cesium.Google2DImageryProvider.fromUrl({ mapType: 'satellite' })

  // Type assertion needed due to Cesium type definition mismatch
  const layer = new Cesium.ImageryLayer(provider as unknown as Cesium.ImageryProvider)
  return { layer, provider }
}

/**
 * Creates Cesium Ion's default imagery layer (asset 2, Bing Maps Aerial).
 */
async function createBingLayer(): Promise<Cesium.ImageryLayer> {
  const provider = await Cesium.IonImageryProvider.fromAssetId(2)
  return new Cesium.ImageryLayer(provider)
}

/**
 * Manages imagery provider switching at runtime
 *
 * ## How It Works
 * This hook watches for changes to imagery settings and swaps the base
 * imagery layer accordingly. It maintains compatibility with the night
 * darkening effect by ensuring the base layer is always at index 0.
 *
 * ## Supported Providers
 * - **Cesium Ion (default)**: Uses Bing Maps satellite imagery via Cesium Ion
 * - **Google Maps**: Uses Google 2D satellite imagery
 *
 * ## Color Adjustments
 * Each provider has its own color adjustment settings (hue, saturation,
 * brightness, contrast) that are applied after the layer is created.
 *
 * ## Requirements
 * - Cesium Ion: Requires valid cesiumIonToken
 * - Google Maps: Requires valid googleMapsApiKey from Google Cloud Console
 *
 * @param viewer - Initialized Cesium.Viewer instance
 * @param settings - Imagery provider settings
 * @param isInset - Whether the viewer is an inset, which shows no credits and so asks Google for none
 *
 * @example
 * ```tsx
 * useImageryProvider(viewer, {
 *   provider: 'google',
 *   googleMapsApiKey: 'YOUR_API_KEY',
 *   cesiumIonToken: 'YOUR_CESIUM_TOKEN',
 *   cesiumAdjustments: { hueShift: 0, saturation: 1, brightness: 1, contrast: 1 },
 *   googleAdjustments: { hueShift: -10, saturation: 0.9, brightness: 1, contrast: 1 }
 * })
 * ```
 */
export function useImageryProvider(viewer: Cesium.Viewer | null, settings: ImagerySettings, isInset = false): void {
  const { provider, googleMapsApiKey, cesiumIonToken, cesiumAdjustments, googleAdjustments } = settings
  const beginCopyrightSwitch = useGoogleCopyright(viewer, isInset)
  const lastToldGoogleKeyRef = useRef<string | null>(null)
  const switchRef = useRef<{ viewer: Cesium.Viewer; switcher: ImagerySwitch } | null>(null)

  useEffect(() => {
    if (!viewer || viewer.isDestroyed()) return
    const switcher = createImagerySwitch<Cesium.ImageryLayer, Cesium.Google2DImageryProvider>({
      layers: viewer.imageryLayers,
      createGoogleLayer,
      createBingLayer,
      beginCopyrightSwitch,
      onGoogleLoaded: (apiKey: string) => {
        if (lastToldGoogleKeyRef.current === apiKey) lastToldGoogleKeyRef.current = null
      },
      isDestroyed: () => viewer.isDestroyed(),
      ...(isInset
        ? {}
        : {
            notify: (text: string, googleKey: string) => {
              if (lastToldGoogleKeyRef.current === googleKey) return
              lastToldGoogleKeyRef.current = googleKey
              useUIFeedbackStore.getState().showFeedback(text, 'error', 8000)
            },
          }),
    })
    switchRef.current = { viewer, switcher }
    return () => {
      switcher.dispose()
      if (switchRef.current?.switcher === switcher) switchRef.current = null
    }
  }, [viewer, isInset, beginCopyrightSwitch])

  useEffect(() => {
    if (!viewer) return
    const entry = switchRef.current
    if (!entry || entry.viewer !== viewer) return
    entry.switcher.select({ provider, googleMapsApiKey, cesiumIonToken, cesiumAdjustments, googleAdjustments })
  }, [viewer, provider, googleMapsApiKey, cesiumIonToken, cesiumAdjustments, googleAdjustments])
}
