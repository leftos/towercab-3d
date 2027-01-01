/**
 * Subscribers told when a view is about to be put back to a default, its place or the cab, whether or not that
 * changes anything. The binoculars end on it before the camera state is written.
 *
 * The module imports nothing, as the stores import each other in a circle.
 */
type ViewResetListener = (viewportId: string) => void
const viewResetListeners = new Set<ViewResetListener>()

/** @returns Stops the listening */
export function onViewReset(listener: ViewResetListener): () => void {
  viewResetListeners.add(listener)
  return () => {
    viewResetListeners.delete(listener)
  }
}

export function tellViewReset(viewportId: string): void {
  for (const listener of viewResetListeners) listener(viewportId)
}

/** Subscribers told when a bookmark, a reset or Back to Cab gives a view a new camera, before it is written */
const viewSetListeners = new Set<ViewResetListener>()

/** @returns Stops the listening */
export function onViewSet(listener: ViewResetListener): () => void {
  viewSetListeners.add(listener)
  return () => {
    viewSetListeners.delete(listener)
  }
}

export function tellViewSet(viewportId: string): void {
  for (const listener of viewSetListeners) listener(viewportId)
}
