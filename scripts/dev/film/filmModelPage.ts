/**
 * Page functions that tell whether the models of the scene and of the aircraft have loaded, and which of them never
 * will. Each is sent to the page as its own text, so it may use nothing of this module but other functions of the lists
 * filmScript sends.
 */

import { filmWaitFor } from './filmTake.ts'

/** Whether a model is drawn without its textures for now: CesiumJS calls it ready before they have come in. */
export function filmLacksTextures(model: any): boolean {
  return Boolean(model.incrementallyLoadTextures) && model._texturesLoaded === false
}

/**
 * What a model that failed after its glTF was read looks like, or null for one that did not fail. CesiumJS leaves such
 * a model unready or without its textures for good, and tells of it only in the state of its loader: 7 is failed and 8
 * unloaded, which follows a failure.
 */
export function filmModelFault(model: any): string | null {
  const { _loader: loader, incrementallyLoadTextures: isInParts } = model
  const isDead = loader?._state >= 7
  const hasNoTextures = isDead || loader?._textureState === 7
  if (model.ready === true) return filmLacksTextures(model) && hasNoTextures ? 'failed in part and is drawn without its textures' : null
  // One whose parts are all read becomes ready with the next frame, whatever its loader does.
  if (model._resourcesLoaded) return null
  return isDead || (!isInParts && hasNoTextures) ? 'failed to load and is not drawn' : null
}

/**
 * Whether every model shown in the scene has loaded, its textures too, or failed for good; Cesium counts models in none
 * of its own figures.
 */
export function filmModelsLoaded(item: any, Model: any): boolean {
  if (!item || item.show === false) return true
  if (typeof item.length === 'number' && typeof item.get === 'function') {
    for (let index = 0; index < item.length; index++) if (!filmModelsLoaded(item.get(index), Model)) return false
    return true
  }
  if (!(item instanceof Model) || filmModelFault(item)) return true
  return item.ready === true && !filmLacksTextures(item)
}

/** What the app's test hook tells of its aircraft models; an older build, which tells nothing, holds nothing up. */
export function filmAircraftLoads({ aircraft }: any): { loads: number; isPoolReady: boolean; retries: string[]; isKnown: boolean } {
  const { modelLoads, modelPoolReady, modelRetries } = aircraft ?? {}
  if (!modelLoads || !modelPoolReady || !modelRetries) return { loads: 0, isPoolReady: true, retries: [], isKnown: false }
  return { loads: modelLoads(), isPoolReady: modelPoolReady(), retries: modelRetries(), isKnown: true }
}

/** Whether every aircraft shown wears its own model: the app draws none before its pool is there, and then a stand-in. */
export function filmAircraftLoaded({ app, scene, helpers }: any): boolean {
  const { loads, isPoolReady } = filmAircraftLoads(app)
  return isPoolReady && loads === 0 && filmModelsLoaded(scene.primitives, helpers.Model)
}

/** Waits until a check holds after three draws in a row; false when it does not within the time. */
export async function filmHoldsDrawn(film: any, check: () => boolean, maxMs: number): Promise<boolean> {
  const { rt } = film
  let inARow = 0
  const off = rt.scene.postRender.addEventListener(() => {
    inARow = check() ? inARow + 1 : 0
  })
  try {
    return await filmWaitFor(film, () => inARow >= 3, maxMs, rt.pause)
  } finally {
    off()
  }
}

/** Waits until every aircraft wears its own model; only a drawn frame asks for one. */
export async function filmHoldAircraft(film: any, hungMs: number): Promise<void> {
  const { rt } = film
  if (await filmHoldsDrawn(film, () => filmAircraftLoaded(rt), hungMs)) return
  const { loads, isPoolReady } = filmAircraftLoads(rt.app)
  const left = isPoolReady ? `${loads} load(s) under way` : 'the pool they are drawn from is not ready'
  throw new Error(`hung: the aircraft models had not loaded after ${Math.round(hungMs / 1000)} s, ${left}`)
}

/**
 * Waits until every aircraft wears its own model. The app asks on every frame for a model that failed: such a one is
 * given `retryMs` once in a run, and holds nothing up after that.
 */
export async function filmAwaitAircraft(film: any, hungMs: number, retryMs: number): Promise<void> {
  await filmHoldAircraft(film, hungMs)
  // Those of the last drawn frame: between two frames a failed load may not have been asked for again yet.
  let left: string[] = []
  const hasNoRetry = (): boolean => {
    left = filmAircraftLoads(film.rt.app).retries.filter((key) => !film.waitedOut.has(key))
    return left.length === 0 && filmAircraftLoaded(film.rt)
  }
  if (!(await filmHoldsDrawn(film, hasNoRetry, retryMs))) {
    for (const key of left) film.waitedOut.add(key)
    await filmHoldAircraft(film, hungMs)
  }
  // What came through at a later try is no failure of the take.
  for (const [at, { key }] of film.notes) if (key && !film.waitedOut.has(key)) film.notes.delete(at)
}

/**
 * A model's file and its folder, without what follows them in the address, which may hold a key. An asset address of the
 * app has the separators of its path encoded.
 */
export function filmModelFile(url: unknown): string {
  const text = String(url)
  if (/^(data|blob):/.test(text)) return 'a model with no file'
  const path = text.split(/[?#]/)[0].replace(/^[a-z][a-z+.-]+:\/\/[^/]*/i, '')
  const parts = path.split(/\/|\\|%2f|%5c/i).filter((part) => part !== '' && part !== '.')
  return parts.slice(-2).join('/') || 'a model with no name'
}

/** The models shown in the scene that failed for good. */
export function filmFailedModels(item: any, Model: any): any[] {
  if (!item || item.show === false) return []
  if (typeof item.length === 'number' && typeof item.get === 'function') {
    return Array.from({ length: item.length }, (_, index) => filmFailedModels(item.get(index), Model)).flat()
  }
  return item instanceof Model && filmModelFault(item) ? [item] : []
}

/** Notes, once per address, the models of this frame that failed; `filmTakeNotes` gives and forgets the notes. */
export function filmNoteModels(film: any): void {
  const { app, scene, helpers } = film.rt
  // Kept by the whole address, so that two files of one name are two notes; without its query, which stays in the page.
  const note = (url: unknown, what: unknown, key: string | null): void => {
    const file = filmModelFile(url)
    const at = /^(data|blob):/.test(String(url)) ? file : String(url).split(/[?#]/)[0]
    if (!film.notes.has(at)) film.notes.set(at, { text: `${file} ${what}`, key })
  }
  for (const model of filmFailedModels(scene.primitives, helpers.Model)) note(model._resource?.url, filmModelFault(model), null)
  const { retries, isKnown } = filmAircraftLoads(app)
  if (!isKnown) note('the app', 'is an older build that does not tell whether aircraft models load: one may show another model', null)
  const faults: Record<string, string> = {
    model: 'did not load, so its aircraft show another model',
    ground: 'gave no height over the ground, so its aircraft stand at a guessed one',
  }
  for (const key of retries) {
    const kind = key.slice(0, key.indexOf(' '))
    note(key.slice(kind.length + 1), faults[kind], key)
  }
}

/** The notes since the last call. */
export function filmTakeNotes(film: any): { file: string; text: string }[] {
  const notes = [...film.notes].map(([file, { text }]: [string, { text: string }]) => ({ file, text }))
  film.notes.clear()
  return notes
}

/** Every function of this module, as the page needs them. */
export const MODEL_FUNCTIONS = [
  filmLacksTextures,
  filmModelFault,
  filmModelsLoaded,
  filmAircraftLoads,
  filmAircraftLoaded,
  filmHoldsDrawn,
  filmHoldAircraft,
  filmAwaitAircraft,
  filmModelFile,
  filmFailedModels,
  filmNoteModels,
  filmTakeNotes,
]
