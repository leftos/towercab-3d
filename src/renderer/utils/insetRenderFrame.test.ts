import { describe, expect, it } from 'vitest'
import { renderInsetFrame } from '@/utils/insetRenderFrame'

/** A scene in request-render mode whose camera never moves: it draws only when a frame was asked for. */
function createStillScene() {
  let requested = false
  let draws = 0
  return {
    requestRender: () => {
      requested = true
    },
    render: () => {
      if (!requested) return
      requested = false
      draws++
    },
    drawCount: () => draws,
  }
}

describe('renderInsetFrame', () => {
  it('draws on every tick with a still camera', () => {
    const scene = createStillScene()
    for (let tick = 0; tick < 5; tick++) renderInsetFrame(scene)
    expect(scene.drawCount()).toBe(5)
  })
})
