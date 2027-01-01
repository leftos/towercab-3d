import * as Cesium from 'cesium'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { addGroundLine } from '@/utils/groundLine'
import { markWater } from '@/utils/waterMark'

interface RenderState {
  blending: Record<string, unknown>
  stencilTest: { enabled: boolean }
}
interface Command {
  renderState: RenderState
}
interface FrameState {
  commandList: Command[]
}

const engine = Cesium as unknown as {
  RenderState: { getState(state: RenderState): RenderState; fromCache(state: RenderState): RenderState }
  BlendingState: { PRE_MULTIPLIED_ALPHA_BLEND: Record<string, unknown> }
  VERSION: string
}
const { ZERO, ONE, ONE_MINUS_SOURCE_ALPHA } = Cesium.BlendFunction

const stateWith = (blending: Record<string, unknown>, isOnTiles = false): RenderState => ({
  blending,
  stencilTest: { enabled: isOnTiles },
})

const LOOK = {
  positions: [Cesium.Cartesian3.fromDegrees(-104, 39), Cesium.Cartesian3.fromDegrees(-104.01, 39)],
  width: 3,
  color: Cesium.Color.CYAN,
  dashLength: 16,
}

function fakeScene() {
  const lines: Cesium.GroundPolylinePrimitive[] = []
  const groundPrimitives = {
    add: (line: Cesium.GroundPolylinePrimitive) => lines.push(line),
    remove: (line: Cesium.GroundPolylinePrimitive) => lines.splice(lines.indexOf(line), 1),
  }
  return { lines, scene: { context: {}, groundPrimitives } as unknown as Cesium.Scene }
}

/** Lets the line queue CesiumJS's commands for the ground and the tiles, and returns them as they are then drawn */
function drawFrame(line: Cesium.GroundPolylinePrimitive, commands: Command[]): Command[] {
  const other = { renderState: stateWith({ enabled: false }) }
  const before = other.renderState
  const frameState: FrameState = { commandList: [other] }
  vi.mocked(Cesium.GroundPolylinePrimitive.prototype.update).mockImplementation(((frame: FrameState) => {
    frame.commandList.push(...commands)
  }) as () => void)
  ;(line.update as (frame: FrameState) => void)(frameState)
  expect(other.renderState).toBe(before)
  return frameState.commandList.slice(1)
}

beforeEach(() => {
  // CesiumJS asks a material's values whether they are pictures, which Node has no classes for.
  for (const name of ['HTMLCanvasElement', 'HTMLImageElement', 'ImageBitmap', 'OffscreenCanvas']) {
    vi.stubGlobal(name, class {})
  }
  vi.spyOn(Cesium.GroundPolylinePrimitive.prototype, 'update').mockImplementation(() => {})
  vi.spyOn(engine.RenderState, 'getState').mockImplementation((state) => structuredClone(state))
  vi.spyOn(engine.RenderState, 'fromCache').mockImplementation((state) => state)
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('a line on the ground', () => {
  it('is a dashed CesiumJS ground line with its look, until it is removed', () => {
    const { lines, scene } = fakeScene()
    const remove = addGroundLine(scene, LOOK)
    expect(lines).toHaveLength(1)
    expect(lines[0]).toBeInstanceOf(Cesium.GroundPolylinePrimitive)
    const { material } = lines[0].appearance as Cesium.PolylineMaterialAppearance
    expect(material.type).toBe('PolylineDash')
    expect(material.uniforms).toMatchObject({ color: Cesium.Color.CYAN, dashLength: 16 })
    const { geometry } = lines[0].geometryInstances as Cesium.GeometryInstance
    expect((geometry as unknown as { width: number }).width).toBe(3)
    remove()
    expect(lines).toEqual([])
  })

  it('takes its own opacity off the mark in the alpha while the snow wants it, and changes nothing else', () => {
    const { lines, scene } = fakeScene()
    addGroundLine(scene, LOOK)
    const plain = [false, true].map((isOnTiles) =>
      stateWith({ ...engine.BlendingState.PRE_MULTIPLIED_ALPHA_BLEND }, isOnTiles),
    )
    const commands = plain.map((renderState) => ({ renderState }))

    drawFrame(lines[0], commands)
    expect(commands.map(({ renderState }) => renderState)).toEqual(plain)

    markWater(scene, true)
    const marked = drawFrame(lines[0], commands).map(({ renderState }) => renderState)
    const alphaAlone = { functionSourceAlpha: ZERO, functionDestinationAlpha: ONE_MINUS_SOURCE_ALPHA }
    expect(marked).toEqual(plain.map((state) => ({ ...state, blending: { ...state.blending, ...alphaAlone } })))
    expect(plain[0].blending.functionSourceAlpha).toBe(ONE)

    // CesiumJS keeps its commands from frame to frame.
    const again = drawFrame(lines[0], commands).map(({ renderState }) => renderState)
    for (const [index, state] of again.entries()) expect(state).toBe(marked[index])

    markWater(scene, false)
    drawFrame(lines[0], commands)
    for (const [index, { renderState }] of commands.entries()) expect(renderState).toBe(plain[index])
  })

  it('stays drawn as it is, with one error naming the version, where CesiumJS blends it otherwise', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    const { lines, scene } = fakeScene()
    addGroundLine(scene, LOOK)
    markWater(scene, true)
    const other = stateWith({ ...engine.BlendingState.PRE_MULTIPLIED_ALPHA_BLEND, functionSourceAlpha: ZERO })
    const commands = [{ renderState: other }]
    drawFrame(lines[0], commands)
    expect(drawFrame(lines[0], commands)).toHaveLength(1)
    expect(commands[0].renderState).toBe(other)
    expect(error).toHaveBeenCalledTimes(1)
    expect(error.mock.calls[0][0]).toContain(engine.VERSION)
  })
})
