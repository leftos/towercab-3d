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
let errors: ReturnType<typeof vi.spyOn>

function createSky(): NaturalSky {
  return new NaturalSky(original as unknown as Cesium.SkyAtmosphere, {
    isSunKnown: () => isSunKnown,
    isSunShown: () => isSunShown,
    isHdr: () => isHdr,
  })
}

interface FrameOptions {
  sunDeg?: number
  heightM?: number
  isRender?: boolean
}

/** A frame at latitude and longitude 0, where up is the x axis */
function frame({
  sunDeg = 20,
  heightM = 100,
  isRender = true,
}: FrameOptions = {}): Parameters<NaturalSky['update']>[0] {
  const sun = Cesium.Math.toRadians(sunDeg)
  return {
    mode: Cesium.SceneMode.SCENE3D,
    passes: { render: isRender },
    camera: {
      positionWC: Cesium.Cartesian3.fromDegrees(0, 0, heightM),
      positionCartographic: Cesium.Cartographic.fromDegrees(0, 0, heightM),
    } as Cesium.Camera,
    context: { uniformState: { sunDirectionWC: new Cesium.Cartesian3(Math.sin(sun), Math.cos(sun), 0) } },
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
    const command = draw(createSky(), { sunDeg }, false)
    expect(uniform(command, 'u_colours')).toEqual(tableColours(DAY_SKY_SUN_DEG))
    expect(uniform(command, 'u_starShare')).toBe(0)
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

  it('lets no star through before the table does', () => {
    const lastStarless = SKY_ROWS.filter((row) => row.stars === 0).at(-1)
    const sky = createSky()
    expect(uniform(draw(sky, { sunDeg: (lastStarless?.sunDeg ?? 0) + 0.1 }), 'u_starShare')).toBe(0)
    expect(uniform<number>(draw(sky, { sunDeg: -30 }), 'u_starShare')).toBeLessThanOrEqual(1 / 3)
  })
})
