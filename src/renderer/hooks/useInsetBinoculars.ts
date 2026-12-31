import { type RefObject, useEffect } from 'react'
import { isFreshEscape } from '@/components/UI/settings/drawerRules'
import { isBookmarkLoaded } from '@/hooks/binocularEnds'
import { cancelPendingDatablock } from '@/hooks/pendingDatablock'
import { isTyping } from '@/hooks/useBinocularKeys'
import { type BinocularRequest, isZoomed, useBinocularStore } from '@/stores/binocularStore'
import { useUIFeedbackStore } from '@/stores/uiFeedbackStore'
import { useViewportStore } from '@/stores/viewportStore'
import { onViewReset } from '@/stores/viewResets'

type SendToIframe = (type: string, payload?: unknown) => void

/** Reads what the main window asks of an inset's binoculars, null when it makes no sense */
export function readBinocularRequest(payload: unknown): BinocularRequest | null {
  if (typeof payload !== 'object' || payload === null) return null
  const { action, at, factor } = payload as Record<string, unknown>
  if (action === 'close') return { action }
  if ((action === 'press' || action === 'release') && typeof at === 'number') return { action, at }
  if (action === 'strength' && typeof factor === 'number' && factor > 0) return { action, factor }
  return null
}

/**
 * Watches this window's own keys and focus while it has the keys and an inset is zoomed from its touch button.
 * That inset hears neither the Escape nor the loss of the focus.
 *
 * @param isHere - Whether the zoomed inset is the one of this watch
 * @param iframeRef - The inset's frame, which may take the focus
 * @param close - Closes its zoom
 * @returns Stops the watch
 */
function watchMainWindow(
  isHere: () => boolean,
  iframeRef: RefObject<HTMLIFrameElement | null>,
  close: () => void,
): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined
  const onBlur = () => {
    clearTimeout(timer)
    // Some browsers name the frame that took the focus only after the event
    timer = setTimeout(() => {
      if (document.activeElement !== iframeRef.current) close()
    })
  }
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== 'Escape' || !isFreshEscape(event) || !isHere()) return
    if (isTyping(event.target) || useUIFeedbackStore.getState().isInputBlocked()) return
    if (!cancelPendingDatablock()) close()
  }
  window.addEventListener('blur', onBlur)
  window.addEventListener('keydown', onKeyDown)
  return () => {
    clearTimeout(timer)
    window.removeEventListener('blur', onBlur)
    window.removeEventListener('keydown', onKeyDown)
  }
}

/**
 * The main window's side of an inset's binoculars: sends the inset what the touch buttons ask of it, and
 * closes its zoom at what the inset cannot see: a menu opened, a bookmark loaded, the view put back to a default,
 * and Escape or the loss of the focus while this window has the keys.
 *
 * @param viewportId - The inset's view
 * @param isInsetReady - Whether the inset listens
 * @param sendToIframe - Posts a message to it
 * @param iframeRef - Its frame
 */
export function useInsetBinoculars(
  viewportId: string,
  isInsetReady: boolean,
  sendToIframe: SendToIframe,
  iframeRef: RefObject<HTMLIFrameElement | null>,
): void {
  useEffect(() => {
    if (!isInsetReady) return
    const send = (request: BinocularRequest) => sendToIframe('binoculars', request)
    const isHere = () => useBinocularStore.getState().zoomedInset === viewportId
    const close = () => {
      if (isHere()) send({ action: 'close' })
    }
    const stops = [
      useBinocularStore.subscribe(({ insetRequest }, previous) => {
        if (insetRequest === previous.insetRequest || insetRequest?.viewportId !== viewportId) return
        send(insetRequest.request)
      }),
      useUIFeedbackStore.subscribe((state, previous) => {
        const isScreenOpened = state.barScreen !== null && state.barScreen !== previous.barScreen
        if (isScreenOpened || state.isInputBlocked()) close()
      }),
      useViewportStore.subscribe((state, previous) => {
        if (isBookmarkLoaded(state, previous, viewportId)) close()
      }),
      onViewReset((resetViewportId) => {
        if (resetViewportId === viewportId) close()
      }),
      watchMainWindow(isHere, iframeRef, close),
    ]
    return () => {
      for (const stop of stops) stop()
      useBinocularStore.getState().reportInset(viewportId, false)
    }
  }, [viewportId, isInsetReady, sendToIframe, iframeRef])
}

/**
 * The inset's side: tells the main window whether this view is zoomed, at first and at each change.
 *
 * @param report - Takes the news
 */
export function useBinocularReport(report: (isInsetZoomed: boolean) => void): void {
  useEffect(() => {
    let isReported = isZoomed(useBinocularStore.getState())
    report(isReported)
    return useBinocularStore.subscribe((state) => {
      if (isZoomed(state) === isReported) return
      isReported = !isReported
      report(isReported)
    })
  }, [report])
}
