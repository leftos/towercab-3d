import * as Cesium from 'cesium'
import { describe, expect, it } from 'vitest'
import {
  FACADE_BASE_BAND_M,
  FACADE_PARAPET_M,
  FACADE_PIER_M,
  FACADE_ROOF_COS,
  FACADE_ROOF_SHADE,
  FACADE_WINDOW_LO,
  FACE_GATE_COS,
  FACE_PLANE_TOL_M,
  FACE_S_TOL_M,
  FACES_PER_FEATURE_MAX,
  TOWER_STRIP_MIN_M,
} from '@/constants'
import {
  BUILDING_FACES_SAMPLER,
  BUILDING_LOOKUP_DEFINE,
  BUILDING_LOOKUP_SAMPLER,
  featureHash,
  glslBuildingLookupRead,
} from '@/utils/buildingBaseLookup'
import {
  createBuildingStyle,
  decodePackedColour,
  FacadeClass,
  type FacadeClassCode,
  PACK_HASH_STATES,
} from '@/utils/buildingStyle'
import {
  BAND_MIN_M,
  BAY_SEED_ROW,
  BAY_SEED_SCALE,
  FIT_EPS_M,
  GROUP_SEED_OFFSET,
  HOUSE_BAYS_MAX,
  HOUSE_BLANK_SHARE,
  jitterFactor,
  LIT_DISTANT_BOOST,
  LIT_GROUP_SCALE,
  LIT_SEED_OFFSET,
  LIT_SEED_SCALE,
  litShareAt,
  paneCover,
  STOREY_MAX_M,
  STOREY_MIN_M,
  WALL_MIN_M,
  wallAlbedo,
} from '@/utils/facadeFit'
import {
  CARAVAN_DAY_FILL,
  createFacadeShader,
  FACADE_BRICKS,
  FACADE_GRAMMARS,
  FACADE_LIGHTS,
  FACADE_PALETTES,
  grammarCoverage,
  meanGlassLinear,
  openingMeanLinear,
  RIB_CREST_SHARE,
  ribCrest,
  SEAM_FILTER_MIN,
  seamShade,
  wallColourSrgb,
  windowCoverage,
} from '@/utils/facadeShader'

/** sRGB to linear light by the IEC 61966-2-1 transfer curve. */
function iecSrgbToLinear(channel: number): number {
  return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4
}

/** A number as the shader writes it: GLSL ES floats carry a decimal point. */
function glslFloat(value: number): string {
  return Number.isInteger(value) ? `${value}.0` : `${value}`
}

function glslVec2(value: readonly [number, number]): string {
  return `vec2(${value.map(glslFloat).join(', ')})`
}

/** The shader text of one function, from its signature to its closing brace. */
function functionText(text: string, signature: string): string {
  const start = text.indexOf(signature)
  expect(start, signature).toBeGreaterThan(-1)
  const end = text.indexOf('\n}', start)
  expect(end, signature).toBeGreaterThan(start)
  return text.slice(start, end + 2)
}

const GLASS_DARK_SRGB = [0.1, 0.13, 0.17]
const GLASS_LIGHT_SRGB = [0.22, 0.27, 0.32]

/** One class's value in a per-class select chain of the shader text. */
function perClassValue(text: string, name: string, code: FacadeClassCode): string {
  const start = text.indexOf(` ${name}(float facadeClass`)
  expect(start, name).toBeGreaterThan(-1)
  const body = text.slice(start, text.indexOf('\n}', start))
  const branch = body.match(new RegExp(`facadeClass == ${code}\\.0 \\? (.+?) : `))
  if (branch) return branch[1]
  const fallback = body.match(/ : \(([^()]+)\)+;/)
  if (fallback === null) throw new Error(`${name} has no generic fallback`)
  return fallback[1]
}

describe('windowCoverage', () => {
  it('is the window rectangle area as a share of the cell', () => {
    expect(windowCoverage([0.2, 0.32], [0.8, 0.82])).toBeCloseTo(0.3, 10)
  })

  it('is zero for an empty rectangle and one for the whole cell', () => {
    expect(windowCoverage([0.5, 0.5], [0.5, 0.5])).toBe(0)
    expect(windowCoverage([0, 0], [1, 1])).toBe(1)
  })
})

describe('meanGlassLinear', () => {
  it('is the mean of the two glass end colours in linear light', () => {
    const mean = meanGlassLinear()
    const expected = GLASS_DARK_SRGB.map(
      (dark, i) => (iecSrgbToLinear(dark) + iecSrgbToLinear(GLASS_LIGHT_SRGB[i])) / 2,
    )

    expect(mean[0]).toBeCloseTo(expected[0], 10)
    expect(mean[1]).toBeCloseTo(expected[1], 10)
    expect(mean[2]).toBeCloseTo(expected[2], 10)
  })
})

describe('facade grammars', () => {
  it('keeps the generic class on the window grid every building had before types', () => {
    const generic = FACADE_GRAMMARS[FacadeClass.GENERIC]

    expect(generic.bayM).toBe(2.6)
    expect(generic.floorM).toBe(3)
    expect(grammarCoverage(FacadeClass.GENERIC)).toBeCloseTo(0.3, 10)
    expect(openingMeanLinear(FacadeClass.GENERIC)).toEqual(meanGlassLinear())
  })

  it('gives offices and terminals continuous bands, more glass than the generic grid', () => {
    expect(grammarCoverage(FacadeClass.OFFICE)).toBeGreaterThan(0.5)
    expect(FACADE_GRAMMARS[FacadeClass.TERMINAL]).toEqual(FACADE_GRAMMARS[FacadeClass.OFFICE])
    expect(openingMeanLinear(FacadeClass.OFFICE)).toEqual(meanGlassLinear())
  })

  it('gives houses small punched windows, less glass than the generic grid', () => {
    expect(grammarCoverage(FacadeClass.HOUSE)).toBeLessThan(grammarCoverage(FacadeClass.GENERIC))
    expect(grammarCoverage(FacadeClass.HOUSE)).toBeGreaterThan(0.1)
  })

  it('gives garages open slab bands: dark gaps, no glass', () => {
    const garage = FACADE_GRAMMARS[FacadeClass.GARAGE]
    const gapMean = openingMeanLinear(FacadeClass.GARAGE)

    expect(garage.opening).toBe('gap')
    expect(grammarCoverage(FacadeClass.GARAGE)).toBeGreaterThan(0.5)
    expect(Math.max(...gapMean)).toBeLessThan(Math.min(...meanGlassLinear()))
  })

  it('gives hangars door panels with no openings', () => {
    expect(FACADE_GRAMMARS[FacadeClass.HANGAR].opening).toBe('none')
    expect(FACADE_GRAMMARS[FacadeClass.HANGAR].relief).toBe('panels')
    expect(grammarCoverage(FacadeClass.HANGAR)).toBe(0)
    expect(FACADE_GRAMMARS[FacadeClass.HANGAR].bayM).toBeGreaterThan(8)
  })

  it('gives domestic garages and carports a plain wall: no openings, no relief', () => {
    expect(FACADE_GRAMMARS[FacadeClass.PLAIN].opening).toBe('none')
    expect(FACADE_GRAMMARS[FacadeClass.PLAIN].relief).toBe('flat')
    expect(grammarCoverage(FacadeClass.PLAIN)).toBe(0)
  })

  it('gives every class added to the grid a grammar and a palette of its own', () => {
    const added = [
      FacadeClass.CANOPY,
      FacadeClass.RETAIL,
      FacadeClass.WAREHOUSE,
      FacadeClass.FIRE_STATION,
      FacadeClass.HOTEL,
      FacadeClass.TANK,
      FacadeClass.CARPORT,
      FacadeClass.CARAVAN,
      FacadeClass.TOWER,
      FacadeClass.TOWER_SHAFT,
    ]

    for (const code of added) {
      expect(FACADE_GRAMMARS[code].bayM).toBeGreaterThan(0)
      expect(FACADE_GRAMMARS[code].floorM).toBeGreaterThan(0)
      expect(FACADE_PALETTES[code]).toHaveLength(PACK_HASH_STATES)
    }
    expect(grammarCoverage(FacadeClass.HOTEL)).toBeGreaterThan(0.2)
    expect(FACADE_GRAMMARS[FacadeClass.CANOPY].opening).toBe('gap')
    expect(FACADE_GRAMMARS[FacadeClass.WAREHOUSE].opening).toBe('none')
  })

  it('never reads a detail from outside the fitted grid: a look has no position of its own', () => {
    const text = createFacadeShader().fragmentShaderText ?? ''
    const looks = text.slice(text.indexOf('void facadePane('), text.indexOf('struct FacadeSite'))

    expect(looks.length).toBeGreaterThan(1000)
    for (const name of ['positionMC', 'tangentMC', 'ground.', 'building.z']) expect(looks).not.toContain(name)
  })

  it('gives a control tower and its shaft one plain grammar, dark at night, and one concrete palette', () => {
    expect(FACADE_GRAMMARS[FacadeClass.TOWER]).toEqual({
      bayM: 1.5,
      floorM: 4.5,
      storeysFromLevels: false,
      opening: 'none',
      lo: [0, 0],
      hi: [0, 0],
      relief: 'flat',
    })
    expect(FACADE_GRAMMARS[FacadeClass.TOWER_SHAFT]).toEqual(FACADE_GRAMMARS[FacadeClass.TOWER])
    expect(FACADE_LIGHTS[FacadeClass.TOWER].shares).toEqual([0, 0, 0, 0, 0, 0, 0])
    expect(FACADE_LIGHTS[FacadeClass.TOWER_SHAFT].shares).toEqual([0, 0, 0, 0, 0, 0, 0])
    expect(FACADE_PALETTES[FacadeClass.TOWER_SHAFT]).toEqual(FACADE_PALETTES[FacadeClass.TOWER])
  })

  it('draws a civic building as a generic one by day', () => {
    const text = createFacadeShader().fragmentShaderText ?? ''

    expect(FacadeClass.CIVIC).toBe(17)
    expect(FACADE_GRAMMARS[FacadeClass.CIVIC]).toBe(FACADE_GRAMMARS[FacadeClass.GENERIC])
    expect(FACADE_PALETTES[FacadeClass.CIVIC]).toEqual(FACADE_PALETTES[FacadeClass.GENERIC])
    expect(grammarCoverage(FacadeClass.CIVIC)).toBeCloseTo(grammarCoverage(FacadeClass.GENERIC), 12)
    expect(openingMeanLinear(FacadeClass.CIVIC)).toEqual(openingMeanLinear(FacadeClass.GENERIC))
    expect({ ...FACADE_LIGHTS[FacadeClass.CIVIC], shares: FACADE_LIGHTS[FacadeClass.GENERIC].shares }).toEqual(
      FACADE_LIGHTS[FacadeClass.GENERIC],
    )
    expect(perClassValue(text, 'facadeGlassF0', FacadeClass.CIVIC)).toBe(
      perClassValue(text, 'facadeGlassF0', FacadeClass.GENERIC),
    )
    expect(perClassValue(text, 'facadeWash', FacadeClass.CIVIC)).toBe(
      perClassValue(text, 'facadeWash', FacadeClass.GENERIC),
    )
    expect(text).toContain(`else if (cls == ${FacadeClass.CIVIC}.0) facadeGeneric(c, d);`)
  })

  it('draws a bridge with the terminal grammar, lights, palette and near look', () => {
    const text = createFacadeShader().fragmentShaderText ?? ''

    expect(FacadeClass.BRIDGE).toBe(18)
    expect(FACADE_GRAMMARS[FacadeClass.BRIDGE]).toEqual(FACADE_GRAMMARS[FacadeClass.TERMINAL])
    const bridge = { ...FACADE_LIGHTS[FacadeClass.TERMINAL], shares: Array(7).fill(0.85), groundRowLit: false }
    expect(FACADE_LIGHTS[FacadeClass.BRIDGE]).toEqual(bridge)
    expect(FACADE_PALETTES[FacadeClass.BRIDGE]).toEqual(FACADE_PALETTES[FacadeClass.TERMINAL])
    for (const name of [
      'facadeLitLevel',
      'facadeLitMix',
      'facadeLitMean',
      'facadeGlassF0',
      'facadeWash',
      'facadeWallLinear',
      'facadeRelief',
      'facadeCell',
      'facadeOpeningRect',
      'facadeCover',
    ]) {
      expect(perClassValue(text, name, FacadeClass.BRIDGE), name).toBe(perClassValue(text, name, FacadeClass.TERMINAL))
    }
    expect(text).toContain(`else if (cls == ${FacadeClass.BRIDGE}.0) facadeTerminal(c, d);`)
  })

  it('draws a low terminal as a skybridge only where it is raised or a bridge', () => {
    const text = createFacadeShader().fragmentShaderText ?? ''
    const ctx = text.slice(text.indexOf('struct FacadeCtx {'), text.indexOf('};', text.indexOf('struct FacadeCtx {')))
    const terminal = text.slice(text.indexOf('void facadeTerminal('), text.indexOf('void facadeHangar('))

    expect(ctx).toContain('float raised;')
    expect(terminal).toContain('float low = (1.0 - step(6.0, c.wallH)) * c.raised;')
    expect(text).toContain(`look.raised = near.building.x == ${FacadeClass.BRIDGE}.0 ? 1.0 : step(0.5, near.ground.w);`)
  })

  it('draws a look for the control tower and one for its shaft', () => {
    const text = createFacadeShader().fragmentShaderText ?? ''

    expect(text).toContain(`else if (cls == ${FacadeClass.TOWER}.0) facadeTower(c, d);`)
    expect(text).toContain(`else if (cls == ${FacadeClass.TOWER_SHAFT}.0) facadeTowerShaft(c, d);`)
    expect(text).toContain('look.along = near.run.x;')
    expect(text).toContain('look.runLen = abs(near.run.y);')
    expect(text).toContain('look.closed = near.run.y < 0.0 ? 1.0 : 0.0;')
  })

  it('draws the cab and the catwalk on the tower only: the shaft is concrete and strips to 0.6 m below its top', () => {
    const text = createFacadeShader().fragmentShaderText ?? ''
    const body = (signature: string) => {
      const start = text.indexOf(signature)
      expect(start, signature).toBeGreaterThan(-1)
      return text.slice(start, text.indexOf('\n}', start))
    }
    const tower = body('void facadeTower(FacadeCtx c, inout FacadeDraw d)')
    const shaft = body('void facadeTowerShaft(FacadeCtx c, inout FacadeDraw d)')
    const strips = body('void facadeTowerStrips(FacadeCtx c, float top, inout FacadeDraw d)')

    expect(shaft).toContain('facadeTowerStrips(c, c.wallH - 0.6, d);')
    expect(tower).toContain('facadeTowerStrips(c, walkLo - 0.6, d);')
    for (const part of ['walk', 'glass', 'mullion', 'fascia']) {
      expect(tower).toContain(`float ${part} = `)
      expect(shaft).not.toContain(part)
      expect(strips).not.toContain(part)
    }
  })

  it('starts the tower strips at the wall height that decides which rings may close', () => {
    const text = createFacadeShader().fragmentShaderText ?? ''
    const start = text.indexOf('void facadeTowerStrips(')

    expect(text.slice(start, text.indexOf('\n}', start))).toContain(`step(${TOWER_STRIP_MIN_M.toFixed(1)}, c.wallH)`)
  })

  it('keeps the tower cab dark at night and leaves no look variant to switch', () => {
    const shader = createFacadeShader()
    const text = shader.fragmentShaderText ?? ''
    const start = text.indexOf('void facadeTower(')

    expect(start).toBeGreaterThan(-1)
    expect(text.slice(start, text.indexOf('\n}', start))).not.toContain('c.night')
    expect(text).not.toMatch(/towerVariant|variantB/)
    expect(Object.keys(shader.uniforms)).toEqual(['u_fade', 'u_fadeStart', 'u_fadeEnd', 'u_glassMean', 'u_localHour'])
  })

  it('draws slab lines on every grammar with openings', () => {
    for (const code of [FacadeClass.GENERIC, FacadeClass.GARAGE, FacadeClass.HOUSE, FacadeClass.OFFICE]) {
      expect(FACADE_GRAMMARS[code].relief).toBe('slabs')
    }
  })
})

/** The wall colour the shader picks for a building with these tags, through the packed style colour. */
function wallFor(tags: Record<string, string | number>): readonly number[] {
  const read = (name: string) => tags[name]
  const feature = { getPropertyInherited: read, getProperty: read } as unknown as Cesium.Cesium3DTileFeature
  const style = createBuildingStyle()
  const colour = (style.color as Cesium.StyleExpression).evaluateColor(feature, new Cesium.Color())
  const rgb = [colour.red, colour.green, colour.blue].map((c) => Math.round(c * 255)) as [number, number, number]
  const { facadeClass } = decodePackedColour(rgb)
  return wallColourSrgb(facadeClass as FacadeClassCode, Math.floor(featureHash(feature) * PACK_HASH_STATES))
}

describe('wall palette', () => {
  it('has a curated entry per hash state for every class', () => {
    for (const code of Object.values(FacadeClass)) {
      expect(FACADE_PALETTES[code]).toHaveLength(PACK_HASH_STATES)
      for (const entry of FACADE_PALETTES[code]) {
        for (const channel of entry) {
          expect(channel).toBeGreaterThan(0.3)
          expect(channel).toBeLessThanOrEqual(1)
        }
      }
    }
  })

  it('keeps every wall light: no entry under L* 59, brick included', () => {
    const lightness = ([r, g, b]: readonly number[]) => {
      const y = 0.2126 * iecSrgbToLinear(r) + 0.7152 * iecSrgbToLinear(g) + 0.0722 * iecSrgbToLinear(b)
      return 116 * Math.cbrt(y) - 16
    }

    for (const code of Object.values(FacadeClass)) {
      for (const entry of FACADE_PALETTES[code]) expect(lightness(entry), `class ${code}`).toBeGreaterThan(59)
    }
    expect(FACADE_BRICKS).toHaveLength(2)
    for (const brick of FACADE_BRICKS) expect(lightness(brick), `brick ${brick.join(', ')}`).toBeGreaterThan(59)
  })

  it('keeps every wall albedo at or under 1 after lightening and the largest tint jitter', () => {
    const tones = [...Object.values(FacadeClass).flatMap((code) => FACADE_PALETTES[code]), ...FACADE_BRICKS]

    for (const tone of tones) {
      const linear = tone.map(iecSrgbToLinear) as [number, number, number]
      for (const [light, warm] of [
        [-1, -1],
        [-1, 1],
        [1, -1],
        [1, 1],
      ]) {
        for (const channel of wallAlbedo(linear, jitterFactor(light, warm))) {
          expect(channel, `${tone.join(', ')} at ${light}, ${warm}`).toBeLessThanOrEqual(1)
        }
      }
    }
  })

  it('caps the albedo again after the highlights and the grime, before the near colour is taken', () => {
    const text = createFacadeShader().fragmentShaderText ?? ''
    const grime = text.indexOf('draw.col *= mix(1.0, mix(0.84, 1.0, smoothstep(0.0, 1.4, look.y))')
    const cap = text.indexOf('draw.col = facadeAlbedo(draw.col, vec3(1.0));')
    const near = text.indexOf('vec3 nearColour')

    expect(grime).toBeGreaterThan(-1)
    expect(cap).toBeGreaterThan(grime)
    expect(near).toBeGreaterThan(cap)
  })

  it('takes the no-grid heights of the wainscot, the hotel brick and the caravan from the row pitch of their own wall', () => {
    const text = createFacadeShader().fragmentShaderText ?? ''

    expect(text).toContain(
      `float head = c.bands.x + (S > 0.0 ? c.lo.y - 0.05 * S : ${FACADE_WINDOW_LO[1] - 0.05} * c.rowPitch);`,
    )
    expect(text).toContain(
      'float zone = facadeBelow(c.y, c.bands.x + 2.0 * (c.size.y > 0.0 ? c.size.y : c.rowPitch), c.m.y);',
    )
    expect(text).toContain('float S = c.size.y > 0.0 ? c.size.y : c.rowPitch;')
    expect(text).toContain('look.rowPitch = facadePitch(wallH, near.grammar, near.building.y);')
    expect(text).not.toContain('0.648')
  })

  // This body is the GLSL twin of houseBayBlank in facadeFit.ts; facadeBayPick's seed, the twin of bayPickSeed, is
  // pinned in "seeds its picks with the constants facadeFit.ts uses" below. Change the TypeScript twin with any change here, line for line.
  it('keeps the GLSL house blank identical to its TypeScript twin', () => {
    const text = createFacadeShader().fragmentShaderText ?? ''
    const body = (signature: string, end: string) => {
      const start = text.indexOf(signature)
      return text.slice(start, text.indexOf(end, start) + 2)
    }
    const blank = [
      'float facadeHouseBlank(FacadeCtx c) {',
      `  if (c.bays < 1.5 || c.bayPick >= ${HOUSE_BLANK_SHARE}) return 0.0;`,
      `  for (int i = 0; i < ${HOUSE_BAYS_MAX}; i++) {`,
      '    if (float(i) >= c.bays) break;',
      '    if (float(i) == c.id.x) continue;',
      '    if (facadeBayPick(float(i), c.runId) > c.bayPick) return 1.0;',
      '  }',
      '  return 0.0;',
      '}',
    ]

    expect(body('float facadeHouseBlank(FacadeCtx c)', '\n}')).toBe(blank.join('\n'))
  })

  it('always picks the same entry for the same position', () => {
    const at = { building: 'house', 'cesium#latitude': 37.72118, 'cesium#longitude': -122.22054 }
    const first = wallFor(at)

    expect(wallFor({ ...at, 'building:levels': '2' })).toEqual(first)
    expect(wallFor({ ...at })).toEqual(first)
  })

  it('spreads neighbouring buildings across the palette', () => {
    const seen = new Map<string, number>()
    for (let i = 0; i < 8; i++) {
      for (let j = 0; j < 8; j++) {
        const tags = {
          building: 'house',
          'cesium#latitude': 37.7212 + i * 1e-4,
          'cesium#longitude': -122.2205 + j * 1e-4,
        }
        const key = wallFor(tags).join(',')
        seen.set(key, (seen.get(key) ?? 0) + 1)
      }
    }

    expect(seen.size).toBe(PACK_HASH_STATES)
    for (const count of seen.values()) {
      expect(count).toBeGreaterThanOrEqual(8)
    }
  })

  it('picks from the building class palette', () => {
    const at = { 'cesium#latitude': 37.61568, 'cesium#longitude': -122.38905 }

    expect(FACADE_PALETTES[FacadeClass.HANGAR]).toContainEqual(wallFor({ ...at, building: 'hangar' }))
    expect(FACADE_PALETTES[FacadeClass.HOUSE]).toContainEqual(wallFor({ ...at, building: 'house' }))
  })
})

describe('createFacadeShader', () => {
  it('shades the diffuse colour of a roof and of no wall', () => {
    const text = createFacadeShader().fragmentShaderText ?? ''
    const roofTest = `if (dot(site.normalWC, site.upWC) > ${FACADE_ROOF_COS}) {`
    const shade = `material.diffuse *= ${FACADE_ROOF_SHADE.toFixed(FACADE_ROOF_SHADE % 1 === 0 ? 1 : 2)};`

    expect(text).toContain([roofTest, `    ${shade}`, '    return;', '  }'].join('\n'))
    expect(text.split('material.diffuse *=')).toHaveLength(2)
  })

  it('starts with the fade off and the default fade range', () => {
    const { uniforms } = createFacadeShader()

    expect(uniforms.u_fade.value).toBe(0)
    expect(uniforms.u_fadeStart.value).toBe(0.25)
    expect(uniforms.u_fadeEnd.value).toBe(0.6)
    expect(uniforms.u_cover).toBeUndefined()
    expect(uniforms.u_fade.type).toBe(Cesium.UniformType.FLOAT)
    expect(uniforms.u_glassMean.type).toBe(Cesium.UniformType.VEC3)
  })

  it('switches the facade night curve at the shared sun elevation sine thresholds', () => {
    const text = createFacadeShader().fragmentShaderText ?? ''

    expect(text).toContain('return smoothstep(0.05, -0.12, sunUp);')
  })

  it('fades the grid with distance only by day, scaling the fade by one minus the night factor', () => {
    const text = createFacadeShader().fragmentShaderText ?? ''
    const night = 'float night = facadeNight(fsInput.attributes.positionWC);'
    const fadeDetail = 'float fadeDetail = 1.0 - smoothstep(u_fadeStart, u_fadeEnd, max(aa.x, aa.y));'
    const detail = 'float detail = mix(1.0, fadeDetail, u_fade * (1.0 - night)) * step(0.0, ground.w);'

    expect(text).toContain(night)
    expect(text).toContain(detail)
    expect(text.indexOf(night)).toBeLessThan(text.indexOf(fadeDetail))
    expect(text.indexOf(night)).toBeLessThan(text.indexOf(detail))
  })

  it('carries each class its own lit share, and the far tint glows by that share', () => {
    const text = createFacadeShader().fragmentShaderText ?? ''

    expect(litShareAt(FACADE_LIGHTS[FacadeClass.TERMINAL].shares, 20)).toBe(0.6)
    expect(litShareAt(FACADE_LIGHTS[FacadeClass.HOTEL].shares, 20)).toBe(0.375)
    expect(litShareAt(FACADE_LIGHTS[FacadeClass.OFFICE].shares, 20)).toBe(0.1875)
    expect(text).toContain('float litShare = facadeLitShare(building.x) * glassy;')
    expect(text).toContain('vec3 farEmissive = litEmissive * cover * litShare;')
    expect(text).toContain('vec3 litEmissive = facadeLitMean(building.x) * night;')
  })

  it("scales each class's lit share by the local hour", () => {
    const shader = createFacadeShader()
    const text = shader.fragmentShaderText ?? ''
    const interpolate = [
      'float facadeLitShare(float facadeClass) {',
      '  vec4 lo = facadeLitKnotsLo(facadeClass);',
      '  vec3 hi = facadeLitKnotsHi(facadeClass);',
      '  float t = mod(u_localHour - 18.0, 24.0);',
      '  float s01 = mix(lo.x, lo.y, clamp(t / 2.0, 0.0, 1.0));',
      '  float s12 = mix(lo.y, lo.z, clamp((t - 2.0) / 2.0, 0.0, 1.0));',
      '  float s23 = mix(lo.z, lo.w, clamp((t - 4.0) / 2.0, 0.0, 1.0));',
      '  float s34 = mix(lo.w, hi.x, clamp((t - 6.0) / 2.0, 0.0, 1.0));',
      '  float s45 = mix(hi.x, hi.y, clamp((t - 8.0) / 3.0, 0.0, 1.0));',
      '  float s56 = mix(hi.y, hi.z, clamp((t - 11.0) / 2.0, 0.0, 1.0));',
      '  float s60 = mix(hi.z, lo.x, clamp((t - 13.0) / 11.0, 0.0, 1.0));',
      '  float share = mix(s01, s12, step(2.0, t));',
      '  share = mix(share, s23, step(4.0, t));',
      '  share = mix(share, s34, step(6.0, t));',
      '  share = mix(share, s45, step(8.0, t));',
      '  share = mix(share, s56, step(11.0, t));',
      '  return mix(share, s60, step(13.0, t));',
      '}',
    ]

    expect(shader.uniforms.u_localHour.type).toBe(Cesium.UniformType.FLOAT)
    expect(shader.uniforms.u_localHour.value).toBe(20)
    expect(text).toContain(interpolate.join('\n'))
    expect(text).toContain('facadeClass == 4.0 ? vec4(0.3375, 0.1875, 0.09, 0.0375) :')
    expect(text).toContain('facadeClass == 4.0 ? vec3(0.03, 0.045, 0.225) :')
    expect(text).toContain('facadeClass == 17.0 ? vec4(0.15, 0.075, 0.0225, 0.015) :')
    expect(text).toContain('facadeClass == 17.0 ? vec3(0.015, 0.0225, 0.1875) :')
    expect(text).toContain('facadeClass == 8.0 ? vec4(0.8, 0.7, 0.1, 0.0) :')
    expect(text).toContain('facadeClass == 8.0 ? vec3(0.0, 0.0, 0.3) :')
  })

  it('raises the glow of a window smaller than a pixel', () => {
    const text = createFacadeShader().fragmentShaderText ?? ''
    const cover = [
      'float facadePaneCover(float q, float lo, float hi, float cell, float m) {',
      '  float width = max(m, 0.0001);',
      '  float w = hi - lo;',
      '  float repeat = step(0.0, lo);',
      '  float a = q - 0.5 * width;',
      '  float b = q + 0.5 * width;',
      '  float ia = repeat * floor(a / cell);',
      '  float ib = repeat * floor(b / cell);',
      '  return ((ib - ia) * w + clamp(b - ib * cell - lo, 0.0, w) - clamp(a - ia * cell - lo, 0.0, w)) / width;',
      '}',
    ]
    const glow = [
      '  vec2 paneLo = lo + fw;',
      '  vec2 paneHi = hi - fw;',
      '  vec2 paneW = max(paneHi - paneLo, vec2(0.01));',
      '  float litShow = facadePaneCover(q.x, paneLo.x, paneHi.x, b, c.m.x) * facadePaneCover(q.y, paneLo.y, paneHi.y, c.size.y, c.m.y)',
      '    * (1.0 - topShadow) * (1.0 - sideShadow) * (1.0 - mullion);',
      '  float distant = mix(1.0, 1.6, smoothstep(0.5, 1.5, max(c.m.x / paneW.x, c.m.y / paneW.y)));',
    ]

    expect(LIT_DISTANT_BOOST).toBe(1.6)
    expect(text).toContain(cover.join('\n'))
    expect(text).toContain('float show = pane * (1.0 - topShadow) * (1.0 - sideShadow) * (1.0 - mullion);')
    expect(text).toContain('d.emi += show * c.refl * c.F;')
    expect(text).toContain(glow.join('\n'))
    expect(text).toContain(
      'd.emi += c.night * (litShow * distant * c.lit * mix(0.65, 1.0, fy) * c.glow + show * (1.0 - c.lit) * ',
    )
  })

  it('draws a door that starts below its cell once, with no line at the cell edge', () => {
    const text = createFacadeShader().fragmentShaderText ?? ''
    const cell = 3.2
    const lo = -0.31
    const hi = 2.4

    expect(text).toContain('float repeat = step(0.0, lo);')
    expect(text).toContain('float ia = repeat * floor(a / cell);')
    expect(text).toContain('float ib = repeat * floor(b / cell);')
    for (let i = 0; i <= 50; i++) {
      const q = -0.2 + i * 0.05
      expect(paneCover(q, lo, hi, cell, 0.01), `q ${q}`).toBeCloseTo(1, 6)
    }
    expect(paneCover(3.19, lo, hi, cell, 0.01)).toBeCloseTo(0, 6)
    expect(paneCover(3.25, lo, hi, cell, 0.01)).toBeCloseTo(0, 6)
    for (const footprint of [0.01, 0.1, 0.3, 1]) {
      for (let i = 0; i <= 200; i++) {
        const q = -2 + i * 0.05
        const cover = paneCover(q, lo, hi, cell, footprint)
        expect(cover, `footprint ${footprint}, q ${q}`).toBeGreaterThanOrEqual(0)
        expect(cover, `footprint ${footprint}, q ${q}`).toBeLessThanOrEqual(1 + 1e-9)
      }
    }
  })

  it('folds no constant into the far wall', () => {
    const text = createFacadeShader().fragmentShaderText ?? ''

    expect(text).toMatch(/vec3 farWall = wall \* mix\(1\.0, [0-9.]+, panels\);/)
  })

  it('jitters the wall tint from the lookup hash alone, never the ground point', () => {
    const text = createFacadeShader().fragmentShaderText ?? ''
    const stages = text.slice(text.indexOf('struct FacadeSite'))
    const site = functionText(text, 'FacadeSite facadeSite(')
    const main = functionText(text, 'void fragmentMain(')
    const body = site.slice(site.indexOf('{\n') + 2)
    const outsideCall = stages.replace('facadeSite(fsInput, ground.xyz)', 'facadeSite(fsInput, ...)')

    expect(text).toContain('vec2 jitter = (fract(top.yy * vec2(251.0, 419.0)) * 2.0 - 1.0) * step(0.0, ground.w);')
    expect(stages.match(/ground\.xyz/g)).toEqual(['ground.xyz'])
    expect(main).toContain('facadeSite(fsInput, ground.xyz)')
    expect(outsideCall).not.toMatch(/ground\.[xyz]/)
    expect(body.match(/groundPoint/g)).toHaveLength(1)
    expect(site.match(/groundPoint/g)).toHaveLength(2)
    expect(stages.match(/groundPoint/g)).toHaveLength(2)
  })

  it('adds nothing to the far path but the jitter and the class constants', () => {
    const text = createFacadeShader().fragmentShaderText ?? ''
    const body = functionText(text, 'void fragmentMain(')
    const farReturn = body.indexOf('return;', body.indexOf('if (detail <= 0.001)'))
    const before = [
      body.slice(0, farReturn),
      functionText(text, 'FacadeSite facadeSite('),
      functionText(text, 'FacadeFar facadeFar('),
    ].join('\n')
    const context = functionText(text, 'FacadeCtx facadeContext(')
    const sky = functionText(text, 'vec3 facadeSky(')

    for (const near of ['facadeLook(', 'facadeLitGlow(', 'facadeWindowLit(', 'reflect(', 'facadeBands(']) {
      expect(before, near).not.toContain(near)
    }
    for (const near of ['facadeSky(', 'facadeContext(', 'facadeLook(']) {
      expect(body.indexOf(near), near).toBeGreaterThan(farReturn)
    }
    for (const near of ['facadeLitGlow(', 'facadeWindowLit(', 'facadeBands(']) {
      expect(context.indexOf(near), near).toBeGreaterThan(-1)
    }
    expect(sky).toContain('reflect(')
  })

  it('takes screen-space derivatives before any branch in the fragment', () => {
    const text = createFacadeShader().fragmentShaderText ?? ''
    const body = functionText(text, 'void fragmentMain(')
    const site = functionText(text, 'FacadeSite facadeSite(')

    expect(site).toContain('fwidth(')
    expect(body.indexOf('facadeSite(')).toBeGreaterThan(-1)
    expect(body.indexOf('if (')).toBeGreaterThan(body.indexOf('facadeSite('))
    expect(body.indexOf('return')).toBeGreaterThan(body.indexOf('facadeSite('))
  })

  it('reads the packed style colour only where the tileset carries feature ids', () => {
    const text = createFacadeShader().fragmentShaderText ?? ''
    const body = functionText(text, 'void fragmentMain(')
    const guard = body.indexOf('#ifdef HAS_SELECTED_FEATURE_ID')
    const read = body.indexOf('selectedFeatureIdStage(')

    expect(guard).toBeGreaterThan(-1)
    expect(read).toBeGreaterThan(guard)
    expect(body.indexOf('#endif', guard)).toBeGreaterThan(read)
  })

  it("reads the building's base from the lookup texture only where feature ids and the bound lookup both exist", () => {
    const text = createFacadeShader().fragmentShaderText ?? ''
    const body = functionText(text, 'void fragmentMain(')
    const guard = body.indexOf(`#if defined(HAS_SELECTED_FEATURE_ID) && defined(${BUILDING_LOOKUP_DEFINE})`)
    const read = body.indexOf(`ground = lookupInRange ? ${glslBuildingLookupRead('styled.id', '0')} : ground;`)
    const topRead = body.indexOf(`top = lookupInRange ? ${glslBuildingLookupRead('styled.id', '1')} : top;`)

    expect(guard).toBeGreaterThan(-1)
    expect(read).toBeGreaterThan(guard)
    expect(topRead).toBeGreaterThan(read)
    expect(body.indexOf('texelFetch(')).toBe(read + 'ground = lookupInRange ? '.length)
    expect(body.indexOf('#endif', guard)).toBeGreaterThan(topRead)
  })

  it('reads the lookup only for feature ids inside the texture width, leaving the sentinel defaults outside', () => {
    const text = createFacadeShader().fragmentShaderText ?? ''
    const body = functionText(text, 'void fragmentMain(')
    const width = `textureSize(${BUILDING_LOOKUP_SAMPLER}, 0).x`
    const check = `bool lookupInRange = styled.id >= 0 && styled.id < ${width};`
    const guard =
      `${check}\n` +
      `  ground = lookupInRange ? ${glslBuildingLookupRead('styled.id', '0')} : ground;\n` +
      `  top = lookupInRange ? ${glslBuildingLookupRead('styled.id', '1')} : top;`
    const open = body.indexOf(guard)

    expect(open).toBeGreaterThan(-1)
    expect(body.indexOf(`#if defined(HAS_SELECTED_FEATURE_ID) && defined(${BUILDING_LOOKUP_DEFINE})`)).toBeLessThan(
      open,
    )
    expect(body.indexOf('#endif', open)).toBeGreaterThan(open + guard.length)
    expect(body.indexOf('vec4 ground = vec4(0.0, 0.0, 0.0, -1.0);')).toBeLessThan(open)
    expect(body.indexOf('vec4 top = ')).toBeLessThan(open)
  })

  it('starts the base and wall row at the no-lookup sentinels, so a tile without one never draws rows', () => {
    const text = createFacadeShader().fragmentShaderText ?? ''
    const body = functionText(text, 'void fragmentMain(')

    expect(text).toContain('vec4 ground = vec4(0.0, 0.0, 0.0, -1.0);')
    expect(body.indexOf('vec4 top = vec4(0.0, 0.0, 0.0, 0.0);')).toBeGreaterThan(-1)
    expect(body.indexOf('vec4 top = vec4(0.0, 0.0, 0.0, 0.0);')).toBeLessThan(body.indexOf('#if defined('))
  })

  it('marks a raised building part by the ground offset, which gets no base band or grime', () => {
    const text = createFacadeShader().fragmentShaderText ?? ''

    expect(text).toContain('float grounded = 1.0 - step(0.5, ground.w);')
    expect(text).toContain('draw.base *= grounded;')
    expect(text).toContain('draw.grime *= grounded;')
  })

  it('lights no street wash under a raised part or a bridge', () => {
    const text = createFacadeShader().fragmentShaderText ?? ''
    const wash =
      'vec3 nearEmissive = draw.emi + facadeWash(building.x) * (1.0 - look.raised) * 0.04 * far.wall * night' +
      ' * (1.0 - smoothstep(0.0, 3.0, look.y));'

    expect(text).toContain(wash)
  })

  it('draws a hangar door eight tenths of the wall between its bands, across every row', () => {
    const text = createFacadeShader().fragmentShaderText ?? ''
    const hangar = text.slice(text.indexOf('void facadeHangar('), text.indexOf('void facadeHouse('))

    expect(hangar).toContain('if (c.longest < 0.5 || facadeColumn(c) < 0.5) return;')
    expect(hangar).toContain('float S = c.wallH - c.bands.x - c.bands.y;')
    expect(hangar).toContain('0.8 * S')
    expect(hangar).not.toContain('c.size.y')
    expect(hangar).not.toContain('c.id.y > 0.5')
  })

  it('takes the row below the ground row as the ground row for the window picks', () => {
    const text = createFacadeShader().fragmentShaderText ?? ''
    const body = functionText(text, 'void fragmentMain(')
    const context = functionText(text, 'FacadeCtx facadeContext(')

    expect(body).toContain('vec2 pickId = vec2(id.x, max(id.y, 0.0));')
    expect(body).toContain('float glassPick = facadeHash12(vec2(facadeHash12(pickId), run.z));')
    expect(body).toContain(
      `float litPick = facadeHash12(vec2(facadeHash12(pickId * ${glslFloat(LIT_SEED_SCALE)} + ${glslVec2(LIT_SEED_OFFSET)}), run.z));`,
    )
    expect(context).toContain(
      'look.lit = facadeWindowLit(near.pickId, near.run.z, near.litPick, far.litShare, near.lightMix.w, near.building.x);',
    )
  })

  it("picks the wall palette entry from the lookup's hash, not from the packed colour", () => {
    const text = createFacadeShader().fragmentShaderText ?? ''
    const decode = text.slice(text.indexOf('vec4 facadeDecode('), text.indexOf('}', text.indexOf('vec4 facadeDecode(')))

    expect(text).toContain(
      `float paletteIndex = clamp(floor(top.y * ${PACK_HASH_STATES}.0), 0.0, ${PACK_HASH_STATES - 1}.0);`,
    )
    expect(text).toContain('facadeWallLinear(building.x, paletteIndex)')
    expect(decode).not.toContain(`${PACK_HASH_STATES}.0`)
    expect(decode).toContain('return vec4(code.r, code.g,')
  })

  // The patched stage declares the sampler (installBuildingLookupStage), as it does the lookup's; a
  // second declaration in the shader text would not compile.
  it('reads the face table only on the near path, after the far return', () => {
    const text = createFacadeShader().fragmentShaderText ?? ''
    const body = functionText(text, 'void fragmentMain(')
    const farReturn = body.indexOf('return;', body.indexOf('if (detail <= 0.001)'))
    const match = body.indexOf('facadeFace(')

    expect(BUILDING_FACES_SAMPLER).toBe('tc3d_buildingFaces')
    expect(text).not.toContain(`uniform sampler2D ${BUILDING_FACES_SAMPLER}`)
    expect(body).not.toContain(BUILDING_FACES_SAMPLER)
    expect(farReturn).toBeGreaterThan(-1)
    expect(match).toBeGreaterThan(farReturn)
    expect(body.indexOf('facadeFace(')).toBe(body.lastIndexOf('facadeFace('))
  })

  it('bounds the face loop by the per-feature cap and clamps every face read into the table', () => {
    const text = createFacadeShader().fragmentShaderText ?? ''
    const reads = text.split(`texelFetch(${BUILDING_FACES_SAMPLER}, `).slice(1)

    expect(text).toContain(`const int FACADE_FACES_MAX = ${FACES_PER_FEATURE_MAX};`)
    expect(text).toContain('for (int i = 0; i < FACADE_FACES_MAX; i++) {\n    if (i >= count) break;')
    expect(text).toContain('return ivec2(k % size.x, min(k / size.x, size.y - 1));')
    expect(reads).toHaveLength(5)
    for (const read of reads) expect(read.startsWith('facadeFaceTexel(')).toBe(true)
  })

  it('reads faces with texelFetch only and takes no derivative in the face match', () => {
    const text = createFacadeShader().fragmentShaderText ?? ''
    const start = text.indexOf('ivec2 facadeFaceTexel(')
    const helpers = text.slice(start, text.indexOf('struct FacadeSite'))
    const site = functionText(text, 'FacadeSite facadeSite(')
    const body = functionText(text, 'void fragmentMain(')

    expect(start).toBeGreaterThan(-1)
    for (const derivative of ['fwidth', 'dFdx', 'dFdy', 'texture(']) expect(helpers).not.toContain(derivative)
    expect(site).toContain('vec2 metresAa = fwidth(vec2(s, h));')
    expect(body.indexOf('facadeSite(')).toBeGreaterThan(-1)
    expect(body.indexOf('if (')).toBeGreaterThan(body.indexOf('facadeSite('))
    expect(body).toContain('vec2 fitAa = max(site.metresAa / max(size, vec2(1e-4)), vec2(1e-4));')
  })

  it("takes the matched face's coordinate along cross(upMC, the face's normal)", () => {
    const text = createFacadeShader().fragmentShaderText ?? ''

    expect(text).toContain('float s = dot(p, normalize(cross(up, plane.xyz)));')
    expect(text).toContain(
      'facadeFace(int(top.z + 0.5), int(top.w + 0.5), site.local, site.normalMC, site.upMC, run, heights)',
    )
    expect(text).toContain('vec2 id = floor(cell);')
  })

  it('seeds its picks with the constants facadeFit.ts uses', () => {
    const text = createFacadeShader().fragmentShaderText ?? ''

    expect(text).toContain('float glassPick = facadeHash12(vec2(facadeHash12(pickId), run.z));')
    expect(text).toContain(
      `float litPick = facadeHash12(vec2(facadeHash12(pickId * ${glslFloat(LIT_SEED_SCALE)} + ${glslVec2(LIT_SEED_OFFSET)}), run.z));`,
    )
    expect(text).toContain(
      `return facadeHash12(vec2(facadeHash12(vec2(bay * ${glslFloat(BAY_SEED_SCALE)}, ${glslFloat(BAY_SEED_ROW)})), runId));`,
    )
    expect(text).toContain(
      `  vec2 seed = vec2(floor(id.x / groupBays), id.y) * ${glslFloat(LIT_GROUP_SCALE)} + ${glslVec2(GROUP_SEED_OFFSET)};`,
    )
    expect(text).not.toContain('+ vec2(run.z')
  })

  it('writes the TypeScript constants of the match and the fit into the GLSL', () => {
    const text = createFacadeShader().fragmentShaderText ?? ''
    const floats: [string, number][] = [
      ['FACADE_FACE_GATE_COS', FACE_GATE_COS],
      ['FACADE_FACE_PLANE_TOL', FACE_PLANE_TOL_M],
      ['FACADE_FACE_S_TOL', FACE_S_TOL_M],
      ['FACADE_PIER', FACADE_PIER_M],
      ['FACADE_BASE_BAND', FACADE_BASE_BAND_M],
      ['FACADE_PARAPET', FACADE_PARAPET_M],
      ['FACADE_STOREY_MIN', STOREY_MIN_M],
      ['FACADE_STOREY_MAX', STOREY_MAX_M],
      ['FACADE_BAND_MIN', BAND_MIN_M],
      ['FACADE_WALL_MIN', WALL_MIN_M],
      ['FACADE_FIT_EPS', FIT_EPS_M],
    ]

    for (const [name, value] of floats) {
      expect(text).toContain(`const float ${name} = ${Number.isInteger(value) ? `${value}.0` : value};`)
    }
  })

  // These bodies are the GLSL twins of matchFace and fitOpening in facadeFit.ts, whose tests check
  // what the shader draws. Change the TypeScript twin with any change here, line for line.
  it('keeps the GLSL face match and fit identical to their TypeScript twins', () => {
    const text = createFacadeShader().fragmentShaderText ?? ''
    const body = (signature: string, end: string) => {
      const start = text.indexOf(signature)
      return text.slice(start, text.indexOf(end, start) + 2)
    }
    const face = [
      'float facadeFace(int first, int count, vec3 p, vec3 n, vec3 up, out vec3 run, out vec2 heights) {',
      '  run = vec3(0.0);',
      '  heights = vec2(0.0);',
      '  for (int i = 0; i < FACADE_FACES_MAX; i++) {',
      '    if (i >= count) break;',
      '    int k = 3 * (first + i);',
      '    vec4 plane = texelFetch(tc3d_buildingFaces, facadeFaceTexel(k), 0);',
      '    if (dot(n, plane.xyz) < FACADE_FACE_GATE_COS || abs(dot(p, plane.xyz) - plane.w) > FACADE_FACE_PLANE_TOL) continue;',
      '    vec4 ends = texelFetch(tc3d_buildingFaces, facadeFaceTexel(k + 1), 0);',
      '    float s = dot(p, normalize(cross(up, plane.xyz)));',
      '    if (s < ends.x - FACADE_FACE_S_TOL || s > ends.y + FACADE_FACE_S_TOL) continue;',
      '    vec4 span = texelFetch(tc3d_buildingFaces, facadeFaceTexel(k + 2), 0);',
      '    run = vec3(ends.z + clamp(s, ends.x, ends.y) - ends.x, ends.w, span.z);',
      '    heights = span.xy;',
      '    return 1.0;',
      '  }',
      '  return 0.0;',
      '}',
    ]
    const fit = [
      'float facadeFit(float matched, vec3 run, vec2 heights, float h, vec4 grammar, float levels, out vec2 cell, out vec2 size) {',
      '  cell = vec2(0.0);',
      '  size = vec2(0.0);',
      '  float closed = run.y < 0.0 ? 1.0 : 0.0;',
      '  float len = abs(run.y);',
      '  float pier = (1.0 - closed) * FACADE_PIER;',
      '  float span = facadeSpan(run);',
      '  float wall = heights.y - heights.x;',
      '  float rows = facadeRows(wall, grammar, levels);',
      '  vec2 bands = facadeBands(wall, rows);',
      '  float bottom = heights.x + bands.x;',
      '  float usable = heights.y - bands.y - bottom;',
      '  if (matched < 0.5 || span <= 0.0 || wall < FACADE_WALL_MIN - FACADE_FIT_EPS) return 0.0;',
      '  float bays = facadeBays(span, grammar);',
      '  float bay = span / bays;',
      '  float pitch = usable / rows;',
      '  float along = closed > 0.5 ? mod(run.x, len) : run.x - pier;',
      '  cell = vec2(along / bay, (h - bottom) / pitch);',
      '  size = vec2(bay, pitch);',
      '  vec2 index = floor(cell);',
      '  return step(0.0, index.x) * step(index.x, bays - 1.0) * step(0.0, index.y) * step(index.y, rows - 1.0);',
      '}',
    ]
    const rows = [
      'float facadeRows(float wall, vec4 grammar, float levels) {',
      '  float wanted = grammar.w > 0.5 && levels >= 1.0',
      '    ? max(levels, ceil((wall - FACADE_FIT_EPS) / FACADE_STOREY_MAX))',
      '    : max(1.0, floor((wall + FACADE_FIT_EPS) / grammar.y + 0.5));',
      '  return max(1.0, min(wanted, floor((wall - 2.0 * FACADE_BAND_MIN + FACADE_FIT_EPS) / FACADE_STOREY_MIN)));',
      '}',
    ]
    const bays = [
      'float facadeBays(float span, vec4 grammar) {',
      '  return max(1.0, floor((span + FACADE_FIT_EPS) / grammar.x + 0.5));',
      '}',
    ]

    const bands = [
      'vec2 facadeBands(float wall, float rows) {',
      '  float scale = clamp((wall - rows * FACADE_STOREY_MIN) / (FACADE_BASE_BAND + FACADE_PARAPET), 0.0, 1.0);',
      '  return max(vec2(FACADE_BASE_BAND, FACADE_PARAPET) * scale, vec2(FACADE_BAND_MIN));',
      '}',
    ]

    expect(body('float facadeRows(float wall', '\n}')).toBe(rows.join('\n'))
    expect(body('float facadeBays(float span', '\n}')).toBe(bays.join('\n'))
    const pitch = [
      'float facadePitch(float wall, vec4 grammar, float levels) {',
      '  float rows = facadeRows(wall, grammar, levels);',
      '  vec2 bands = facadeBands(wall, rows);',
      '  return (wall - bands.x - bands.y) / rows;',
      '}',
    ]

    expect(body('vec2 facadeBands(float wall', '\n}')).toBe(bands.join('\n'))
    expect(body('float facadePitch(float wall', '\n}')).toBe(pitch.join('\n'))
    expect(body('float facadeFace(int first', '\n}')).toBe(face.join('\n'))
    expect(body('float facadeFit(float matched', '\n}')).toBe(fit.join('\n'))
  })

  it('clamps the feature id into the lookup on both sides', () => {
    const text = createFacadeShader().fragmentShaderText ?? ''

    expect(text).toContain(`ivec2(clamp(styled.id, 0, textureSize(${BUILDING_LOOKUP_SAMPLER}, 0).x - 1), `)
  })

  it('drops the floor-line detail where the lookup is missing, after the derivatives and without a branch', () => {
    const text = createFacadeShader().fragmentShaderText ?? ''
    const body = functionText(text, 'void fragmentMain(')
    const site = functionText(text, 'FacadeSite facadeSite(')
    const gate = body.search(/float detail = [^;\n]*\* step\(0\.0, ground\.w\);/)

    expect(site).toContain('fwidth(')
    expect(gate).toBeGreaterThan(body.indexOf('facadeSite('))
    expect(body.indexOf('if (')).toBeGreaterThan(gate)
  })

  it("measures heights from the building's base, in the face table's frame", () => {
    const text = createFacadeShader().fragmentShaderText ?? ''

    expect(text).not.toContain('float h = dot(positionMC, upMC);')
    expect(text).toContain('vec3 local = positionMC - groundPoint;')
    expect(text).toContain('float h = dot(local, upMC);')
    expect(text).toContain('float s = dot(local, tangentMC);')
    expect(text).toContain('facadeFit(matched, run, heights, site.h, grammar, building.y, cell, size)')
  })

  // applyBuildingStyle sets the MIX blend at amount 0, so Cesium's CPU styling multiplies the lit
  // result (diffuse, specular and image-based light alike) by one: nothing is left to divide out.
  it('leaves the material as lit, with no division by the style colour', () => {
    const text = createFacadeShader().fragmentShaderText ?? ''

    expect(text).not.toContain('facadeDivideStyle')
    expect(text).not.toContain('czm_gammaCorrect(styled')
  })

  it('carries the wall palettes and the garage gap as linear constants, converted on the CPU', () => {
    const text = createFacadeShader().fragmentShaderText ?? ''
    const linearEntry = FACADE_PALETTES[FacadeClass.HOUSE][1].map(iecSrgbToLinear)

    expect(text).not.toContain('facadeSrgbToLinear')
    expect(text).not.toContain('pow(')
    expect(text).toContain(`vec3(${linearEntry.join(', ')})`)
    expect(text).toContain(`vec3(${openingMeanLinear(FacadeClass.GARAGE).join(', ')})`)
  })

  it('box-filters the hangar ribs over the pixel footprint, with no hard wrap', () => {
    const text = createFacadeShader().fragmentShaderText ?? ''

    expect(text).toContain('facadeRibCrest(site.ribCoord, site.ribAa)')
    expect(text).not.toContain('fract(ribCoord)')
  })

  it('box-filters the hangar panel seam over the pixel footprint, with no one-sided wrap', () => {
    const text = createFacadeShader().fragmentShaderText ?? ''
    const definition = text.indexOf('float facadeSeam(float x, float footprint)')
    const call = text.indexOf('facadeSeam(f.x, fitAa.x)')

    expect(definition).toBeGreaterThan(-1)
    expect(call).toBeGreaterThan(definition)
    expect(text).not.toContain('0.01 + aa.x')
    expect(text).toContain('facadeSeamArea(1.0)')
  })

  it('draws the fire station doors on the run opposite the longest too, read from the face table', () => {
    const text = createFacadeShader().fragmentShaderText ?? ''
    const fire = text.slice(text.indexOf('void facadeFireStation('), text.indexOf('void facadeHotel('))
    expect(text).toContain('const float FACADE_DOOR_OPPOSITE_COS = ')
    expect(text).toContain('const float FACADE_DOOR_OPPOSITE_SHARE = ')
    expect(text).toContain('float facadeOppositeRun(int longestFirst, vec3 n, vec3 run) {')
    expect(fire).toContain('if (max(c.longest, c.opposite) < 0.5 || facadeColumn(c) < 0.5 || c.id.y > 0.5) {')
  })

  it('lights the caravan siding by day with its own drawn colour, and no other look', () => {
    const text = createFacadeShader().fragmentShaderText ?? ''
    const caravan = text.slice(text.indexOf('void facadeCaravan('), text.indexOf('void facadeGarage('))
    const fill = `d.emi += ${CARAVAN_DAY_FILL} * d.col * (1.0 - c.night);`
    expect(caravan).toContain(fill)
    expect(text.split(fill)).toHaveLength(2)
  })

  it('keeps fragmentMain and every stage within 100 lines', () => {
    const text = createFacadeShader().fragmentShaderText ?? ''

    for (const signature of [
      'void fragmentMain(',
      'FacadeSite facadeSite(',
      'FacadeFar facadeFar(',
      'vec3 facadeSky(',
      'FacadeCtx facadeContext(',
      'void facadeFoot(',
    ]) {
      expect(functionText(text, signature).split('\n').length, signature).toBeLessThanOrEqual(100)
    }
  })

  it('takes every screen-space derivative in facadeSite', () => {
    const text = createFacadeShader().fragmentShaderText ?? ''
    const site = functionText(text, 'FacadeSite facadeSite(')
    const fwidths = (value: string) => value.split('fwidth(').length - 1

    expect(fwidths(site)).toBeGreaterThan(0)
    expect(fwidths(text)).toBe(fwidths(site))
  })

  it('calls facadeSite before the first return in fragmentMain', () => {
    const text = createFacadeShader().fragmentShaderText ?? ''
    const body = functionText(text, 'void fragmentMain(')

    expect(body.indexOf('facadeSite(')).toBeGreaterThan(-1)
    expect(body.indexOf('facadeSite(')).toBeLessThan(body.indexOf('return'))
  })
})

describe('facadeRibCrest', () => {
  it('is continuous across the rib wrap and tends to its mean as the footprint grows', () => {
    const near = [0.999, 1.0, 1.001].map((x) => ribCrest(x, 0.01))

    expect(Math.abs(near[1] - near[0])).toBeLessThan(0.2)
    expect(Math.abs(near[2] - near[1])).toBeLessThan(0.2)
    expect(ribCrest(0.3, 4)).toBeCloseTo(RIB_CREST_SHARE, 6)
    expect(ribCrest(0.7, 1e-6)).toBeCloseTo(1, 9)
    expect(ribCrest(0.2, 1e-6)).toBeCloseTo(0, 9)
  })
})

describe('seamShade', () => {
  it('keeps the seam at its full depth at the smallest footprint', () => {
    let darkest = Number.POSITIVE_INFINITY
    for (let step = 0; step <= 100; step++) {
      darkest = Math.min(darkest, seamShade((step / 100) * SEAM_FILTER_MIN, SEAM_FILTER_MIN))
    }

    expect(darkest).toBeLessThan(0.75)
  })
})
