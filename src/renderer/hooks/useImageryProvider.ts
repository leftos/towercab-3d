import * as Cesium from 'cesium'
import { useCallback, useEffect, useRef } from 'react'
import type { ImageryAdjustments, ImageryProviderType } from '@/types'
import { DEFAULT_IMAGERY_ADJUSTMENTS } from '@/types'
import { attachGoogleCopyright } from '@/utils/googleCredits'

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
 * Apply color adjustments to an imagery layer
 */
function applyAdjustments(layer: Cesium.ImageryLayer, adjustments: ImageryAdjustments): void {
  // Convert hue from degrees to radians (-PI to PI)
  layer.hue = Cesium.Math.toRadians(adjustments.hueShift)
  layer.saturation = adjustments.saturation
  layer.brightness = adjustments.brightness
  layer.contrast = adjustments.contrast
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
 * Adds Google's 2D satellite imagery as the base layer.
 */
async function addGoogleLayer(viewer: Cesium.Viewer, apiKey: string) {
  Cesium.GoogleMaps.defaultApiKey = apiKey
  const googleProvider = await Cesium.Google2DImageryProvider.fromUrl({ mapType: 'satellite' })

  // Add at index 0 (base layer for night darkening compatibility)
  // Type assertion needed due to Cesium type definition mismatch
  const layer = new Cesium.ImageryLayer(googleProvider as unknown as Cesium.ImageryProvider)
  viewer.imageryLayers.add(layer, 0)
  return { layer, googleProvider }
}

/**
 * Adds Cesium Ion's default imagery (asset 2, Bing Maps Aerial) as the base layer.
 */
async function addBingLayer(viewer: Cesium.Viewer): Promise<Cesium.ImageryLayer> {
  const layer = await Cesium.ImageryLayer.fromProviderAsync(Cesium.IonImageryProvider.fromAssetId(2))
  viewer.imageryLayers.add(layer, 0)
  return layer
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
  const currentProviderRef = useRef<string | null>(null)
  const isInitializedRef = useRef(false)
  const beginCopyrightSwitch = useGoogleCopyright(viewer, isInset)

  // Get adjustments for current provider
  const currentAdjustments = provider === 'google' ? googleAdjustments : cesiumAdjustments

  // Effect for provider switching (creates new layer)
  useEffect(() => {
    if (!viewer || viewer.isDestroyed()) return

    // Skip if provider hasn't changed
    if (currentProviderRef.current === provider && isInitializedRef.current) {
      return
    }

    // For Google Maps, require an API key
    if (provider === 'google' && !googleMapsApiKey) {
      console.warn('[useImageryProvider] Google Maps selected but no API key provided')
      return
    }

    // For Cesium, require Ion token
    if (provider === 'cesium' && !cesiumIonToken) {
      console.warn('[useImageryProvider] Cesium Ion selected but no token provided')
      return
    }

    const showGoogleCopyright = beginCopyrightSwitch()

    const updateImageryProvider = async () => {
      try {
        const imageryLayers = viewer.imageryLayers

        // Remove existing base layer if present
        if (imageryLayers.length > 0) {
          imageryLayers.remove(imageryLayers.get(0), true)
        }

        let newLayer: Cesium.ImageryLayer

        if (provider === 'google') {
          const google = await addGoogleLayer(viewer, googleMapsApiKey)
          newLayer = google.layer
          showGoogleCopyright(google.googleProvider)
          console.log('[useImageryProvider] Switched to Google Maps satellite imagery')
        } else {
          newLayer = await addBingLayer(viewer)
          console.log('[useImageryProvider] Switched to Cesium Ion (Bing Maps)')
        }

        // Apply color adjustments for this provider
        const adjustments = provider === 'google' ? googleAdjustments : cesiumAdjustments
        applyAdjustments(newLayer, adjustments ?? DEFAULT_IMAGERY_ADJUSTMENTS)
        console.log('[useImageryProvider] Applied adjustments:', adjustments)

        currentProviderRef.current = provider
        isInitializedRef.current = true
      } catch (error) {
        console.error('[useImageryProvider] Failed to switch imagery provider:', error)
        // If Google fails, try falling back to Cesium Ion
        if (provider === 'google') {
          console.log('[useImageryProvider] Falling back to Cesium Ion')
          try {
            const fallbackLayer = await addBingLayer(viewer)
            // Apply cesium adjustments for fallback
            applyAdjustments(fallbackLayer, cesiumAdjustments ?? DEFAULT_IMAGERY_ADJUSTMENTS)
            currentProviderRef.current = 'cesium'
            isInitializedRef.current = true
          } catch (fallbackError) {
            console.error('[useImageryProvider] Fallback to Cesium Ion also failed:', fallbackError)
          }
        }
      }
    }

    updateImageryProvider()
  }, [viewer, provider, googleMapsApiKey, cesiumIonToken, cesiumAdjustments, googleAdjustments, beginCopyrightSwitch])

  // Effect for adjustment changes (updates existing layer without recreating)
  useEffect(() => {
    if (!viewer || viewer.isDestroyed() || !isInitializedRef.current) return

    const imageryLayers = viewer.imageryLayers
    if (imageryLayers.length === 0) return

    const baseLayer = imageryLayers.get(0)
    if (!baseLayer) return

    // Apply adjustments to existing layer
    applyAdjustments(baseLayer, currentAdjustments ?? DEFAULT_IMAGERY_ADJUSTMENTS)
    console.log('[useImageryProvider] Updated adjustments:', currentAdjustments)
  }, [viewer, currentAdjustments])

  // Cleanup: no action needed, viewer destruction handles layer cleanup
}
