/**
 * Applies direct and ambient light factors to Cesium models and tilesets.
 */

import * as Cesium from 'cesium'
import {
  displayCode,
  groundShare,
  groundShareIn,
  hdrFactor,
  type LightFactors,
  lightFactors,
  type OutsideLight,
} from '@/utils/naturalLight'

/**
 * Strength of the sun's white light by day on buildings, scenery and cabs: that of CesiumJS's own sun light. It is a
 * constant because the scene's light carries the ground's darkness, which would dim models twice.
 */
export const DAY_LIGHT = 2

/** Strength of the sun's white light by day on aircraft. */
export const AIRCRAFT_DAY_LIGHT = 1

/** An aircraft's ambient light over its direct light, on a flat white surface with the sun at 30 degrees. */
const AIRCRAFT_AMBIENT_RATIO = 1.73

/**
 * Factors on an aircraft's light of day, which darken it with the ground.
 *
 * @param light - The light outside
 * @returns The factors for `applySurfaceLight`, all 1 in the light of day
 */
export function aircraftLight(light: OutsideLight): LightFactors {
  return lightFactors(light, groundShare, AIRCRAFT_AMBIENT_RATIO)
}

/**
 * The factor on the colour CesiumJS mixes into an aircraft after lighting it, which darkens it to the ground's share.
 *
 * @param light - The light outside
 * @param isLinear - Whether the scene is drawn in high dynamic range: the colour is linear light there, a display code
 *   otherwise
 * @returns The factor, 1 in the light of day
 */
export function aircraftColorShare(light: OutsideLight, isLinear: boolean): number {
  const share = groundShareIn(light)
  return isLinear ? share : displayCode(share)
}

/**
 * The share of its colour of day an unlit aircraft is drawn at. The mixed colour is all of that model's darkness, so in
 * high dynamic range it takes the ground's own factor, which makes up for what the tone mapping takes.
 *
 * @param light - The light outside
 * @param isLinear - Whether the scene is drawn in high dynamic range
 * @returns The share for `unlitColour`, 1 in the light of day
 */
export function unlitColorShare(light: OutsideLight, isLinear: boolean): number {
  return isLinear ? hdrFactor(groundShareIn(light)) : aircraftColorShare(light, false)
}

/**
 * Scales a Cesium model's or tileset's direct and image-based lighting.
 *
 * The light colour is always assigned, even at full direct light: Cesium rebuilds every drawn tile's draw commands, and
 * may recompile the facade shader, each time `lightColor` flips between defined and undefined, which would happen at
 * every dawn and dusk while the rendered picture is identical.
 *
 * A model without a light colour takes the scene's light, which `useNaturalLight` dims for the ground by a factor on
 * display codes, not on linear light: every model that is shown needs its light from here.
 *
 * @param target - Model or tileset with `lightColor` and `imageBasedLighting`
 * @param light - Factors from `lightFactors`
 * @param dayLight - The target's direct light by day: `DAY_LIGHT` or `AIRCRAFT_DAY_LIGHT`
 */
export function applySurfaceLight(
  target: Pick<Cesium.Model, 'lightColor' | 'imageBasedLighting'>,
  light: LightFactors,
  dayLight: number,
): void {
  const strength = dayLight * light.direct
  const [red, green, blue] = light.tint
  target.lightColor = new Cesium.Cartesian3(red * strength, green * strength, blue * strength)
  const lighting = target.imageBasedLighting
  const allowed = Math.min(1, light.ambient)
  lighting.imageBasedLightingFactor = new Cesium.Cartesian2(allowed, allowed)
  // CesiumJS's setter throws above 1, though its shader only multiplies by the factor it holds.
  lighting.imageBasedLightingFactor.x = light.ambient
  lighting.imageBasedLightingFactor.y = light.ambient
}

/** A colour CesiumJS mixes into a model, and the amount of it: `texture * (1 - amount) + rgb * amount`. */
export interface MixedColour {
  rgb: readonly [number, number, number]
  amount: number
}

/**
 * What to mix into an unlit model so that it comes out as it does by day, times `share`.
 *
 * @param day - The colour and amount of day, and the share of the day result that is wanted
 * @returns The colour and amount to mix in, black where there is nothing to mix
 */
export function unlitColour({ rgb, amount, share }: MixedColour & { share: number }): MixedColour {
  const mixedAmount = 1 - (1 - amount) * share
  const scale = mixedAmount === 0 ? 0 : (amount * share) / mixedAmount
  const [red, green, blue] = rgb
  return { rgb: [red * scale, green * scale, blue * scale], amount: mixedAmount }
}

interface GltfMesh {
  primitives?: ReadonlyArray<{ attributes?: Readonly<Record<string, unknown>> }>
}

/** The meshes of a parsed glTF: a list, or in glTF 1.0 an object keyed by name. */
export interface GltfMeshes {
  meshes?: ReadonlyArray<GltfMesh> | Readonly<Record<string, GltfMesh>>
}

/**
 * Whether CesiumJS draws all of a model unlit, as it does every primitive without normals.
 *
 * @param gltf - The model's parsed glTF
 * @returns True when it has primitives and none of them has normals
 */
export function isDrawnUnlit(gltf: GltfMeshes): boolean {
  const primitives = Object.values(gltf.meshes ?? {}).flatMap((mesh) => mesh.primitives ?? [])
  return primitives.length > 0 && primitives.every((primitive) => primitive.attributes?.NORMAL === undefined)
}
