/**
 * Keeps the pavement of a viewer's airport on its graphics card as a texture (`utils/pavementMask.ts`), built in a worker
 * while it is wanted, with the uniforms a post-process stage reads it by.
 */

import * as Cesium from 'cesium'
import { useEffect, useState } from 'react'
import type { CloudFrame } from '@/hooks/weather/rainShare'
import { airportSurfacesService } from '@/services/AirportSurfacesService'
import { runwayService } from '@/services/RunwayService'
import type { Runway } from '@/types/airport'
import type { AptDatAirport } from '@/types/airportSurfaces'
import type { PavementMaskHandle, PavementMaskState } from '@/types/harness'
import { feetToMeters } from '@/utils/cameraGeometry'
import { isTouchDevice } from '@/utils/deviceDetection'
import type { MaskAnswer, MaskRequest, MaskRunway, PavementMask, RingM } from '@/utils/pavementMask'
import PavementMaskWorker from '@/utils/pavementMask.worker?worker'
import { isRemoteMode } from '@/utils/remoteMode'

/** Width of a runway whose width the runway file does not know, feet */
const USUAL_WIDTH_FT = 100

/** The starts of the surfaces in the runway file that are asphalt, concrete or bound like them */
const PAVED = /^(ASP|ASF|CON|BIT|PEM|PER|PAVED|TAR|MAC|COP|SEALED|[ABC]$)/i

/** A texture of CesiumJS, which its type declarations leave out */
interface MaskTexture {
  destroy(): void
}

const PRIVATE = Cesium as unknown as {
  readonly Texture: new (options: object) => MaskTexture
  readonly Sampler: new (options: object) => object
  readonly PixelDatatype: { readonly HALF_FLOAT: number }
}

/** An airport in metres on the plane that touches the earth at its first point */
interface Field {
  runways: MaskRunway[]
  pavements: RingM[][]
  /** ECEF to the plane's east-north-up frame */
  fixedToMask: Cesium.Matrix4
}

interface DrawnMask extends Pick<Field, 'fixedToMask'> {
  texture: MaskTexture
  /** West and south edge, side, and 1 */
  box: Cesium.Cartesian4
}

/** The mask of one viewer, the same object for the hook's lifetime, read by uniform callbacks */
export interface PavementMaskHolder {
  /** Null until a mask is there */
  drawn: DrawnMask | null
  state: PavementMaskState
}

const NO_MASK: PavementMaskState = {
  icao: null,
  state: 'none',
  cells: null,
  cellM: null,
  workerMs: null,
  pageMs: null,
}

/** The most cells a mask has a side: fewer in an inset, a remote browser and on a touch device, which share or lack memory */
export function pavementMaskCap(isInset: boolean): number {
  return isInset || isRemoteMode() || isTouchDevice() ? 2048 : 4096
}

type Place = readonly [lon: number, lat: number]
type ToMeters = (place: Place) => [number, number]

function maskRunway({ lowEnd, highEnd, widthFt }: Runway, toMeters: ToMeters): MaskRunway {
  const [x0, y0] = toMeters([lowEnd.lon, lowEnd.lat])
  const [x1, y1] = toMeters([highEnd.lon, highEnd.lat])
  const length = Math.hypot(x1 - x0, y1 - y0)
  return {
    x: (x0 + x1) / 2,
    y: (y0 + y1) / 2,
    alongX: (x1 - x0) / length,
    alongY: (y1 - y0) / length,
    halfLengthM: length / 2,
    halfWidthM: feetToMeters(widthFt || USUAL_WIDTH_FT) / 2,
  }
}

/** The paved taxiways and aprons of an airport; grass and gravel have one letter between them, so neither counts */
function pavedRings(surfaces: AptDatAirport | undefined): Place[][][] {
  return (surfaces?.p ?? [])
    .filter(({ s, v }) => (s === 'a' || s === 'c') && v.length >= 3)
    .map(({ v, h }) => [v, ...(h ?? [])])
}

/** Lays an airport out in metres; null for one without paved runways and surfaces */
function layOut(icao: string): Field | null {
  const placed = runwayService.getRunwaysWithCoordinates(icao)
  const paved = placed.filter(({ surface }) => PAVED.test(surface))
  const surfaces = airportSurfacesService.getAirportData(icao)
  const rings = pavedRings(surfaces)
  const first: Place | undefined = paved[0] ? [paved[0].lowEnd.lon, paved[0].lowEnd.lat] : rings[0]?.[0][0]
  if (!first) return null

  // At the field's height, since places lie farther apart there than at sea level: 2 m over the breadth of Denver.
  const heightM = feetToMeters(paved[0]?.lowEnd.elevationFt ?? surfaces?.e ?? 0)
  const origin = Cesium.Cartesian3.fromDegrees(first[0], first[1], heightM)
  const fixedToMask = Cesium.Matrix4.inverseTransformation(
    Cesium.Transforms.eastNorthUpToFixedFrame(origin),
    new Cesium.Matrix4(),
  )
  const point = new Cesium.Cartesian3()
  const toMeters: ToMeters = ([lon, lat]) => {
    Cesium.Cartesian3.fromDegrees(lon, lat, heightM, undefined, point)
    Cesium.Matrix4.multiplyByPoint(fixedToMask, point, point)
    return [point.x, point.y]
  }
  return {
    runways: paved.map((runway) => maskRunway(runway, toMeters)),
    pavements: rings.map((shape) => shape.map((ring) => new Float32Array(ring.flatMap(toMeters)))),
    fixedToMask,
  }
}

/** Sends a field to a worker, its outlines handed over; rejects when the worker fails */
function askWorker(worker: Worker, request: MaskRequest): Promise<MaskAnswer> {
  return new Promise((resolve, reject) => {
    worker.onmessage = ({ data }: MessageEvent<MaskAnswer>) => resolve(data)
    worker.onerror = ({ message }) => reject(new Error(message || 'the worker did not start'))
    worker.onmessageerror = () => reject(new Error('the answer of the worker cannot be read'))
    worker.postMessage(
      request,
      request.pavements.flat().map((ring) => ring.buffer),
    )
  })
}

/** Puts a mask on a viewer's graphics context. Call it outside a draw, since it binds the texture. */
function toCard(viewer: Cesium.Viewer, { cells, texels }: PavementMask): MaskTexture {
  const { context } = viewer.scene as unknown as { context: unknown }
  const { Texture, Sampler, PixelDatatype } = PRIVATE
  return new Texture({
    context,
    width: cells,
    height: cells,
    pixelFormat: Cesium.PixelFormat.RG,
    pixelDatatype: PixelDatatype.HALF_FLOAT,
    flipY: false,
    source: { width: cells, height: cells, arrayBufferView: texels },
    sampler: new Sampler({
      minificationFilter: Cesium.TextureMinificationFilter.LINEAR,
      magnificationFilter: Cesium.TextureMagnificationFilter.LINEAR,
    }),
  })
}

/** One build of a mask, with the worker and the texture it makes; only its own `end` takes them away */
class MaskBuild {
  private worker: Worker | null = null
  private isOver = false

  constructor(
    private readonly viewer: Cesium.Viewer,
    private readonly icao: string,
    private readonly capCells: number,
    private readonly holder: PavementMaskHolder,
  ) {
    holder.state = { ...NO_MASK, icao, state: 'building' }
  }

  async run(): Promise<void> {
    try {
      await this.build()
    } catch (error) {
      if (this.isGone()) return
      this.holder.state = { ...NO_MASK, icao: this.icao, state: 'failed' }
      console.error(`[PavementMask] ${this.icao} has no mask of its pavement:`, error)
    } finally {
      this.endWorker()
    }
  }

  end(): void {
    const { drawn } = this.holder
    this.isOver = true
    this.endWorker()
    this.holder.drawn = null
    this.holder.state = NO_MASK
    // A destroyed viewer has already taken the texture with its context.
    if (!this.viewer.isDestroyed()) drawn?.texture.destroy()
  }

  private isGone(): boolean {
    return this.isOver || this.viewer.isDestroyed()
  }

  private endWorker(): void {
    this.worker?.terminate()
    this.worker = null
  }

  private async build(): Promise<void> {
    // An inset has neither loaded; both do nothing where they are there.
    await airportSurfacesService.load()
    await runwayService.loadRunways()
    if (this.isGone()) return
    const startMs = performance.now()
    const field = layOut(this.icao)
    if (!field) {
      this.holder.state = { ...NO_MASK, icao: this.icao }
      return
    }
    const { runways, pavements } = field
    this.worker = new PavementMaskWorker()
    const answer = askWorker(this.worker, { runways, pavements, capCells: this.capCells })
    const sentMs = performance.now() - startMs
    const { mask, workerMs } = await answer
    if (this.isGone()) return
    if (!mask) throw new Error('the worker found no pavement')
    this.show(field, mask, { workerMs, sentMs })
  }

  private show(field: Field, mask: PavementMask, { workerMs, sentMs }: { workerMs: number; sentMs: number }): void {
    const startMs = performance.now()
    const { minX, minY, sizeM, cells } = mask
    this.holder.drawn = {
      texture: toCard(this.viewer, mask),
      box: new Cesium.Cartesian4(minX, minY, sizeM, 1),
      fixedToMask: field.fixedToMask,
    }
    const pageMs = sentMs + performance.now() - startMs
    this.holder.state = { icao: this.icao, state: 'ready', cells, cellM: sizeM / cells, workerMs, pageMs }
  }
}

const maskByViewer = new WeakMap<Cesium.Viewer, PavementMaskHolder>()

/** The dev harness's view of the pavement mask of a viewer */
export function pavementMaskHandle(viewer: Cesium.Viewer): PavementMaskHandle {
  const holder = maskByViewer.get(viewer)
  if (!holder) throw new Error('TowerCab agent harness: no pavement mask runs for this viewer')
  return { state: () => ({ ...holder.state }) }
}

/**
 * Keeps the mask of an airport's pavement for one viewer while it is wanted. Until it is there, where the airport has no
 * pavement, and when it cannot be made, which is logged, the holder has none.
 *
 * @param icao - Airport of the viewer, null for none
 * @param isWanted - Whether anything reads the mask
 * @param capCells - The most cells it has a side (`pavementMaskCap`)
 * @returns The mask, the same object for the hook's lifetime
 */
export function usePavementMask(
  viewer: Cesium.Viewer | null,
  icao: string | null,
  isWanted: boolean,
  capCells: number,
): PavementMaskHolder {
  const [holder] = useState<PavementMaskHolder>(() => ({ drawn: null, state: NO_MASK }))
  useEffect(() => {
    if (!viewer || viewer.isDestroyed()) return
    maskByViewer.set(viewer, holder)
    return () => {
      maskByViewer.delete(viewer)
    }
  }, [viewer, holder])
  useEffect(() => {
    if (!viewer || viewer.isDestroyed() || !icao || !isWanted) return
    const build = new MaskBuild(viewer, icao, capCells, holder)
    void build.run()
    return () => build.end()
  }, [viewer, icao, isWanted, capCells, holder])
  return holder
}

/**
 * The uniforms of `PAVEMENT_SNOW`. The texture is asked for in every frame, so the stage stays as it is when a mask comes
 * or goes, and CesiumJS's own white one stands in where there is none.
 *
 * @param frame - Reads the stage's frame
 */
export function pavementUniforms(scene: Cesium.Scene, pavement: PavementMaskHolder, frame: () => CloudFrame) {
  const { context } = scene as unknown as { context: { defaultTexture: object } }
  const toMask = new Cesium.Matrix4()
  return {
    u_pavementMask: () => pavement.drawn?.texture ?? context.defaultTexture,
    u_pavementBox: () => pavement.drawn?.box ?? Cesium.Cartesian4.ZERO,
    u_toPavement: () => {
      if (!pavement.drawn) return Cesium.Matrix4.IDENTITY
      Cesium.Matrix4.inverseTransformation(frame().fixedToEnu, toMask)
      return Cesium.Matrix4.multiplyTransformation(pavement.drawn.fixedToMask, toMask, toMask)
    },
  }
}
