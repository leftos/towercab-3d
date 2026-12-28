import * as Cesium from 'cesium'

const FUNCTION_NAME = 'czm_pbrNeutralTonemapping'
const OFFSET_LINE = 'color -= offset;'
const CLAMPED_LINE = 'color = max(color - offset, vec3(0.0));'

interface PrivateEngine {
  ShaderSource: { _czmBuiltinsAndUniforms?: Record<string, string> }
  VERSION: string
}

const engine = Cesium as unknown as PrivateEngine

/**
 * Clamps the offset subtraction of CesiumJS's neutral tone mapping at zero, in a table of built-in shader functions.
 *
 * @param builtins - CesiumJS's built-ins by name; left unchanged, with one error logged, unless the line is there exactly once
 */
export function clampToneMappingOffset(builtins: Record<string, string> | undefined): void {
  const parts = builtins?.[FUNCTION_NAME]?.split(OFFSET_LINE)
  if (!builtins || parts?.length !== 2) {
    console.error(
      `[cesiumToneMapping] ${FUNCTION_NAME} of CesiumJS ${engine.VERSION} has no single "${OFFSET_LINE}" line to clamp`,
    )
    return
  }
  builtins[FUNCTION_NAME] = parts.join(CLAMPED_LINE)
}

// Rounding can take a near-black channel below zero, which the gamma step turns into NaN. This has to run before the
// first viewer is made: CesiumJS's shader cache ignores later changes to built-in functions.
clampToneMappingOffset(engine.ShaderSource?._czmBuiltinsAndUniforms)
