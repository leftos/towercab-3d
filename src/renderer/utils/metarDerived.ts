/**
 * Pure METAR derivations shared by the weather store, the METAR service and the
 * weather debug panel: cloud cover fractions, fog density and cloud layers.
 */

import type { MetarCloudLayer } from '@/services/MetarService'
import type { CloudLayer } from '@/types'

/**
 * Convert visibility in statute miles to Cesium fog density
 * Cesium default fog density is 0.0006
 * Higher density = denser fog = less visibility
 *
 * Visibility reference:
 * - 1/4 SM (400m) = very dense fog, LIFR conditions
 * - 1 SM (1600m) = dense fog, IFR conditions
 * - 3 SM (4800m) = moderate fog, MVFR conditions
 * - 10+ SM = clear, VFR conditions
 */
export function visibilityToFogDensity(visibSM: number): number {
  // No fog for good visibility (10+ SM)
  if (visibSM >= 10) return 0

  // Very dense fog for extremely low visibility (< 1/4 SM)
  if (visibSM <= 0.25) return 0.015

  // Use inverse relationship: lower visibility = higher density
  // Map visibility range [0.25, 10] to density range [0.015, 0]
  // Using logarithmic scale for more natural fog perception
  const minVis = 0.25
  const maxVis = 10
  const maxDensity = 0.015

  // Logarithmic interpolation
  const logMin = Math.log10(minVis)
  const logMax = Math.log10(maxVis)
  const logVis = Math.log10(visibSM)

  // Normalize to 0-1 range (0 = worst visibility, 1 = best visibility)
  const normalized = (logVis - logMin) / (logMax - logMin)

  // Invert and scale to density (higher normalized = lower density)
  return maxDensity * (1 - normalized)
}

/**
 * Convert cloud cover code to coverage value.
 * Returns the midpoint of the okta range for stable texture caching.
 * Visual variety comes from the noise seed in texture generation.
 */
export function cloudCoverage(cover: string): number {
  // Use midpoint of each okta range for stable/deterministic values
  // This ensures texture caching works (coverage doesn't change between METAR refetches)
  const coverageMap: Record<string, number> = {
    FEW: 0.1875, // 1-2 oktas, midpoint of 1.5/8
    SCT: 0.4375, // 3-4 oktas, midpoint of 3.5/8
    BKN: 0.6875, // 5-6 oktas, midpoint of 5.5/8
    OVC: 1.0, // 8 oktas (full coverage)
    SKC: 0, // Sky clear
    CLR: 0, // Clear below 12,000ft
    NSC: 0, // No significant cloud
    NCD: 0, // No cloud detected
  }
  return coverageMap[cover.toUpperCase()] ?? 0
}

/**
 * Convert METAR cloud layers to CloudLayer format, dropping layers with no
 * cloud cover and carrying each layer's convective suffix.
 *
 * @param clouds - METAR cloud layers, base in feet AGL
 * @returns Cloud layers in the given order, altitude in meters AGL
 */
export function toCloudLayers(clouds: readonly MetarCloudLayer[]): CloudLayer[] {
  return clouds
    .filter((c) => cloudCoverage(c.cover) > 0)
    .map((c) => ({
      altitude: c.base * 0.3048, // Convert feet to meters
      coverage: cloudCoverage(c.cover),
      type: c.cover.toUpperCase(),
      convective: c.convective,
    }))
}
