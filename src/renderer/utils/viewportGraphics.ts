import type { CesiumViewerSettings } from '@/hooks/useCesiumViewer'
import type { InsetMsaaPreset } from '@/types'

/** Graphics flags resolved for one viewport (main or inset). */
export interface ViewportGraphics {
  msaaSamples: number
  fxaa: boolean
  hdr: boolean
  ambientOcclusion: boolean
  preloadTiles: boolean
  outlines: boolean
}

type ViewportGraphicsSettings = Pick<
  CesiumViewerSettings,
  'msaaSamples' | 'enableFxaa' | 'enableHdr' | 'enableAmbientOcclusion' | 'enableAircraftSilhouettes' | 'insetGraphics'
>

function insetMsaaSamples(preset: InsetMsaaPreset, mainMsaaSamples: number): number {
  switch (preset) {
    case 'low':
      return 2
    case 'medium':
      return 4
    case 'match':
      return mainMsaaSamples
  }
}

/**
 * Resolves the graphics flags one viewport uses from the shared app settings.
 *
 * @param settings - Graphics settings fields the viewports read
 * @param isInset - Whether this viewport is an inset
 * @returns The resolved flags for the viewport
 */
export function resolveViewportGraphics(settings: ViewportGraphicsSettings, isInset: boolean): ViewportGraphics {
  const { insetGraphics } = settings
  return {
    msaaSamples: isInset ? insetMsaaSamples(insetGraphics.msaa, settings.msaaSamples) : settings.msaaSamples,
    fxaa: settings.enableFxaa,
    hdr: settings.enableHdr,
    ambientOcclusion: settings.enableAmbientOcclusion,
    preloadTiles: isInset ? insetGraphics.preloadTiles : true,
    outlines: settings.enableAircraftSilhouettes && (!isInset || insetGraphics.silhouettes),
  }
}
