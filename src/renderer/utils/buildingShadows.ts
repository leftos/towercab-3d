/** What the Building Shadows setting reads from stored and exported values, and from the switch it replaced. */

import { DEFAULT_SETTINGS } from '@/types/settings'

/** The setting's value for the older switch; anything but on and off stays as it is, for the caller to refuse */
function fromSwitch(aircraftShadowsOnly: unknown): unknown {
  return typeof aircraftShadowsOnly === 'boolean' ? !aircraftShadowsOnly : aircraftShadowsOnly
}

/**
 * A stored or exported graphics group with the older switch `aircraftShadowsOnly` turned into `buildingShadows`,
 * its opposite.
 *
 * @param graphics - The group, of any version and any shape
 * @returns The same object when it has no old switch, otherwise a copy without it; a `buildingShadows` beside it wins
 */
export function withBuildingShadows(graphics: object | null | undefined): Record<string, unknown> | null | undefined {
  const group = graphics as Record<string, unknown> | null | undefined
  if (typeof group !== 'object' || group === null || !('aircraftShadowsOnly' in group)) return group
  const { aircraftShadowsOnly, ...rest } = group
  return 'buildingShadows' in rest ? rest : { ...rest, buildingShadows: fromSwitch(aircraftShadowsOnly) }
}

/** The graphics values with the default for a Building Shadows value that is neither on nor off */
export function checkedBuildingShadows<T extends { buildingShadows?: unknown }>(
  graphics: T,
): T & { buildingShadows: boolean } {
  const { buildingShadows } = graphics
  const isSwitch = typeof buildingShadows === 'boolean'
  return { ...graphics, buildingShadows: isSwitch ? buildingShadows : DEFAULT_SETTINGS.graphics.buildingShadows }
}

/**
 * The Building Shadows value for the older switch of a flat state: the default for a missing one. A value that was
 * neither on nor off is passed on as it is, for the caller to replace or an import to refuse.
 */
export function flatBuildingShadows(aircraftShadowsOnly: unknown): boolean {
  return (fromSwitch(aircraftShadowsOnly) ?? DEFAULT_SETTINGS.graphics.buildingShadows) as boolean
}
