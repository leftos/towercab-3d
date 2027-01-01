import type { BlowingSnowKind } from '@/constants/weather'

/**
 * GLSL for the pale low sky of blowing snow, which the composite and the cloud pass share, so that clouds and sky run into
 * the same tone. It reads `u_snowLight`, which the pass declares before it.
 */
export const LOW_SKY = /* glsl */ `
// Lightness of the low sky as a share of lying snow's.
const vec3 BLOW_TONE = vec3(0.861, 0.865, 0.873);

vec3 blowTone() {
  return u_snowLight * BLOW_TONE;
}

// The fog's colour with the low sky as light as the snow in the air, up to 8 degrees.
vec3 blowFog(vec3 fog, vec3 rd) {
  return mix(fog, blowTone(), 1.0 - smoothstep(0.01745, 0.139, rd.z));
}
`

/** Whether the snow the wind carries makes the low sky pale: blowing snow alone does */
export function hasPaleLowSky(blowingSnow: BlowingSnowKind | null): boolean {
  return blowingSnow === 'blowing'
}

/** The GLSL expression for the fog's colour along the ray `rd` in either pass of the weather stage */
export function fogAlongRay(blowingSnow: BlowingSnowKind | null): string {
  return hasPaleLowSky(blowingSnow) ? 'blowFog(fogColor(rd), rd)' : 'fogColor(rd)'
}
