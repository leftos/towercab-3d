import { readFileSync, realpathSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

// holdSkyAt (utils/environmentMap.ts) rests on these lines of CesiumJS. An update that changes one of
// them needs the building sky light checked again.

/** A source file of the installed @cesium/engine, with each run of white space as one space. */
function engineSource(file: string): string {
  const from = createRequire(realpathSync(resolve('node_modules/cesium/package.json')))
  const root = dirname(from.resolve('@cesium/engine/package.json'))
  return readFileSync(join(root, 'Source', file), 'utf-8').replace(/\s+/g, ' ')
}

describe("where CesiumJS generates a tileset's sky", () => {
  const tileset = engineSource('Scene/Cesium3DTileset.js')

  it("writes the tileset's centre into the environment map manager before every render", () => {
    expect(tileset).toContain(
      'if (defined(this._root)) { environmentMapManager.position = this.boundingSphere.center; } environmentMapManager.update(frameState);',
    )
  })

  it('makes the map in the east-north-up frame of that position', () => {
    expect(engineSource('Scene/DynamicEnvironmentMapManager.js')).toContain(
      'const enuToFixedFrame = FixedFrameTransforms.eastNorthUpToFixedFrame( position, ellipsoid, scratchMatrix, );',
    )
  })
})

describe('the frame CesiumJS looks the sky up in', () => {
  const tileset = engineSource('Scene/Cesium3DTileset.js')

  it('sets the origin matrix to east-north-up only for a centre above the ground', () => {
    expect(tileset).toContain('originCartographic.height > ApproximateTerrainHeights._defaultMinTerrainHeight')
    expect(tileset).toContain(
      'tileset._initialClippingPlanesOriginMatrix = FixedFrameTransforms.eastNorthUpToFixedFrame(clippingPlanesOrigin);',
    )
  })

  it('works the public origin matrix out from the initial one, and marks it dirty', () => {
    expect(tileset).toContain(
      'Matrix4.multiply( this.root.computedTransform, this._initialClippingPlanesOriginMatrix, this._clippingPlanesOriginMatrix, );',
    )
    expect(tileset).toContain('this._clippingPlanesOriginMatrixDirty = true;')
  })

  it("gives every tile model the tileset's origin matrix as its reference matrix", () => {
    expect(engineSource('Scene/Model/Model3DTileContent.js')).toContain(
      'model.referenceMatrix = tileset.clippingPlanesOriginMatrix;',
    )
  })

  it('turns normals by the reference matrix and yUpToZUp before the lookup', () => {
    const model = engineSource('Scene/Model/Model.js')
    expect(model).toContain('const yUpToZUp = new Matrix3(1, 0, 0, 0, 0, 1, 0, -1, 0);')
    expect(model).toContain('const referenceMatrix = model.referenceMatrix ?? modelMatrix;')
    expect(model).toContain('model._iblReferenceFrameMatrix = Matrix3.multiply( yUpToZUp, iblReferenceFrameMatrix3,')
    expect(engineSource('Shaders/Model/ImageBasedLightingStageFS.glsl')).toContain(
      'vec3 normalMC = normalize(model_iblReferenceFrameMatrix * normalEC);',
    )
  })
})

// applySky (utils/sceneryLight.ts) keeps one harmonics array per target because of these lines: a tile's draw commands
// hold the array they were built with.
describe('the sky array a tile draws with', () => {
  const stage = engineSource('Scene/Model/ImageBasedLightingPipelineStage.js')

  it('is captured when the draw commands are built, and read by the uniform', () => {
    expect(stage).toContain(
      'const sphericalHarmonicCoefficients = imageBasedLighting.sphericalHarmonicCoefficients ?? ' +
        'environmentMapManager.sphericalHarmonicCoefficients;',
    )
    expect(stage).toContain(
      'model_sphericalHarmonicCoefficients: function () { return sphericalHarmonicCoefficients; },',
    )
  })
})
