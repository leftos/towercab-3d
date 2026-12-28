/** What the 3D Buildings setting means: its values, the switch it replaced, and what each viewport draws. */

import type { Buildings3D } from '@/types/settings'

/** Whether a stored or imported value is one the setting can have */
export function isBuildings3D(value: unknown): value is Buildings3D {
  return value === 'all' || value === 'cab' || value === 'off'
}

/** The setting's value for the older on/off switch; anything but on and off stays as it is, for the caller to refuse */
function fromSwitch(show3DBuildings: unknown): unknown {
  if (show3DBuildings === true) return 'all'
  if (show3DBuildings === false) return 'off'
  return show3DBuildings
}

/**
 * A stored or exported cesium group with the older on/off switch `show3DBuildings` turned into `buildings3D`.
 *
 * @param cesium - The group, of any version and any shape
 * @returns The same object when it has no old switch, otherwise a copy without it; a `buildings3D` beside it wins
 */
export function withBuildings3D(cesium: object | null | undefined): Record<string, unknown> | null | undefined {
  const group = cesium as Record<string, unknown> | null | undefined
  if (typeof group !== 'object' || group === null || !('show3DBuildings' in group)) return group
  const { show3DBuildings, ...rest } = group
  return 'buildings3D' in rest ? rest : { ...rest, buildings3D: fromSwitch(show3DBuildings) }
}

/**
 * What one viewport draws of the 3D buildings. An inset draws all of them or none, so it never draws the tower alone.
 *
 * @param mode - The 3D Buildings setting
 * @param isInset - Whether the viewport is an inset
 * @param insetBuildings - Whether insets draw buildings too
 * @returns What this viewport draws
 */
export function buildingsInView(mode: Buildings3D, isInset: boolean, insetBuildings: boolean): Buildings3D {
  if (!isInset) return mode
  return mode === 'all' && insetBuildings ? 'all' : 'off'
}
