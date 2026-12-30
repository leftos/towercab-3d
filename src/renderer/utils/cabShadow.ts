/**
 * The shadow a tower cab receives, taken from the sun alone. CesiumJS darkens the whole colour of a pixel in shadow,
 * the sky's light and a screen's own light included, which leaves a room too dark by day. For a shader that carries
 * `CAB_SHADOW_MARKER` this multiplies the sun's part by the shadow instead, with the darkness of the uniform
 * `CAB_SHADOW_DARKNESS_UNIFORM` in place of the shadow map's; every other shader stays CesiumJS's own.
 */

import * as Cesium from 'cesium'

/** Stands in the text of a shader whose shadows darken the sun's light alone. */
export const CAB_SHADOW_MARKER = 'TC3D_CAB_SUN_SHADOW'

/** The float uniform of a marked shader that holds Cesium's darkness for the cab's shadows. */
export const CAB_SHADOW_DARKNESS_UNIFORM = 'u_cabShadowDarkness'

const FUNCTION_NAME = 'createShadowReceiveFragmentShader'

/** Set on the function that wraps CesiumJS's, so that a module loaded again does not wrap it twice. */
const WRAPPED = Symbol.for('tc3d.cabShadow.wrapped')

/**
 * The line of CesiumJS's lighting stage that gives the sun's part of the colour. Its replacement scales the light itself,
 * so that a clearcoat's highlight, which CesiumJS adds from the same light further down, is shadowed too.
 */
const SUN_LINE = 'vec3 directColor = lightColorHdr * directLighting;'
const SHADED_SUN_LINE = 'lightColorHdr *= cab_sun; vec3 directColor = lightColorHdr * directLighting;'

/** The leaving of CesiumJS's shadow function where no shadow reaches; how many there are depends on the light. */
const EARLY_RETURN = /\breturn\s*;/g

/** Turns CesiumJS's shadow function, the last source, from one that darkens the colour into one that gives the visibility. */
const VISIBILITY_EDITS = [
  ['czm_shadow_receive_main();', ''],
  ['void main()', 'float cab_visibility()'],
  ['out_FragColor.rgb *= visibility;', 'return visibility;'],
  [
    'shadowParameters.darkness = shadowMap_normalOffsetScaleDistanceMaxDistanceAndDarkness.w;',
    `shadowParameters.darkness = ${CAB_SHADOW_DARKNESS_UNIFORM};`,
  ],
] as const

interface ShaderSource {
  sources: string[]
}

type ReceiveShaderMaker = (fs: ShaderSource, ...rest: unknown[]) => ShaderSource

/** CesiumJS's maker of shadow shaders, which it exports but leaves out of its type file. */
interface ShadowMapShader {
  createShadowReceiveFragmentShader: ReceiveShaderMaker & { [WRAPPED]?: true }
}

/** The parts of CesiumJS that its type file leaves out. */
const engine = Cesium as unknown as { VERSION: string; ShadowMapShader?: ShadowMapShader }

/** Replaces the one place that holds a text, or gives null when it stands there not at all or more than once. */
function replaceOnce(source: string, text: string, next: string): string | null {
  const parts = source.split(text)
  return parts.length === 2 ? parts.join(next) : null
}

/** CesiumJS's shadow function as one that returns the visibility, or null when it is not as expected. */
function visibilityFunction(source: string): string | null {
  const returned = source.replaceAll(EARLY_RETURN, 'return 1.0;')
  if (returned === source) return null
  let edited: string | null = returned
  for (const [text, next] of VISIBILITY_EDITS) {
    edited = edited === null ? null : replaceOnce(edited, text, next)
  }
  return edited
}

/** The sources with the shadow on the sun's light alone, or null when CesiumJS's text is not as expected. */
function shadeSunAlone(sources: readonly string[]): string[] | null {
  const body = sources.slice(0, -1)
  const visibility = visibilityFunction(sources.at(-1) ?? '')
  const lit = body.findIndex((source) => source.includes(SUN_LINE))
  if (visibility === null || lit < 0 || replaceOnce(body.join('\n'), SUN_LINE, '') === null) return null
  body[lit] = body[lit].replace(SUN_LINE, SHADED_SUN_LINE)
  body[0] = `float cab_sun = 1.0;\n${body[0]}`
  return [...body, `${visibility}\nvoid main() { cab_sun = cab_visibility(); czm_shadow_receive_main(); }\n`]
}

function logUnexpected(): void {
  console.error(
    `[cabShadow] ${FUNCTION_NAME} of CesiumJS ${engine.VERSION} is not as expected: shadows in a tower cab darken all its light`,
  )
}

/**
 * Wraps the function that makes CesiumJS's shadow receive shaders, once however often it is called. A marked shader
 * whose text is not as expected stays as CesiumJS made it, and the first one logs an error.
 *
 * @param maker - The object CesiumJS calls the function on; undefined logs the same error
 */
export function wrapShadowReceiveShader(maker: ShadowMapShader | undefined): void {
  const original = maker?.createShadowReceiveFragmentShader
  if (!maker || !original) {
    logUnexpected()
    return
  }
  if (original[WRAPPED]) return
  let isReported = false
  const wrapped: ReceiveShaderMaker = (fs, ...rest) => {
    const made = original.call(maker, fs, ...rest)
    if (!fs.sources.some((source) => source.includes(CAB_SHADOW_MARKER))) return made
    const sources = shadeSunAlone(made.sources)
    if (sources) {
      made.sources = sources
    } else if (!isReported) {
      isReported = true
      logUnexpected()
    }
    return made
  }
  maker.createShadowReceiveFragmentShader = Object.assign(wrapped, { [WRAPPED]: true as const })
}

// This has to run before the first viewer is made: CesiumJS keeps the shaders it has built.
wrapShadowReceiveShader(engine.ShadowMapShader)
