import { describe, expect, it } from 'vitest'
import { WEATHER_DAYLIGHT_END_SINE, WEATHER_DAYLIGHT_START_SINE, WEATHER_STAGE_PRESETS } from '@/constants'
import { CLOUD_NOISE, WET_GROUND_SPLASHES } from '@/constants/weather'
import stageHookSource from '@/hooks/useCesiumWeatherStages.ts?raw'
import {
  CLOUD_STAGE_FS,
  CLOUD_STAGE_MAX_STEPS,
  NO_CLOUDS_FS,
  WEATHER_COMPOSITE_FS,
} from '@/hooks/weather/cloudStage.glsl'
import { deckEdgeElevationDeg, EARTH_RADIUS_M, horizonDipDeg } from '@/utils/cloudDeckGeometry'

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
  it('reads the shared daylight curve edges', () => {
    expect(WEATHER_DAYLIGHT_START_SINE).toBe(-0.2)
    expect(WEATHER_DAYLIGHT_END_SINE).toBe(0.1)
    expect(glslFunction(CLOUD_STAGE_FS, 'float daylight(')).toContain(
      `smoothstep(${WEATHER_DAYLIGHT_START_SINE}, ${WEATHER_DAYLIGHT_END_SINE}, sunEnu().z)`,
    )
  })

  it('curves the slab with the earth, using the same radius as the CPU geometry', () => {
    expect(CLOUD_STAGE_FS).toContain('float deckZ(vec3 p)')
    expect(CLOUD_STAGE_FS).toContain('vec2 belowLevel(vec3 ro, vec3 rd, float h)')
    expect(glslFunction(CLOUD_STAGE_FS, 'vec2 layerStretch(')).toContain('belowLevel(')
    expect(glslFunction(CLOUD_STAGE_FS, 'void marchLayer(')).toContain('layerStretch(')
    expect(glslFunction(CLOUD_STAGE_FS, 'float cloudDensity(')).toContain('deckZ(p)')
    expect(glslNumber(CLOUD_STAGE_FS, /const float EARTH_R = ([\d.]+);/)).toBe(EARTH_RADIUS_M)
  })

  it('drops the datum by the parabola d^2 / 2R and lights the slab by its curved height', () => {
    expect(glslFunction(CLOUD_STAGE_FS, 'float deckZ(')).toContain('return p.z + dot(p.xy, p.xy) / (2.0 * EARTH_R);')
    expect(glslFunction(CLOUD_STAGE_FS, 'vec3 cloudLight(')).toContain('(deckZ(p) - layer.x) / layer.y')
  })

  it('orders the layers by their base against the camera, not by the ray slope', () => {
    const main = glslFunction(CLOUD_STAGE_FS, 'void main(')
    expect(main).toContain('int below = layersBelow(deckZ(ro), count);')
    expect(main).toContain('int i = k < below ? below - 1 - k : k;')
    expect(main).not.toContain('rd.z >= 0.0 ? k')
    expect(glslFunction(CLOUD_STAGE_FS, 'int layersBelow(')).toContain('layerAt(j).x <= camZ')
  })

  it('allows 256 march steps, enough for the configured step count, and clamps u_steps to the same bound', () => {
    const maxSteps = glslNumber(CLOUD_STAGE_FS, /const int MAX_STEPS = (\d+);/)
    expect(maxSteps).toBe(256)
    expect(maxSteps).toBe(CLOUD_STAGE_MAX_STEPS)
    expect(maxSteps).toBeGreaterThanOrEqual(WEATHER_STAGE_PRESETS.high.steps)
    expect(stageHookSource).toContain('Math.round(qualityRef.current.steps), 4, CLOUD_STAGE_MAX_STEPS)')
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
  ])('takes the fog colour from the tint uniform and the ray in the %s pass', (_pass, source) => {
    expect(glslFunction(source, 'vec3 fogColor(')).toContain('u_fogTint *')
    expect(glslFunction(source, 'void main(')).toContain('fogColor(rd)')
    expect(source).not.toContain('0.40, 0.43, 0.50')
  })

  it('takes the cloud underside colour from the fog grey', () => {
    expect(glslFunction(CLOUD_STAGE_FS, 'vec3 cloudLight(')).toContain('vec3 dark = FOG_GREY *')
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

  it('marches each layer with the sun shade its layer data gives it', () => {
    const passesShade = (source: string) => glslFunction(source, 'void main(').includes('layerAt(i), layerShade(i),')
    expect(passesShade(CLOUD_STAGE_FS)).toBe(true)
    expect(passesShade(CLOUD_STAGE_FS.replace('layerShade(i)', '0.0'))).toBe(false)
  })

  it('lights a shaded layer from its shade, not from full sun', () => {
    const lightsWithShade = (source: string) => /mix\([^;]*,\s*shade\)/.test(glslFunction(source, 'vec3 cloudLight('))
    expect(lightsWithShade(CLOUD_STAGE_FS)).toBe(true)
    expect(lightsWithShade(CLOUD_STAGE_FS.replace(', shade)', ', 0.0)'))).toBe(false)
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
    expect(cell).toContain('billowedDepth(depth, world, dist)')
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
    expect(glslFunction(CLOUD_STAGE_FS, 'void marchLayer(')).toMatch(
      /if \(g_shape\.x > 0\.0\) \{\s*marchCells\([^}]*\} else \{\s*marchSheet\(/,
    )
  })

  it('takes the form of each layer before it marches it', () => {
    const takeForm = glslFunction(CLOUD_STAGE_FS, 'void takeForm(')
    for (const form of ['g_shape = u_formShape[i];', 'g_cells = u_formCells[i];', 'g_uneven = u_formUneven[i];'])
      expect(takeForm).toContain(form)
    expect(glslFunction(CLOUD_STAGE_FS, 'void main(')).toMatch(/takeForm\(i\);\s*marchLayer\(/)
  })

  it('fades what the detail adds out at both faces of the slab, and keeps what it takes away', () => {
    expect(CLOUD_NOISE.detailRim).toEqual({ foot: 0.12, top: 0.85 })
    expect(detail).toContain('float rim = smoothstep(0.0, 0.12, hf) * (1.0 - smoothstep(0.85, 1.0, hf));')
    expect(detail).toContain('return min(e, e * rim);')
  })

  it('leaves the flash lumps and the puddles on value noise', () => {
    expect(glslFunction(CLOUD_STAGE_FS, 'float fbm(')).toContain('valueNoise(p)')
    expect(CLOUD_STAGE_FS.match(/fbm\(/g)).toHaveLength(2)
    expect(glslFunction(WEATHER_COMPOSITE_FS, 'float puddles(')).toContain('valueNoise(')
    expect(WEATHER_COMPOSITE_FS).not.toContain('sampler3D')
  })

  it('has a cloud pass without clouds that needs no noise', () => {
    expect(NO_CLOUDS_FS).toContain('out_FragColor = vec4(0.0);')
    expect(NO_CLOUDS_FS).not.toContain('uniform')
  })
})

describe('overlapping layers in the shader', () => {
  const main = glslFunction(CLOUD_STAGE_FS, 'void main(')
  const group = glslFunction(CLOUD_STAGE_FS, 'void marchGroup(')

  it('marches a layer that overlaps no other alone, and those that do once, together', () => {
    expect(main).toMatch(
      /if \(standsAlone\(i, count\)\) \{[^}]*marchLayer\([^}]*\} else if \(leadsGroup\(i, below\)\) \{[^}]*marchGroup\(/,
    )
    expect(glslFunction(CLOUD_STAGE_FS, 'bool standsAlone(')).toContain(
      'return layerGroup(i) == i && (i + 1 >= count || layerGroup(i + 1) != i);',
    )
    expect(glslFunction(CLOUD_STAGE_FS, 'bool leadsGroup(')).toContain(
      'return i < below ? i + 1 == below || layerGroup(i + 1) != layerGroup(i) : layerGroup(i) == i;',
    )
  })

  it('takes the samples of all of them in the order of distance', () => {
    const nearest = glslFunction(CLOUD_STAGE_FS, 'int nearestMarch(')
    expect(nearest).toContain(
      'if (marches[j].t < marches[j].to && (nearest < 0 || marches[j].t < marches[nearest].t)) {',
    )
    expect(group).toContain('int j = nearestMarch(marches);')
    expect(group).toContain('if (j < 0 || got.transmittance < 0.01) {')
  })

  it('takes each sample with the form, drift and shade of its own layer', () => {
    expect(group.match(/takeForm\(j\);/g)).toHaveLength(2)
    expect(group.lastIndexOf('takeForm(j);')).toBeLessThan(group.indexOf('gather('))
    expect(group).toContain('gather(got, ro + rd * m.t, layer, layerShade(j), sun, m.t, m.dt);')
  })

  it('steps through each of them as it would alone', () => {
    const start = glslFunction(CLOUD_STAGE_FS, 'March startMarch(')
    expect(start).toContain('cellGrowth(stretch)')
    expect(glslFunction(CLOUD_STAGE_FS, 'void marchCells(')).toContain('cellGrowth(stretch)')
    expect(start).toContain('(stretch.y - stretch.x) / u_steps')
    expect(glslFunction(CLOUD_STAGE_FS, 'void nextCellStep(')).toMatch(/if \(m\.near \|\| nearTo\) \{/)
  })
})

describe('lightning shader', () => {
  const composite = glslFunction(WEATHER_COMPOSITE_FS, 'void main(')

  it('runs no flash code while no flash is lit', () => {
    expect(glslFunction(CLOUD_STAGE_FS, 'vec3 cloudLight(')).toMatch(
      /if \(u_flash > 0\.0\) \{\s*lit \+= flashLight\(p, layer\);\s*\}/,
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

  it('takes its light from the sky and the wetness, so that night stays dark', () => {
    expect(splashes()).toContain('fogColor(vec3(rd.xy, abs(rd.z))) * wet')
  })
})
