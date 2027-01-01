/**
 * What is drawn of a scenery mod's parsed manifest, and how a mod that holds only a tower cab is combined with others.
 */

import type { LoadedScenery, SceneryModManifest } from '@/types/mod'
import { osmBuildingKeys, osmBuildingPart } from '@/utils/sceneryManifest'
import { type DiscoveredMod, joinPath } from '@/utils/tauriApi'

/** A scenery mod's models and camera, with the URLs and keys drawing them needs */
export function resolveScenery(
  manifest: SceneryModManifest,
  modInfo: Pick<DiscoveredMod, 'id' | 'path' | 'official'>,
): LoadedScenery {
  const models = manifest.models.map((model) => ({
    id: model.id,
    modId: modInfo.id,
    key: `${modInfo.id}/${model.id}`,
    isTower: model.role === 'tower',
    isCab: model.role === 'cab',
    // Use joinPath to handle OS-specific separators for Tauri asset protocol
    modelUrl: joinPath(modInfo.path, model.modelFile),
    ...model.position,
    scale: model.scale,
    replacesKeys: osmBuildingKeys(model.replaces),
    ...(model.replacesParts && { replacesParts: model.replacesParts.map(osmBuildingPart) }),
    ...(model.flashingLight && { flashingLight: model.flashingLight }),
    ...(model.takesSnow !== undefined && { takesSnow: model.takesSnow }),
  }))
  const groundModel = models.find((model) => model.isTower) ?? models.find((model) => model.isCab)
  return {
    icao: manifest.airport,
    modId: modInfo.id,
    official: modInfo.official === true,
    models,
    cameraPosition: manifest.cameraPosition ?? null,
    removesKeys: osmBuildingKeys(manifest.removes),
    groundPlace: groundModel ? { lat: groundModel.lat, lon: groundModel.lon } : null,
  }
}

/** Whether a scenery mod holds nothing but a tower cab, and so is combined with others */
export function isCabOnly(scenery: LoadedScenery): boolean {
  return scenery.models.every((model) => model.isCab)
}

/** A scenery without its cab models, with the buildings they replace among the removed ones */
export function withoutCab(scenery: LoadedScenery): LoadedScenery {
  const replaced = scenery.models.filter((model) => model.isCab).flatMap((model) => model.replacesKeys)
  return {
    ...scenery,
    models: scenery.models.filter((model) => !model.isCab),
    removesKeys: [...new Set([...scenery.removesKeys, ...replaced])],
  }
}

/** A scenery without its own cab, with the cab of a package that holds nothing else */
export function combineWithCab(base: LoadedScenery, cab: LoadedScenery): LoadedScenery {
  const rest = withoutCab(base)
  return {
    ...rest,
    models: [...rest.models, ...cab.models],
    removesKeys: [...new Set([...rest.removesKeys, ...cab.removesKeys])],
    cameraPosition: cab.cameraPosition ?? base.cameraPosition,
    groundPlace: cab.cameraPosition ? cab.groundPlace : base.groundPlace,
  }
}
