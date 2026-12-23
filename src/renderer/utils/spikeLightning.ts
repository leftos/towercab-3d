/** SPIKE TC3D-152: throwaway flash state shared by the weather stage and `window.__tc3d.lightning`. */
import * as Cesium from 'cesium'

export type LightningLane = 'off' | 'A' | 'B' | 'C'
export interface Stroke {
  startMs: number
  bearingDeg: number
  distM: number
  /** Return strokes after the first, ms from the start, and their strength */
  pulses: { atMs: number; amp: number }[]
}

function rng(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const FLASH_MS = 100 // LIGHTNING_FLASH_DURATION_MS
const GAP_MS = 80 // LIGHTNING_MULTI_FLASH_DELAY_MS

const state = { lane: 'off' as LightningLane, clockMs: null as number | null, strokes: [] as Stroke[], gain: 1 }

/** Place and return strokes from the seed: anywhere round the field, 2 to 20 km out, 1 to 3 strokes at 0.3 */
export function strokeFromSeed(seed: number, startMs: number): Stroke {
  const r = rng(seed)
  const bearingDeg = r() * 360
  const distM = 2000 + r() * 18000
  const pulses = [{ atMs: 0, amp: 1 }]
  while (pulses.length < 3 && r() < 0.3)
    pulses.push({ atMs: pulses.length * (FLASH_MS + GAP_MS), amp: 0.6 + 0.4 * r() })
  return { startMs, bearingDeg, distM, pulses }
}

export const lightningNow = (): number => state.clockMs ?? performance.now()

function active(): { stroke: Stroke; t: number } | null {
  const now = lightningNow()
  for (const stroke of state.strokes) {
    const t = now - stroke.startMs
    if (t >= 0 && t < 1500) return { stroke, t }
  }
  return null
}

/** Lane A: today's square flash, 0 or 1 */
export function screenFlash(): number {
  const hit = state.lane === 'A' ? active() : null
  return hit?.stroke.pulses.some((p) => hit.t >= p.atMs && hit.t < p.atMs + FLASH_MS) ? 1 : 0
}

/** Lanes B and C: each stroke jumps up and dies away */
export function cloudFlash(): number {
  const hit = state.lane === 'B' || state.lane === 'C' ? active() : null
  if (!hit) return 0
  let level = 0
  for (const p of hit.stroke.pulses)
    if (hit.t >= p.atMs) level = Math.max(level, p.amp * Math.exp(-(hit.t - p.atMs) / 110))
  return level < 0.004 ? 0 : level * state.gain
}
export const sceneFlash = (): number => (state.lane === 'C' ? cloudFlash() : 0)

export function flashEastNorth(): { x: number; y: number } {
  const s = active()?.stroke
  if (!s) return { x: 0, y: 0 }
  const b = (s.bearingDeg * Math.PI) / 180
  return { x: Math.sin(b) * s.distM, y: Math.cos(b) * s.distM }
}

let cab: Cesium.Primitive | null = null
/** A plain stand-in cab round the camera (posts, sill, ceiling edge), since no KSFO cab model exists here */
function setCab(viewer: Cesium.Viewer, shade: number | null): void {
  if (cab) viewer.scene.primitives.remove(cab)
  cab = null
  if (shade === null) return
  const frame = Cesium.Transforms.eastNorthUpToFixedFrame(viewer.camera.positionWC)
  const sides = 8
  const radius = 3.4
  const width = 2 * radius * Math.tan(Math.PI / sides)
  const instances: Cesium.GeometryInstance[] = []
  const box = (angle: number, dist: number, z: number, size: [number, number, number], tone: number) => {
    const local = Cesium.Matrix4.fromRotationTranslation(
      Cesium.Matrix3.fromRotationZ(-angle),
      new Cesium.Cartesian3(Math.sin(angle) * dist, Math.cos(angle) * dist, z),
    )
    const c = shade * tone
    instances.push(
      new Cesium.GeometryInstance({
        geometry: Cesium.BoxGeometry.fromDimensions({
          dimensions: new Cesium.Cartesian3(...size),
          vertexFormat: Cesium.PerInstanceColorAppearance.FLAT_VERTEX_FORMAT,
        }),
        modelMatrix: Cesium.Matrix4.multiply(frame, local, new Cesium.Matrix4()),
        attributes: {
          color: Cesium.ColorGeometryInstanceAttribute.fromColor(new Cesium.Color(c, c * 1.02, c * 1.06, 1)),
        },
      }),
    )
  }
  for (let i = 0; i < sides; i++) {
    const turn = (20 * Math.PI) / 180
    const a = ((i + 0.5) / sides) * 2 * Math.PI + turn
    box(a, radius / Math.cos(Math.PI / sides), 0, [0.11, 0.16, 3.4], 0.8)
    const f = (i / sides) * 2 * Math.PI + turn
    box(f, radius, -1.35, [width, 0.12, 0.5], 0.65)
    box(f, radius - 0.35, -1.12, [width, 0.7, 0.05], 1.1)
    box(f, radius, 1.45, [width, 0.2, 0.35], 0.7)
  }
  cab = new Cesium.Primitive({
    geometryInstances: instances,
    appearance: new Cesium.PerInstanceColorAppearance({ flat: true, translucent: false, closed: true }),
    asynchronous: false,
  })
  viewer.scene.primitives.add(cab)
}

export const spikeLightning = {
  setCab,
  setLane: (lane: LightningLane) => {
    state.lane = lane
  },
  /** Fixes the clock of the flash and the cloud drift; null follows real time */
  setClock: (ms: number | null) => {
    state.clockMs = ms
  },
  setGain: (gain: number) => {
    state.gain = gain
  },
  trigger: (seed: number, startMs?: number) => {
    state.strokes = [strokeFromSeed(seed, startMs ?? lightningNow())]
  },
  setStrokes: (strokes: Stroke[]) => {
    state.strokes = strokes
  },
  strokeFromSeed,
  state: () => ({ ...state, screen: screenFlash(), cloud: cloudFlash(), pos: flashEastNorth() }),
}
