/**
 * Which OSM buildings an airport's scenery hides.
 */

import type { LoadedScenery, LoadedSceneryModel, OsmBuildingPart } from '@/types/mod'

function loadedModels({ models }: LoadedScenery, loadedModelKeys: ReadonlySet<string>): readonly LoadedSceneryModel[] {
  return models.filter((model) => loadedModelKeys.has(model.key))
}

/**
 * The OSM buildings to hide for the scenery as it stands.
 *
 * What the scenery removes is hidden as soon as the scenery is drawn.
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
  const loaded = loadedModels(scenery, loadedModelKeys)
  return new Set([...scenery.removesKeys, ...loaded.flatMap((model) => model.replacesKeys)])
}

/**
 * The parts of OSM buildings to hide for the scenery as it stands: those a model replaces, only while that model can
 * draw. The parameters are those of `hiddenBuildingKeys`.
 *
 * @returns The parts as `setHiddenBuildingParts` takes them
 */
export function hiddenBuildingParts(
  scenery: LoadedScenery | null,
  drawn: boolean,
  loadedModelKeys: ReadonlySet<string>,
): OsmBuildingPart[] {
  if (!scenery || !drawn) return []
  return loadedModels(scenery, loadedModelKeys).flatMap((model) => model.replacesParts ?? [])
}
