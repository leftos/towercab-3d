import * as Cesium from 'cesium'
import { describe, expect, it } from 'vitest'
import {
  createHazeLight,
  createHazeStage,
  type HazeInputs,
  type HazeLight,
  hazeColour,
  writeHazeLight,
} from '@/utils/haze'
import { HAZE_STAGE_FS, HAZE_TRANSMITTANCE } from '@/utils/hazeStage.glsl'
import { groundShare } from '@/utils/naturalLight'
import { glowPowerAt } from '@/utils/naturalSky'
import { decode } from '@/utils/naturalSkyColours'

const TOWARD = 1
const AWAY = 0

function lightAt(sunDeg: number, cloudCover: number): HazeLight {
  const light = createHazeLight()
  writeHazeLight(sunDeg, cloudCover, light)
  return light
}

function colourAt(sunDeg: number, cloudCover: number, facing: number): number[] {
  const { x, y, z } = hazeColour(lightAt(sunDeg, cloudCover), facing, new Cesium.Cartesian3())
  return [x, y, z]
}

function luminance(screen: number[]): number {
  const [red, green, blue] = screen.map(decode)
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue
}

function channels(hex: string): number[] {
  return [0, 2, 4].map((at) => Number.parseInt(hex.slice(at, at + 2), 16) / 255)
}

type Vector = number[]
type Channel = 0 | 1 | 2

/** GLSL's functions as the shader uses them, on one number or, for `dot` and `length`, on whole vectors */
const GLSL = {
  exp: Math.exp,
  exp2: (x: number) => 2 ** x,
  abs: Math.abs,
  min: Math.min,
  max: Math.max,
  pow: (x: number, y: number) => x ** y,
  step: (edge: number, x: number) => (x < edge ? 0 : 1),
  clamp: (x: number, low: number, high: number) => Math.min(Math.max(x, low), high),
  mix: (x: number, y: number, share: number) => x * (1 - share) + y * share,
  length: (x: Vector) => Math.hypot(...x),
  dot: (x: Vector, y: Vector) => x.reduce((sum, value, i) => sum + value * y[i], 0),
  vec3: (...values: Vector) => (values.length === 1 ? values[0] : values),
}

/** Works out an expression after some of the shader's own functions, with the given names in reach */
function runShader(functions: string, expression: string, names: Record<string, unknown>): number {
  const source = functions
    .replace(/^(?:float|vec3) (\w+)\((.*)\) \{/gm, (_, name, parameters) => {
      return `function ${name}(${parameters.replace(/(?:float|vec[23]) /g, '')}) {`
    })
    .replace(/\b(?:float|vec3) (?=\w)/g, 'let ')
  const reach = { ...GLSL, ...names }
  return new Function(...Object.keys(reach), `${source}\nreturn ${expression}`)(...Object.values(reach))
}

function transmittance(height: number, rise: number, dist: number): number {
  return runShader(HAZE_TRANSMITTANCE, 'hazeTransmittance(height, rise, dist)', { height, rise, dist })
}

/** What the shader draws over a colour, one channel at a time, looking `around` with the sun in the east */
function shaderColour(light: HazeLight, around: Vector, behind: Vector, seen: number): Vector {
  const functions = HAZE_STAGE_FS.slice(HAZE_STAGE_FS.indexOf('vec3 toLinear('), HAZE_STAGE_FS.indexOf('void main()'))
  const [, drawn] = /out_FragColor = vec4\((mix\(.*\)), color\.a\);/.exec(HAZE_STAGE_FS) ?? []
  const draw = (channel: Channel, dot: (x: Vector | number, y: Vector) => number) => {
    const key = (['x', 'y', 'z'] as const)[channel]
    return runShader(functions, drawn, {
      u_hazeToward: light.toward[key],
      u_hazeAway: light.away[key],
      u_hazeSunAround: [1, 0],
      u_hazeGlowPower: light.glowPower,
      u_hazeShare: light.share,
      u_hazeGreyness: light.greyness,
      ray: { xy: around },
      color: { rgb: behind[channel] },
      seen,
      dot,
    })
  }
  // The brightness needs all three channels, so a first round takes down each one's light.
  const lights: Vector = []
  const channels: Channel[] = [0, 1, 2]
  const note = (x: Vector | number, y: Vector) => (typeof x === 'number' ? lights.push(x) : GLSL.dot(x, y))
  for (const channel of channels) draw(channel, note)
  return channels.map((channel) => draw(channel, (x, y) => GLSL.dot(typeof x === 'number' ? lights : x, y)))
}

/** A stage with its camera over KSFO's place, and the sun at a height in the west */
function stageAt(heightM: number, sunDeg: number, isLit: boolean, inputs: Partial<HazeInputs>) {
  const positionWC = Cesium.Cartesian3.fromDegrees(-122.38, 37.62, heightM)
  const west = Cesium.Matrix4.multiplyByPointAsVector(
    Cesium.Transforms.eastNorthUpToFixedFrame(positionWC),
    new Cesium.Cartesian3(-Math.cos(Cesium.Math.toRadians(sunDeg)), 0, Math.sin(Cesium.Math.toRadians(sunDeg))),
    new Cesium.Cartesian3(),
  )
  const scene = {
    camera: { positionWC, positionCartographic: Cesium.Cartographic.fromCartesian(positionWC) },
    globe: { enableLighting: isLit },
    context: { uniformState: { sunDirectionWC: west } },
    frameState: { frameNumber: 1 },
  }
  const all: HazeInputs = { sunElevation: sunDeg, cloudCover: 0, airportElevationM: null, viewMode: '3d', ...inputs }
  const stage = createHazeStage(scene as unknown as Cesium.Scene, () => all)
  return { all, scene, uniform: (name: string) => (stage.uniforms as Record<string, () => unknown>)[name]() }
}

describe('writeHazeLight', () => {
  it.each([
    [-5, 0.55],
    [0, 0.55],
    [1, 0.625],
    [2, 0.7],
    [10, 0.7],
  ])('takes with the sun at %s degrees %s of the light of the sky', (sunDeg, share) => {
    expect(lightAt(sunDeg, 0).share).toBeCloseTo(share, 10)
  })
})

describe('hazeColour', () => {
  // The design's haze column where the sky's table agrees with it. Toward the sun at 0 and -6 degrees the table is
  // stronger: there 0.55 of the linear light of its colours at 1 degree up, L*a*b* 69 40.6 52.1 and 57 49 52.9.
  it.each([
    [10, 'toward', 'C4B6A1', TOWARD],
    [10, 'away from', 'A8A49B', AWAY],
    [0, 'toward', 'C46737', TOWARD],
    [0, 'away from', '72737D', AWAY],
    [-6, 'toward', 'AF471F', TOWARD],
    [-6, 'away from', '444A5C', AWAY],
  ])('is, with the sun at %s degrees and looking %s it, #%s', (sunDeg, _way, hex, facing) => {
    const seen = colourAt(sunDeg, 0, facing)
    for (const [i, channel] of channels(hex).entries()) expect(Math.abs(seen[i] - channel)).toBeLessThan(1 / 255)
  })

  // Half way round, with the sun at 0 degrees, the glow's power is 3.025, so 0.123 of the way from the colour away from
  // the sun to the one toward it. By day the sky is the same all round.
  it.each([
    [0, '7C7275'],
    [25, 'BCC8D0'],
  ])('is, half way round from a sun at %s degrees, #%s', (sunDeg, hex) => {
    const seen = colourAt(sunDeg, 0, 0.5)
    for (const [i, channel] of channels(hex).entries()) expect(Math.abs(seen[i] - channel)).toBeLessThan(1 / 255)
  })

  it.each([TOWARD, AWAY])('is grey and darker by the loss of light under a full overcast, facing %s', (facing) => {
    const clear = colourAt(0, 0, facing)
    const overcast = colourAt(0, 1, facing)
    expect(Math.max(...overcast) - Math.min(...overcast)).toBeLessThan(0.01)
    const ratio = groundShare(0, 1, 0.16) / groundShare(0, 0, 0.16)
    expect(ratio).toBeLessThan(1)
    expect(luminance(overcast) / luminance(clear)).toBeCloseTo(ratio, 2)
  })
})

describe('glowPowerAt', () => {
  it.each([
    [-20, 3.5],
    [-6, 3.5],
    [10, 2],
    [25, 2],
  ])('with the sun at %s degrees is %s', (sunDeg, power) => {
    expect(glowPowerAt(sunDeg)).toBeCloseTo(power, 10)
  })
})

describe('createHazeStage', () => {
  it('takes the colour of the day with Globe Lighting off, whatever the sun and the clouds', () => {
    const off = stageAt(60, -6, false, { cloudCover: 1 })
    const day = lightAt(25, 0)
    expect(off.uniform('u_hazeToward')).toEqual(day.toward)
    expect(off.uniform('u_hazeAway')).toEqual(day.away)
    expect(off.uniform('u_hazeShare')).toBe(day.share)
    expect(off.uniform('u_hazeGreyness')).toBe(0)
  })

  it("follows the sun's place and height", () => {
    const { uniform } = stageAt(60, -3, true, {})
    const toward = uniform('u_hazeToward') as Cesium.Cartesian3
    expect(Cesium.Cartesian3.equalsEpsilon(toward, lightAt(-3, 0).toward, 0, 1e-5)).toBe(true)
    const around = uniform('u_hazeSunAround') as Cesium.Cartesian2
    expect(around.x).toBeCloseTo(-1, 6)
    expect(around.y).toBeCloseTo(0, 6)
  })

  it('takes a new cloud cover in the next frame', () => {
    const { all, scene, uniform } = stageAt(60, 0, true, {})
    expect(uniform('u_hazeGreyness')).toBe(0)
    all.cloudCover = 1
    scene.frameState.frameNumber++
    expect(uniform('u_hazeGreyness')).toBe(1)
  })
})

describe('the haze shader', () => {
  const RED_BEHIND = [0.8, 0.2, 0.1]

  it.each(
    [0, 1].flatMap((cover) => [
      [cover, 'toward the sun', [1, 0], 1],
      [cover, 'across it', [0, 1], 0.5],
      [cover, 'away from it', [-1, 0], 0],
    ]) as [number, string, Vector, number][],
  )('draws under a cover of %s and looking %s the colour the page works out', (cover, _way, around, facing) => {
    const light = lightAt(0, cover)
    const page = colourAt(0, cover, facing)
    const hidden = shaderColour(light, around, RED_BEHIND, 0)
    const quarter = shaderColour(light, around, RED_BEHIND, 0.25)
    for (const [i, channel] of page.entries()) {
      expect(hidden[i]).toBeCloseTo(channel, 6)
      expect(quarter[i]).toBeCloseTo(0.75 * channel + 0.25 * RED_BEHIND[i], 6)
    }
    expect(shaderColour(light, around, RED_BEHIND, 1)).toEqual(RED_BEHIND)
  })

  it('draws with the lines worked out here', () => {
    expect(HAZE_STAGE_FS).toContain(HAZE_TRANSMITTANCE)
  })

  it('lets half through at 20 km along level ground, and all of it at the camera', () => {
    expect(transmittance(0, 0, 20_000)).toBeCloseTo(0.5, 6)
    expect(transmittance(0, 0, 0)).toBe(1)
    expect(transmittance(3000, -0.1, 0)).toBe(1)
  })

  it('lets more through from high up than from the ground', () => {
    expect(transmittance(3000, 0, 20_000)).toBeGreaterThan(transmittance(0, 0, 20_000))
    expect(transmittance(3000, -0.15, 20_000)).toBeGreaterThan(transmittance(0, 0, 20_000))
  })

  it('is no denser below the ground than on it', () => {
    expect(transmittance(-200, 0, 20_000)).toBeCloseTo(0.5, 6)
    expect(transmittance(10, -0.01, 20_000)).toBeCloseTo(0.5, 2)
  })

  it('changes smoothly where a ray leaves the level', () => {
    expect(transmittance(50, 1e-7, 20_000)).toBeCloseTo(transmittance(50, 1e-5, 20_000), 3)
  })

  it('is the same at a high airport as at sea level', () => {
    const height = (heightM: number, airportElevationM: number | null) =>
      stageAt(heightM, 0, true, { airportElevationM }).uniform('u_hazeCameraHeight') as number
    const sea = height(60, null)
    const denver = height(1700, 1640)
    expect(sea).toBeCloseTo(60, 3)
    expect(transmittance(denver, 0, 20_000)).toBeCloseTo(transmittance(sea, 0, 20_000), 6)
  })
})
