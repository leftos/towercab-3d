/**
 * Flashing obstruction lights on scenery models: the wall-clock phase that keeps every lamp of a
 * rate in step, and the mark that tells the scenery shader which glTF material is a flashing lamp.
 */

import { SCENERY_LAMP_LIT_SHARE } from '@/constants/lighting'

const PERIOD_MS = 60_000

interface GltfMaterial {
  name?: string
  emissiveFactor?: number[]
}

interface GltfJson {
  materials?: GltfMaterial[]
}

/**
 * Whether a flashing lamp is lit at a wall-clock time. Every lamp of one rate counts its period from
 * the epoch, so the main view and insets, which are separate documents, agree.
 *
 * @param nowMs - Time of the frame, in milliseconds since the epoch
 * @param flashesPerMinute - The lamp's rate
 * @returns True while the lamp is in the lit part of its period
 */
export function lampLit(nowMs: number, flashesPerMinute: number): boolean {
  const period = PERIOD_MS / flashesPerMinute
  return nowMs % period < period * SCENERY_LAMP_LIT_SHARE
}

/**
 * Marks every material of the given name as a flashing lamp by negating its emissive factor, the sign
 * the scenery shader reads as flashing. Marking a material already marked leaves it unchanged. A
 * material without an emissive factor, or with all zeros, gives no light and counts as not found.
 *
 * @param gltf - The parsed glTF JSON Cesium hands over before parsing its materials
 * @param material - Name of the material to mark
 * @returns Whether a material of that name had a non-zero emissive factor
 */
export function markFlashingMaterial(gltf: object, material: string): boolean {
  const materials = (gltf as GltfJson).materials ?? []
  let found = false
  for (const entry of materials) {
    if (entry.name !== material) continue
    const factor = entry.emissiveFactor
    if (!factor?.some((value) => value !== 0)) continue
    entry.emissiveFactor = factor.map((value) => -Math.abs(value))
    found = true
  }
  return found
}
