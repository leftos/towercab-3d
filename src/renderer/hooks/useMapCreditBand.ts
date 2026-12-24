import type { Viewer } from 'cesium'
import { useEffect } from 'react'

/** Window event sent after --map-credits-h changes, for code that reads the token instead of using it in CSS. */
export const MAP_CREDIT_BAND_EVENT = 'map-credit-band'

const BAND_PROPERTY = '--map-credits-h'

/** Space kept beside the strip's own height: 4 px below it (the padding in CesiumViewer.css) and 5 px above. */
const BAND_MARGIN_PX = 9

/**
 * Keeps the --map-credits-h token equal to the credit strip's height plus its margin.
 *
 * The strip wraps, and how many lines it takes depends on the window and on the text the map providers send, so
 * only a measurement gives the height.
 *
 * @param strip the main viewer's credit strip.
 * @returns a function that stops observing and gives the token back its stylesheet value.
 */
export function observeMapCreditBand(strip: HTMLElement): () => void {
  const rootStyle = document.documentElement.style
  let written = ''

  const observer = new ResizeObserver((entries) => {
    const height = entries[entries.length - 1]?.borderBoxSize[0]?.blockSize
    if (height === undefined) return

    // Rounded up, since readers of the token parse whole pixels
    const band = `${Math.ceil(height + BAND_MARGIN_PX)}px`
    if (band === written) return
    written = band
    rootStyle.setProperty(BAND_PROPERTY, band)
    window.dispatchEvent(new Event(MAP_CREDIT_BAND_EVENT))
  })
  observer.observe(strip, { box: 'border-box' })

  return () => {
    observer.disconnect()
    rootStyle.removeProperty(BAND_PROPERTY)
  }
}

/**
 * Makes the layout above the controls bar follow the height of the main viewer's credit strip.
 *
 * @param viewer the main viewer, or null while there is none and for an inset, which shows no strip.
 */
export function useMapCreditBand(viewer: Viewer | null): void {
  useEffect(() => {
    if (!viewer || viewer.isDestroyed()) return
    return observeMapCreditBand(viewer.creditDisplay.container)
  }, [viewer])
}
