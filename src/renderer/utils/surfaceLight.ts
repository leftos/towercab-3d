/**
 * Applies direct and ambient light factors to Cesium models and tilesets.
 */

import * as Cesium from 'cesium'

/**
 * Scales a Cesium model's or tileset's direct and image-based lighting.
 *
 * The light colour is always assigned, even at full direct light, where it holds the scene light's
 * colour and intensity: Cesium rebuilds every drawn tile's draw commands, and may recompile the
 * facade shader, each time `lightColor` flips between defined and undefined, which would happen at
 * every dawn and dusk while the rendered picture is identical.
 *
 * @param target - Model or tileset with `lightColor` and `imageBasedLighting`
 * @param scene - Cesium scene holding the light to scale
 * @param light - Direct and ambient factors from `surfaceLight`
 */
export function applySurfaceLight(
  target: Pick<Cesium.Model, 'lightColor' | 'imageBasedLighting'>,
  scene: Cesium.Scene,
  light: { direct: number; ambient: number },
): void {
  const { color, intensity } = scene.light
  target.lightColor = new Cesium.Cartesian3(
    color.red * intensity * light.direct,
    color.green * intensity * light.direct,
    color.blue * intensity * light.direct,
  )
  target.imageBasedLighting.imageBasedLightingFactor = new Cesium.Cartesian2(light.ambient, light.ambient)
}
