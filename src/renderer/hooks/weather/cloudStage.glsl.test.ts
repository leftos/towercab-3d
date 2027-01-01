import { describe, expect, it } from 'vitest'
import { WEATHER_STAGE_PRESETS } from '@/constants'
import { CLOUD_NOISE, CLOUD_STORM, WET_GROUND_SPLASHES } from '@/constants/weather'
import { CLOUD_STAGE_MAX_STEPS, cloudStageFs, mostCappedSteps } from '@/hooks/weather/cloudStage.glsl'
import { weatherCompositeFs } from '@/hooks/weather/compositeStage.glsl'
import stageSource from '@/hooks/weather/createWeatherStage.ts?raw'
import { deckEdgeElevationDeg, EARTH_RADIUS_M, horizonDipDeg } from '@/utils/cloudDeckGeometry'
import { CLOUD_DETAIL_SIZE, CLOUD_SHAPE_SIZE } from '@/utils/cloudNoise'

const CLOUD_STAGE_FS = cloudStageFs(null)
const WEATHER_COMPOSITE_FS = weatherCompositeFs({ clouds: true, snow: false, blowingSnow: null })

/** Source of the GLSL function whose signature starts with `signature`, up to its closing brace. */
function glslFunction(source: string, signature: string): string {
  const start = source.indexOf(signature)
  expect(start, `missing ${signature}`).toBeGreaterThanOrEqual(0)
  return source.slice(start, source.indexOf('\n}\n', start) + 2)
}

function glslNumber(source: string, pattern: RegExp): number {
  const match = source.match(pattern)
  expect(match, `missing ${pattern}`).not.toBeNull()
  return Number(match?.[1])
}

describe('cloud deck shader', () => {
  it('takes the level of the light from the page, with no curve of its own', () => {
    expect(glslFunction(CLOUD_STAGE_FS, 'vec3 flashLight(')).toContain('mix(1.0, 0.55, u_lightLevel)')
    expect(glslFunction(WEATHER_COMPOSITE_FS, 'void main(')).toContain('lit * mix(2.2, 0.5, u_lightLevel)')
    expect(glslFunction(WEATHER_COMPOSITE_FS, 'vec3 wetGround(')).toContain('wet * mix(0.5, 1.0, u_lightLevel)')
    for (const source of [CLOUD_STAGE_FS, WEATHER_COMPOSITE_FS])
      expect(source).not.toMatch(/daylight\(|czm_sunDirection/)
  })

  it('curves the slab with the earth, using the same radius as the CPU geometry', () => {
    expect(CLOUD_STAGE_FS).toContain('float deckZ(vec3 p)')
    expect(CLOUD_STAGE_FS).toContain('vec2 belowLevel(vec3 ro, vec3 rd, float h)')
    expect(glslFunction(CLOUD_STAGE_FS, 'vec2 layerStretch(')).toContain('belowLevel(')
    expect(glslFunction(CLOUD_STAGE_FS, 'void marchLayers(')).toContain('layerStretch(')
    expect(glslFunction(CLOUD_STAGE_FS, 'float cloudDensity(')).toContain('deckZ(p)')
    expect(glslNumber(CLOUD_STAGE_FS, /const float EARTH_R = ([\d.]+);/)).toBe(EARTH_RADIUS_M)
  })

  it('drops the datum by the parabola d^2 / 2R and lights the slab by its curved height', () => {
    expect(glslFunction(CLOUD_STAGE_FS, 'float deckZ(')).toContain('return p.z + dot(p.xy, p.xy) / (2.0 * EARTH_R);')
    expect(glslFunction(CLOUD_STAGE_FS, 'vec3 cloudLight(')).toContain('(deckZ(p) - layer.x) / layer.y')
  })

  it('allows 256 march steps, enough for the configured step count, and clamps u_steps to the same bound', () => {
    const maxSteps = glslNumber(CLOUD_STAGE_FS, /const int MAX_STEPS = (\d+);/)
    expect(maxSteps).toBe(256)
    expect(maxSteps).toBe(CLOUD_STAGE_MAX_STEPS)
    expect(maxSteps).toBeGreaterThanOrEqual(WEATHER_STAGE_PRESETS.high.steps)
    expect(stageSource).toContain('Math.round(qualityRef.current.steps), 4, CLOUD_STAGE_MAX_STEPS)')
  })

  it('spreads the High deck 100 km with 120 steps, leaving under 0.16 deg of sky above the horizon from the tower', () => {
    expect(WEATHER_STAGE_PRESETS.high.radius).toBe(100000)
    expect(WEATHER_STAGE_PRESETS.high.steps).toBe(120)
    const edge = deckEdgeElevationDeg(88.8, 609.6, WEATHER_STAGE_PRESETS.high.radius, true)
    expect(edge - -horizonDipDeg(88.8)).toBeLessThan(0.16)
  })

  it.each([
    ['cloud', CLOUD_STAGE_FS],
    ['composite', WEATHER_COMPOSITE_FS],
  ])('mixes the fog colour toward and away from the sun by the ray in the %s pass', (_pass, source) => {
    expect(glslFunction(source, 'vec3 fogColor(')).toContain('return mix(u_fogAway, u_fogToward, sunFacing(rd));')
    const facing = glslFunction(source, 'float sunFacing(')
    expect(facing).toContain('0.5 + 0.5 * dot(rd.xy, u_sunAround) / max(length(rd.xy), 1.0e-4)')
    expect(facing).toContain('u_glowPower)')
    expect(glslFunction(source, 'void main(')).toContain('fogColor(rd)')
    expect(source).not.toContain('0.40, 0.43, 0.50')
  })

  it('takes the shadow side from the table, and from the fog under an overcast and in haze', () => {
    const light = glslFunction(CLOUD_STAGE_FS, 'vec3 cloudLight(')
    expect(light).toContain('vec3 sky = shadowColor(layer.z);')
    expect(light).toContain('vec3 dark = sky *')
    const shadow = glslFunction(CLOUD_STAGE_FS, 'vec3 shadowColor(')
    // By coverage: the table's colour up to 0.5, part of the way at 0.7, the fog's at 1.
    expect(shadow).toContain('float overcast = smoothstep(0.5, 1.0, coverage);')
    // By visibility: the table's colour from 12 km and in clear air (0), the fog's at 3 statute miles, past 4 km part of the way.
    expect(shadow).toContain('float seen = smoothstep(4000.0, 12000.0, u_visibility);')
    expect(shadow).toContain('float hazy = u_visibility > 0.0 ? 1.0 - seen : 0.0;')
    // The fog's own tint comes in only with haze: under thin fog an overcast takes the colour of the sky's fog.
    expect(shadow).toContain('return mix(u_cloudShade, mix(g_fogGrey, g_fog, hazy), max(overcast, hazy));')
    const angle = glslFunction(CLOUD_STAGE_FS, 'void takeSunAngle(')
    expect(angle).toContain('g_fogGrey = mix(u_fogGreyAway, u_fogGreyToward, sunFacing(rd));')
  })

  it('takes the colours that depend on the way round to the sun once a ray', () => {
    const angle = glslFunction(CLOUD_STAGE_FS, 'void takeSunAngle(')
    expect(angle).toContain('g_fog = fogColor(rd);')
    expect(angle).toContain('g_lit = mix(u_cloudLitAway, u_cloudLitToward, sunFacing(rd));')
  })

  it('drifts each layer with its own offset instead of a fixed time term', () => {
    expect(CLOUD_STAGE_FS).not.toContain('u_time * 0.004')
    expect(CLOUD_STAGE_FS).not.toContain('u_time * 0.002')
    expect(glslFunction(CLOUD_STAGE_FS, 'float cloudDensity(')).toContain(
      'vec3 world = vec3(noisePlace(p) + g_drift, z);',
    )
    expect(glslFunction(CLOUD_STAGE_FS, 'vec3 flashLight(')).toContain(
      'float lumps = fbm(vec3(noisePlace(p) + g_drift, lumpsZ) / 1300.0 + 7.0);',
    )
    expect(glslFunction(CLOUD_STAGE_FS, 'vec2 noisePlace(')).toContain(
      'return vec2(dot(u_noiseEast, p), dot(u_noiseNorth, p)) + u_noisePlace;',
    )
    expect(glslFunction(CLOUD_STAGE_FS, 'void takeForm(')).toContain('g_drift = layerDrift(i);')
  })

  it('lights a shaded layer from its shade, not from full sun', () => {
    const lightsWithShade = (source: string) => /mix\([^;]*,\s*shade\)/.test(glslFunction(source, 'vec3 cloudLight('))
    expect(lightsWithShade(CLOUD_STAGE_FS)).toBe(true)
    expect(lightsWithShade(CLOUD_STAGE_FS.replace(', shade)', ', 0.0)'))).toBe(false)
    expect(glslFunction(CLOUD_STAGE_FS, 'vec3 cloudLight(')).toContain('vec3 bright = mix(g_lit, sky, shade);')
  })
})

describe('sunlight in the clouds', () => {
  const light = () => glslFunction(CLOUD_STAGE_FS, 'vec3 cloudLight(')
  const direct = () => glslFunction(CLOUD_STAGE_FS, 'float sunlight(')

  it('works the phase out once a ray, before the march', () => {
    const main = glslFunction(CLOUD_STAGE_FS, 'void main(')
    expect(CLOUD_STAGE_FS.match(/takeSunAngle\(/g)).toHaveLength(2)
    expect(main.indexOf('takeSunAngle(rd, sun);')).toBeGreaterThanOrEqual(0)
    expect(main.indexOf('takeSunAngle(rd, sun);')).toBeLessThan(main.indexOf('marchLayers('))
    for (const perSample of [glslFunction(CLOUD_STAGE_FS, 'void gather('), light(), direct()])
      expect(perSample).not.toMatch(/henyey|lobes\(|phase\(|pow\(|dot\(/)
  })

  it('scales the phase to 1 at right angles to the sun, with flatter lobes an octave on', () => {
    const lobes = glslFunction(CLOUD_STAGE_FS, 'float lobes(')
    expect(lobes).toContain('float ahead = henyey(cosAngle, 0.55 * keep);')
    expect(lobes).toContain('float behind = henyey(cosAngle, -0.2 * keep);')
    expect(lobes).toContain('return mix(ahead, behind, 0.35);')
    expect(glslFunction(CLOUD_STAGE_FS, 'float phase(')).toContain(
      'return mix(1.0, lobes(cosAngle, keep) / lobes(0.0, keep), 0.35);',
    )
    const angle = glslFunction(CLOUD_STAGE_FS, 'void takeSunAngle(')
    expect(angle).toContain('const float KEEP = 0.5;')
    expect(angle).toContain(
      'g_phases = vec3(phase(cosAngle, 1.0), phase(cosAngle, KEEP), phase(cosAngle, KEEP * KEEP));',
    )
  })

  it('sums three octaves of one light sample', () => {
    expect(direct()).toContain('const float DEPTH = 0.6;')
    expect(direct()).toContain('const float LIGHT = 0.4;')
    expect(direct().match(/exp\(/g)).toHaveLength(3)
    expect(direct().match(/g_phases\.[xyz]/g)).toEqual(['g_phases.x', 'g_phases.y', 'g_phases.z'])
    expect(direct()).not.toMatch(/texture|cloudDensity|cellShade/)
    expect(light().match(/cloudDensity\(/g)).toHaveLength(1)
    expect(light().match(/cellShade\(/g)).toHaveLength(1)
    expect(light()).not.toMatch(/texture|for \(/)
  })

  it('leaves the plain light with the sun down and under an overcast', () => {
    expect(direct()).toContain('float covered = smoothstep(0.7, 1.0, coverage);')
    expect(direct()).toContain('return mix(plain, many, g_sunUp * (1.0 - covered));')
    expect(glslFunction(CLOUD_STAGE_FS, 'void takeSunAngle(')).toContain('g_sunUp = smoothstep(-0.1, 0.0, sun.z);')
  })

  it('rolls off what is over the knee before the flash is added', () => {
    expect(light()).toContain('return rollOff(lit);')
    expect(glslFunction(CLOUD_STAGE_FS, 'vec3 rollOff(')).toContain('const float KNEE = 0.9;')
    expect(CLOUD_STAGE_FS.match(/rollOff\(/g)).toHaveLength(2)
    const gather = glslFunction(CLOUD_STAGE_FS, 'void gather(')
    expect(gather.indexOf('cloudLight(')).toBeLessThan(gather.indexOf('flashLight('))
  })

  it('dims no edge by its density', () => {
    expect(CLOUD_STAGE_FS).not.toMatch(/powder/i)
    expect(CLOUD_STAGE_FS).toContain('vec3 cloudLight(vec3 p, vec4 layer, float shade, vec3 sun) {')
    expect(light()).not.toMatch(/\bdensity\b/)
  })
})

describe('cloud noise in the shader', () => {
  const density = glslFunction(CLOUD_STAGE_FS, 'float cloudDensity(')
  const sheet = glslFunction(CLOUD_STAGE_FS, 'float sheetDensity(')
  const cell = glslFunction(CLOUD_STAGE_FS, 'float cellDensity(')
  const billowed = glslFunction(CLOUD_STAGE_FS, 'float billowedDepth(')
  const torn = glslFunction(CLOUD_STAGE_FS, 'float tornDensity(')
  const billow = glslFunction(CLOUD_STAGE_FS, 'float billowNoise(')
  const detail = glslFunction(CLOUD_STAGE_FS, 'float edgeDetail(')

  it('shapes the clouds from the noise cubes alone, read at a chosen level', () => {
    expect(sheet).toContain('billowNoise(world / g_shape.y, lod)')
    expect(cell).toContain('billowedDepth(cell.x, world, dist)')
    expect(billowed).toContain('textureLod(u_shapeNoise,')
    expect(torn).toContain('edgeDetail(world, hf, dist)')
    for (const source of [density, sheet, cell, billowed, torn, billow, detail])
      expect(source).not.toMatch(/fbm|valueNoise|hash13|texture\(/)
    expect(billow.match(/textureLod\(u_shapeNoise,/g)).toHaveLength(2)
    expect(detail.match(/textureLod\(u_detailNoise,/g)).toHaveLength(2)
  })

  it('reads the detail only near an edge, near the camera and where the preset asks for it', () => {
    expect(torn).toMatch(/if \(u_erosion > 0\.0 && atEdge && dist < [\d.]+\) \{\s*d \+= edgeDetail\(/)
    expect(CLOUD_STAGE_FS.match(/edgeDetail\(/g)).toHaveLength(2)
  })

  it('draws a layer with a distance between clouds as clouds apart, and any other as a sheet', () => {
    expect(density).toContain('g_shape.x > 0.0 ? cellDensity(world, hf, dist) : sheetDensity(world, hf, dist, layer.z)')
    expect(glslFunction(CLOUD_STAGE_FS, 'void marchLayers(')).toMatch(
      /g_shape\.x > 0\.0\s*\? marchCells\([^;]*: marchSheet\(/,
    )
  })

  it('takes every number of a form', () => {
    const takeForm = glslFunction(CLOUD_STAGE_FS, 'void takeForm(')
    for (const form of [
      'g_shape = u_formShape[i];',
      'g_cells = u_formCells[i];',
      'g_uneven = u_formUneven[i];',
      'g_storm = u_formStorm[i] > 0.0;',
    ])
      expect(takeForm).toContain(form)
  })

  it('fades what the detail adds out at both faces of the slab, and keeps what it takes away', () => {
    expect(CLOUD_NOISE.detailRim).toEqual({ foot: 0.12, top: 0.85 })
    expect(detail).toContain('float rim = smoothstep(0.0, 0.12, hf) * (1.0 - smoothstep(0.85, 1.0, hf));')
    expect(detail).toContain('return min(e, e * rim);')
  })

  it('leaves the flash lumps and the puddles on value noise, the lumps in a loop that is not unrolled', () => {
    const lumps = glslFunction(CLOUD_STAGE_FS, 'float fbm(')
    expect(lumps).toContain('hash13(floor(p) + corner)')
    expect(lumps).toContain('int corners = 32 * int(min(u_steps, 1.0));')
    expect(lumps).toMatch(/if \(n >= corners\) \{\s*break;/)
    expect(CLOUD_STAGE_FS.match(/fbm\(/g)).toHaveLength(2)
    expect(glslFunction(WEATHER_COMPOSITE_FS, 'float puddles(')).toContain('valueNoise(')
    expect(WEATHER_COMPOSITE_FS).not.toContain('sampler3D')
  })
})

describe('layers in the order of distance', () => {
  const layers = glslFunction(CLOUD_STAGE_FS, 'void marchLayers(')

  it('goes on through the layer whose march has come least far, up to where the next one is', () => {
    expect(layers).toContain('float here = least(at);')
    expect(layers).toContain('float others = least(mix(at, vec4(SKY_DISTANCE), own));')
    expect(layers).toContain('vec2 part = vec2(here, min(max(others, here + 1.0), stretch.y));')
    expect(layers).toContain('if (here >= SKY_DISTANCE || got.transmittance < 0.01) {')
  })

  it('takes the form of a layer before it marches it, with its own shade', () => {
    expect(layers).toMatch(/takeForm\(j\);[\s\S]*marchCells\([^;]*layerShade\(j\)[^;]*marchSheet\([^;]*layerShade\(j\)/)
  })

  it('takes the steps of a part where they lie in the whole stretch', () => {
    const cells = glslFunction(CLOUD_STAGE_FS, 'float marchCells(')
    expect(cells).toContain('(from > stretch.x ? growth : pow(growth, jitter))')
    expect(cells).toMatch(/if \(nearFrom \|\| nearTo\) \{[^}]*if \(from >= part\.y\) \{\s*break;/)
    const sheet = glslFunction(CLOUD_STAGE_FS, 'float marchSheet(')
    expect(sheet).toContain('float dt = (stretch.y - stretch.x) / u_steps;')
    expect(sheet).toContain('float at = part.x;')
    expect(sheet).toContain('return at;')
  })

  it('holds one place that gathers light a kind of layer, since every further one slows the whole pass', () => {
    expect(CLOUD_STAGE_FS.match(/gather\(got, /g)).toHaveLength(2)
  })

  it('comes on by at least a meter a step, so that a ray that grazes a slab ends', () => {
    expect(glslFunction(CLOUD_STAGE_FS, 'float marchCells(')).toContain(
      'float to = min(max(next - CELL_STEP_M, from + 1.0), stretch.y);',
    )
  })
})

describe('cumulonimbus in the shader', () => {
  const storm = glslFunction(CLOUD_STAGE_FS, 'vec2 stormDepth(')

  it('measures the anvil in the height of its own storm, so that the lowest one has it too', () => {
    expect(storm).toMatch(/float h = hf \/ \(1\.0 - g_uneven \*/)
    expect(storm).toContain('anvilDepth(out2, h, turret)')
    expect(glslFunction(CLOUD_STAGE_FS, 'vec2 anvilDepth(')).toContain(`float level = h - ${CLOUD_STORM.anvilMiddle};`)
  })

  it('leaves the other forms on the cell map', () => {
    const cell = glslFunction(CLOUD_STAGE_FS, 'vec2 cellDepth(')
    expect(cell).toMatch(/if \(g_storm\) \{\s*return stormDepth\(world, hf, dist\);\s*\}/)
    expect(cell).toContain('u_cellMap')
    expect(storm).not.toContain('u_cellMap')
  })
})

describe('lightning shader', () => {
  const composite = glslFunction(WEATHER_COMPOSITE_FS, 'void main(')

  it('runs no flash code while no flash is lit', () => {
    expect(glslFunction(CLOUD_STAGE_FS, 'void gather(')).toMatch(
      /if \(u_flash > 0\.0\) \{\s*got\.color \+= contribution \* flashLight\(p, layer\);\s*\}/,
    )
    expect(CLOUD_STAGE_FS.match(/flashLight\(/g)).toHaveLength(2)
    expect(WEATHER_COMPOSITE_FS.match(/surfaceFlash\(/g)).toHaveLength(2)
    expect(WEATHER_COMPOSITE_FS.match(/skyGlowAt\(/g)).toHaveLength(2)
    expect(composite).toContain('if (u_flash > 0.0 && dist > 6.0 && dist < SKY_DISTANCE) {')
    expect(composite).toContain('if (u_flash > 0.0 && dist >= SKY_DISTANCE) {')
  })

  it('holds the added light back on what is already bright', () => {
    expect(composite).toContain('vec3 added = scene.rgb * gain + vec3(0.045, 0.05, 0.06) * lit;')
    expect(composite).toContain('float room = max(0.95 - max(scene.r, max(scene.g, scene.b)), 0.0);')
    expect(composite).toMatch(/if \(room > 0\.0\) \{\s*scene\.rgb \+= room \* \(1\.0 - exp\(-added \/ room\)\);\s*\}/)
  })

  it('lights the ground and the sky before the fog, so it swallows both, and behind the clouds', () => {
    expect(composite).toContain('scene.rgb = mix(scene.rgb, vec3(1.0), skyGlowAt(rd));')
    const order = ['surfaceFlash(', 'skyGlowAt(', 'mix(fogColor(rd)', '(1.0 - cloud.a)'].map((part) =>
      composite.indexOf(part),
    )
    expect(order.every((index) => index >= 0)).toBe(true)
    expect(order).toEqual([...order].sort((a, b) => a - b))
  })

  it('takes an upward normal where the depth jumps by over 5 percent on both sides of a pixel', () => {
    expect(glslFunction(WEATHER_COMPOSITE_FS, 'bool isolated(')).toContain('> 0.05 * dist')
    expect(glslFunction(WEATHER_COMPOSITE_FS, 'vec3 surfaceNormal(')).toMatch(
      /if \(isolated\([^;]*\|\| isolated\([^;]*\) \{\s*return vec3\(0\.0, 0\.0, 1\.0\);/,
    )
  })
})

describe('wet ground shader', () => {
  const composite = glslFunction(WEATHER_COMPOSITE_FS, 'void main(')

  it('runs no wet code while the ground is dry, nor on the cab or the sky', () => {
    expect(composite).toContain('if (u_wetness > 0.0 && dist > 6.0 && dist < SKY_DISTANCE) {')
    expect(WEATHER_COMPOSITE_FS.match(/wetGround\(/g)).toHaveLength(2)
  })

  it('wets the ground before the flash and the fog, so both lie over it', () => {
    const order = ['wetGround(', 'surfaceFlash(', 'mix(fogColor(rd)'].map((part) => composite.indexOf(part))
    expect(order.every((index) => index >= 0)).toBe(true)
    expect(order).toEqual([...order].sort((a, b) => a - b))
  })

  it('mirrors the sheen colours on wet ground and keeps the splashes to the fog', () => {
    const ground = glslFunction(WEATHER_COMPOSITE_FS, 'vec3 wetGround(')
    expect(ground).toContain('vec3 sky = mix(u_sheenAway, u_sheenToward, sunFacing(up));')
    expect(WEATHER_COMPOSITE_FS).toContain('uniform vec3 u_sheenToward, u_sheenAway;')
    const splash = glslFunction(WEATHER_COMPOSITE_FS, 'vec3 splashLight(')
    expect(splash).toContain('fogColor(')
    expect(splash).not.toContain('u_sheen')
  })

  it('rebuilds the normal once for the flash and the wet ground', () => {
    expect(composite.match(/surfaceNormal\(/g)).toHaveLength(1)
    expect(WEATHER_COMPOSITE_FS.match(/surfaceNormal\(/g)).toHaveLength(2)
  })

  it('leaves a pixel without a usable slope dry, although its normal reads up', () => {
    const normal = glslFunction(WEATHER_COMPOSITE_FS, 'vec3 surfaceNormal(')
    const [dry, up, known] = ['known = 0.0;', 'return vec3(0.0, 0.0, 1.0);', 'known = unbroken('].map((part) =>
      normal.indexOf(part),
    )
    expect(dry).toBeGreaterThanOrEqual(0)
    expect(dry).toBeLessThan(up)
    expect(up).toBeLessThan(known)
    expect(glslFunction(WEATHER_COMPOSITE_FS, 'float wetWeight(')).toContain('u_wetness * known *')
  })

  it('takes 12 depth steps at most for the mirrored light, and none while it is off', () => {
    const steps = glslNumber(WEATHER_COMPOSITE_FS, /const int MIRROR_STEPS = (\d+);/)
    const edgeSteps = glslNumber(WEATHER_COMPOSITE_FS, /const int MIRROR_EDGE_STEPS = (\d+);/)
    const refines = glslNumber(WEATHER_COMPOSITE_FS, /const int MIRROR_REFINES = (\d+);/)
    expect(steps + refines + edgeSteps).toBeLessThanOrEqual(12)
    const blur = glslNumber(WEATHER_COMPOSITE_FS, /const int MIRROR_BLUR = (\d+);/)
    expect(1 + 2 * blur).toBe(5)
    expect(glslFunction(WEATHER_COMPOSITE_FS, 'vec3 wetGround(')).toContain('if (u_wetLook.z > 0.0) {')
  })

  it('refines a mirrored hit only to what the ray meets, never to what it passes behind', () => {
    const light = glslFunction(WEATHER_COMPOSITE_FS, 'vec4 mirroredLight(')
    expect(light).toContain('if (middleBehind > 0.0 && middleBehind < thickness) {')
    expect(light).toMatch(/float met = clamp\([^;]*, stepStart, stepEnd\);/)
    expect(light.indexOf('float stepStart = from;')).toBeLessThan(light.indexOf('for (int k = 0;'))
  })

  it('keeps the cab the camera is in dry, but not dark under a flash', () => {
    const main = glslFunction(WEATHER_COMPOSITE_FS, 'void main(')
    expect(main).toContain('float wet = insideCab(p) ? 0.0 : wetWeight(n, known, dist);')
    expect(main).toContain('if (u_flash > 0.0 && dist > 6.0 && dist < SKY_DISTANCE) {')
  })

  it('takes the slope of a surface from neighbour to neighbour, so that terrain seams draw no dry dots', () => {
    const normal = glslFunction(WEATHER_COMPOSITE_FS, 'vec3 surfaceNormal(')
    expect(normal).toContain('bvec2 through = runsOn(vec2(distL, distD), vec2(distR, distU), dist);')
    expect(normal).toContain('vec3 dx = through.x ? r + l :')
    expect(normal).toContain('vec3 dy = through.y ? u + d :')
  })

  it('sizes a pixel on the puddles by the zoom and the picture height', () => {
    const footprint = glslFunction(WEATHER_COMPOSITE_FS, 'float puddles(').match(/float footprintM = ([^;]+);/)?.[1]
    expect(footprint).toBe('2.0 * dist / (czm_projection[1][1] * czm_viewport.w * max(down, 0.02))')
  })

  it('fixes the puddles in the world', () => {
    expect(glslFunction(WEATHER_COMPOSITE_FS, 'float puddles(')).toContain('p.xy + u_noiseOffset.xy')
  })
})

describe('rain splash shader', () => {
  const composite = glslFunction(WEATHER_COMPOSITE_FS, 'void main(')
  const splashes = () => glslFunction(WEATHER_COMPOSITE_FS, 'vec3 splashLight(')

  it('runs only on wet ground near the ground height while the splash rate is above 0', () => {
    expect(composite).toMatch(
      /if \(wet > 0\.0\) \{[^}]*float splash = splashGround\(p\);\s*if \(u_splashRate > 0\.0 && splash > 0\.0\) \{[^}]*splashLight\([^}]*\}\s*\}/,
    )
    expect(WEATHER_COMPOSITE_FS.match(/splashLight\(/g)).toHaveLength(2)
  })

  it('lies on the wet ground, under the flash and the fog', () => {
    const order = ['wetGround(', 'splashLight(', 'surfaceFlash(', 'mix(fogColor(rd)'].map((part) =>
      composite.indexOf(part),
    )
    expect(order.every((index) => index >= 0)).toBe(true)
    expect(order).toEqual([...order].sort((a, b) => a - b))
  })

  it('takes its cells from the wrapped splash offset and the camera-relative ground, never from the screen', () => {
    expect(splashes()).toContain('vec2 world = (u_splashOffset + rd.xy * dist) / SPLASH_CELL_M;')
    expect(splashes()).not.toContain('u_noiseOffset')
    expect(splashes()).not.toContain('p.xy')
    expect(splashes()).toContain('vec2 cell = mod(floor(world), SPLASH_CELL_WRAP);')
    expect(glslNumber(WEATHER_COMPOSITE_FS, /const float SPLASH_CELL_WRAP = ([\d.]+);/)).toBe(
      WET_GROUND_SPLASHES.cellWrap,
    )
    expect(WET_GROUND_SPLASHES.cellWrap).toBe(1024)
    expect(WET_GROUND_SPLASHES.cellWrap * WET_GROUND_SPLASHES.cellM).toBeCloseTo(307.2, 9)
    expect(splashes()).not.toMatch(/gl_FragCoord|v_textureCoordinates|\buv\b/)
  })

  it('fades from 15 m and ends at 25 m', () => {
    expect(glslNumber(WEATHER_COMPOSITE_FS, /const float SPLASH_FADE_M = ([\d.]+);/)).toBe(WET_GROUND_SPLASHES.fadeM)
    expect(glslNumber(WEATHER_COMPOSITE_FS, /const float SPLASH_END_M = ([\d.]+);/)).toBe(WET_GROUND_SPLASHES.endM)
    expect(WET_GROUND_SPLASHES.fadeM).toBe(15)
    expect(WET_GROUND_SPLASHES.endM).toBe(25)
    expect(splashes()).toContain('if (dist >= SPLASH_END_M) {')
    expect(splashes()).toContain('1.0 - smoothstep(SPLASH_FADE_M, SPLASH_END_M, dist)')
  })

  it('draws splashes only near the terrain under the camera', () => {
    expect(glslNumber(WEATHER_COMPOSITE_FS, /const float SPLASH_GROUND_BAND_M = ([\d.]+);/)).toBe(
      WET_GROUND_SPLASHES.groundBandM,
    )
    expect(glslNumber(WEATHER_COMPOSITE_FS, /const float SPLASH_GROUND_BAND_END_M = ([\d.]+);/)).toBe(
      WET_GROUND_SPLASHES.groundBandEndM,
    )
    expect(WET_GROUND_SPLASHES.groundBandM).toBe(0.75)
    expect(WET_GROUND_SPLASHES.groundBandEndM).toBe(1.5)
    expect(WEATHER_COMPOSITE_FS).toContain('uniform vec2 u_splashGround;')
    expect(glslFunction(WEATHER_COMPOSITE_FS, 'float splashGround(')).toContain(
      'return u_splashGround.y * (1.0 - smoothstep(SPLASH_GROUND_BAND_M, SPLASH_GROUND_BAND_END_M, abs(p.z - u_splashGround.x)));',
    )
    expect(composite).toContain('float splash = splashGround(p);')
    expect(composite).toMatch(/\* splash \* splashLight\(rd, dist, wet\)/)
  })

  it('draws edges of a pixel or more and turns rings under two pixels into their mean', () => {
    const footprint = splashes().match(/float footprintM = ([^;]+);/)?.[1]
    expect(footprint).toBe('2.0 * dist / (czm_projection[1][1] * czm_viewport.w * max(-rd.z, 0.02))')
    expect(splashes()).toContain('splashShape(r, age, footprintM)')
    expect(glslFunction(WEATHER_COMPOSITE_FS, 'float splashShape(')).toContain('max(SPLASH_SOFT_M, footprintM)')
    expect(splashes()).toContain('smoothstep(0.5 * SPLASH_RADIUS_M, SPLASH_RADIUS_M, footprintM)')
  })

  it('keeps a full-grown ring inside its cell', () => {
    const { cellM, marginM, ringToM, softM } = WET_GROUND_SPLASHES
    expect(marginM).toBeGreaterThanOrEqual(ringToM + softM)
    expect(marginM).toBeLessThan(cellM / 2)
  })

  it('takes its light from the fog of the hour and the wetness, so that night stays dark', () => {
    expect(splashes()).toContain('fogColor(vec3(rd.xy, abs(rd.z))) * wet')
  })
})

describe('cloud upsample', () => {
  const cloudMain = () => glslFunction(CLOUD_STAGE_FS, 'void main(')

  it("keeps the march's jitter still from frame to frame", () => {
    expect(CLOUD_STAGE_FS).not.toContain('u_time')
    expect(cloudMain()).toMatch(/float jitter = [^;]*gl_FragCoord\.xy/)
  })

  it("reads the clouds by texel, never through the texture's own sampling", () => {
    expect(WEATHER_COMPOSITE_FS).not.toMatch(/texture\(\s*cloudTexture/)
    expect(glslFunction(WEATHER_COMPOSITE_FS, 'vec4 upsampledCloud(')).toContain('texelFetch(cloudTexture')
    expect(glslFunction(WEATHER_COMPOSITE_FS, 'void main(')).toContain('upsampledCloud(uv, dist)')
  })

  it("reads a small texel's depth the same way in both passes", () => {
    expect(cloudMain()).toContain('sceneDistance(cloudDepthUv(')
    expect(glslFunction(WEATHER_COMPOSITE_FS, 'vec4 depthAwareWeights(')).toContain('sceneDistance(cloudDepthUv(')
    const lookup = glslFunction(CLOUD_STAGE_FS, 'vec2 cloudDepthUv(')
    expect(glslFunction(WEATHER_COMPOSITE_FS, 'vec2 cloudDepthUv(')).toBe(lookup)
  })
})

describe('steps of the march toward the horizon', () => {
  const march = () => glslFunction(CLOUD_STAGE_FS, 'float marchSheet(')

  it('caps the steps through a sheet by their distance, at High alone', () => {
    expect(CLOUD_STAGE_FS).toContain('uniform vec2 u_stepCap;')
    expect(glslFunction(CLOUD_STAGE_FS, 'float stepCap(')).toContain('max(u_stepCap.x, u_stepCap.y * t)')
    expect(march()).toContain('min(dt, cap)')
    expect(stageSource).toContain('u_stepCap:')
    expect(WEATHER_STAGE_PRESETS.high.stepCap).toEqual({ leastM: 20, perM: 0.002 })
    expect(WEATHER_STAGE_PRESETS.medium.stepCap).toBeNull()
    expect(WEATHER_STAGE_PRESETS.low.stepCap).toBeNull()
  })

  it('comes at least a meter on with each step, since a shorter one is lost in the float of a far distance', () => {
    expect(march()).toMatch(/max\(min\(dt, cap\), 1\.0\)/)
  })

  it("reads no noise finer than a step is long, by each cube's own texel", () => {
    const detail = glslFunction(CLOUD_STAGE_FS, 'float edgeDetail(')
    const texelLod = (acrossM: number, size: number) => Math.log2(acrossM / size).toFixed(4)
    expect(detail).toContain(`g_readLod - ${texelLod(CLOUD_NOISE.detailTileM.acrossM, CLOUD_DETAIL_SIZE)}`)
    expect(detail).toContain(`g_readLod - ${texelLod(CLOUD_NOISE.fineTileM.acrossM, CLOUD_DETAIL_SIZE)}`)
    expect(glslFunction(CLOUD_STAGE_FS, 'float sheetDensity(')).toContain(
      `g_readLod - ${texelLod(CLOUD_NOISE.shapeTileM.acrossM, CLOUD_SHAPE_SIZE)}`,
    )
  })

  it("takes that length from the layer's whole stretch, so that a hill inside the cloud draws no line", () => {
    expect(glslFunction(CLOUD_STAGE_FS, 'void marchLayers(')).toContain('layerStretch(ro, rd, SKY_DISTANCE, layer)')
  })
})

describe('bound on the turns of the march', () => {
  const { high, medium } = WEATHER_STAGE_PRESETS

  /** The shader's MAX_TURNS, a factor times a sum of numbers and of other constants of the shader */
  function maxTurns(): number {
    const [, factor, sum] = CLOUD_STAGE_FS.match(/const int MAX_TURNS = (\d+) \* \(?([^;)]+)\)?;/) ?? []
    expect(sum, 'missing MAX_TURNS').toBeDefined()
    const terms = sum.split('+').map((term) => term.trim())
    const values = terms.map((term) =>
      /^\d+$/.test(term) ? Number(term) : glslNumber(CLOUD_STAGE_FS, new RegExp(`const int ${term} = (\\d+);`)),
    )
    return Number(factor) * values.reduce((total, value) => total + value, 0)
  }

  it('counts the most capped steps of a sheet from the preset', () => {
    expect(mostCappedSteps(high)).toBe(1652)
    expect(mostCappedSteps({ ...high, radius: 5_000 })).toBe(250)
    expect(mostCappedSteps(medium)).toBe(0)
  })

  it('leaves four sheets that take turns a step at a time enough turns to end', () => {
    expect(maxTurns()).toBeGreaterThanOrEqual(4 * (high.steps + mostCappedSteps(high)))
  })

  describe('arithmetic of the capped steps', () => {
    const { leastM, perM } = high.stepCap ?? { leastM: Number.NaN, perM: Number.NaN }

    /** Steps the rule of the march takes through a stretch, each a meter at least */
    function marchedSteps(from: number, to: number): number {
      const dt = (to - from) / high.steps
      let count = 0
      for (let at = from; at < to && count < 10_000; count++) {
        const cap = Math.max(leastM, perM * at)
        at += Math.min(Math.max(Math.min(dt, cap), 1), to - at)
      }
      return count
    }

    const starts = [0, 1, 5_000, 10_000, 50_000, 99_000]
    const stretches = starts.flatMap((from) =>
      [from + 1, 9_000, 11_000, 60_000, 100_000].filter((to) => to > from).map((to) => [from, to]),
    )

    it.each(stretches)('ends the stretch from %d m to %d m within its steps', (from, to) => {
      expect(marchedSteps(from, to)).toBeLessThanOrEqual(high.steps + mostCappedSteps(high) + 16)
    })
  })
})
