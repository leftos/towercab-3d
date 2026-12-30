/**
 * Page functions that give every model the same light in every run. Each is sent to the page as its own text, so it
 * may use nothing of this module but other functions of the lists filmScript sends.
 *
 * CesiumJS works out a model's reflected sky in steps over several frames, and again when the model moves far. The
 * first time it samples the full picture of the sky. After that it samples the smaller copies too, which it is
 * overwriting meanwhile, and the light from above comes out darker. So a take starts from a sky worked out as the first is.
 */

import { pageFrames } from '../stills/page.ts'
import { filmWaitFor } from './filmTake.ts'

/** The environment maps of the scene's models and tilesets that CesiumJS keeps up to date. */
export function filmLightMaps(item: any, kinds: any): any[] {
  if (!item) return []
  if (typeof item.length === 'number' && typeof item.get === 'function') {
    if (item.show === false) return []
    return Array.from({ length: item.length }, (_, index) => filmLightMaps(item.get(index), kinds)).flat()
  }
  const isDrawn = item instanceof kinds.Model ? item.ready === true : item instanceof kinds.Cesium3DTileset && Boolean(item.root)
  return isDrawn && item.environmentMapManager ? [item.environmentMapManager] : []
}

/** Whether no step of an environment map is asked for or under way. */
export function filmIsLit(map: any): boolean {
  if (map.enabled === false) return true
  const isAsked = map._shouldReset || map._radianceMapDirty || map._convolutionsCommandsDirty || map._irradianceCommandDirty
  if (isAsked || map._irradianceTextureDirty || map._sphericalHarmonicCoefficientsDirty) return false
  return ![...map._radianceMapComputeCommands, ...map._convolutionComputeCommands].some(Boolean)
}

/** Whether the light of everything in the scene is worked out. */
export function filmAllLit(film: any): boolean {
  return filmLightMaps(film.rt.scene.primitives, film.rt.helpers).every(filmIsLit)
}

/** Asks for an environment map to be worked out anew, from the full picture of the sky as the first time. */
export function filmRenewMap(map: any): void {
  if (typeof map._shouldReset !== 'boolean') throw new Error("CesiumJS's environment map is not as expected")
  const cube = map.radianceCubeMap
  if (cube) cube.sampler = new cube.sampler.constructor()
  map._shouldReset = true
}

/** Has the light of the whole scene worked out anew, and waits until it is and is drawn. */
export async function filmRelight(film: any, hungMs: number): Promise<void> {
  const { rt } = film
  for (const map of filmLightMaps(rt.scene.primitives, rt.helpers)) filmRenewMap(map)
  if (!(await filmWaitFor(film, () => filmAllLit(film), hungMs, rt.pause))) {
    const left = filmLightMaps(rt.scene.primitives, rt.helpers).filter((map) => !filmIsLit(map)).length
    throw new Error(`hung: the light of ${left} model(s) was not worked out after ${Math.round(hungMs / 1000)} s`)
  }
  // The app lights its models by the new map after the frame that brings it.
  await pageFrames(rt, 3)
}

/** Every function of this module, as the page needs them. */
export const LIGHT_FUNCTIONS = [filmLightMaps, filmIsLit, filmAllLit, filmRenewMap, filmRelight]
