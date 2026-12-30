/**
 * Draws the moon in the sun's full light while the scene's light is dimmed for the ground. CesiumJS lights the moon from
 * the sun's direction, which gives its phase, but multiplies it by the colour of the scene's light.
 */

import * as Cesium from 'cesium'

/** The moon's material, which CesiumJS keeps in a private field; its colour multiplies the picture of the moon. */
interface PrivateMoon {
  _ellipsoidPrimitive?: { material?: { uniforms?: { color?: Cesium.Color } } }
}

/** CesiumJS's version, which its type file leaves out. */
const { VERSION } = Cesium as unknown as { VERSION: string }

let isReported = false

function reportOnce(): void {
  if (isReported) return
  isReported = true
  console.error(
    `[moonLight] The moon of CesiumJS ${VERSION} has no material colour where it is expected: it darkens with the ground`,
  )
}

/**
 * Cancels the colour of the scene's light on the moon. White light gives the moon its own colour back.
 *
 * @param moon - The scene's moon; undefined in a scene without one
 * @param lightColor - The colour of the scene's light, no channel of it 0
 */
export function cancelLightOnMoon(moon: Cesium.Moon | undefined, lightColor: Cesium.Color): void {
  if (!moon) return
  const uniforms = (moon as unknown as PrivateMoon)._ellipsoidPrimitive?.material?.uniforms
  if (!uniforms?.color) {
    reportOnce()
    return
  }
  uniforms.color = new Cesium.Color(1 / lightColor.red, 1 / lightColor.green, 1 / lightColor.blue, uniforms.color.alpha)
}
