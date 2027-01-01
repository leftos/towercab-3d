import * as Cesium from 'cesium'

/**
 * The share of each pixel that is open to snow, kept in the alpha of the scene's colour for the post-process stages, which
 * see neither the globe's water mask nor what was drawn over the ground without depth.
 *
 * While it is wanted, the globe's shader (`seaMirror.glsl.ts`) writes alpha 0 on water and `TERRAIN_ALPHA` on land, scenery
 * writes 0 where it glows (`sceneryLight.ts`), and a line on the ground (`groundLine.ts`) takes its own opacity off.
 * Everything else opaque writes 1. CesiumJS's composite of translucent things sets the alpha back to 1, so its shader is changed to leave the
 * share of it that they let through.
 */

/**
 * The alpha of open land on the globe while the mark is wanted: open to snow in full, like the 1 of 3D Tiles, scenery and
 * models, but told from it. Two steps of an 8-bit channel lie between them, so that it outlasts the rounding.
 */
export const TERRAIN_ALPHA = 253 / 255

interface ShaderSource {
  sources: string[]
  defines: string[]
}
interface ShaderProgram {
  vertexShaderSource: ShaderSource
  fragmentShaderSource: ShaderSource
  _attributeLocations: object
  destroy(): void
}
interface PrivateScene {
  context: object
  _view?: { oit?: { isSupported(): boolean; _compositeCommand?: { shaderProgram: ShaderProgram } } }
}

const engine = Cesium as unknown as {
  ShaderProgram: { fromCache(options: object): ShaderProgram }
  ShaderSource: new (options: object) => ShaderSource
  VERSION: string
}

const ALPHA_RESET = /out_FragColor\.a\s*=\s*1\.0\s*;/g
// The alpha of the composite's see-through part is the share of the opaque picture that shows through it.
const SEE_THROUGH_PART = /vec4 transparent\s*=/
const ALPHA_KEPT = 'out_FragColor.a=opaque.a*transparent.a;'

const wanted = new WeakSet<Cesium.Scene>()
const failed = new WeakSet<Cesium.Scene>()

/** Whether the globe's shader marks water and land now, as its uniform takes it */
export function waterMark(scene: Cesium.Scene): number {
  return wanted.has(scene) ? 1 : 0
}

/**
 * Whether CesiumJS draws translucent things apart and lays them over the scene by its composite. Their shaders then define
 * `CESIUM_REDIRECTED_COLOR_OUTPUT`; without it nothing in a shader tells a translucent material from an opaque one.
 */
export function drawsSeeThroughApart(scene: Cesium.Scene): boolean {
  return (scene as unknown as PrivateScene)._view?.oit?.isSupported() ?? false
}

/** Lets the alpha of what is opaque through the composite of translucent things, once CesiumJS has made it */
function keepAlpha(scene: Cesium.Scene): void {
  const { context, _view } = scene as unknown as PrivateScene
  const command = _view?.oit?._compositeCommand
  if (!command || failed.has(scene)) return
  const { shaderProgram } = command
  const { sources, defines } = shaderProgram.fragmentShaderSource
  if (sources.some((text) => text.includes(ALPHA_KEPT))) return
  const resets = sources.flatMap((text) => [...text.matchAll(ALPHA_RESET)]).length
  if (resets !== 1 || !sources.some((text) => SEE_THROUGH_PART.test(text))) {
    failed.add(scene)
    console.error(
      `[waterMark] CesiumJS ${engine.VERSION} lays see-through things over the scene otherwise: snow will lie on water`,
    )
    return
  }
  command.shaderProgram = engine.ShaderProgram.fromCache({
    context,
    vertexShaderSource: shaderProgram.vertexShaderSource,
    fragmentShaderSource: new engine.ShaderSource({
      defines: [...defines],
      sources: sources.map((text) => text.replace(ALPHA_RESET, ALPHA_KEPT)),
    }),
    attributeLocations: shaderProgram._attributeLocations,
  })
  shaderProgram.destroy()
}

/** Switches the mark on or off; asked before every frame, since CesiumJS makes its composite in the first one */
export function markWater(scene: Cesium.Scene, isWanted: boolean): void {
  if (!isWanted) {
    wanted.delete(scene)
    return
  }
  wanted.add(scene)
  keepAlpha(scene)
}
