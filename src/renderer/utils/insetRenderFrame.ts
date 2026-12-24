import type { Scene } from 'cesium'

/**
 * Draws one frame of an inset viewport, whether or not Cesium saw anything change.
 *
 * Inset viewers run in request-render mode, where `render()` skips a frame nobody asked for, and aircraft,
 * labels and weather change without asking. The frame is therefore requested first.
 *
 * @param scene - The inset viewer's scene.
 */
export function renderInsetFrame(scene: Pick<Scene, 'render' | 'requestRender'>): void {
  scene.requestRender()
  scene.render()
}
