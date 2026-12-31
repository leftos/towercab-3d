import { Cartesian2, type Viewer } from 'cesium'
import { useEffect } from 'react'
import { pressBinoculars, releaseBinoculars } from '@/stores/binocularPress'
import { useBinocularStore } from '@/stores/binocularStore'
import { useViewportStore } from '@/stores/viewportStore'

const isBinocularKey = (event: KeyboardEvent) => event.key.toLowerCase() === 'b'

/** Whether a key let go is the one that went down, whose character a modifier may have changed since */
function isSameKey(event: KeyboardEvent, code: string): boolean {
  // The keyboards on some screens give no code
  return code ? event.code === code : isBinocularKey(event)
}

export function isTyping(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement
  )
}

/**
 * The B key: held it zooms until it is let go, tapped it keeps the zoom until the next tap. The zoom aims at
 * the point under the mouse pointer unless an aircraft is followed.
 *
 * Only the press is refused while something else has the keys. The release and the loss of the focus always
 * count, so no menu can leave a held zoom open.
 *
 * @param viewer - The Cesium viewer
 * @param viewportId - The view of this window
 * @param isInputEnabled - False in an inset that is not activated
 */
export function useBinocularKeys(viewer: Viewer | null, viewportId: string, isInputEnabled: boolean): void {
  useEffect(() => {
    if (!isInputEnabled || !viewer || viewer.isDestroyed()) return
    const { canvas } = viewer
    let pointer: Cartesian2 | null = null
    /** The key that went down last, and the opening it was for */
    let pressed: { code: string; opening: number } | null = null

    const onPointerMove = (event: PointerEvent) => {
      pointer = event.pointerType === 'touch' ? null : new Cartesian2(event.offsetX, event.offsetY)
    }
    const onPointerLeave = () => {
      pointer = null
    }
    const directionUnderPointer = () => (pointer ? (viewer.camera.getPickRay(pointer)?.direction ?? null) : null)

    const onKeyDown = (event: KeyboardEvent) => {
      if (!isBinocularKey(event) || event.repeat || event.ctrlKey || event.metaKey || event.altKey) return
      if (isTyping(event.target) || useViewportStore.getState().activeViewportId !== viewportId) return
      pressBinoculars(viewportId, event.timeStamp, directionUnderPointer)
      pressed = { code: event.code, opening: useBinocularStore.getState().opening }
    }
    const onKeyUp = (event: KeyboardEvent) => {
      if (!pressed || !isSameKey(event, pressed.code)) return
      if (useBinocularStore.getState().opening === pressed.opening) releaseBinoculars(event.timeStamp)
      pressed = null
    }
    const onBlur = () => useBinocularStore.getState().close()

    canvas.addEventListener('pointermove', onPointerMove)
    canvas.addEventListener('pointerleave', onPointerLeave)
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onKeyUp)
    window.addEventListener('blur', onBlur)
    return () => {
      canvas.removeEventListener('pointermove', onPointerMove)
      canvas.removeEventListener('pointerleave', onPointerLeave)
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onKeyUp)
      window.removeEventListener('blur', onBlur)
    }
  }, [viewer, viewportId, isInputEnabled])
}
