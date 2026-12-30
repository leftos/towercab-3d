/**
 * Bookkeeping helpers for the pool of Cesium aircraft models.
 *
 * Pure functions over the pool's slot state and over a pooled model's update method, so the hook
 * and tests can reason about them without a viewer.
 */

/** Every nth update call a hidden finished model is still updated, to refresh its environment lighting. */
export const HIDDEN_MODEL_UPDATE_INTERVAL = 30

interface ModelEvent {
  addEventListener(listener: () => void): void
}

/** The part of Cesium.Model that skipUpdateWhileHidden reads and wraps. */
interface UpdatableModel {
  ready: boolean
  show: boolean
  update(frameState: unknown): void
  texturesReadyEvent?: ModelEvent
}

/**
 * Wraps a pooled model's update so a finished hidden model skips most frames.
 *
 * A model that is not ready, or whose textures are still uploading, is updated every call: Cesium
 * finishes loading both inside update, and raises texturesReadyEvent once the textures are up. A
 * ready textured hidden model is updated every HIDDEN_MODEL_UPDATE_INTERVAL calls so Cesium can
 * refresh its environment lighting when the sun or atmosphere changes; slot staggers the models
 * across the interval so a pool does not refresh them all on one frame. A shown model is updated
 * on every call, and hiding it again starts the interval afresh.
 */
export function skipUpdateWhileHidden(model: UpdatableModel, slot = 0): void {
  const original = model.update
  const phase = ((slot % HIDDEN_MODEL_UPDATE_INTERVAL) + HIDDEN_MODEL_UPDATE_INTERVAL) % HIDDEN_MODEL_UPDATE_INTERVAL
  let texturesReady = model.texturesReadyEvent === undefined
  model.texturesReadyEvent?.addEventListener(() => {
    texturesReady = true
  })
  let hiddenCalls = 0
  model.update = function updateIfVisible(this: UpdatableModel, frameState: unknown): void {
    if (!model.ready || model.show || !texturesReady) {
      hiddenCalls = 0
      original.call(this, frameState)
      return
    }
    hiddenCalls++
    if (hiddenCalls % HIDDEN_MODEL_UPDATE_INTERVAL === phase) {
      original.call(this, frameState)
    }
  }
}

/** How a model is drawn: its own yaw offset in degrees and its scale per model-frame axis. */
export interface ModelPlacement {
  rotationOffset: number
  scale: { x: number; y: number; z: number }
}

/** The placement of the model every slot of the pool starts with. */
export const POOL_START_PLACEMENT: ModelPlacement = { rotationOffset: 0, scale: { x: 1, y: 1, z: 1 } }

/**
 * The placement to draw a slot's model with. The slot keeps the model it has while the wanted one is
 * being converted or loaded, or after its load failed, and that model is drawn as it was last drawn.
 *
 * @param slot - The wanted model's placement and URL ('' while it is being converted), the slot's URL
 *   and whether it is loading, and as recorded what the model in the slot was last drawn with, or else loaded for
 * @returns The wanted placement once the slot holds the wanted model, else the recorded one, or
 *   POOL_START_PLACEMENT when none is recorded
 */
export function drawnPlacement(slot: {
  wanted: ModelPlacement
  wantedUrl: string
  slotUrl: string | undefined
  loading: boolean
  recorded: ModelPlacement | undefined
}): ModelPlacement {
  const holdsWanted = slot.wantedUrl !== '' && slot.slotUrl === slot.wantedUrl && !slot.loading
  return holdsWanted ? slot.wanted : (slot.recorded ?? POOL_START_PLACEMENT)
}

/** What a slot holds or is loading: the model URL and whether it is a FSLTL/custom VMR model. */
export interface SlotModel {
  url: string | undefined
  isFsltl: boolean | undefined
}

/** The pool's per-slot bookkeeping, the hook's refs seen through one interface. */
export interface PoolBookkeeping {
  /** Pool slot index → assigned callsign, null while free. */
  assignments: Map<number, string | null>
  /** Callsign → pool slot index. */
  callsignToSlot: Map<string, number>
  /** Free slot indices, in the order they became free. */
  available: Set<number>
  /** Pool slot index → URL of the model the slot holds or is loading. */
  urls: Map<number, string>
  /** Pool slot index → whether that model is a FSLTL/custom VMR model; absent when not. */
  fsltl: Map<number, boolean>
  /** Pool slot indices with a model load in flight. */
  loading: Set<number>
}

/**
 * The slot to give an aircraft wanting wantedUrl: a free slot that already holds that URL (no
 * load needed), else the first free slot in iteration order, else null. An empty wantedUrl (a
 * conversion is pending) matches no slot.
 */
export function choosePoolSlot(
  available: Iterable<number>,
  slotUrls: ReadonlyMap<number, string>,
  wantedUrl: string,
): number | null {
  let first: number | null = null
  for (const slot of available) {
    if (first === null) first = slot
    if (wantedUrl !== '' && slotUrls.get(slot) === wantedUrl) return slot
  }
  return first
}

/** Whether a slot whose model is currentUrl should start loading wantedUrl. */
export function slotNeedsLoad(currentUrl: string | undefined, wantedUrl: string, loading: boolean): boolean {
  return wantedUrl !== '' && currentUrl !== wantedUrl && !loading
}

/**
 * Releases a departing aircraft's slot back to the free set. The slot keeps its URL and its FSLTL
 * flag: both describe the model still in the slot, which the outline pass reads and a reuse of the
 * slot relies on.
 */
export function releasePoolSlot(slot: number, callsign: string, bookkeeping: PoolBookkeeping): void {
  bookkeeping.assignments.set(slot, null)
  bookkeeping.callsignToSlot.delete(callsign)
  bookkeeping.available.add(slot)
}

/** Starts loading wantedUrl on a slot, returning what the slot recorded before so a failure can restore it. */
export function beginSlotLoad(
  slot: number,
  wantedUrl: string,
  isFsltl: boolean,
  bookkeeping: PoolBookkeeping,
): SlotModel {
  const previous: SlotModel = { url: bookkeeping.urls.get(slot), isFsltl: bookkeeping.fsltl.get(slot) }
  bookkeeping.loading.add(slot)
  bookkeeping.urls.set(slot, wantedUrl)
  bookkeeping.fsltl.set(slot, isFsltl)
  return previous
}

/**
 * Ends a failed load on a slot: its URL goes back to the model the slot held before the load
 * started unless a pool-wide event emptied it meanwhile (it stays '' then), its FSLTL flag goes
 * back to the model the slot still holds either way, and the slot is no longer loading.
 */
export function restoreSlotAfterFailedLoad(
  slot: number,
  previous: SlotModel,
  loadUrl: string,
  bookkeeping: PoolBookkeeping,
): void {
  bookkeeping.loading.delete(slot)
  if (bookkeeping.urls.get(slot) === loadUrl) restoreEntry(bookkeeping.urls, slot, previous.url)
  restoreEntry(bookkeeping.fsltl, slot, previous.isFsltl)
}

function restoreEntry<T>(map: Map<number, T>, slot: number, value: T | undefined): void {
  if (value === undefined) {
    map.delete(slot)
  } else {
    map.set(slot, value)
  }
}
