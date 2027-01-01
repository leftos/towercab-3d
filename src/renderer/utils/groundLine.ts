import * as Cesium from 'cesium'
import { waterMark } from '@/utils/waterMark'

/**
 * Dashed lines draped over the terrain and the 3D buildings that snow does not cover.
 *
 * A line on the ground leaves no depth, so the snow would lie on it. CesiumJS's ground line adds its opacity to the alpha
 * of the scene's colour; while that alpha holds the share open to snow (`waterMark.ts`), these lines take theirs off it.
 */

interface Blending {
  enabled: boolean
  equationAlpha: number
  functionSourceAlpha: Cesium.BlendFunction
  functionDestinationAlpha: Cesium.BlendFunction
}
interface RenderState {
  blending: Blending
}
interface FrameState {
  commandList: { renderState: RenderState }[]
}

const engine = Cesium as unknown as {
  RenderState: { getState(state: RenderState): RenderState; fromCache(state: RenderState): RenderState }
  VERSION: string
}

/** The marking render state of each of CesiumJS's own for a ground line, and the way back */
const markingOf = new WeakMap<RenderState, RenderState>()
const plainOf = new WeakMap<RenderState, RenderState>()
let hasFailed = false

/** Whether a render state blends the alpha as CesiumJS does for a ground line: the line's, plus the rest of the scene's */
function addsItsAlpha({ blending }: RenderState): boolean {
  return (
    blending.enabled &&
    blending.equationAlpha === Cesium.BlendEquation.ADD &&
    blending.functionSourceAlpha === Cesium.BlendFunction.ONE &&
    blending.functionDestinationAlpha === Cesium.BlendFunction.ONE_MINUS_SOURCE_ALPHA
  )
}

/** The render state that draws the same colours and multiplies the scene's alpha by what the line lets through */
function markingState(plain: RenderState): RenderState {
  const known = markingOf.get(plain)
  if (known) return known
  if (!addsItsAlpha(plain)) {
    if (!hasFailed)
      console.error(`[groundLine] CesiumJS ${engine.VERSION} blends ground lines otherwise: snow will hide them`)
    hasFailed = true
    return plain
  }
  const changed = engine.RenderState.getState(plain)
  changed.blending.functionSourceAlpha = Cesium.BlendFunction.ZERO
  const marking = engine.RenderState.fromCache(changed)
  markingOf.set(plain, marking)
  plainOf.set(marking, plain)
  return marking
}

/** CesiumJS's ground line, whose commands mark the alpha while the scene wants it marked */
class GroundLine extends Cesium.GroundPolylinePrimitive {
  private readonly drawnIn: Cesium.Scene

  constructor(scene: Cesium.Scene, options: ConstructorParameters<typeof Cesium.GroundPolylinePrimitive>[0]) {
    super(options)
    this.drawnIn = scene
  }

  /** Queues the line's commands for a frame; CesiumJS calls it with the frame's state, which its types leave out */
  override update(frameState?: FrameState): void {
    const queue: (frame?: FrameState) => void = super.update
    const queued = frameState?.commandList.length ?? 0
    queue.call(this, frameState)
    const isMarking = waterMark(this.drawnIn) > 0
    for (const command of frameState?.commandList.slice(queued) ?? []) {
      const plain = plainOf.get(command.renderState) ?? command.renderState
      command.renderState = isMarking ? markingState(plain) : plain
    }
  }
}

/** Where a line runs and how it looks */
export interface GroundLineLook {
  positions: Cesium.Cartesian3[]
  /** Pixels */
  width: number
  color: Cesium.Color
  /** Pixels from the start of one dash to that of the next */
  dashLength: number
}

/**
 * Drapes a dashed line over the terrain and the 3D buildings; it shows once CesiumJS has built it, some frames later.
 *
 * @returns Takes the line away
 */
export function addGroundLine(
  scene: Cesium.Scene,
  { positions, width, color, dashLength }: GroundLineLook,
): () => void {
  const line = new GroundLine(scene, {
    geometryInstances: new Cesium.GeometryInstance({
      geometry: new Cesium.GroundPolylineGeometry({ positions, width }),
    }),
    appearance: new Cesium.PolylineMaterialAppearance({
      material: Cesium.Material.fromType('PolylineDash', { color, dashLength }),
    }),
  })
  scene.groundPrimitives.add(line)
  return () => {
    scene.groundPrimitives.remove(line)
  }
}
