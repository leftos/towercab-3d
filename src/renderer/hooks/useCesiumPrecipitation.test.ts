import * as Cesium from 'cesium'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { WEATHER_DAYLIGHT_END_SINE, WEATHER_DAYLIGHT_START_SINE } from '@/constants'
import type { Precipitation, WeatherQualityPreset } from '@/types'

/**
 * Drives `useCesiumPrecipitation` without a DOM or a GPU: react's hooks are replaced by a minimal
 * renderer that keeps refs and effect deps by call order, and Cesium's private renderer classes by
 * fakes that count what is built and destroyed.
 */
const hookState = vi.hoisted(() => {
  interface Slot {
    deps?: unknown[]
    cleanup?: (() => void) | undefined
    ref?: { current: unknown }
  }
  const slots: Slot[] = []
  let effects: Array<() => void> = []
  let index = 0
  const depsChanged = (a: unknown[] | undefined, b: unknown[] | undefined) =>
    !a || !b || a.length !== b.length || a.some((value, i) => !Object.is(value, b[i]))
  const slot = (): Slot => {
    if (!slots[index]) slots[index] = {}
    return slots[index++]
  }
  return {
    begin() {
      index = 0
      effects = []
    },
    runEffects() {
      for (const run of effects.splice(0)) run()
    },
    reset() {
      slots.length = 0
    },
    unmount() {
      for (const target of slots) {
        target.cleanup?.()
        target.cleanup = undefined
      }
    },
    useRef<T>(initial: T): { current: T } {
      const target = slot()
      if (!target.ref) target.ref = { current: initial }
      return target.ref as { current: T }
    },
    useEffect(fn: () => (() => void) | undefined, deps?: unknown[]) {
      const target = slot()
      if (!depsChanged(target.deps, deps)) return
      target.deps = deps
      effects.push(() => {
        target.cleanup?.()
        target.cleanup = fn() ?? undefined
      })
    },
  }
})

vi.mock('react', () => {
  const api = {
    useRef: <T>(initial: T) => hookState.useRef(initial),
    useEffect: (fn: () => (() => void) | undefined, deps?: unknown[]) => hookState.useEffect(fn, deps),
  }
  return { ...api, default: api }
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
}))
vi.mock('@/stores/weatherStore', () => ({ useWeatherStore: { getState: () => weather } }))

const airport = vi.hoisted(() => ({
  currentAirport: { icao: 'KOAK', lat: 37.72, lon: -122.22, elevation: 9 } as object | null,
  towerHeight: 60,
  customTowerPosition: null,
}))
vi.mock('@/stores/airportStore', () => ({ useAirportStore: { getState: () => airport } }))

const lightning = vi.hoisted(() => ({ strength: 0 }))
vi.mock('@/hooks/useLightning', () => ({ lightningStrength: () => lightning.strength }))

import { useCesiumPrecipitation } from '@/hooks/useCesiumPrecipitation'
import { PRECIPITATION_FS, PRECIPITATION_VS } from '@/hooks/weather/precipitation.glsl'
import { DROP_BUILD_UP_S, DROP_THIN_OUT_S } from '@/utils/precipitationDrops'
import { getTowerPosition } from '@/utils/towerHeight'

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
    camera: { positionWC: eyeInCab, viewMatrix: Cesium.Matrix4.clone(Cesium.Matrix4.IDENTITY) },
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
  }
}
let context: ReturnType<typeof createContext>

function render(options: { isInset?: boolean; isTopDownView?: boolean } = {}): void {
  hookState.begin()
  // biome-ignore lint/correctness/useHookAtTopLevel: driven by the minimal renderer above, one render per call
  useCesiumPrecipitation(viewer as unknown as Cesium.Viewer, { isInset: false, isTopDownView: false, ...options })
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
  gpu.pass.OVERLAY = 12
  Object.assign(settings.weather, {
    showWeatherEffects: true,
    showPrecipitation: true,
    precipitationIntensity: 1,
    stageQuality: 'high',
  })
  report(RAIN)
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

  it('draws nothing in an inset', () => {
    render({ isInset: true })
    expect(run(5).length).toBe(0)
    expect(primitives).toHaveLength(0)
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
    const up = Cesium.Matrix4.getColumn(frame, 2, new Cesium.Cartesian4())
    const east = Cesium.Matrix4.getColumn(frame, 0, new Cesium.Cartesian4())
    const horizontal = Math.sqrt(1 - sine * sine)
    return new Cesium.Cartesian3(
      sine * up.x + horizontal * east.x,
      sine * up.y + horizontal * east.y,
      sine * up.z + horizontal * east.z,
    )
  }

  it.each([
    [WEATHER_DAYLIGHT_START_SINE, 0],
    [(WEATHER_DAYLIGHT_START_SINE + WEATHER_DAYLIGHT_END_SINE) / 2, 0.5],
    [WEATHER_DAYLIGHT_END_SINE, 1],
  ])('sets the rain daylight at sun sine %s to %s', (sine, expected) => {
    render()
    context.uniformState.sunDirectionWC = sunAtSine(sine)
    const additive = uniform<number>(run(1)[0], 'u_additive')
    expect(additive).toBeCloseTo(1 - expected, 12)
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
