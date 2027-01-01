/**
 * The models the pushback tugs are drawn with: a fixed number of slots, each filled when a tug first needs it and then
 * reused. Which of them shows, and where, is the caller's.
 */

import * as Cesium from 'cesium'
import { choosePoolSlot, skipUpdateWhileHidden } from '@/utils/aircraft/modelPool'
import type { TugKind } from '@/utils/aircraft/pushbackTug'
import { keepSkyAboveEllipsoid, neutralEnvironmentMapOptions } from '@/utils/environmentMap'
import { markFlashingMaterial } from '@/utils/lampFlash'
import { TUG_MOVING_NODES, type TugNodePoses } from '@/utils/tugModel'

/** How many tugs a window draws at most */
export const TUG_POOL_SIZE = 24

/** The address of each kind's model, relative to the page */
export const TUG_MODEL_URLS: Readonly<Record<TugKind, string>> = {
  towBar: './tug-towbar.glb',
  towbarless: './tug-towbarless.glb',
}

/** The glTF material of a tug's beacon */
const TUG_BEACON_MATERIAL = 'beacon'

/** Counts a load until it settles; the promise gives whether it loaded what the key names */
export type TrackLoad = (key: string, load: Promise<boolean>) => void

/**
 * Writes the poses of the nodes that move into a tug's model.
 *
 * Args:
 *   model: The model, ready.
 *   kind: Which of the two it is.
 *   poses: The poses, which the model copies.
 */
export function poseTugNodes(model: Cesium.Model, kind: TugKind, poses: TugNodePoses): void {
  for (const name of TUG_MOVING_NODES[kind]) {
    const node = model.getNode(name) as Cesium.ModelNode | undefined
    if (!node) throw new Error(`${TUG_MODEL_URLS[kind]} has no node ${name}`)
    node.matrix = poses[name]
  }
}

/** The slots of one viewer's tugs */
export class TugPool {
  private readonly viewer: Cesium.Viewer
  private readonly trackLoad: TrackLoad
  /** The slots no aircraft has, in the order they became free */
  private readonly free = new Set(Array.from({ length: TUG_POOL_SIZE }, (_, slot) => slot))
  private readonly slotOf = new Map<string, number>()
  /** The address of the model each slot holds or is loading */
  private readonly urls = new Map<number, string>()
  private readonly models = new Map<number, Cesium.Model>()
  /** The load under way in each slot; one that lands and is no longer here came too late */
  private readonly loads = new Map<number, symbol>()
  /** The aircraft whose load failed in the push they are in */
  private readonly refused = new Set<string>()
  private readonly loggedUrls = new Set<string>()
  /** The addresses of the models found to have no beacon */
  private readonly withoutBeacon = new Set<string>()
  private readonly shader: Cesium.CustomShader
  private isGone = false

  /** The shader is the one every model draws with; the caller destroys it, after the pool. */
  constructor(viewer: Cesium.Viewer, trackLoad: TrackLoad, shader: Cesium.CustomShader) {
    this.viewer = viewer
    this.trackLoad = trackLoad
    this.shader = shader
  }

  /**
   * The model of an aircraft's tug, which it keeps until it is released.
   *
   * Args:
   *   callsign: The aircraft.
   *   kind: The tug it has.
   *
   * Returns:
   *   The model, hidden if the aircraft has only now got it, or null while it loads, after its load failed and while no
   *   slot is free.
   */
  modelFor(callsign: string, kind: TugKind): Cesium.Model | null {
    const url = TUG_MODEL_URLS[kind]
    const held = this.slotOf.get(callsign)
    if (held !== undefined && this.urls.get(held) !== url) this.release(callsign)
    const slot = this.slotOf.get(callsign) ?? this.takeSlot(callsign, url)
    const model = slot === null ? undefined : this.models.get(slot)
    return model?.ready ? model : null
  }

  /** Hides an aircraft's tug and frees its slot, which keeps its model */
  release(callsign: string): void {
    const slot = this.slotOf.get(callsign)
    if (slot === undefined) return
    const model = this.models.get(slot)
    if (model) model.show = false
    this.slotOf.delete(callsign)
    this.free.add(slot)
  }

  /** Releases every aircraft but those the collection has */
  keepOnly(callsigns: { has: (callsign: string) => boolean }): void {
    for (const callsign of this.slotOf.keys()) if (!callsigns.has(callsign)) this.release(callsign)
  }

  /** Lets an aircraft whose load failed ask for a model again: its push is over */
  endPush(callsign: string): void {
    this.refused.delete(callsign)
  }

  /** Removes every model from the scene; a load still under way adds none. The pool is of no use afterwards. */
  destroy(): void {
    this.isGone = true
    for (const slot of [...this.models.keys()]) this.removeModel(slot)
    this.slotOf.clear()
    this.urls.clear()
    this.loads.clear()
  }

  private takeSlot(callsign: string, url: string): number | null {
    const slot = choosePoolSlot(this.free, this.urls, url)
    if (slot === null) return null
    if (this.urls.get(slot) !== url) {
      if (this.refused.has(callsign)) return null
      this.load(slot, url)
    }
    this.free.delete(slot)
    this.slotOf.set(callsign, slot)
    return slot
  }

  /** Loads a model into a slot, in place of the one it holds */
  private load(slot: number, url: string): void {
    this.removeModel(slot)
    const ticket = Symbol(url)
    this.urls.set(slot, url)
    this.loads.set(slot, ticket)
    const loaded = Cesium.Model.fromGltfAsync({
      url,
      show: false,
      shadows: Cesium.ShadowMode.ENABLED,
      colorBlendMode: Cesium.ColorBlendMode.MIX,
      environmentMapOptions: neutralEnvironmentMapOptions(),
      customShader: this.shader,
      gltfCallback: (gltf) => this.markBeacon(gltf, url),
    })
      .then((model) => this.land(slot, ticket, model))
      .catch((error: unknown) => this.fail(slot, ticket, error))
    this.trackLoad(`model ${url}`, loaded)
  }

  private markBeacon(gltf: object, url: string): void {
    if (markFlashingMaterial(gltf, TUG_BEACON_MATERIAL) || this.withoutBeacon.has(url)) return
    this.withoutBeacon.add(url)
    console.warn(`[Tugs] ${url} has no material "${TUG_BEACON_MATERIAL}" that gives light; its beacon will not flash`)
  }

  private land(slot: number, ticket: symbol, model: Cesium.Model): boolean {
    if (!this.isAwaited(slot, ticket)) {
      model.destroy()
      return true
    }
    skipUpdateWhileHidden(model, slot)
    keepSkyAboveEllipsoid(model)
    this.viewer.scene.primitives.add(model)
    this.models.set(slot, model)
    this.loads.delete(slot)
    this.loggedUrls.delete(this.urls.get(slot) ?? '')
    return true
  }

  private fail(slot: number, ticket: symbol, error: unknown): boolean {
    if (!this.isAwaited(slot, ticket)) return false
    const url = this.urls.get(slot) ?? ''
    if (!this.loggedUrls.has(url)) {
      this.loggedUrls.add(url)
      console.warn(`[Tugs] Failed to load ${url}:`, error)
    }
    this.loads.delete(slot)
    this.urls.delete(slot)
    for (const [callsign, held] of this.slotOf) {
      if (held !== slot) continue
      this.refused.add(callsign)
      this.release(callsign)
    }
    return false
  }

  private isAwaited(slot: number, ticket: symbol): boolean {
    return !this.isGone && !this.viewer.isDestroyed() && this.loads.get(slot) === ticket
  }

  private removeModel(slot: number): void {
    const model = this.models.get(slot)
    this.models.delete(slot)
    // A destroyed viewer has destroyed what was in its scene
    if (model && !this.viewer.isDestroyed()) this.viewer.scene.primitives.remove(model)
  }
}
