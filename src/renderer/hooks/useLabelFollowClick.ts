import * as Cesium from 'cesium'
import { useEffect } from 'react'
import { useDatablockPositionStore } from '@/stores/datablockPositionStore'
import { useViewportStore } from '@/stores/viewportStore'

function followLabelAt(position: Cesium.Cartesian2): void {
  const callsign = useDatablockPositionStore.getState().findLabelAtPosition(position.x, position.y)
  if (!callsign) return
  const viewports = useViewportStore.getState()
  if (viewports.getActiveViewport()?.cameraState.followingCallsign === callsign) return
  viewports.followAircraft(callsign)
}

/**
 * Follows the aircraft whose datablock is clicked, or tapped with one finger.
 *
 * Clicks belong to the measuring tool while it is active, and to moving a label while a direction is
 * pending. The label-moving handler sits on the same canvas and clears the pending direction during
 * its own click, so an action that checked it then would follow the aircraft whose label was just
 * moved. The handler is therefore attached only when neither is active, as of the last render. An
 * inset is told when the main window's measuring tool or pending direction takes the clicks.
 *
 * @param viewer - The Cesium viewer, or null before it exists.
 * @param areClicksTaken - Whether clicks belong to the measuring tool or a pending label direction.
 */
export function useLabelFollowClick(viewer: Cesium.Viewer | null, areClicksTaken: boolean): void {
  const pendingDirection = useDatablockPositionStore((state) => state.pendingDirection)
  const takesClicks = !areClicksTaken && pendingDirection === null

  useEffect(() => {
    if (!viewer || viewer.isDestroyed() || !takesClicks) return

    const handler = new Cesium.ScreenSpaceEventHandler(viewer.scene.canvas)
    handler.setInputAction(
      (click: { position: Cesium.Cartesian2 }) => followLabelAt(click.position),
      Cesium.ScreenSpaceEventType.LEFT_CLICK,
    )

    return () => handler.destroy()
  }, [viewer, takesClicks])
}
