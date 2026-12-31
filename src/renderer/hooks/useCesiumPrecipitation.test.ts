import * as Cesium from 'cesium'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Precipitation, WeatherQualityPreset } from '@/types'

/**
 * Drives `useCesiumPrecipitation` without a DOM or a GPU: Cesium's private renderer classes are replaced by
 * fakes that count what is built and destroyed.
 */
vi.mock('react', async () => {
  const { reactFake } = await import('@/hooks/hookRenderer.testing')
  return { ...reactFake, default: reactFake }
})

const gpu = vi.hoisted(() => {
  class Resource {
    destroyed = 0
    constructor(readonly options: Record<string, unknown>) {}
    destroy(): void {
      this.destroyed++
    }
  }
  /** Cesium links a program when it is first drawn or its uniforms are first read, not when it is made */
  class Program extends Resource {
    get allUniforms(): object {
      if (state.shadersFail) throw new Error('the shader does not compile')
      return {}
    }
  }
  const state = {
    Program,
    Resource,
    pass: {} as { OVERLAY?: number },
    vertexArrays: [] as Resource[],
    programs: [] as Resource[],
    shadersFail: false,
    Sampler: undefined as unknown,
    Texture: undefined as unknown,
    pictures: [] as Resource[],
    /** What the glass did, in order */
    glassLog: [] as string[],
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
  Pass: gpu.pass,
  RenderState: { fromCache: (options: object) => options },
  ShaderProgram: {
    fromCache: (options: Record<string, unknown>) => {
      const program = new gpu.Program(options)
      gpu.programs.push(program)
      return program
    },
  },
  ShaderSource: class {
    constructor(readonly options: object) {}
  },
  get Sampler() {
    return gpu.Sampler
  },
  get Texture() {
    return gpu.Texture
  },
  VertexArray: class extends gpu.Resource {
    constructor(options: Record<string, unknown>) {
      super(options)
      gpu.vertexArrays.push(this)
    }
  },
}))

const settings = vi.hoisted(() => ({
  weather: {
    showWeatherEffects: true,
    showPrecipitation: true,
    precipitationIntensity: 1,
    showGlassDroplets: false,
    stageQuality: 'high' as WeatherQualityPreset,
  },
}))
vi.mock('@/stores/settingsStore', () => ({
  useSettingsStore: Object.assign((selector: (state: typeof settings) => unknown) => selector(settings), {
    getState: () => settings,
  }),
}))

const weather = vi.hoisted(() => ({
  precipitation: { active: false, types: [] as unknown[], hasThunderstorm: false },
  wind: { direction: 270, speed: 8, gustSpeed: null, isVariable: false },
  lastFetchTime: 1,
  isDebugOverriding: false,
}))
vi.mock('@/stores/weatherStore', () => ({ useWeatherStore: { getState: () => weather } }))

const airport = vi.hoisted(() => ({
  currentAirport: { icao: 'KOAK', lat: 37.72, lon: -122.22, elevation: 9 } as object | null,
  towerHeight: 60,
  customTowerPosition: null,
}))
vi.mock('@/stores/airportStore', () => ({ useAirportStore: { getState: () => airport } }))

const lightning = vi.hoisted(() => ({ strength: 0 }))
vi.mock('@/hooks/useLightning', () => ({
  lightningStrength: () => lightning.strength,
  lightningClock: () => performance.now(),
}))

import { hookState } from '@/hooks/hookRenderer.testing'
import { type PrecipitationOptions, useCesiumPrecipitation } from '@/hooks/useCesiumPrecipitation'
import { cabGlassHandle } from '@/hooks/weather/cabGlass'
import { PRECIPITATION_FS, PRECIPITATION_VS } from '@/hooks/weather/precipitation.glsl'
import { registerRainShare, stageRainShare } from '@/hooks/weather/rainShare'
import { DROP_BUILD_UP_S, DROP_THIN_OUT_S } from '@/utils/precipitationDrops'
import { getTowerPosition } from '@/utils/towerHeight'
import { weatherStageQuality } from '@/utils/weatherStage'

interface DropCommand {
  pass: number
  instanceCount: number
  uniformMap: Record<string, () => unknown>
}
interface DropPrimitive {
  update(frameState: unknown): void
  destroy(): void
  isDestroyed(): boolean
}

const RAIN: Precipitation = { type: 'rain', intensity: 'heavy', code: '+RA' }
const SNOW: Precipitation = { type: 'snow', intensity: 'light', code: '-SN' }
const DEPTH = { name: 'scene depth' }
const STEP_MS = 250

const KOAK = airport.currentAirport
/** Another airport at the same place, so that the camera stays in its cab */
const KSFO = { ...KOAK, icao: 'KSFO' }
const KSJC = { ...KOAK, icao: 'KSJC' }

const towerPosition = getTowerPosition(airport.currentAirport as never, airport.towerHeight)
const eyeInCab = Cesium.Cartesian3.fromDegrees(towerPosition.longitude, towerPosition.latitude, towerPosition.height)
const eyeOutside = Cesium.Cartesian3.fromDegrees(
  towerPosition.longitude,
  towerPosition.latitude,
  towerPosition.height + 100,
)

let primitives: DropPrimitive[]
let viewerDestroyed: boolean
let nowMs: number
let errors: ReturnType<typeof vi.spyOn>

function createViewer() {
  return {
    isDestroyed: () => viewerDestroyed,
    camera: {
      positionWC: eyeInCab,
      viewMatrix: Cesium.Matrix4.clone(Cesium.Matrix4.IDENTITY),
      frustum: { fovy: Cesium.Math.toRadians(36), aspectRatio: 16 / 9 },
    },
    scene: {
      primitives: {
        add(primitive: DropPrimitive) {
          primitives.push(primitive)
          return primitive
        },
        // Cesium's collection destroys what it removes.
        remove(primitive: DropPrimitive) {
          if (viewerDestroyed) throw new Error('This object was destroyed')
          primitives.splice(primitives.indexOf(primitive), 1)
          primitive.destroy()
        },
      },
      globe: { enableLighting: true },
      _view: { globeDepth: { depthStencilTexture: DEPTH as object | undefined } } as {
        globeDepth?: { depthStencilTexture?: object }
      },
    },
  }
}
let viewer: ReturnType<typeof createViewer>

function createContext() {
  return {
    uniformState: { sunDirectionWC: Cesium.Cartesian3.normalize(eyeInCab, new Cesium.Cartesian3()) } as {
      sunDirectionWC?: Cesium.Cartesian3
    },
    drawingBufferWidth: 1920,
    drawingBufferHeight: 1080,
    _gl: { getError: () => glErrors.shift() ?? 0 } as { getError(): number } | undefined,
    createViewportQuadCommand: vi.fn(createQuadCommand) as typeof createQuadCommand | undefined,
  }
}
let context: ReturnType<typeof createContext>

/** Errors WebGL reports, one a call */
let glErrors: number[]
let glassPrograms: InstanceType<typeof gpu.Resource>[]
let glassShaderFails: boolean

interface QuadCommand extends DropCommand {
  isGlass: true
  shaderProgram: InstanceType<typeof gpu.Resource>
  execute(context: unknown, passState: unknown): void
}

function createQuadCommand(_shader: unknown, overrides: Partial<QuadCommand>): QuadCommand {
  const program = new (class extends gpu.Resource {
    get allUniforms(): object {
      if (glassShaderFails) throw new Error('the glass shader does not compile')
      return {}
    }
  })({})
  glassPrograms.push(program)
  return {
    ...(overrides as QuadCommand),
    isGlass: true,
    shaderProgram: program,
    execute: () => {
      gpu.glassLog.push('draw')
    },
  }
}

class FakePicture extends gpu.Resource {
  readonly width = this.options.width
  readonly height = this.options.height
  constructor(options: Record<string, unknown>) {
    super(options)
    gpu.pictures.push(this)
  }
  copyFromFramebuffer(): void {
    gpu.glassLog.push('copy')
  }
  generateMipmap(): void {}
}

function render(options: Partial<PrecipitationOptions> = {}): void {
  hookState.begin()
  // biome-ignore lint/correctness/useHookAtTopLevel: driven by the minimal renderer above, one render per call
  useCesiumPrecipitation(viewer as unknown as Cesium.Viewer, {
    isInset: false,
    isTopDownView: false,
    insetAreaShare: null,
    cloudCover: 0,
    ...options,
  })
  hookState.runEffects()
}

/** Draws one frame and returns the commands pushed in it */
function frame(passes = { render: true, pick: false }): DropCommand[] {
  nowMs += STEP_MS
  const commandList: DropCommand[] = []
  for (const primitive of primitives) primitive.update({ passes, commandList, useLogDepth: true, context })
  return commandList
}

/** Draws frames over a time and returns the commands of the last one */
function run(seconds: number): DropCommand[] {
  let commands: DropCommand[] = []
  for (let i = 0; i < (seconds * 1000) / STEP_MS; i++) commands = frame()
  return commands
}

function report(...types: Precipitation[]): void {
  weather.precipitation = { active: types.length > 0, types, hasThunderstorm: false }
}

function uniform<T>(command: DropCommand, name: string): T {
  return command.uniformMap[name]() as T
}

beforeEach(() => {
  hookState.reset()
  primitives = []
  gpu.vertexArrays.length = 0
  gpu.programs.length = 0
  gpu.shadersFail = false
  gpu.Sampler = class {}
  gpu.Texture = FakePicture
  gpu.pictures.length = 0
  gpu.glassLog.length = 0
  glErrors = []
  glassPrograms = []
  glassShaderFails = false
  gpu.pass.OVERLAY = 12
  Object.assign(settings.weather, {
    showWeatherEffects: true,
    showPrecipitation: true,
    precipitationIntensity: 1,
    showGlassDroplets: false,
    stageQuality: 'high',
  })
  report(RAIN)
  weather.lastFetchTime = 1
  weather.isDebugOverriding = false
  airport.currentAirport = KOAK
  lightning.strength = 0
  viewerDestroyed = false
  viewer = createViewer()
  context = createContext()
  nowMs = 1000
  vi.restoreAllMocks()
  vi.spyOn(performance, 'now').mockImplementation(() => nowMs)
  errors = vi.spyOn(console, 'error').mockImplementation(() => {})
})

describe('useCesiumPrecipitation', () => {
  it('pushes one overlay command with rain on, up to the full count', () => {
    render()
    const halfway = run(DROP_BUILD_UP_S / 2 + STEP_MS / 1000)
    expect(halfway.length).toBe(1)
    expect(halfway[0].instanceCount).toBeGreaterThan(70_000)
    expect(halfway[0].instanceCount).toBeLessThan(90_000)

    const [command] = run(DROP_BUILD_UP_S)
    expect(command.pass).toBe(12)
    expect(command.instanceCount).toBe(150_000)
    expect(uniform(command, 'u_depth')).toBe(DEPTH)
    expect(errors).not.toHaveBeenCalled()
  })

  it.each([
    { stageQuality: 'medium', count: 112_500 },
    { stageQuality: 'low', count: 67_500 },
  ] as const)('settles heavy rain at $count drops at $stageQuality quality', ({ stageQuality, count }) => {
    settings.weather.stageQuality = stageQuality
    render()
    expect(run(DROP_BUILD_UP_S + 1)[0].instanceCount).toBe(count)
  })

  it('thins out over several frames when the weather quality drops from high to low, keeping its vertex array', () => {
    render()
    expect(run(DROP_BUILD_UP_S + 1)[0].instanceCount).toBe(150_000)
    expect(gpu.vertexArrays).toHaveLength(1)

    settings.weather.stageQuality = 'low'
    const counts: number[] = []
    for (let i = 0; i < (DROP_THIN_OUT_S * 1000) / STEP_MS; i++) counts.push(frame()[0].instanceCount)

    expect(counts[0]).toBeLessThan(150_000)
    expect(counts[0]).toBeGreaterThan(67_500)
    expect(counts.slice(1).every((count, index) => count < counts[index])).toBe(true)
    expect(counts.at(-1)).toBe(67_500)
    expect(gpu.vertexArrays).toHaveLength(1)
    expect(gpu.vertexArrays[0].destroyed).toBe(0)
  })

  it('pushes rain and snow as two commands, each with its own count', () => {
    report(RAIN, SNOW)
    render()
    const commands = run(DROP_BUILD_UP_S + 1)
    expect(commands.length).toBe(2)
    expect(commands[0].instanceCount).toBe(150_000)
    expect(commands[1].instanceCount).toBeGreaterThan(22_000)
    expect(commands[1].instanceCount).toBeLessThan(23_000)
  })

  it('pushes nothing and builds nothing without precipitation', () => {
    report()
    render()
    expect(run(5).length).toBe(0)
    expect(gpu.vertexArrays).toHaveLength(0)
    expect(gpu.programs).toHaveLength(0)
  })

  it('pushes nothing in the top-down view, and all the drops at once back in 3D', () => {
    render({ isTopDownView: true })
    expect(run(DROP_BUILD_UP_S + 1).length).toBe(0)

    render({ isTopDownView: false })
    expect(frame()[0].instanceCount).toBe(150_000)
  })

  it.each([
    { insetAreaShare: 0.07, count: 37_500 },
    { insetAreaShare: 0.3, count: 75_000 },
    { insetAreaShare: 0.6, count: 150_000 },
  ])(
    'draws a quarter, half or all of the drops in an inset by its size: $count at $insetAreaShare',
    ({ insetAreaShare, count }) => {
      render({ isInset: true, insetAreaShare })
      expect(run(DROP_BUILD_UP_S + 1)[0].instanceCount).toBe(count)
    },
  )

  it('draws more drops when an inset grows, without a new primitive', () => {
    render({ isInset: true, insetAreaShare: 0.07 })
    run(DROP_BUILD_UP_S + 1)
    const [primitive] = primitives

    render({ isInset: true, insetAreaShare: 0.6 })
    expect(run(DROP_BUILD_UP_S + 1)[0].instanceCount).toBe(150_000)
    expect(primitives).toEqual([primitive])
  })

  it("thins an inset's drops after the weather quality has", () => {
    settings.weather.stageQuality = 'low'
    render({ isInset: true, insetAreaShare: 0.07 })
    const count = Math.round(150_000 * weatherStageQuality('low').precipitationShare * 0.25)
    expect(run(DROP_BUILD_UP_S + 1)[0].instanceCount).toBe(count)
  })

  it.each(['showWeatherEffects', 'showPrecipitation'] as const)('draws nothing with %s off', (setting) => {
    settings.weather[setting] = false
    render()
    expect(run(5).length).toBe(0)

    settings.weather[setting] = true
    render()
    expect(run(DROP_BUILD_UP_S).length).toBe(1)

    settings.weather[setting] = false
    render()
    expect(run(1).length).toBe(0)
    expect(gpu.vertexArrays.map((array) => array.destroyed)).toEqual([1])
  })

  it.each([RAIN, SNOW])('draws the share of the $type that falls at the camera, at once', (kind) => {
    report(kind)
    render()
    const [{ instanceCount: full }] = run(DROP_BUILD_UP_S + 1)
    let share = 0
    const unregister = registerRainShare(viewer as unknown as Cesium.Viewer, () => share)
    expect(frame().length).toBe(0)
    share = 0.5
    expect(frame()[0].instanceCount).toBe(Math.round(full / 2))
    unregister()
    expect(frame()[0].instanceCount).toBe(full)
  })

  it('keeps its resources at a share of 0, until the rain itself has thinned out', () => {
    let share = 1
    registerRainShare(viewer as unknown as Cesium.Viewer, () => share)
    render()
    run(DROP_BUILD_UP_S + 1)
    share = 0
    expect(run(1).length).toBe(0)
    expect(gpu.vertexArrays.map((array) => array.destroyed)).toEqual([0])
    share = 1
    expect(frame().length).toBe(1)
    expect(gpu.vertexArrays).toHaveLength(1)
    share = 0
    report()
    run(DROP_THIN_OUT_S + 1)
    expect(gpu.vertexArrays.map((array) => array.destroyed)).toEqual([1])
  })

  it('pushes no leftover drops when rain and clouds end at once below the camera', () => {
    const seen = viewer as unknown as Cesium.Viewer
    // Without a turn into the frame the camera is thousands of kilometres above it.
    const frameBelow = { fixedToEnu: Cesium.Matrix4.IDENTITY, shiftStartM: 0, shiftStartMs: 0 }
    const overcast = { base: 610, thickness: 600, coverage: 1, form: 'stratocumulus' as const, capped: false }
    const inputs = { current: { staged: [overcast] } }
    registerRainShare(seen, stageRainShare(seen, { frame: { current: frameBelow }, inputs }))
    render()
    run(DROP_BUILD_UP_S + 1)
    report()
    inputs.current = { staged: [] }
    for (let ms = 0; ms < 5000; ms += STEP_MS) expect(frame().length).toBe(0)
  })

  it('draws 75,000 of the 150,000 drops of heavy rain at half the share', () => {
    registerRainShare(viewer as unknown as Cesium.Viewer, () => 0.5)
    render()
    expect(run(DROP_BUILD_UP_S + 1)[0].instanceCount).toBe(75_000)
  })

  it('pushes nothing in a pick pass', () => {
    render()
    run(DROP_BUILD_UP_S)
    expect(frame({ render: false, pick: true }).length).toBe(0)
  })

  it('destroys its resources once, after the fade-out, and builds them again with new rain', () => {
    render()
    run(DROP_BUILD_UP_S + 1)
    report()
    expect(run(DROP_THIN_OUT_S - 1).length).toBe(1)
    expect(gpu.vertexArrays[0].destroyed).toBe(0)

    expect(run(2).length).toBe(0)
    expect([gpu.vertexArrays[0].destroyed, gpu.programs[0].destroyed]).toEqual([1, 1])

    report(RAIN)
    expect(run(1).length).toBe(1)
    expect(gpu.vertexArrays).toHaveLength(2)
    expect([gpu.vertexArrays[0].destroyed, gpu.programs[0].destroyed]).toEqual([1, 1])
  })

  it('destroys its resources once on unmount', () => {
    render()
    run(1)
    const [primitive] = primitives
    hookState.unmount()
    primitive.destroy()

    expect(primitives).toHaveLength(0)
    expect(primitive.isDestroyed()).toBe(true)
    expect([gpu.vertexArrays[0].destroyed, gpu.programs[0].destroyed]).toEqual([1, 1])
  })

  it('leaves the scene of a destroyed viewer alone on unmount', () => {
    render()
    run(1)
    viewerDestroyed = true
    primitives[0].destroy()
    expect(() => hookState.unmount()).not.toThrow()
    expect([gpu.vertexArrays[0].destroyed, gpu.programs[0].destroyed]).toEqual([1, 1])
  })

  it.each([
    {
      field: 'scene._view.globeDepth.depthStencilTexture',
      remove: () => {
        viewer.scene._view = {}
      },
    },
    {
      field: 'Cesium.Pass.OVERLAY',
      remove: () => {
        delete gpu.pass.OVERLAY
      },
    },
    {
      field: 'frameState.context.uniformState.sunDirectionWC',
      remove: () => {
        context.uniformState = {}
      },
    },
  ])('logs a missing $field once and draws nothing', ({ field, remove }) => {
    remove()
    render()
    expect(() => run(3)).not.toThrow()
    expect(run(1).length).toBe(0)
    expect(errors).toHaveBeenCalledOnce()
    expect(String(errors.mock.calls[0][0])).toContain(field)
  })

  it('links the shader as it is built: one that fails is logged once and freed, and never reaches the draw', () => {
    gpu.shadersFail = true
    render()
    expect(() => run(3)).not.toThrow()
    expect(run(1).length).toBe(0)
    expect(errors).toHaveBeenCalledOnce()
    expect(gpu.vertexArrays.map((array) => array.destroyed)).toEqual([1])
    expect(gpu.programs.map((program) => program.destroyed)).toEqual([1])
  })

  it('waits without an error for the first depth texture of a new viewer', () => {
    viewer.scene._view.globeDepth = { depthStencilTexture: undefined }
    render()
    expect(run(2).length).toBe(0)
    viewer.scene._view.globeDepth.depthStencilTexture = DEPTH
    expect(run(1).length).toBe(1)
    expect(errors).not.toHaveBeenCalled()
  })

  it('reads the depth texture when the command is drawn, since a resize replaces it after the update', () => {
    render()
    const [command] = run(1)
    const resized = { name: 'resized' }
    viewer.scene._view.globeDepth!.depthStencilTexture = resized
    expect(uniform(command, 'u_depth')).toBe(resized)
  })

  it('keeps the cab dry only while the camera is inside the cylinder', () => {
    render()
    const cab = () => uniform<Cesium.Cartesian4>(run(1)[0], 'u_cab')
    expect(cab()).toMatchObject({ x: 7, y: 6, z: 5, w: 1 })
    viewer.camera.positionWC = eyeOutside
    expect(cab().w).toBe(0)
  })

  it('draws without an airport, with no cab to keep dry', () => {
    const { currentAirport } = airport
    airport.currentAirport = null
    render()
    expect(uniform<Cesium.Cartesian4>(run(1)[0], 'u_cab').w).toBe(0)
    airport.currentAirport = currentAirport
  })

  it('lights the drops with the flash', () => {
    render()
    context.uniformState.sunDirectionWC = Cesium.Cartesian3.negate(eyeInCab, new Cesium.Cartesian3())
    const color = () => Cesium.Cartesian3.clone(uniform<Cesium.Cartesian3>(run(1)[0], 'u_color'))
    const dark = color()
    lightning.strength = 0.5
    const lit = color()
    expect([lit.x - dark.x, lit.y - dark.y, lit.z - dark.z].map((value) => value.toFixed(3))).toEqual([
      '0.400',
      '0.435',
      '0.500',
    ])
  })

  function sunAtSine(sine: number): Cesium.Cartesian3 {
    const frame = Cesium.Transforms.eastNorthUpToFixedFrame(eyeInCab)
    const sun = new Cesium.Cartesian3(Math.sqrt(1 - sine * sine), 0, sine)
    return Cesium.Matrix4.multiplyByPointAsVector(frame, sun, sun)
  }

  // The fourth root of the light outside over 15,000 lux: 758.6 lux at 0 degrees, 0.3 of it under an overcast, and
  // 0.001645 at -18 and lower. Under a cover it is read against that of a 25 degree sun under the same cover, 0.859178
  // under an overcast, so that by day the cover dims nothing.
  it.each([
    [0.5, 0, true, 1],
    [0, 0, true, 0.474219],
    [0, 1, true, 0.408483],
    [0.5, 1, true, 1],
    [-0.5, 0, true, 0.018198],
    [-0.5, 1, false, 1],
  ])('lights the rain at sun sine %s, cover %s and Globe Lighting %s by %s', (sine, cloudCover, isLit, expected) => {
    viewer.scene.globe.enableLighting = isLit
    render({ cloudCover })
    context.uniformState.sunDirectionWC = sunAtSine(sine)
    expect(uniform<number>(run(1)[0], 'u_additive')).toBeCloseTo(1 - expected, 4)
  })
})

describe('the droplets on the tower cab glass', () => {
  beforeEach(() => {
    settings.weather.showGlassDroplets = true
  })

  const isGlass = (command: DropCommand): command is QuadCommand => 'isGlass' in command
  const glassOf = (commands: DropCommand[]) => commands.filter(isGlass)
  const kinds = (commands: DropCommand[]) => commands.map((command) => (isGlass(command) ? 'glass' : 'drops'))
  const wetness = () => cabGlassHandle(viewer as unknown as Cesium.Viewer).state().weather

  /** Runs the glass's command as Cesium does after `update` */
  function execute(commands: DropCommand[]): void {
    for (const command of glassOf(commands)) command.execute(context, {})
  }

  it('come after the drops, in the overlay pass, over a copy made as they are drawn', () => {
    report(RAIN, SNOW)
    render()
    const commands = run(1)
    expect(kinds(commands)).toEqual(['drops', 'drops', 'glass'])
    expect(commands[2].pass).toBe(12)
    expect(gpu.pictures).toHaveLength(0)

    execute(commands)
    expect(gpu.glassLog).toEqual(['copy', 'draw'])
    expect(uniform(commands[2], 'u_picture')).toBe(gpu.pictures[0])
    expect(errors).not.toHaveBeenCalled()
  })

  it.each([
    ['no precipitation', []],
    ['snow', [SNOW]],
  ])('are not built with %s', (_name, types) => {
    report(...types)
    render()
    expect(glassOf(run(10))).toHaveLength(0)
    expect(context.createViewportQuadCommand).not.toHaveBeenCalled()
    expect(gpu.pictures).toHaveLength(0)
  })

  it('leave the rain alone when their shader fails, log it once and are not tried again', () => {
    glassShaderFails = true
    render()
    expect(kinds(run(3))).toEqual(['drops'])
    expect(errors).toHaveBeenCalledOnce()
    expect(String(errors.mock.calls[0][0])).toContain('[CabGlass]')
    expect(context.createViewportQuadCommand).toHaveBeenCalledOnce()
    expect(glassPrograms.map((program) => program.destroyed)).toEqual([1])
  })

  it.each([
    [
      'Cesium.Texture',
      () => {
        gpu.Texture = undefined
      },
    ],
    [
      'Cesium.Sampler',
      () => {
        gpu.Sampler = undefined
      },
    ],
    [
      'frameState.context.createViewportQuadCommand',
      () => {
        context.createViewportQuadCommand = undefined
      },
    ],
    [
      'frameState.context._gl',
      () => {
        context._gl = undefined
      },
    ],
  ])('leave the rain alone without %s, and log it once', (field, remove) => {
    remove()
    render()
    expect(kinds(run(3))).toEqual(['drops'])
    expect(errors).toHaveBeenCalledOnce()
    expect(errors.mock.calls[0].map(String).join(' ')).toContain(field)
  })

  it.each([
    [
      'throws',
      () => {
        vi.spyOn(FakePicture.prototype, 'copyFromFramebuffer').mockImplementation(() => {
          throw new Error('no copy')
        })
      },
    ],
    [
      'is refused by WebGL',
      () => {
        glErrors = [0, 1282]
      },
    ],
  ])('leave the rain alone when the copy %s, and free what they hold', (_name, breakCopy) => {
    render()
    const commands = run(1)
    breakCopy()
    expect(() => execute(commands)).not.toThrow()
    expect(gpu.glassLog).not.toContain('draw')
    expect(kinds(run(3))).toEqual(['drops'])
    expect(errors).toHaveBeenCalledOnce()
    expect([...glassPrograms, ...gpu.pictures].map((resource) => resource.destroyed)).toEqual([1, 1])
  })

  it('do not take an error WebGL had before the copy for their own', () => {
    render()
    const commands = run(1)
    glErrors = [1281]
    execute(commands)
    expect(gpu.glassLog).toEqual(['copy', 'draw'])
    expect(errors).not.toHaveBeenCalled()
  })

  it('stay for 30 seconds after the rain, past the last drop, and then free what they hold', () => {
    render()
    execute(run(10))
    report()
    expect(kinds(run(DROP_THIN_OUT_S + 1))).toEqual(['glass'])
    expect(kinds(run(30 - DROP_THIN_OUT_S - 2))).toEqual(['glass'])
    expect(run(2)).toHaveLength(0)
    expect([...glassPrograms, ...gpu.pictures].map((resource) => resource.destroyed)).toEqual([1, 1])
  })

  it('dry while snow falls after the rain', () => {
    render()
    run(10)
    report(SNOW)
    expect(kinds(run(28))).toEqual(['drops', 'glass'])
    expect(kinds(run(3))).toEqual(['drops'])
  })

  it('are not drawn in an inset', () => {
    render({ isInset: true, insetAreaShare: 0.6 })
    const commands = run(10)
    execute(commands)
    expect(kinds(commands)).toEqual(['drops'])
    expect(gpu.glassLog).toEqual([])
  })

  it('are hidden in the top-down view while the glass goes on getting wet', () => {
    render({ isTopDownView: true })
    expect(run(8)).toHaveLength(0)
    render()
    expect(kinds(frame())).toEqual(['drops', 'glass'])
    expect(wetness()).toBe(1)
  })

  it('are hidden outside the cab, and come back as wet as the weather made the glass', () => {
    viewer.camera.positionWC = eyeOutside
    render()
    expect(kinds(run(8))).toEqual(['drops'])
    viewer.camera.positionWC = eyeInCab
    expect(kinds(frame())).toEqual(['drops', 'glass'])
    expect(wetness()).toBe(1)
  })

  it('are not drawn without an airport', () => {
    const { currentAirport } = airport
    airport.currentAirport = null
    render()
    expect(kinds(run(8))).toEqual(['drops'])
    airport.currentAirport = currentAirport
  })

  it('are not drawn when every line of sight is steep', () => {
    const enu = Cesium.Matrix4.getMatrix3(Cesium.Transforms.eastNorthUpToFixedFrame(eyeInCab), new Cesium.Matrix3())
    const [east, north, up] = [0, 1, 2].map((i) => Cesium.Matrix3.getColumn(enu, i, new Cesium.Cartesian3()))
    viewer.camera.viewMatrix = new Cesium.Matrix4(
      ...[east.x, east.y, east.z, 0],
      ...[-north.x, -north.y, -north.z, 0],
      ...[-up.x, -up.y, -up.z, 0],
      ...[0, 0, 0, 1],
    )
    viewer.camera.frustum.fovy = Cesium.Math.toRadians(10)
    render()
    expect(kinds(run(8))).toEqual(['drops'])
  })

  it.each([
    [
      'the switch is off',
      () => {
        settings.weather.showGlassDroplets = false
      },
    ],
    [
      'the quality is Low',
      () => {
        settings.weather.stageQuality = 'low'
      },
    ],
  ])('go at once when %s, and the rain stays', (_name, turnOff) => {
    render()
    execute(run(8))
    turnOff()
    expect(kinds(frame())).toEqual(['drops'])
    expect(wetness()).toBe(0)
    expect([...glassPrograms, ...gpu.pictures].map((resource) => resource.destroyed)).toEqual([1, 1])
  })

  it.each(['showWeatherEffects', 'showPrecipitation'] as const)('go at once with %s off', (setting) => {
    render()
    execute(run(8))
    settings.weather[setting] = false
    render()
    expect(frame()).toHaveLength(0)
    expect([...glassPrograms, ...gpu.pictures].map((resource) => resource.destroyed)).toEqual([1, 1])
  })

  it('are destroyed once with the primitive', () => {
    render()
    execute(run(1))
    const [primitive] = primitives
    hookState.unmount()
    primitive.destroy()
    expect([...glassPrograms, ...gpu.pictures].map((resource) => resource.destroyed)).toEqual([1, 1])
  })

  it('copy into a new picture only when the canvas changes size', () => {
    render()
    execute(run(1))
    execute(run(1))
    expect(gpu.pictures).toHaveLength(1)

    context.drawingBufferWidth = 1280
    execute(run(1))
    expect(gpu.pictures.map((picture) => picture.destroyed)).toEqual([1, 0])
    expect(gpu.pictures[1].options).toMatchObject({ width: 1280, height: 1080, pixelFormat: Cesium.PixelFormat.RGB })
  })

  it('are held by the dev handle, in dry weather too, while the weather goes on', () => {
    report()
    render()
    const handle = cabGlassHandle(viewer as unknown as Cesium.Viewer)
    frame()
    expect(handle.state()).toEqual({ drawn: 0, weather: 0, held: null, inCab: true })

    handle.hold(0.4)
    expect(kinds(frame())).toEqual(['glass'])
    expect(handle.state()).toEqual({ drawn: 0.4, weather: 0, held: 0.4, inCab: true })

    viewer.camera.positionWC = eyeOutside
    expect(frame()).toHaveLength(0)
    expect(handle.state()).toEqual({ drawn: 0, weather: 0, held: 0.4, inCab: false })

    viewer.camera.positionWC = eyeInCab
    handle.hold(null)
    expect(frame()).toHaveLength(0)
  })

  describe('when the airport changes', () => {
    /** One frame after the viewer is moved to an airport, the weather store last written at a time */
    function moveTo(to: object | null, fetchTime = weather.lastFetchTime): DropCommand[] {
      airport.currentAirport = to
      weather.lastFetchTime = fetchTime
      return frame()
    }

    /** Long enough to wet the glass through, the first frame of a run counting no time */
    const soak = () => run(8 + STEP_MS / 1000)

    /** Glass wet through at KOAK, then dry at KSFO, whose weather has not come */
    function waitAtKsfo(): void {
      render()
      soak()
      moveTo(KSFO)
    }

    it('follows the weather at the first step, whatever the store holds', () => {
      weather.lastFetchTime = 0
      render()
      soak()
      expect(wetness()).toBe(1)
    })

    it('goes on following it at the same airport, through new weather', () => {
      render()
      soak()
      moveTo(KOAK, 2)
      expect(wetness()).toBe(1)
    })

    it('dries at once, resets the pattern and stays dry while the store holds the old weather', () => {
      render()
      soak()
      const lattices = () => uniform<Cesium.Cartesian4[]>(glassOf(frame())[0], 'u_lattices')
      viewer.camera.frustum.fovy = Cesium.Math.toRadians(12)
      expect(lattices().some(({ y, z }) => y !== 0 || z !== 0)).toBe(true)

      expect(kinds(moveTo(KSFO))).toEqual(['drops'])
      expect(wetness()).toBe(0)
      run(8)
      expect(wetness()).toBe(0)
      weather.lastFetchTime = 2
      expect(lattices().map(({ y, z }) => [y, z])).toEqual(Array(4).fill([0, 0]))
    })

    it('dries at once and wets to the new rain when the weather comes in the same frame', () => {
      render()
      soak()
      const lattices = () => uniform<Cesium.Cartesian4[]>(glassOf(frame())[0], 'u_lattices')
      viewer.camera.frustum.fovy = Cesium.Math.toRadians(12)
      lattices()

      const [command] = glassOf(moveTo(KSFO, 2))
      expect(wetness()).toBeCloseTo(STEP_MS / 8000, 10)
      expect(uniform<Cesium.Cartesian4[]>(command, 'u_lattices').map(({ y, z }) => [y, z])).toEqual(
        Array(4).fill([0, 0]),
      )
      run(8)
      expect(wetness()).toBe(1)
    })

    it.each([
      ['unchanged', 1],
      ['cleared', 0],
    ])('stays dry while the fetch time is %s', (_name, fetchTime) => {
      waitAtKsfo()
      moveTo(KSFO, fetchTime)
      run(8)
      expect(wetness()).toBe(0)
    })

    it('wets over 8 seconds once the new weather comes', () => {
      waitAtKsfo()
      moveTo(KSFO, 2)
      run(4 - STEP_MS / 1000)
      expect(wetness()).toBeCloseTo(0.5, 10)
      run(4)
      expect(wetness()).toBe(1)
    })

    it('waits for newer weather after a further change', () => {
      waitAtKsfo()
      moveTo(KSFO, 0)
      moveTo(KSFO, 2)
      moveTo(KSJC)
      run(8)
      expect(wetness()).toBe(0)
      moveTo(KSJC, 3)
      run(8)
      expect(wetness()).toBe(1)
    })

    it('keeps the glass while no airport is selected, and when the same one comes back', () => {
      render()
      soak()
      moveTo(null)
      expect(wetness()).toBe(1)
      moveTo(KOAK)
      expect(wetness()).toBe(1)
    })

    it('takes another airport after none as a change', () => {
      render()
      soak()
      moveTo(null)
      moveTo(KSFO)
      expect(wetness()).toBe(0)
      run(8)
      expect(wetness()).toBe(0)
    })

    it('counts a change made while the droplets are switched off', () => {
      render()
      soak()
      settings.weather.showGlassDroplets = false
      moveTo(KSFO)
      settings.weather.showGlassDroplets = true
      run(8)
      expect(wetness()).toBe(0)
    })

    it('wets over 8 seconds when the weather is overridden while it waits', () => {
      waitAtKsfo()
      weather.isDebugOverriding = true
      run(4)
      expect(wetness()).toBeCloseTo(0.5, 10)
      run(4)
      expect(wetness()).toBe(1)
    })

    it('dries at once and wets to the overridden rain at a change under an override', () => {
      render()
      soak()
      weather.isDebugOverriding = true
      moveTo(KSFO)
      expect(wetness()).toBeCloseTo(STEP_MS / 8000, 10)
      run(8)
      expect(wetness()).toBe(1)
    })

    it('does not wait again when an override that ended the wait is lifted', () => {
      waitAtKsfo()
      weather.isDebugOverriding = true
      run(8)
      weather.isDebugOverriding = false
      run(8)
      expect(wetness()).toBe(1)
    })

    it('leaves the wetness the dev handle holds', () => {
      render()
      soak()
      const handle = cabGlassHandle(viewer as unknown as Cesium.Viewer)
      handle.hold(0.4)
      expect(kinds(moveTo(KSFO))).toEqual(['drops', 'glass'])
      expect(handle.state()).toMatchObject({ drawn: 0.4, weather: 0, held: 0.4 })
    })
  })
})

describe('precipitation shaders', () => {
  it('discard drops behind the scene depth', () => {
    expect(PRECIPITATION_FS).toMatch(/texture\(u_depth, gl_FragCoord\.xy \/ czm_viewport\.zw\)/)
    expect(PRECIPITATION_FS).toMatch(/if \(-eye\.z \/ eye\.w < v_depth\) discard;/)
  })

  it('leave out the drops in the dry cylinder', () => {
    expect(PRECIPITATION_VS).toMatch(/if \(u_cab\.w > 0\.5\) \{/)
    expect(PRECIPITATION_VS).toMatch(/length\(c\.xy\) < u_cab\.x && c\.z > -u_cab\.y && c\.z < u_cab\.z\) return;/)
  })
})
