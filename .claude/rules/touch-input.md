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

While the binoculars are open ("Binoculars" in `docs/architecture/camera-and-viewports.md`), a one-finger drag moves the zoom's aim (nothing with a followed aircraft), a pinch changes its strength and a twist does nothing. A gesture they took never moves the view or breaks a follow, also after they close (`createBinocularGesture`).

The binocular button (`BinocularButton.tsx`) and the + and - buttons answer pointer events, so one tap is one step; a `click` counts only when it comes alone (`event.detail === 0`, a keyboard or screen reader).

They keep the focus where it is (`preventDefault` on the press), since a zoomed inset that loses it closes its zoom. A cancelled pointer ends a hold of the binocular button and never counts as a tap.

While zoomed, + and - change the strength, and a joystick push moves nothing until it is let go.

A single-finger drag must move 15 px before it breaks tower follow, so a small accidental drag does not kick the camera out of follow mode. The on-screen joystick, separate from these gestures, is documented in `TouchControls.tsx`.
