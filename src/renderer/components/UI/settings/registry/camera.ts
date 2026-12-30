import { KeyboardShortcutsPanel } from '@/components/UI/settings/panels/KeyboardShortcutsPanel'
import { deviceSetting } from '@/components/UI/settings/registry/defineSetting'
import type { DeviceSetting, SettingInfo, SettingSection } from '@/components/UI/settings/registry/types'
import { type CameraSettings, DEFAULT_SETTINGS } from '@/types/settings'

type InvertKey = Extract<keyof CameraSettings, `${string}Invert`>

const DEFAULT_CAMERA = DEFAULT_SETTINGS.camera

/** The row of one input's two inverted axes; an install that has none stored counts as the default */
function invertAxes(info: SettingInfo, key: InvertKey): DeviceSetting {
  return deviceSetting({
    ...info,
    fileKeys: [`camera.${key}.invertX`, `camera.${key}.invertY`],
    keywords: ['invert', 'flip', 'reverse', 'axis', 'x', 'y', 'heading', 'pitch', ...(info.keywords ?? [])],
    get: (settings) => settings.camera[key] ?? DEFAULT_CAMERA[key],
    set: (store, axes) => store.updateCameraSettings({ [key]: axes }),
    control: { kind: 'axes' },
  })
}

export const CAMERA_SECTIONS: readonly SettingSection[] = [
  {
    title: 'Camera',
    items: [
      deviceSetting({
        id: 'camera.camera.mouseSensitivity',
        fileKeys: ['camera.mouseSensitivity'],
        label: 'Mouse sensitivity',
        hint: 'How fast a right-click drag turns the camera.',
        keywords: ['look', 'drag', 'fast', 'slow'],
        get: (settings) => settings.camera.mouseSensitivity,
        set: (store, mouseSensitivity) => store.updateCameraSettings({ mouseSensitivity }),
        control: { kind: 'slider', min: 0.1, max: 2, step: 0.1 },
      }),
      deviceSetting({
        id: 'camera.camera.joystickSensitivity',
        fileKeys: ['camera.joystickSensitivity'],
        label: 'Joystick sensitivity',
        hint: 'How fast the on-screen joystick moves the camera on touch devices.',
        keywords: ['touch', 'ipad', 'virtual', 'speed'],
        get: (settings) => settings.camera.joystickSensitivity,
        set: (store, joystickSensitivity) => store.updateCameraSettings({ joystickSensitivity }),
        control: { kind: 'slider', min: 1, max: 10, step: 1 },
      }),
      deviceSetting({
        id: 'camera.camera.lag',
        fileKeys: ['camera.orbitCameraLag'],
        label: 'Orbit camera lag',
        hint:
          'How far the orbit camera trails behind the turns, climbs and descents of the aircraft. 0% is locked to it; ' +
          'higher feels like a chase camera.',
        keywords: ['orbit', 'follow', 'smooth', 'cinematic'],
        get: (settings) => settings.camera.orbitCameraLag ?? DEFAULT_CAMERA.orbitCameraLag,
        set: (store, orbitCameraLag) => store.updateCameraSettings({ orbitCameraLag }),
        control: { kind: 'slider', min: 0, max: 100, step: 1, unit: '%' },
      }),
    ],
  },
  {
    title: 'Invert axes',
    items: [
      invertAxes({ id: 'camera.invert.mouse', label: 'Mouse', keywords: ['drag', 'rotation'] }, 'mouseInvert'),
      invertAxes(
        {
          id: 'camera.invert.mouseOrbit',
          label: 'Mouse, orbit mode',
          keywords: ['drag', 'rotation'],
        },
        'mouseOrbitInvert',
      ),
      invertAxes(
        {
          id: 'camera.invert.touch',
          label: 'Touch',
          hint: 'For a one-finger drag.',
          keywords: ['rotation'],
        },
        'touchInvert',
      ),
      invertAxes(
        {
          id: 'camera.invert.touchOrbit',
          label: 'Touch, orbit mode',
          hint: 'For a one-finger drag.',
        },
        'touchOrbitInvert',
      ),
      invertAxes({ id: 'camera.invert.arrowKeys', label: 'Arrow keys' }, 'keyboardInvert'),
      invertAxes(
        {
          id: 'camera.invert.arrowKeysOrbit',
          label: 'Arrow keys, orbit mode',
        },
        'keyboardOrbitInvert',
      ),
      deviceSetting({
        id: 'camera.invert.wheelZoom',
        fileKeys: ['camera.invertWheelZoom'],
        label: 'Invert wheel zoom',
        keywords: ['scroll', 'flip'],
        get: (settings) => settings.camera.invertWheelZoom ?? DEFAULT_CAMERA.invertWheelZoom,
        set: (store, invertWheelZoom) => store.updateCameraSettings({ invertWheelZoom }),
        control: { kind: 'toggle' },
      }),
    ],
  },
  {
    title: 'Keyboard',
    items: [
      {
        kind: 'panel',
        id: 'camera.keyboard.shortcuts',
        label: 'Keyboard shortcuts',
        keywords: ['keys', 'cheatsheet', 'hotkeys', 'mouse'],
        Component: KeyboardShortcutsPanel,
      },
    ],
  },
]
