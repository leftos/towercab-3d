---
paths:
  - "src/renderer/hooks/useTouchInput.ts"
  - "src/renderer/**/TouchControls.tsx"
---

# Touch gestures

TowerCab 3D replaces Cesium's default touch handling: `useTouchInput.ts` registers its own `PINCH_START` / `PINCH_MOVE` / `PINCH_END` and single-finger handlers on `ScreenSpaceEventHandler`, so Cesium's stock pinch-to-zoom and pinch-tilt are not active. This table is the gesture-to-action map:

| Gesture | Tower follow | Orbit follow | 3D free | Top-down |
|---------|--------------|--------------|---------|----------|
| One-finger drag | Heading + pitch | Orbit heading + pitch | Heading + pitch | Pan (screen-space, scaled by altitude) |
| Two-finger pinch (distance) | Adjust follow zoom | Adjust orbit distance | Adjust FOV | Adjust altitude |
| Two-finger twist (angle) | Twist/rotate vertical axis | Twist/rotate vertical axis | Twist/rotate vertical axis | Rotate map |

A single-finger drag must move 15 px before it breaks tower follow, so a small accidental drag does not kick the camera out of follow mode. The on-screen joystick, separate from these gestures, is documented in `TouchControls.tsx`.
