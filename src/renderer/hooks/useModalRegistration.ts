import { useEffect } from 'react'
import { useUIFeedbackStore } from '@/stores/uiFeedbackStore'

/**
 * Puts a mounted modal on the modal stack, which blocks the camera and app shortcuts under it, and closes it on
 * Escape. For a modal that is mounted only while it is open.
 */
export function useModalRegistration(onClose: () => void): void {
  useEffect(() => {
    const { pushModal, popModal } = useUIFeedbackStore.getState()
    pushModal()
    return popModal
  }, [])

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [onClose])
}
