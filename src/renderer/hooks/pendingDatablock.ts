import { useDatablockPositionStore } from '@/stores/datablockPositionStore'
import { useUIFeedbackStore } from '@/stores/uiFeedbackStore'

/** Cancels, at an Escape press, a datablock position that waits for its aircraft, and says whether there was one */
export function cancelPendingDatablock(): boolean {
  const { pendingDirection, setPendingDirection } = useDatablockPositionStore.getState()
  if (!pendingDirection) return false
  setPendingDirection(null)
  useUIFeedbackStore.getState().showFeedback('Datablocks not moved', 'error')
  return true
}
