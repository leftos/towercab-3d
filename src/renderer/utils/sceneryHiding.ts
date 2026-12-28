/**
 * Which OSM buildings an airport's scenery hides.
 */

import type { LoadedScenery } from '@/types/mod'

/**
 * The OSM buildings to hide for the scenery as it stands.
 *
 * What the scenery removes, or a tower mod stands in for, is hidden as soon as the scenery is drawn.
 * What a model replaces is hidden only while that model can draw, so a model that is loading or
 * failed leaves no hole.
 *
 * @param scenery - The airport's scenery, or null without any
 * @param drawn - Whether this viewport draws the scenery, or its tower and cab alone
 * @param loadedModelKeys - Keys of the scenery's models that can draw
 * @returns Element keys (`w123`, `r456`) as `setHiddenBuildings` takes them
 */
export function hiddenBuildingKeys(
  scenery: LoadedScenery | null,
  drawn: boolean,
  loadedModelKeys: ReadonlySet<string>,
): Set<string> {
  if (!scenery || !drawn) return new Set()
  const loaded = scenery.models.filter((model) => loadedModelKeys.has(model.key))
  return new Set([
    ...scenery.removesKeys,
    ...scenery.replacedByTowerMod,
    ...loaded.flatMap((model) => model.replacesKeys),
  ])
}
