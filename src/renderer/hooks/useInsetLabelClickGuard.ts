import { useEffect } from 'react'
import { useDatablockPositionStore } from '@/stores/datablockPositionStore'
import { useMeasureStore } from '@/stores/measureStore'

type SendToIframe = (type: string, payload?: unknown) => void

function labelClicksTaken(): boolean {
  return useMeasureStore.getState().isActive || useDatablockPositionStore.getState().pendingDirection !== null
}

/**
 * Tells an inset whether its labels take no clicks, because the main window is measuring or
 * waiting for a label direction. Those tools live in the main window's stores, which an inset
 * cannot see.
 *
 * The current value is sent once the inset is ready, then only when it changes; listening stops
 * when this viewport unmounts.
 */
export function useInsetLabelClickGuard(isInsetReady: boolean, sendToIframe: SendToIframe): void {
  useEffect(() => {
    if (!isInsetReady) return

    let taken = labelClicksTaken()
    sendToIframe('set-label-clicks-taken', { taken })

    const report = () => {
      const next = labelClicksTaken()
      if (next === taken) return
      taken = next
      sendToIframe('set-label-clicks-taken', { taken })
    }

    const stopWatchingMeasure = useMeasureStore.subscribe(report)
    const stopWatchingPosition = useDatablockPositionStore.subscribe(report)
    return () => {
      stopWatchingMeasure()
      stopWatchingPosition()
    }
  }, [isInsetReady, sendToIframe])
}
