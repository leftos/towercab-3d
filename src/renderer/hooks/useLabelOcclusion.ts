import * as Cesium from 'cesium'
import { useCallback, useEffect, useRef } from 'react'
import { LABEL_OCCLUSION_FS, LABEL_OCCLUSION_VS } from '@/hooks/labelOcclusion.glsl'
import { aircraftDimensionsService } from '@/services/AircraftDimensionsService'
import { useAircraftTimelineStore } from '@/stores/aircraftTimelineStore'
import { useAirportStore } from '@/stores/airportStore'
import { useReplayStore } from '@/stores/replayStore'
import { useSettingsStore } from '@/stores/settingsStore'
import type { InterpolatedAircraftState } from '@/types/vatsim'
import { cabBoundsOf } from '@/utils/cabBounds'
import {
  ANSWER_STALE_MS,
  aircraftSamples,
  HiddenLabels,
  nearestOccluderM,
  readAnswer,
  SAMPLES_PER_AIRCRAFT,
} from '@/utils/labelOcclusion'

/** Most aircraft tested in a frame; the labels of any more are shown */
const MAX_AIRCRAFT = 1024

interface GpuResource {
  destroy(): void
}

interface VertexBuffer extends GpuResource {
  copyFromArrayView(values: Float32Array): void
}

interface PixelBuffer extends GpuResource {
  getBufferData(into: Uint8Array): void
}

interface Fence extends GpuResource {
  getStatus(): number
}

interface ShaderProgram extends GpuResource {
  /** Reading it links the program */
  readonly allUniforms: object | undefined
}

/** The part of Cesium's private draw command used here */
interface DrawCommand {
  count: number
}

interface PrivateContext {
  webgl2: boolean
  drawingBufferWidth: number
  drawingBufferHeight: number
  readPixelsToPBO(area: { x: number; y: number; width: number; height: number; framebuffer: object }): PixelBuffer
}

/** Cesium's renderer classes: exported by the engine, absent from its types */
interface PrivateEngine {
  Buffer: { createVertexBuffer(options: object): VertexBuffer }
  BufferUsage: { STREAM_DRAW: number }
  DrawCommand: new (options: object) => DrawCommand
  Framebuffer: new (options: object) => GpuResource
  Pass: { OVERLAY: number | undefined; CESIUM_3D_TILE: number | undefined }
  RenderState: { fromCache(options: object): unknown }
  ShaderProgram: { fromCache(options: object): ShaderProgram }
  ShaderSource: new (options: object) => unknown
  Sync: { create(options: { context: PrivateContext }): Fence }
  Texture: new (options: object) => GpuResource
  VertexArray: new (options: object) => GpuResource
}

const engine = Cesium as unknown as PrivateEngine

const ENGINE_FIELDS: ReadonlyArray<keyof PrivateEngine> = [
  'Buffer',
  'BufferUsage',
  'DrawCommand',
  'Framebuffer',
  'Pass',
  'RenderState',
  'ShaderProgram',
  'ShaderSource',
  'Sync',
  'Texture',
  'VertexArray',
]

interface PrivateFrameState {
  passes: { render: boolean; pick: boolean }
  commandList: DrawCommand[]
  useLogDepth: boolean
  context: PrivateContext
}

/** The copy of the depth that Cesium takes once terrain and 3D Tiles are drawn, before any other model */
interface DepthCopy {
  getColorTexture?: () => object | undefined
}

interface PrivateScene {
  _view?: { globeDepth?: { _copyDepthFramebuffer?: DepthCopy } }
}

/** Why this graphics context or this Cesium cannot run the test, or null when it can */
function whyImpossible(scene: PrivateScene, frame: Partial<PrivateFrameState>): string | null {
  const context: Partial<PrivateContext> = frame.context ?? {}
  const checks: [string, boolean][] = [
    ...ENGINE_FIELDS.map((name): [string, boolean] => [`Cesium.${name}`, engine[name] !== undefined]),
    ['Cesium.Pass.OVERLAY', engine.Pass?.OVERLAY !== undefined],
    ['Cesium.Pass.CESIUM_3D_TILE', engine.Pass?.CESIUM_3D_TILE !== undefined],
    ['frameState.commandList', frame.commandList !== undefined],
    ['frameState.useLogDepth', frame.useLogDepth !== undefined],
    ['frameState.context.webgl2', context.webgl2 !== undefined],
    ['frameState.context.readPixelsToPBO', context.readPixelsToPBO !== undefined],
    ['frameState.context.drawingBufferWidth', context.drawingBufferWidth !== undefined],
    ['frameState.context.drawingBufferHeight', context.drawingBufferHeight !== undefined],
    [
      'scene._view.globeDepth._copyDepthFramebuffer',
      scene._view?.globeDepth?._copyDepthFramebuffer?.getColorTexture !== undefined,
    ],
  ]
  const missing = checks.find(([, isThere]) => !isThere)
  if (missing) return `Cesium's private field ${missing[0]} is missing`
  return context.webgl2 ? null : 'the graphics context is not WebGL2'
}

/** What is on the graphics card for the test */
interface TestGpu {
  framebuffer: GpuResource
  vertices: VertexBuffer
  command: DrawCommand
}

/** The aircraft of one draw, and the generation and moment it is of */
interface TestRequest {
  context: PrivateContext
  callsigns: string[]
  generation: number
  atMs: number
}

/** A request whose pixels are on their way from the graphics card */
interface TestRead extends TestRequest {
  pixels: PixelBuffer
  fence: Fence
}

/**
 * The test of one viewer, as a Cesium primitive: `scene.primitives` calls `update` once a frame, and `destroy` when
 * it is removed or the scene goes. A frame draws the points of the aircraft asked after since the last one and sends
 * for the pixels; a later frame takes them, once the graphics card is done.
 */
class OcclusionTest {
  private readonly labels = new HiddenLabels()
  private readonly asked = new Set<string>()
  private readonly points = new Float32Array(MAX_AIRCRAFT * SAMPLES_PER_AIRCRAFT * 3)
  private readonly eye = new Cesium.Cartesian3()
  /** Raised by whatever makes an answer sent for before it worthless */
  private generation = 0
  /** What this frame draws, until the frame is done and its pixels can be sent for */
  private drawn: TestRequest | null = null
  /** The one read in flight */
  private read: TestRead | null = null
  private gpu: TestGpu | null = null
  /** Everything built for `gpu`, held from the moment it is made, so that a build that fails leaves nothing behind */
  private readonly built: GpuResource[] = []
  private nearestM = 0
  private canvasSize = ''
  /** Why the test cannot run, or null when it can; undefined until the first frame has checked */
  private impossible: string | null | undefined
  private hasWarned = false
  private failed = false
  private destroyed = false
  /** Whether the last frame could be tested, so that an answer is to come */
  private isRunning = false

  constructor(
    private readonly viewer: Cesium.Viewer,
    private readonly aircraftOf: (callsign: string) => InterpolatedAircraftState | undefined,
    private readonly isTopDown: () => boolean,
  ) {}

  /** Whether the aircraft's label is hidden or held back; asking has it tested in the next frame. */
  isHidden(callsign: string): boolean {
    const now = performance.now()
    this.asked.add(callsign)
    this.labels.ask(callsign, now, this.isRunning && !this.isTopDown())
    return this.labels.isHidden(callsign, now)
  }

  /** Drops the answers so far and the one on its way, which shows every label. */
  invalidate(): void {
    this.generation++
    this.releaseRead()
    this.labels.clear()
  }

  update(frame: PrivateFrameState): void {
    if (this.failed || !frame.passes.render || frame.passes.pick) return
    const callsigns = [...this.asked]
    this.asked.clear()
    this.labels.nextFrame(callsigns)
    this.isRunning = !this.isTopDown() && this.canRun(frame)
    if (!this.isRunning) return
    this.guard(() => {
      this.followCanvas(frame.context)
      this.takeAnswer()
      if (!this.read) this.draw(frame, callsigns)
    })
  }

  /** Sends for the pixels of the frame just drawn. */
  onFrameDrawn(): void {
    const { drawn, gpu } = this
    this.drawn = null
    if (!drawn || !gpu || drawn.generation !== this.generation) return
    this.guard(() => {
      const { context } = drawn
      const height = drawn.callsigns.length
      const area = { x: 0, y: 0, width: SAMPLES_PER_AIRCRAFT, height, framebuffer: gpu.framebuffer }
      const pixels = context.readPixelsToPBO(area)
      this.read = { ...drawn, pixels, fence: engine.Sync.create({ context }) }
    })
  }

  isDestroyed(): boolean {
    return this.destroyed
  }

  destroy(): void {
    this.destroyed = true
    this.invalidate()
    this.releaseGpu()
  }

  /** Runs a step of the test; one that fails ends the test, where an error let through would stop the whole view. */
  private guard(step: () => void): void {
    try {
      step()
    } catch (error) {
      this.failed = true
      this.isRunning = false
      this.invalidate()
      this.releaseGpu()
      this.warn('the test failed', error)
    }
  }

  private warn(reason: string, ...details: unknown[]): void {
    if (this.hasWarned) return
    this.hasWarned = true
    console.warn(`[LabelOcclusion] No label is hidden behind buildings: ${reason}`, ...details)
  }

  private canRun(frame: PrivateFrameState): boolean {
    if (this.impossible === undefined) {
      this.impossible = whyImpossible(this.viewer.scene as unknown as PrivateScene, frame)
    }
    const reason = this.impossible ?? (frame.useLogDepth ? null : 'the logarithmic depth buffer is off')
    if (reason === null) return true
    this.warn(reason)
    this.invalidate()
    return false
  }

  private followCanvas({ drawingBufferWidth, drawingBufferHeight }: PrivateContext): void {
    const size = `${drawingBufferWidth}x${drawingBufferHeight}`
    if (size === this.canvasSize) return
    this.canvasSize = size
    this.invalidate()
  }

  private takeAnswer(): void {
    const { read } = this
    if (!read) return
    const now = performance.now()
    // Also a fence that never signals, as with a lost context: without this no other test would go out.
    if (now - read.atMs > ANSWER_STALE_MS) {
      this.releaseRead()
      return
    }
    if (read.fence.getStatus() !== Cesium.WebGLConstants.SIGNALED) return
    const pixels = new Uint8Array(read.callsigns.length * SAMPLES_PER_AIRCRAFT * 4)
    read.pixels.getBufferData(pixels)
    this.releaseRead()
    this.labels.take(readAnswer(pixels, read.callsigns), read.atMs, now)
  }

  private draw(frame: PrivateFrameState, asked: readonly string[]): void {
    if (!this.sceneDepth()) return
    const callsigns = this.placePoints(asked)
    if (callsigns.length === 0) return
    this.gpu ??= this.build(frame.context)
    this.gpu.vertices.copyFromArrayView(this.points.subarray(0, callsigns.length * SAMPLES_PER_AIRCRAFT * 3))
    this.gpu.command.count = callsigns.length * SAMPLES_PER_AIRCRAFT
    this.nearestM = nearestOccluderM(this.viewer.camera.positionWC, cabBoundsOf(this.viewer))
    frame.commandList.push(this.gpu.command)
    this.drawn = { context: frame.context, callsigns, generation: this.generation, atMs: performance.now() }
  }

  /** Writes the points of the aircraft in eye coordinates, and gives the aircraft written, in their order. */
  private placePoints(asked: readonly string[]): string[] {
    const { viewMatrix } = this.viewer.camera
    const placed: string[] = []
    let at = 0
    for (const callsign of asked.slice(0, MAX_AIRCRAFT)) {
      const aircraft = this.aircraftOf(callsign)
      if (!aircraft) continue
      const place = {
        longitude: aircraft.interpolatedLongitude,
        latitude: aircraft.interpolatedLatitude,
        height: aircraft.interpolatedAltitude,
      }
      const size = aircraftDimensionsService.getDimensions(aircraft.aircraftType)
      for (const sample of aircraftSamples(place, aircraft.interpolatedHeading, size)) {
        Cesium.Matrix4.multiplyByPoint(viewMatrix, sample, this.eye)
        Cesium.Cartesian3.pack(this.eye, this.points as unknown as number[], at)
        at += 3
      }
      placed.push(callsign)
    }
    return placed
  }

  private sceneDepth(): object | undefined {
    const scene = this.viewer.scene as unknown as PrivateScene
    return scene._view?.globeDepth?._copyDepthFramebuffer?.getColorTexture?.()
  }

  private keep<T extends GpuResource>(resource: T): T {
    this.built.push(resource)
    return resource
  }

  private build(context: PrivateContext): TestGpu {
    const picture = new engine.Texture({
      context,
      width: SAMPLES_PER_AIRCRAFT,
      height: MAX_AIRCRAFT,
      pixelFormat: Cesium.PixelFormat.RGBA,
      pixelDatatype: Cesium.PixelDatatype.UNSIGNED_BYTE,
    })
    // The framebuffer destroys its picture, and the vertex array its buffer.
    const framebuffer = this.keep(new engine.Framebuffer({ context, colorTextures: [picture] }))
    const vertices = engine.Buffer.createVertexBuffer({
      context,
      sizeInBytes: this.points.byteLength,
      usage: engine.BufferUsage.STREAM_DRAW,
    })
    const attribute = {
      index: 0,
      vertexBuffer: vertices,
      componentsPerAttribute: 3,
      componentDatatype: Cesium.ComponentDatatype.FLOAT,
    }
    const vertexArray = this.keep(new engine.VertexArray({ context, attributes: [attribute] }))
    const command = new engine.DrawCommand({
      owner: this,
      primitiveType: Cesium.PrimitiveType.POINTS,
      vertexArray,
      framebuffer,
      count: 0,
      cull: false,
      occlude: false,
      // After the scene, when the copied depth is complete
      pass: engine.Pass.OVERLAY,
      shaderProgram: this.buildProgram(context),
      renderState: engine.RenderState.fromCache({
        viewport: new Cesium.BoundingRectangle(0, 0, SAMPLES_PER_AIRCRAFT, MAX_AIRCRAFT),
        depthTest: { enabled: false },
        depthMask: false,
      }),
      uniformMap: {
        u_rows: () => MAX_AIRCRAFT,
        u_nearestM: () => this.nearestM,
        // Read as the command is drawn: Cesium replaces the texture after `update` when the view is resized.
        u_sceneDepth: () => this.sceneDepth(),
      },
    })
    return { framebuffer, vertices, command }
  }

  private buildProgram(context: PrivateContext): ShaderProgram {
    const program = this.keep(
      engine.ShaderProgram.fromCache({
        context,
        vertexShaderSource: new engine.ShaderSource({ sources: [LABEL_OCCLUSION_VS] }),
        fragmentShaderSource: new engine.ShaderSource({ sources: [LABEL_OCCLUSION_FS] }),
        attributeLocations: { eyePosition: 0 },
      }),
    )
    // Links it now: Cesium would at the first draw, where a shader that fails stops the whole view.
    if (!program.allUniforms) throw new Error('ShaderProgram.allUniforms is missing, so the shader cannot be checked')
    return program
  }

  private releaseRead(): void {
    this.read?.pixels.destroy()
    this.read?.fence.destroy()
    this.read = null
  }

  private releaseGpu(): void {
    this.gpu = null
    for (const resource of this.built.splice(0)) resource.destroy()
  }
}

/**
 * Calls back when the aircraft jump: the app clears the positions it blends from, the replay starts to play or
 * changes its mode, or its moment goes backwards.
 */
function onReplayJump(callback: () => void): () => void {
  const removeTimeline = useAircraftTimelineStore.subscribe(({ lastRenderedPositions }, previous) => {
    if (lastRenderedPositions !== previous.lastRenderedPositions && lastRenderedPositions.size === 0) callback()
  })
  const removeReplay = useReplayStore.subscribe((state, previous) => {
    const isBack =
      state.currentIndex < previous.currentIndex ||
      (state.currentIndex === previous.currentIndex && state.segmentProgress < previous.segmentProgress)
    if (isBack || state.playbackMode !== previous.playbackMode) callback()
  })
  return () => {
    removeTimeline()
    removeReplay()
  }
}

/**
 * Tells which aircraft stand behind a building or terrain in this view, for hiding their labels. The tower cab, the
 * airport's own tower model and other aircraft hide nothing, and the top-down view hides nothing.
 *
 * The answer comes from the graphics card, one to three frames late and without waiting for it. It is slow to hide
 * an aircraft that was seen and quick to show it, and the label of one new to the view waits for its first answer
 * (`HiddenLabels`). It starts again, with every label shown, when the view changes between 3D and top-down, the
 * airport changes, a replay starts or jumps or the canvas changes its size.
 *
 * Reads the setting `aircraft.hideOccludedLabels`; switched off, nothing is on the graphics card. Uses private classes
 * and fields of Cesium. When one is missing, without WebGL2 or without the logarithmic depth buffer it logs one
 * warning and hides nothing.
 *
 * @param viewer - Cesium viewer of this viewport
 * @param interpolatedAircraft - The aircraft as drawn, by callsign
 * @param isTopDownView - Whether this viewport looks straight down
 * @returns Whether an aircraft's label is hidden now. Ask in every frame for every aircraft that would get a label:
 *   those asked after are the ones tested
 */
export function useLabelOcclusion(
  viewer: Cesium.Viewer | null,
  interpolatedAircraft: ReadonlyMap<string, InterpolatedAircraftState>,
  isTopDownView: boolean,
): (callsign: string) => boolean {
  const isOn = useSettingsStore((state) => state.aircraft.hideOccludedLabels)
  const airportIcao = useAirportStore((state) => state.currentAirport?.icao)
  const testRef = useRef<OcclusionTest | null>(null)
  const aircraftRef = useRef(interpolatedAircraft)
  aircraftRef.current = interpolatedAircraft
  const isTopDownRef = useRef(isTopDownView)
  isTopDownRef.current = isTopDownView

  useEffect(() => {
    if (!viewer || viewer.isDestroyed() || !isOn) return
    const { scene } = viewer
    const test = new OcclusionTest(
      viewer,
      (callsign) => aircraftRef.current.get(callsign),
      () => isTopDownRef.current,
    )
    testRef.current = test
    scene.primitives.add(test)
    const removeListeners = [
      scene.postRender.addEventListener(() => test.onFrameDrawn()),
      onReplayJump(() => test.invalidate()),
    ]
    return () => {
      testRef.current = null
      for (const remove of removeListeners) remove()
      // A destroyed viewer has destroyed its primitives.
      if (!viewer.isDestroyed()) scene.primitives.remove(test)
    }
  }, [viewer, isOn])

  // biome-ignore lint/correctness/useExhaustiveDependencies: a change of the view or the airport is what this waits for
  useEffect(() => testRef.current?.invalidate(), [isTopDownView, airportIcao])

  return useCallback((callsign) => {
    // Asked in the top-down view too, so that the aircraft shown there are not new on the way back.
    const isHidden = testRef.current?.isHidden(callsign) ?? false
    return !isTopDownRef.current && isHidden
  }, [])
}
