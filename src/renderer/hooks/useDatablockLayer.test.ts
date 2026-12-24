import type * as Cesium from 'cesium'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { DatablockLabel, DatablockLayer } from '@/hooks/useDatablockLayer'

/**
 * Drives `useDatablockLayer` without a DOM: react's hooks are replaced by a minimal renderer that
 * keeps refs, state and effect deps by call order and runs the queued effects after each render.
 */
const hookState = vi.hoisted(() => {
  interface Slot {
    deps?: unknown[]
    cleanup?: (() => void) | undefined
    ref?: { current: unknown }
    state?: { value: unknown }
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
      const queued = effects.splice(0)
      for (const run of queued) run()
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
    useState<T>(initial: T): [T, (value: T) => void] {
      const target = slot()
      if (!target.state) target.state = { value: initial }
      const state = target.state
      return [
        state.value as T,
        (value: T) => {
          state.value = value
        },
      ]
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
    useState: <T>(initial: T) => hookState.useState(initial),
    useEffect: (fn: () => (() => void) | undefined, deps?: unknown[]) => hookState.useEffect(fn, deps),
  }
  return { ...api, default: api }
})

const settings = vi.hoisted(() => ({ aircraft: { datablockFontSize: 12 } }))
vi.mock('@/stores/settingsStore', () => ({
  useSettingsStore: <T>(selector: (state: typeof settings) => T) => selector(settings),
}))

import { useDatablockLayer } from '@/hooks/useDatablockLayer'
import { useDatablockPositionStore } from '@/stores/datablockPositionStore'

const BLACK_BOX = 'rgba(0, 0, 0, 0.85)'
const BLUE_BOX = 'rgba(0, 50, 80, 0.85)'
const FALLBACK_CHAR_WIDTH = 6
const GEIST_CHAR_WIDTH = 7.2
const PADDING = 8

interface Call {
  op: string
  args: unknown[]
  fillStyle: string
}

/** A 2D context that records the calls made on it, each with the fill colour of the moment. */
class FakeContext {
  fillStyle = ''
  strokeStyle = ''
  lineWidth = 0
  font = ''
  textBaseline = ''
  charWidth = FALLBACK_CHAR_WIDTH
  calls: Call[] = []
  constructor(readonly canvas: FakeCanvas) {}

  private record(op: string, args: unknown[]): void {
    this.calls.push({ op, args, fillStyle: this.fillStyle })
  }
  setTransform(...args: number[]): void {
    this.record('setTransform', args)
  }
  clearRect(...args: number[]): void {
    this.record('clearRect', args)
  }
  beginPath(): void {}
  moveTo(...args: number[]): void {
    this.record('moveTo', args)
  }
  lineTo(...args: number[]): void {
    this.record('lineTo', args)
  }
  roundRect(...args: number[]): void {
    this.record('roundRect', args)
  }
  fill(): void {
    this.record('fill', [])
  }
  stroke(): void {
    this.record('stroke', [])
  }
  fillText(...args: unknown[]): void {
    this.record('fillText', args)
  }
  measureText(text: string) {
    this.record('measureText', [text])
    return { width: text.length * this.charWidth, fontBoundingBoxAscent: 12, fontBoundingBoxDescent: 3 }
  }

  named(op: string): Call[] {
    return this.calls.filter((call) => call.op === op)
  }
}

class FakeCanvas {
  className = ''
  style: Record<string, string> = {}
  width = 300
  height = 150
  readonly context = new FakeContext(this)
  readonly remove = vi.fn()
  getContext(): FakeContext {
    return this.context
  }
}

let canvases: FakeCanvas[]
let fontLoads: Array<{ font: string; resolve: () => void }>
let viewer: {
  isDestroyed: () => boolean
  canvas: { clientWidth: number; clientHeight: number }
  container: { appendChild: ReturnType<typeof vi.fn> }
}

function render(isTopDownView = false): DatablockLayer | null {
  hookState.begin()
  // biome-ignore lint/correctness/useHookAtTopLevel: driven by the minimal renderer above, one render per call
  const layer = useDatablockLayer(viewer as unknown as Cesium.Viewer, isTopDownView)
  hookState.runEffects()
  return layer
}

/** Renders twice, as react does when the effect of the first render sets the layer. */
function mount(isTopDownView = false): { layer: DatablockLayer; canvas: FakeCanvas; context: FakeContext } {
  expect(render(isTopDownView)).toBeNull()
  const layer = render(isTopDownView)!
  return { layer, canvas: canvases[0], context: canvases[0].context }
}

function label(callsign: string, overrides: Partial<DatablockLabel> = {}): DatablockLabel {
  return {
    callsign,
    text: callsign,
    color: '#00ff00',
    isFollowed: false,
    aircraftX: 400,
    aircraftY: 300,
    labelX: 450,
    labelY: 200,
    width: 60,
    height: 21,
    ...overrides,
  }
}

function drawnBounds(): string[] {
  return [...useDatablockPositionStore.getState().labelBounds.keys()]
}

beforeEach(() => {
  hookState.reset()
  canvases = []
  fontLoads = []
  settings.aircraft.datablockFontSize = 12
  viewer = {
    isDestroyed: () => false,
    canvas: { clientWidth: 800, clientHeight: 600 },
    container: { appendChild: vi.fn() },
  }
  vi.stubGlobal('window', { devicePixelRatio: 1 })
  vi.stubGlobal('document', {
    createElement: () => {
      const canvas = new FakeCanvas()
      canvases.push(canvas)
      return canvas
    },
    fonts: {
      load: (font: string) => new Promise<void>((resolve) => fontLoads.push({ font, resolve })),
    },
  })
})

afterEach(() => {
  hookState.unmount()
  vi.unstubAllGlobals()
})

describe('useDatablockLayer', () => {
  it('draws every leader before the boxes, and the followed box last', () => {
    const { layer, context } = mount()

    layer.draw([label('FOLLOWED', { isFollowed: true }), label('AAL1'), label('BAW2')])

    const ops = context.calls.map((call) => call.op)
    expect(context.named('lineTo')).toHaveLength(3)
    expect(ops.lastIndexOf('lineTo')).toBeLessThan(ops.indexOf('roundRect'))
    expect(context.named('fillText').map((call) => call.args[0])).toEqual(['AAL1', 'BAW2', 'FOLLOWED'])
    expect(drawnBounds()).toEqual(['AAL1', 'BAW2', 'FOLLOWED'])
  })

  it('gives the followed label the blue box and the others the black one', () => {
    const { layer, context } = mount()

    layer.draw([label('FOLLOWED', { isFollowed: true }), label('AAL1')])

    expect(context.named('fill').map((call) => call.fillStyle)).toEqual([BLACK_BOX, BLUE_BOX])
  })

  it.each([
    { view: 'top-down', isTopDownView: true, expected: 12 },
    { view: '3D', isTopDownView: false, expected: 3 },
  ])('ends the leader $expected px short of the aircraft in the $view view', ({ isTopDownView, expected }) => {
    const { layer, context } = mount(isTopDownView)

    layer.draw([label('AAL1', { aircraftX: 400, aircraftY: 300 })])

    const [endX, endY] = context.named('lineTo')[0].args as number[]
    expect(Math.hypot(400 - endX, 300 - endY)).toBeCloseTo(expected)
  })

  it('draws nothing on a destroyed viewer', () => {
    viewer.isDestroyed = () => true

    expect(render()).toBeNull()
    expect(render()).toBeNull()

    expect(canvases).toHaveLength(0)
  })

  it('keeps click areas only for the labels drawn this frame', () => {
    const { layer } = mount()
    layer.draw([label('AAL1'), label('BAW2')])
    expect(drawnBounds()).toEqual(['AAL1', 'BAW2'])

    layer.draw([label('BAW2'), label('GONE', { aircraftX: -51 })])

    expect(drawnBounds()).toEqual(['BAW2'])
    expect(useDatablockPositionStore.getState().labelBounds.get('BAW2')).toEqual({
      x: 450,
      y: 200,
      width: 60,
      height: 21,
    })

    layer.draw([])
    expect(drawnBounds()).toEqual([])
  })

  it('resizes the backing store when the pixel ratio or the view size changes', () => {
    const { layer, canvas, context } = mount()
    layer.draw([])
    expect([canvas.width, canvas.height]).toEqual([800, 600])

    window.devicePixelRatio = 2
    layer.draw([])
    expect([canvas.width, canvas.height]).toEqual([1600, 1200])
    expect(context.named('setTransform').at(-1)?.args).toEqual([2, 0, 0, 2, 0, 0])

    viewer.canvas.clientWidth = 500
    layer.draw([])
    expect([canvas.width, canvas.height]).toEqual([1000, 1200])
  })

  it('measures again once the font has loaded', async () => {
    const { layer, context } = mount()
    expect(fontLoads.map((load) => load.font)).toEqual(['bold 12px "Geist Mono", monospace'])
    expect(layer.measure('AAL1').width).toBe(4 * FALLBACK_CHAR_WIDTH + PADDING)

    context.charWidth = GEIST_CHAR_WIDTH
    expect(layer.measure('AAL1').width).toBe(4 * FALLBACK_CHAR_WIDTH + PADDING)

    fontLoads[0].resolve()
    await Promise.resolve()
    expect(layer.measure('AAL1').width).toBe(Math.ceil(4 * GEIST_CHAR_WIDTH) + PADDING)
  })

  it('uses a new font size without replacing the layer', () => {
    const { layer } = mount()
    expect(layer.measure('AAL1').height).toBe(21)

    settings.aircraft.datablockFontSize = 20

    expect(render()).toBe(layer)
    expect(layer.measure('AAL1').height).toBe(32)
    expect(fontLoads.map((load) => load.font)).toContain('bold 20px "Geist Mono", monospace')
  })

  it('measures the font metrics once per size, and again once the font has loaded', async () => {
    const { layer, context } = mount()
    layer.draw([label('AAL1'), label('BAW2')])
    expect(context.named('measureText')).toHaveLength(1)

    layer.draw([label('AAL1')])
    expect(context.named('measureText')).toHaveLength(1)

    fontLoads[0].resolve()
    await Promise.resolve()
    layer.draw([label('AAL1')])
    expect(context.named('measureText')).toHaveLength(2)

    settings.aircraft.datablockFontSize = 20
    render()
    layer.draw([label('AAL1')])
    expect(context.named('measureText')).toHaveLength(3)
  })

  it('empties the measurement cache past its bound', () => {
    const { layer, context } = mount()
    for (let i = 0; i < 1000; i++) layer.measure(`T${i}`)
    layer.measure('T0')
    expect(context.named('measureText')).toHaveLength(1000)

    layer.measure('ONE MORE')
    layer.measure('T0')

    expect(context.named('measureText')).toHaveLength(1002)
  })

  it('removes the canvas and the click areas on unmount', () => {
    const { layer, canvas } = mount()
    expect(viewer.container.appendChild).toHaveBeenCalledWith(canvas)
    layer.draw([label('AAL1')])

    hookState.unmount()

    expect(canvas.remove).toHaveBeenCalledOnce()
    expect(drawnBounds()).toEqual([])
  })
})
