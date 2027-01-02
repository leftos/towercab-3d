import * as Cesium from 'cesium'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { LAKE_MASK } from '@/terrain/waterPaint'
import type { HazeInputs } from '@/utils/haze'
import { LUMINANCE } from '@/utils/hazeStage.glsl'
import { MAX_CAMERA_HEIGHT_M } from '@/utils/naturalSky'
import { BEFORE_TONEMAPPING } from '@/utils/naturalSky.glsl'
import { addSeaMirror, createSeaSky, patchWaterShader, writeSeaSky } from '@/utils/seaMirror'
import { SEA_MIRROR_BODY, SEA_MIRROR_GLOBALS, TERRAIN_MARK, TERRAIN_MARK_GLOBAL } from '@/utils/seaMirror.glsl'
import { markWater, TERRAIN_ALPHA } from '@/utils/waterMark'

/** The globe's fragment shader of the installed CesiumJS */
const { _shadersGlobeFS: GLOBE_FS, VERSION } = Cesium as unknown as { _shadersGlobeFS: string; VERSION: string }

const INPUTS: HazeInputs = { sunElevation: 0, cloudCover: 0, airportElevationM: null, viewMode: '3d' }
const COLOUR_UNIFORMS = ['u_seaTowardLow', 'u_seaTowardHigh', 'u_seaAwayLow', 'u_seaAwayHigh'] as const

const position = Cesium.Cartesian3.fromDegrees(-118.4, 33.94, 100)

/** Earth-fixed direction of a sun at a height, in the west as seen from the camera */
function sunAt(sunDeg: number): Cesium.Cartesian3 {
  const height = Cesium.Math.toRadians(sunDeg)
  const toFixed = Cesium.Matrix4.getMatrix3(Cesium.Transforms.eastNorthUpToFixedFrame(position), new Cesium.Matrix3())
  const west = new Cesium.Cartesian3(-Math.cos(height), 0, Math.sin(height))
  return Cesium.Matrix3.multiplyByVector(toFixed, west, new Cesium.Cartesian3())
}

/** A scene with the engine's own globe shader, and what its globe reads in one frame after another */
function createSea(start: Partial<HazeInputs> = {}) {
  const inputs = { ...INPUTS, ...start }
  const tiles: { materialUniformMap: Record<string, () => unknown> | undefined } = {
    materialUniformMap: { u_other: () => 7 },
  }
  const scene = {
    context: { uniformState: { sunDirectionWC: sunAt(0) } },
    frameState: { frameNumber: 0 },
    camera: { positionWC: position, positionCartographic: { height: 100 } },
    globe: {
      enableLighting: true,
      _surfaceShaderSet: { baseFragmentShaderSource: { sources: ['float before;', GLOBE_FS] } },
      _surface: { _tileProvider: tiles },
    },
  }
  const isAdded = addSeaMirror(scene as unknown as Cesium.Scene, () => inputs)
  const read = (name: string) => tiles.materialUniformMap?.[name]?.()
  return {
    inputs,
    isAdded,
    read,
    scene,
    /** The strength in a new frame with the sun at a height */
    strengthAt(sunDeg: number): unknown {
      scene.frameState.frameNumber++
      scene.context.uniformState.sunDirectionWC = sunAt(sunDeg)
      return read('u_seaMirror')
    },
  }
}

const luminance = ({ x, y, z }: Cesium.Cartesian3) => LUMINANCE[0] * x + LUMINANCE[1] * y + LUMINANCE[2] * z

afterEach(() => {
  vi.restoreAllMocks()
})

describe('how much water mirrors', () => {
  it.each([
    [25, 0],
    [20, 0],
    [12.5, 0.5],
    [5, 1],
    [0, 1],
    [-18, 1],
  ])('with the sun at %s degrees it is %s', (sunDeg, strength) => {
    expect(createSea().strengthAt(sunDeg)).toBeCloseTo(strength, 6)
  })

  it.each<[string, (sea: ReturnType<typeof createSea>) => void]>([
    ['Globe Lighting is off', ({ scene }) => Object.assign(scene.globe, { enableLighting: false })],
    ['the view is top-down', ({ inputs }) => Object.assign(inputs, { viewMode: 'topdown' })],
    [
      "the camera is above our own sky's limit",
      ({ scene }) => Object.assign(scene.camera.positionCartographic, { height: 70_000 }),
    ],
    ["the sun's height is unknown", ({ inputs }) => Object.assign(inputs, { sunElevation: null })],
  ])('is nothing while %s, and all of it before', (_reason, change) => {
    const sea = createSea()
    expect(sea.strengthAt(0)).toBe(1)
    change(sea)
    expect(sea.strengthAt(0)).toBe(0)
  })

  it("is all of it at our own sky's limit", () => {
    const sea = createSea()
    sea.scene.camera.positionCartographic.height = MAX_CAMERA_HEIGHT_M
    expect(sea.strengthAt(0)).toBe(1)
  })
})

describe('what the globe reads each frame', () => {
  it("has the sun's level direction", () => {
    const sea = createSea()
    sea.strengthAt(3)
    const around = sea.read('u_seaSunAround') as Cesium.Cartesian2
    expect(around.x).toBeCloseTo(-1, 6)
    expect(around.y).toBeCloseTo(0, 6)
  })

  it('has the colours of the sun and the cover of that frame', () => {
    const sea = createSea()
    for (const [sunDeg, cloudCover] of [
      [0, 0],
      [-6, 0],
      [-6, 0.8],
    ]) {
      sea.inputs.cloudCover = cloudCover
      sea.strengthAt(sunDeg)
      const expected = createSeaSky()
      writeSeaSky(sunDeg, cloudCover, expected)
      const colours = [expected.towardLow, expected.towardHigh, expected.awayLow, expected.awayHigh]
      for (const [i, name] of COLOUR_UNIFORMS.entries()) {
        expect(Cesium.Cartesian3.distance(sea.read(name) as Cesium.Cartesian3, colours[i])).toBeLessThan(1e-4)
      }
      expect(sea.read('u_seaGlowPower')).toBeCloseTo(expected.glowPower, 4)
    }
  })

  it('keeps the uniforms the globe had', () => {
    expect(createSea().read('u_other')).toBe(7)
  })
})

describe('writeSeaSky', () => {
  it.each([25, 5, 0, -6, -12])('is grey under a full cover and no brighter, sun at %s degrees', (sunDeg) => {
    const clear = createSeaSky()
    const covered = createSeaSky()
    writeSeaSky(sunDeg, 0, clear)
    writeSeaSky(sunDeg, 1, covered)
    for (const key of ['towardLow', 'towardHigh', 'awayLow', 'awayHigh'] as const) {
      const { x, y, z } = covered[key]
      expect(Math.max(x, y, z) - Math.min(x, y, z)).toBeLessThanOrEqual(0.02)
      expect(luminance(covered[key])).toBeLessThanOrEqual(luminance(clear[key]))
      expect(luminance(covered[key])).toBeGreaterThan(0)
    }
  })
})

describe('the mark on water', () => {
  it('is asked for by the uniform while it is wanted', () => {
    const { scene, read } = createSea()
    expect(read('u_waterMark')).toBe(0)
    markWater(scene as unknown as Cesium.Scene, true)
    expect(read('u_waterMark')).toBe(1)
    markWater(scene as unknown as Cesium.Scene, false)
    expect(read('u_waterMark')).toBe(0)
  })

  it('takes the alpha down on water alone, and by nothing while it is not wanted', () => {
    expect(SEA_MIRROR_BODY).toContain(
      'float alpha = imageryColor.a * smoothstep(0.1, 0.5, 1.0 - marked * u_waterMark * step(0.5, u_initialColor.a));',
    )
    expect(SEA_MIRROR_BODY.match(/return vec4\([^;]*, alpha\);/g)).toHaveLength(2)
    expect(SEA_MIRROR_BODY.match(/return /g)).toHaveLength(2)
  })

  it.each([
    { name: 'land', texel: 0, mirrored: 0, marked: 0 },
    { name: 'a lake', texel: LAKE_MASK, mirrored: 1, marked: 1 },
    { name: 'the sea', texel: 255, mirrored: 1, marked: 1 },
    { name: 'a blurred shore under half way', texel: 102, mirrored: 0, marked: 1 },
    { name: 'the outer fringe of a blurred shore', texel: 51, mirrored: 0, marked: 0.5 },
  ])('tells what mirrors from what is marked: $name', ({ texel, mirrored, marked }) => {
    const lines = SEA_MIRROR_BODY.match(/float (water|marked) = .*;/g) ?? []
    const smoothstep = (low: number, high: number, x: number) => {
      const share = Math.min(Math.max((x - low) / (high - low), 0), 1)
      return share * share * (3 - 2 * share)
    }
    const body = `${lines.join('\n').replaceAll('float', 'const')}\nreturn { water, marked }`
    const shares = new Function('smoothstep', 'maskValue', body)(smoothstep, texel / 255)
    expect(shares.water).toBeCloseTo(mirrored, 6)
    expect(shares.marked).toBeCloseTo(marked, 6)
  })
})

describe('the mark on terrain', () => {
  /** The alpha the mark leaves of an opaque tile, its line run as JavaScript */
  function markedAlpha(u_waterMark: number, initialAlpha: number): number {
    const color = { a: 1 }
    const mix = (from: number, to: number, share: number) => from * (1 - share) + to * share
    const step = (edge: number, x: number) => (x < edge ? 0 : 1)
    const run = new Function('color', 'mix', 'step', 'u_waterMark', 'u_initialColor', TERRAIN_MARK)
    run(color, mix, step, u_waterMark, { a: initialAlpha })
    return color.a
  }

  it("lies on a tile's first pass alone, and leaves the alpha as it was while it is not wanted", () => {
    expect(Math.round(markedAlpha(1, 1) * 255)).toBe(253)
    expect(markedAlpha(1, 1)).toBeCloseTo(TERRAIN_ALPHA, 6)
    expect([markedAlpha(1, 0), markedAlpha(0, 1), markedAlpha(0, 0)]).toEqual([1, 1, 1])
  })

  it('stands on every tile, before the branch that only water takes', () => {
    const sources = [GLOBE_FS]
    patchWaterShader(sources)
    const [text] = sources
    const main = text.slice(text.indexOf('void main()'))
    const day = main.search(/vec4 color = computeDayColor\(/)
    const mark = main.indexOf(TERRAIN_MARK)
    expect(day).toBeGreaterThan(0)
    expect(main.slice(main.indexOf(';', day) + 1, mark).trim()).toBe('')
    expect(mark).toBeLessThan(main.indexOf('#if defined(HAS_WATER_MASK)'))
    expect(mark).toBeLessThan(main.indexOf('if (mask > 0.0)'))
    // Every block and every condition of the compiler that was opened before the mark is closed again.
    const before = main.slice(main.indexOf('{') + 1, mark).replace(/\/\/.*$/gm, '')
    expect(before.split('{').length).toBe(before.split('}').length)
    expect(before.match(/#if/g)?.length).toBe(before.match(/#endif/g)?.length)
  })

  it('has its uniform declared once, ahead of every function', () => {
    const sources = [GLOBE_FS]
    patchWaterShader(sources)
    expect(sources[0].split('uniform float u_waterMark;')).toHaveLength(2)
    expect(sources[0].startsWith(TERRAIN_MARK_GLOBAL)).toBe(true)
  })
})

describe("the patch of CesiumJS's shader", () => {
  it('replaces the one function, adds the mark and leaves the rest of the text', () => {
    const sources = ['float before;', GLOBE_FS]
    expect(patchWaterShader(sources)).toBe(true)
    expect(sources[0]).toBe('float before;')
    const [beforeMark, afterMark, ...moreMarks] = sources[1].slice(TERRAIN_MARK_GLOBAL.length).split(TERRAIN_MARK)
    expect(moreMarks).toHaveLength(0)
    const [beforeGlobals, afterGlobals, ...moreGlobals] = (beforeMark + afterMark).split(SEA_MIRROR_GLOBALS)
    expect(moreGlobals).toHaveLength(0)
    const [signature, afterBody, ...moreBodies] = afterGlobals.split(SEA_MIRROR_BODY)
    expect(moreBodies).toHaveLength(0)
    expect(signature).toMatch(/^vec4 computeWaterColor\([^)]*\)\s*\{$/)
    expect(GLOBE_FS.startsWith(beforeGlobals + signature)).toBe(true)
    expect(GLOBE_FS.endsWith(afterBody)).toBe(true)
    // What was cut out is the body alone: it ends with the function's own return, and the text goes on with its brace.
    const cut = GLOBE_FS.slice((beforeGlobals + signature).length, GLOBE_FS.length - afterBody.length)
    expect(cut.trimEnd()).toMatch(/return vec4\(color, imageryColor\.a\);$/)
    expect(afterBody).toMatch(/^\}\s*#endif/)
  })

  it('takes no colour below black, which the imagery can have, into the mix', () => {
    expect(SEA_MIRROR_BODY).toContain('vec3 drawn = max(imageryColor.rgb * czm_lightColor, vec3(0.0));')
    expect(SEA_MIRROR_BODY.match(/imageryColor\.rgb \*/g)).toHaveLength(1)
    expect(SEA_MIRROR_BODY).toContain('return vec4(imageryColor.rgb, alpha);')
    expect(SEA_MIRROR_BODY.match(/imageryColor\.rgb/g)).toHaveLength(2)
  })

  it('mixes the light as it will be seen in high dynamic range, and only there', () => {
    const [, hdrOnly] = /#ifdef HDR\n([\s\S]*?)#else/.exec(SEA_MIRROR_BODY) ?? []
    expect(hdrOnly.trim()).toBe('vec3 seen = beforeTonemapping(mix(czm_pbrNeutralTonemapping(drawn), sky, share));')
    const sources = [GLOBE_FS]
    patchWaterShader(sources)
    expect(sources[0].split(BEFORE_TONEMAPPING)).toHaveLength(2)
    expect(sources[0]).toContain(`#ifdef HDR\n${BEFORE_TONEMAPPING}#endif`)
  })

  it('finds the function in a text whose comments and spaces a build took out', () => {
    const sources = [
      GLOBE_FS.replace(/\/\/.*$/gm, '')
        .replace(/\n\s+/g, '\n')
        .replace(/, /g, ','),
    ]
    expect(patchWaterShader(sources)).toBe(true)
    expect(sources[0]).toContain(SEA_MIRROR_BODY)
  })

  it('leaves a text that has the mirror already as it is', () => {
    const sources = [GLOBE_FS]
    patchWaterShader(sources)
    const [once] = sources
    expect(patchWaterShader(sources)).toBe(true)
    expect(sources).toEqual([once])
  })

  it.each([
    ['no such function', [GLOBE_FS.replaceAll('computeWaterColor', 'colourWater')]],
    ['two of them', [GLOBE_FS + GLOBE_FS]],
    ['no place for the mark', [GLOBE_FS.replace('vec4 color = computeDayColor', 'vec4 colour = computeDayColor')]],
    ['two places for the mark', [GLOBE_FS.replace(/vec4 color = computeDayColor[^;]*;/, (line) => line + line)]],
    ['no text at all', undefined],
  ])('logs one error with the version and changes nothing with %s', (_case, sources) => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    const before = sources && [...sources]
    expect(patchWaterShader(sources)).toBe(false)
    expect(sources).toEqual(before)
    expect(error).toHaveBeenCalledTimes(1)
    expect(error.mock.calls[0][0]).toContain(VERSION)
  })
})
