import * as Cesium from 'cesium'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { TOPDOWN_ALTITUDE_MAX } from '@/constants'

const gpu = vi.hoisted(() => {
  class Resource {
    destroyed = 0
    destroy(): void {
      this.destroyed++
    }
  }
  /** CesiumJS links a program when its uniforms are first read, not when it is made */
  class Program extends Resource {
    get allUniforms(): object {
      if (state.shadersFail) throw new Error('the shader does not link')
      return {}
    }
  }
  const state = {
    Program,
    Resource,
    shadersFail: false,
    pass: { ENVIRONMENT: 0 } as object | undefined,
    made: [] as Resource[],
  }
  return state
})

vi.mock('cesium', async (importOriginal) => ({
  ...(await importOriginal<typeof Cesium>()),
  Buffer: { createVertexBuffer: (options: object) => options },
  BufferUsage: { STATIC_DRAW: 1 },
  DrawCommand: class {
    constructor(options: object) {
      Object.assign(this, options)
    }
  },
  get Pass() {
    return gpu.pass
  },
  RenderState: { fromCache: (options: object) => options },
  ShaderProgram: {
    fromCache: () => {
      const program = new gpu.Program()
      gpu.made.push(program)
      return program
    },
  },
  ShaderSource: class {},
  VertexArray: class extends gpu.Resource {
    constructor() {
      super()
      gpu.made.push(this)
    }
  },
}))

import { NaturalSky } from '@/utils/naturalSky'
import { NATURAL_SKY_FS, NATURAL_SKY_VS } from '@/utils/naturalSky.glsl'
import { createSkyColours, DAY_SKY_SUN_DEG, SKY_ROWS, writeSkyColours } from '@/utils/naturalSkyColours'

interface SkyCommand {
  uniformMap: Record<string, () => unknown>
}

const ORIGINAL_COMMAND = { name: "CesiumJS's sky" }

function fakeOriginal() {
  return {
    show: true,
    setDynamicLighting: vi.fn(),
    update: vi.fn(() => ORIGINAL_COMMAND),
    isDestroyed: () => false,
    destroy: vi.fn(),
  }
}

let original: ReturnType<typeof fakeOriginal>
let isSunKnown: boolean
let isSunShown: boolean
let isHdr: boolean
let isEngineSunShown: boolean
let airportElevationM: number | null
let errors: ReturnType<typeof vi.spyOn>

interface SunCase {
  isKnown?: boolean
  isShown?: boolean
  heightM?: number
  shadersFail?: boolean
}

function createSky(): NaturalSky {
  return new NaturalSky(original as unknown as Cesium.SkyAtmosphere, {
    isSunKnown: () => isSunKnown,
    isSunShown: () => isSunShown,
    isHdr: () => isHdr,
    airportElevationM: () => airportElevationM,
    showEngineSun: (shown) => {
      isEngineSunShown = shown
    },
  })
}

interface FrameOptions {
  sunDeg?: number
  heightM?: number
  isRender?: boolean
  /** Vertical field of view */
  fovDeg?: number
  lines?: number
}

/** A frame at latitude and longitude 0, where up is the x axis */
function frame({
  sunDeg = 20,
  heightM = 100,
  isRender = true,
  fovDeg = 60,
  lines = 1080,
}: FrameOptions = {}): Parameters<NaturalSky['update']>[0] {
  const sun = Cesium.Math.toRadians(sunDeg)
  return {
    mode: Cesium.SceneMode.SCENE3D,
    passes: { render: isRender },
    camera: {
      positionWC: Cesium.Cartesian3.fromDegrees(0, 0, heightM),
      positionCartographic: Cesium.Cartographic.fromDegrees(0, 0, heightM),
      frustum: { fovy: Cesium.Math.toRadians(fovDeg) },
    } as unknown as Cesium.Camera,
    context: {
      uniformState: { sunDirectionWC: new Cesium.Cartesian3(Math.sin(sun), Math.cos(sun), 0) },
      drawingBufferHeight: lines,
    },
  }
}

const globe = (enableLighting: boolean) => ({ enableLighting }) as Cesium.Globe

function draw(sky: NaturalSky, options: FrameOptions = {}, isLit = true): object | undefined {
  return sky.update(frame(options), globe(isLit))
}

function uniform<T>(command: object | undefined, name: string): T {
  return (command as SkyCommand).uniformMap[name]() as T
}

function tableColours(sunDeg: number): Cesium.Cartesian3[] {
  const sky = createSkyColours()
  writeSkyColours(sunDeg, sky)
  return sky.colours
}

beforeEach(() => {
  original = fakeOriginal()
  isSunKnown = true
  isSunShown = true
  isHdr = false
  isEngineSunShown = true
  airportElevationM = 0
  gpu.shadersFail = false
  gpu.pass = { ENVIRONMENT: 0 }
  gpu.made.length = 0
  errors = vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => {
  errors.mockRestore()
})

describe('NaturalSky', () => {
  it("draws the table's colours for the sun's height", () => {
    const command = draw(createSky(), { sunDeg: 0 })
    expect(command).not.toBe(ORIGINAL_COMMAND)
    const seen = uniform<Cesium.Cartesian3[]>(command, 'u_colours')
    for (const [knot, colour] of tableColours(0).entries()) {
      expect(Cesium.Cartesian3.equalsEpsilon(seen[knot], colour, 0, 0.002), `knot ${knot}`).toBe(true)
    }
  })

  it.each([20, 0, -9, -30])('draws the day sky with Globe Lighting off and the sun at %s degrees', (sunDeg) => {
    const sky = createSky()
    const command = draw(sky, { sunDeg }, false)
    expect(sky.starView.share).toBe(0)
    expect(uniform(command, 'u_colours')).toEqual(tableColours(DAY_SKY_SUN_DEG))
  })

  it('gives the light round a low sun its daytime colour with Globe Lighting off', () => {
    const day = uniform<Cesium.Cartesian4>(draw(createSky(), { sunDeg: 30 }, false), 'u_halo')
    const low = uniform<Cesium.Cartesian4>(draw(createSky(), { sunDeg: 1 }, false), 'u_halo')
    expect([low.x, low.y, low.z]).toEqual([day.x, day.y, day.z])
    const set = uniform<Cesium.Cartesian4>(draw(createSky(), { sunDeg: -2 }, false), 'u_halo')
    expect(set.w).toBe(0)
  })

  it.each([30, 10, 0])('draws no light round a hidden sun at %s degrees, and brings it back with the sun', (sunDeg) => {
    const sky = createSky()
    const strength = () => uniform<Cesium.Cartesian4>(draw(sky, { sunDeg }), 'u_halo').w
    const shown = strength()
    expect(shown).toBeGreaterThan(0)
    isSunShown = false
    expect(strength()).toBe(0)
    isSunShown = true
    expect(strength()).toBe(shown)
  })

  it('draws no light round a hidden sun with Globe Lighting off', () => {
    isSunShown = false
    expect(uniform<Cesium.Cartesian4>(draw(createSky(), { sunDeg: 30 }, false), 'u_halo').w).toBe(0)
  })

  it('draws the same light round the sun in high dynamic range', () => {
    const sky = createSky()
    const halo = () => Cesium.Cartesian4.clone(uniform<Cesium.Cartesian4>(draw(sky, { sunDeg: 5 }), 'u_halo'))
    const plain = halo()
    isHdr = true
    expect(halo()).toEqual(plain)
  })

  it('tells the shader in every frame whether it is drawn in high dynamic range', () => {
    const sky = createSky()
    const seen = [false, true, false].map((value) => {
      isHdr = value
      return uniform<boolean>(draw(sky), 'u_isHdr')
    })
    expect(seen).toEqual([false, true, false])
  })

  it('compiles all of its shader when it is built, since CesiumJS draws with a copy that has more defined', () => {
    expect(NATURAL_SKY_VS).not.toMatch(/#\s*(if|elif|else)/)
    expect(NATURAL_SKY_FS).not.toMatch(/#\s*(if|elif|else)/)
  })

  it("draws CesiumJS's sky until the sun's height is known", () => {
    const sky = createSky()
    isSunKnown = false
    expect(draw(sky)).toBe(ORIGINAL_COMMAND)
    isSunKnown = true
    expect(draw(sky)).not.toBe(ORIGINAL_COMMAND)
  })

  it('draws at every height the top-down view reaches, over a high airport too', () => {
    const sky = createSky()
    expect(draw(sky, { heightM: 25_000 })).not.toBe(ORIGINAL_COMMAND)
    expect(draw(sky, { heightM: TOPDOWN_ALTITUDE_MAX + 5_000 })).not.toBe(ORIGINAL_COMMAND)
    expect(draw(sky, { heightM: 70_000 })).toBe(ORIGINAL_COMMAND)
  })

  it('lowers the horizon as the camera climbs', () => {
    const sky = createSky()
    const dip = (heightM: number) => uniform<number>(draw(sky, { heightM }), 'u_horizonDip')
    expect(dip(100)).toBe(0)
    // The horizon lies 5.07 degrees below the level from 25 km, and 0.4 of them are in the table.
    expect(dip(25_000)).toBeCloseTo(4.67, 1)
  })

  it('draws nothing when it is hidden or the pass draws no picture', () => {
    const sky = createSky()
    sky.show = false
    expect(original.show).toBe(false)
    expect(draw(sky)).toBeUndefined()
    sky.show = true
    expect(draw(sky, { isRender: false })).toBeUndefined()
    expect(gpu.made).toHaveLength(0)
  })

  it.each([
    ['a shader that does not link', { shadersFail: true }],
    ['a missing engine field', { pass: undefined }],
  ])("logs %s once and draws CesiumJS's sky", (_name, fault) => {
    Object.assign(gpu, fault)
    const sky = createSky()
    expect(draw(sky)).toBe(ORIGINAL_COMMAND)
    expect(draw(sky)).toBe(ORIGINAL_COMMAND)
    expect(errors).toHaveBeenCalledTimes(1)
    for (const resource of gpu.made) expect(resource.destroyed).toBe(1)
  })

  it('destroys both skies once with the scene', () => {
    const sky = createSky()
    draw(sky)
    expect(sky.isDestroyed()).toBe(false)
    sky.destroy()
    expect(sky.isDestroyed()).toBe(true)
    expect(original.destroy).toHaveBeenCalledTimes(1)
    expect(gpu.made.map((resource) => resource.destroyed)).toEqual([1, 1])
  })

  it('leaves the sky it stood in for alone when it is released', () => {
    const sky = createSky()
    draw(sky)
    sky.release()
    expect(original.destroy).not.toHaveBeenCalled()
    expect(gpu.made.map((resource) => resource.destroyed)).toEqual([1, 1])
  })

  it('draws the disc with a radius of 0.65 degrees', () => {
    const command = draw(createSky(), { fovDeg: 60, lines: 1080 })
    expect(uniform<number>(command, 'u_discRadius')).toBeCloseTo(Cesium.Math.toRadians(0.65), 9)
  })

  it('never draws the disc under 2.5 pixels of radius in a small picture', () => {
    const command = draw(createSky(), { fovDeg: 60, lines: 200 })
    const pixel = (2 * Math.tan(Cesium.Math.toRadians(30))) / 200
    expect(uniform<number>(command, 'u_discRadius')).toBeCloseTo(2.5 * pixel, 9)
  })

  it('draws the disc whole down to the horizon and not at all under an overcast', () => {
    const sky = createSky()
    const alpha = () => uniform<Cesium.Cartesian4>(draw(sky, { sunDeg: -0.5 }), 'u_disc').w
    expect(alpha()).toBe(1)
    isSunShown = false
    expect(alpha()).toBe(0)
  })

  it.each([
    [0, [1, 0.97, 0.82]],
    [10, [1, 1, 0.98]],
  ])('colours the disc for the sun at %s degrees', (sunDeg, expected) => {
    const disc = uniform<Cesium.Cartesian4>(draw(createSky(), { sunDeg }), 'u_disc')
    for (const [channel, value] of [disc.x, disc.y, disc.z].entries()) {
      expect(value, `channel ${channel}`).toBeCloseTo(expected[channel], 3)
    }
  })

  it.each([
    ['our sky and no overcast', {}, [true, false]],
    ['our sky and an overcast', { isShown: false }, [false, false]],
    ["CesiumJS's sky and no overcast, the sun's height unknown", { isKnown: false }, [false, true]],
    ["CesiumJS's sky and an overcast, the sun's height unknown", { isKnown: false, isShown: false }, [false, false]],
    ["CesiumJS's sky above 60 km", { heightM: 70_000 }, [false, true]],
    ["CesiumJS's sky with a shader that does not link", { shadersFail: true }, [false, true]],
  ])('draws as many suns as it should with %s', (_name, state: SunCase, [ours, engine]) => {
    isSunKnown = state.isKnown ?? true
    isSunShown = state.isShown ?? true
    gpu.shadersFail = state.shadersFail ?? false
    // The engine's sun starts wrong, so that the frame has to set it.
    isEngineSunShown = !engine
    const command = draw(createSky(), { heightM: state.heightM })
    const hasDisc = command !== ORIGINAL_COMMAND && uniform<Cesium.Cartesian4>(command, 'u_disc').w > 0
    expect({ ours: hasDisc, engine: isEngineSunShown }).toEqual({ ours, engine })
  })

  const sunSeen = (sky: NaturalSky, heightM: number, sunDeg: number) => {
    const command = draw(sky, { heightM, sunDeg })
    return {
      glow: uniform<Cesium.Cartesian4>(command, 'u_halo').w,
      disc: uniform<Cesium.Cartesian4>(command, 'u_disc').w,
    }
  }

  // The horizon lies 0.32 degrees below the level from 100 m and 3.21 degrees from 10 km.
  it.each([
    [100, 1, 0.8, 1],
    [100, 0, 0.4, 1],
    [100, -0.5, 0.125, 1],
    [100, -1.5, 0, 0],
    [100, -3, 0, 0],
    [100, -5, 0, 0],
    [10_000, 1, 0.8, 1],
    [10_000, 0, 0.8, 1],
    [10_000, -0.5, 0.8, 1],
    [10_000, -1.5, 0.8, 1],
    [10_000, -3, 0.285287, 1],
    [10_000, -5, 0, 0],
  ])('from %s m with the sun at %s degrees draws the glow at %s and the disc at %s', (heightM, sunDeg, glow, disc) => {
    const seen = sunSeen(createSky(), heightM, sunDeg)
    expect(seen.glow).toBeCloseTo(glow, heightM === 100 ? 12 : 3)
    expect(seen.disc).toBeCloseTo(disc, 12)
    isSunShown = false
    expect(sunSeen(createSky(), heightM, sunDeg)).toEqual({ glow: 0, disc: 0 })
  })

  it('takes the disc out over the tenth of a degree after its last edge has set', () => {
    const dipDeg = Cesium.Math.toDegrees(Math.acos(6_378_137 / 6_378_237))
    const disc = (belowDeg: number) => sunSeen(createSky(), 100, -dipDeg - belowDeg).disc
    expect(disc(0.84)).toBe(1)
    expect(disc(0.9)).toBeCloseTo(0.5, 6)
    expect(disc(0.96)).toBe(0)
  })

  it('keeps a disc held at its least radius until that disc has set', () => {
    const dipDeg = Cesium.Math.toDegrees(Math.acos(6_378_137 / 6_378_237))
    const radiusDeg = Cesium.Math.toDegrees((2.5 * 2 * Math.tan(Cesium.Math.toRadians(60))) / 150)
    const disc = (belowDeg: number) =>
      uniform<Cesium.Cartesian4>(draw(createSky(), { sunDeg: -dipDeg - belowDeg, fovDeg: 120, lines: 150 }), 'u_disc').w
    expect(disc(radiusDeg + 0.19)).toBe(1)
    expect(disc(radiusDeg + 0.31)).toBe(0)
  })

  const seenOver = (sky: NaturalSky, options: FrameOptions) => {
    const command = draw(sky, options)
    return {
      glow: uniform<Cesium.Cartesian4>(command, 'u_halo').w,
      disc: uniform<Cesium.Cartesian4>(command, 'u_disc').w,
      dip: uniform<number>(command, 'u_horizonDip'),
    }
  }

  it.each([1, 0, -0.5, -1, -1.5])(
    "counts the glow's horizon from the airport's elevation, with the sun at %s degrees",
    (sunDeg) => {
      const tower = seenOver(createSky(), { sunDeg, heightM: 60 })
      airportElevationM = 1640
      const seen = seenOver(createSky(), { sunDeg, heightM: 1700 })
      expect(seen.glow).toBeCloseTo(tower.glow, 12)
      expect(seen.dip).toBe(tower.dip)
    },
  )

  it('counts from the ellipsoid without an airport', () => {
    const seaLevel = seenOver(createSky(), { sunDeg: -1, heightM: 1700 })
    airportElevationM = null
    const seen = seenOver(createSky(), { sunDeg: -1, heightM: 1700 })
    expect(seen).toEqual(seaLevel)
    expect(seen.dip).toBeGreaterThan(0)
  })

  it('takes the new airport in the next frame while the camera stands', () => {
    const sky = createSky()
    const look = () => seenOver(sky, { sunDeg: -1, heightM: 1700 })
    expect(look().glow).toBeGreaterThan(0)
    airportElevationM = 1640
    expect(look()).toMatchObject({ glow: 0, dip: 0 })
  })

  it("keeps the disc whole by the ellipsoid's horizon, however high the airport lies", () => {
    airportElevationM = 2440
    expect(seenOver(createSky(), { sunDeg: -1.2, heightM: 2500 }).disc).toBe(1)
  })

  it('is added to the stars below it, which stay whole', () => {
    expect(NATURAL_SKY_FS).toContain('out_FragColor = vec4(color, 0.0);')
    expect((draw(createSky()) as SkyCommand).uniformMap).not.toHaveProperty('u_starShare')
  })

  it("tells the star layer the table's figure, and none in a frame its sky is not drawn in", () => {
    const lastStarless = SKY_ROWS.filter((row) => row.stars === 0).at(-1)
    const sky = createSky()
    const share = (options: FrameOptions) => {
      draw(sky, options)
      return sky.starView.share
    }
    expect(share({ sunDeg: (lastStarless?.sunDeg ?? 0) + 0.1 })).toBe(0)
    expect(share({ sunDeg: -30 })).toBe(1)
    expect(share({ sunDeg: -30, heightM: 70_000 })).toBe(0)
    expect(share({ sunDeg: -30 })).toBe(1)
    sky.show = false
    expect(share({ sunDeg: -30 })).toBe(0)
  })
})
