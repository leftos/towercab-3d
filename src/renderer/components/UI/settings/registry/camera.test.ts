import { describe, expect, it } from 'vitest'
import { CAMERA_SECTIONS } from '@/components/UI/settings/registry/camera'

describe('the Camera & Input page', () => {
  it('has its sections, rows and panel in order', () => {
    expect(CAMERA_SECTIONS.map(({ title, items }) => [title, items.map((item) => item.id)])).toEqual([
      ['Camera', ['camera.camera.mouseSensitivity', 'camera.camera.joystickSensitivity', 'camera.camera.lag']],
      [
        'Invert axes',
        [
          'camera.invert.mouse',
          'camera.invert.mouseOrbit',
          'camera.invert.touch',
          'camera.invert.touchOrbit',
          'camera.invert.arrowKeys',
          'camera.invert.arrowKeysOrbit',
          'camera.invert.wheelZoom',
        ],
      ],
      ['Keyboard', ['camera.keyboard.shortcuts']],
    ])
  })
})
