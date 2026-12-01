# TC3D-433 mock: on-screen map credits (settled)

Question: where and how should the main view show the map providers' required credits (research: `docs/research/2026-12-01-map-provider-attribution.md`)?

- Lane a: Cesium's credit display restyled in the bottom-left corner above the controls bar (overlapped the vNAS and WX buttons).
- Lane b: the same display as a compact one-line strip in the bottom-right corner, logos 16 px, text 11 px, the "Data attribution" link kept.

Answer (owner): lane b, in the main view only; insets show none; ion's own attributions stay exactly as Cesium serves them. Recorded on TC3D-433.

Rebuild: `RECIPE.md` beside this file (driver scripts and commands) with `prototype.patch`; the stills were never committed.
