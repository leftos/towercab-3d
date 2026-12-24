import type { DatablockLayer } from '@/hooks/useDatablockLayer'

export interface EmptyLabelDrawer {
  /**
   * On a frame without a reference position, draws the empty list once, clearing the labels and
   * their click areas; later frames of the same state leave the layer alone until armed again.
   */
  clearIfMissingReference: (layer: DatablockLayer | null) => void
  /** On a frame with a reference position, so the next frame without one clears the labels again. */
  arm: () => void
}

/**
 * Clears the labels from the layer when there is no reference position to place them against.
 *
 * Without a reference position `updateLabels` draws nothing, so the last picture would stay on
 * the globe and stay clickable. Drawing the empty list once removes it, and the clear is armed
 * again by the next draw that has a reference position.
 */
export function createEmptyLabelDrawer(): EmptyLabelDrawer {
  let cleared = false
  return {
    clearIfMissingReference(layer) {
      if (!layer || cleared) return
      cleared = true
      layer.draw([])
    },
    arm() {
      cleared = false
    },
  }
}
