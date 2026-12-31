/**
 * Page functions that keep a person's app and put it back, and the driver behind window.__film. Each is sent
 * to the page as its own text, so it may use nothing of this module but other functions of the lists
 * filmScript sends.
 */

import { collectLog } from '../stills/browser.ts'
import { PAGE_FUNCTIONS, pageDriver, pageSetHideUi } from '../stills/page.ts'
import { SETTINGS_SETTERS } from '../stills/plan.ts'
import { PATH_FUNCTIONS, pathGap } from './filmPath.ts'
import {
  filmCheckReplay,
  filmLoadReplay,
  filmUnloadReplay,
  REPLAY_FUNCTIONS,
} from './filmReplay.ts'
import { filmRelight, LIGHT_FUNCTIONS } from './filmLightPage.ts'
import { filmAwaitAircraft, filmNoteModels, filmTakeNotes, MODEL_FUNCTIONS } from './filmModelPage.ts'
import { filmEndRender, filmRenderFrame, filmStartRender, RENDER_FUNCTIONS } from './filmRenderPage.ts'
import {
  filmAddJob,
  filmArrive,
  filmFail,
  filmHold,
  filmHoldProblem,
  filmListen,
  filmRehearse,
  filmRestoreFov,
  filmRunTake,
  filmState,
  filmStormProblem,
  filmUnlisten,
  filmViewerIo,
  filmWaitFor,
  filmWaitJobs,
  TAKE_FUNCTIONS,
} from './filmTake.ts'

/** Whether a field of the settings holds a secret by its name; such a text never leaves the page. */
export function filmIsSecret(name: string): boolean {
  return /token|key$|secret|password/i.test(name)
}

/** The marked form of a value JSON would lose or that must stay in the page, or null for any other. */
export function filmPackMarked(value: any, name: string): any {
  if (value === undefined) return { $film: 'undefined' }
  if (typeof value === 'number' && !Number.isFinite(value)) return { $film: 'number', value: String(value) }
  if (typeof value === 'string' && filmIsSecret(name)) return { $film: 'secret' }
  if (typeof value === 'function') throw new Error(`cannot keep "${name}": it is a function`)
  if (value instanceof Map) return { $film: 'map', value: [...value].map(([key, item]) => [key, filmPack(item, String(key))]) }
  return null
}

/** A value as plain JSON that filmUnpack turns back into the same value. */
export function filmPack(value: any, name: string): any {
  const marked = filmPackMarked(value, name)
  if (marked) return marked
  if (Array.isArray(value)) return value.map((item) => filmPack(item, name))
  if (value === null || typeof value !== 'object') return value
  return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, filmPack(item, key)]))
}

/** The value filmPack was given; a secret is taken from the same place of `now`. */
export function filmUnpack(value: any, now: any): any {
  if (value === null || typeof value !== 'object') return value
  if (Array.isArray(value)) return value.map((item, index) => filmUnpack(item, now?.[index]))
  if (value.$film === 'undefined') return undefined
  if (value.$film === 'number') return Number(value.value)
  if (value.$film === 'secret') return now
  if (value.$film === 'map') return new Map(value.value.map(([key, item]: any[]) => [key, filmUnpack(item, undefined)]))
  return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, filmUnpack(item, now?.[key])]))
}

/** The weather refresh that runs in the app: for its airport, the nearest station or the camera's place. */
export function filmRefreshMode(weather: any): string | null {
  if (weather.refreshIntervalId === null) return null
  if (weather.useNearestMetar) return 'nearest'
  return weather.useInterpolation ? 'interpolated' : 'airport'
}

/** Holds the snow and water found on the ground for the whole run, but for a take with ground of its own. */
export function filmHoldSnow(rt: any): void {
  const found = rt.app.groundSnow.state()
  rt.state.foundGround = found
  if (found) rt.app.groundSnow.hold(found)
}

/**
 * Remembers what a run changes in the app and a person wants back.
 *
 * @returns The same as plain JSON, for `accept` in a page that was loaded anew
 */
export async function filmKeep(film: any): Promise<any> {
  const { rt } = film
  const settings: any = {}
  for (const group of Object.keys(rt.setters)) settings[group] = rt.settings.getState()[group]
  const weather: any = {}
  const now = rt.weather.getState()
  for (const key of Object.keys(rt.state.weatherBaseline)) weather[key] = now[key]
  Object.assign(weather, { useNearestMetar: now.useNearestMetar, isDebugOverriding: now.isDebugOverriding, groundState: now.groundState })
  const stage = rt.app.stores.weatherStage.getState()
  const { viewports, activeViewportId, cameraAtSelection } = rt.viewport.getState()
  const { currentAirport, isAirportSelectorOpen } = rt.airports.getState()
  const globalSettings = film.rt.app.stores.globalSettings
  film.kept = {
    settings,
    weather,
    refresh: filmRefreshMode(now),
    hold: { camera: stage.cameraOverride, testAircraft: stage.testAircraft },
    wetness: rt.app.wetGround.state().held,
    snow: now.heldGroundState,
    savedViews: rt.viewport.persist.getOptions().partialize(rt.viewport.getState()),
    liveViews: { viewports, activeViewportId, cameraAtSelection },
    fov: rt.app.viewer.camera.frustum.fov,
    pose: film.io.read(),
    airport: currentAirport?.icao ?? null,
    isAirportSelectorOpen,
    recentAirports: globalSettings.getState().airports.recentAirports,
    display: { ...globalSettings.getState().display },
  }
  return filmPack(film.kept, '')
}

/** Takes over what `keep` gave in the page as it was before it was loaded anew. */
export function filmAccept(film: any, packed: any): void {
  film.kept = filmUnpack(packed, { settings: film.rt.settings.getState() })
}

/** Runs every part in order, also after one fails; returns what could not be put back and why. */
export async function filmRunParts(parts: { name: string; run: () => unknown }[]): Promise<string[]> {
  const problems: string[] = []
  for (const part of parts) {
    try {
      await part.run()
    } catch (error: any) {
      problems.push(`${part.name}: ${error?.message ?? String(error)}`)
    }
  }
  return problems
}

/** Keeps the app from changing the airport by itself, which the start-up state every take goes back to would let it. */
export function filmHoldAirport(rt: any): void {
  rt.settingsBackup.camera = { ...rt.settingsBackup.camera, enableAutoAirportSwitch: false }
  rt.settings.getState().updateCameraSettings({ enableAutoAirportSwitch: false })
}

/** The settings as kept, but for the airport switch: it stays off until the camera stands at the kept airport. */
export function filmRestoreSettings(film: any): void {
  const { settings } = film.kept
  film.rt.settings.setState({ ...settings, camera: { ...settings.camera, enableAutoAirportSwitch: false } })
}

/** Picks the kept airport, or none, once a flight has landed: the app takes no notice of a change during one. */
export async function filmRestoreAirport(film: any): Promise<void> {
  const { rt, kept } = film
  const store = rt.airports
  if ((store.getState().currentAirport?.icao ?? null) !== kept.airport) {
    // The app takes off a moment after an airport is picked.
    await film.sleep(500)
    await filmWaitFor(film, () => rt.viewport.getState().mainFlight === null, 15000, film.sleep)
    if (kept.airport) store.getState().selectAirport(kept.airport)
    else store.getState().deselectAirport()
    film.isFlyingOut = kept.airport === null
  }
  store.setState({ isAirportSelectorOpen: kept.isAirportSelectorOpen })
  const globalSettings = film.rt.app.stores.globalSettings
  await globalSettings.getState().updateAirports({ recentAirports: kept.recentAirports })
  filmRestoreViews(film)
}

/** The live views first: writing them makes the app save them over the airport's saved ones. */
export function filmRestoreViews(film: any): void {
  film.rt.viewport.setState(film.kept.liveViews)
  film.rt.viewport.setState(film.kept.savedViews)
}

/** Whether the app's camera has stopped moving; a flight out to the globe shows only in the camera and its height. */
export function filmIsAtRest(film: any, before: any): boolean {
  const { viewport, scene } = film.rt
  const { mainFlight, getActiveCameraState } = viewport.getState()
  if (mainFlight !== null || !scene.globe.tilesLoaded) return false
  if (film.kept.airport !== null || getActiveCameraState().followingCallsign !== null) return true
  const { height } = film.rt.app.viewer.camera.positionCartographic
  if (film.isFlyingOut && Math.abs(height / film.globeHeight - 1) > 0.05) return false
  return pathGap(before, film.io.read()).metres < 1
}

/**
 * Makes the app place its camera again, and writes the views and the field of view once the flight to the kept
 * airport has landed and its terrain has loaded: both write into the views as long as they last. The precipitation
 * is written once more at the end, since a jump of the camera makes the app hold a storm back until then.
 */
export async function filmRestoreCamera(film: any): Promise<void> {
  const { viewport, app, weather } = film.rt
  const { kept } = film
  film.globeHeight = film.rt.helpers.globeViewHeight
  viewport.getState().refreshCamera()
  const end = film.now() + 30000
  let movedAt = film.now()
  while (film.now() - movedAt < 3000 && film.now() < end) {
    const before = film.io.read()
    await film.sleep(100)
    if (!filmIsAtRest(film, before)) movedAt = film.now()
  }
  const hasRested = film.now() - movedAt >= 3000
  filmRestoreViews(film)
  const isFree = kept.airport === null && viewport.getState().getActiveCameraState().followingCallsign === null
  if (isFree) film.io.write({ ...kept.pose, fov: null })
  await film.sleep(200)
  app.viewer.camera.frustum.fov = kept.fov
  weather.setState({ precipitation: { ...kept.weather.precipitation } })
  if (!hasRested) throw new Error('its flight or the terrain had not come to rest after 30 s and may still change the views')
}

/** Starts the weather refresh that ran in the app, or none. */
export function filmRestoreRefresh(film: any): void {
  const { refresh, airport } = film.kept
  const store = film.rt.weather.getState()
  store.stopAutoRefresh()
  if (refresh === 'nearest') store.startNearestAutoRefresh()
  if (refresh === 'interpolated') store.startInterpolatedAutoRefresh()
  if (refresh === 'airport' && airport) store.startAutoRefresh(airport)
}

/** Writes the weather back once the report the app loads for its airport has come in, and starts its refresh again. */
export async function filmRestoreWeather(film: any): Promise<void> {
  const { rt } = film
  await film.sleep(500)
  const hasLoaded = await filmWaitFor(film, () => !rt.weather.getState().isLoading, 15000, film.sleep)
  filmRestoreRefresh(film)
  rt.weather.setState(film.kept.weather)
  if (!hasLoaded) throw new Error('a report was still loading after 15 s and may write over it')
}

/** Turns the airport switch back to what it was, now that the camera stands where it was. */
export async function filmRestoreSwitch(film: any): Promise<void> {
  film.rt.settings.setState({ camera: film.kept.settings.camera })
  await film.sleep(500)
}

/** Throws when the app does not stand at the kept airport, or is on its way to one. */
export async function filmCheckAirport(film: any): Promise<void> {
  const { rt, kept } = film
  const icao = rt.airports.getState().currentAirport?.icao ?? null
  if (icao !== kept.airport) throw new Error(`${icao ?? 'none'} instead of ${kept.airport ?? 'none'}`)
  if (rt.viewport.getState().mainFlight !== null) throw new Error('the camera is still on a flight')
}

export function filmRestoreClock(film: any): void {
  if (film.kept.settings.cesium.timeMode !== 'real') return
  const { clock } = film.rt.app.viewer
  clock.currentTime = clock.currentTime.constructor.now()
  clock.shouldAnimate = true
}

/** What a put-back does, in order; without a kept state, only what the script itself added goes. */
export function filmParts(film: any): { name: string; run: () => unknown }[] {
  const { rt, kept } = film
  const added = [
    { name: 'the slate', run: () => rt.doc.getElementById('tc3d-film-slate')?.remove() },
    { name: 'the hidden panels', run: () => pageSetHideUi(rt, false) },
    { name: 'the camera listener', run: () => filmUnlisten(film) },
    { name: 'the field of view', run: () => filmRestoreFov(film) },
    { name: 'the replay', run: () => filmUnloadReplay(film) },
    { name: 'the terrain listener', run: () => rt.unwatchTerrain() },
    { name: 'the page log', run: () => rt.win.__stillsLogOff?.() },
  ]
  if (!kept) return added
  return [
    ...added,
    { name: 'the replay shown before', run: () => filmCheckReplay(film) },
    { name: 'the camera hold', run: () => rt.app.weatherStage.set(kept.hold) },
    { name: 'the settings', run: () => filmRestoreSettings(film) },
    { name: 'the datablock settings', run: () => rt.app.stores.globalSettings.setState({ display: kept.display }) },
    { name: 'the airport and its views', run: () => filmRestoreAirport(film) },
    { name: 'the weather', run: () => filmRestoreWeather(film) },
    { name: 'the wet-ground hold', run: () => rt.app.wetGround.hold(kept.wetness) },
    { name: 'the ground-snow hold', run: () => rt.app.groundSnow.hold(kept.snow) },
    { name: 'the clock', run: () => filmRestoreClock(film) },
    { name: 'the camera', run: () => filmRestoreCamera(film) },
    { name: 'the airport switch', run: () => filmRestoreSwitch(film) },
    { name: 'the airport', run: () => filmCheckAirport(film) },
  ]
}

/** Waits until neither the plan's code nor a call of the script runs; returns the names of what still does. */
export async function filmQuiet(film: any): Promise<string[]> {
  const stuck = await filmWaitJobs(film)
  await filmWaitFor(film, () => film.calls.size === 0, 12000, film.sleep)
  return [...stuck, ...[...film.calls].map(({ name }: any) => `the page call "${name}"`)]
}

/** Ends the take before, waits until nothing of it runs and gives the camera free; returns what still runs. */
export async function filmLeave(film: any): Promise<string[]> {
  if (film.play) filmFail(film, film.play, new Error('the take was ended'))
  film.endTake()
  const stuck = await filmQuiet(film)
  if (film.stopped) return stuck
  film.renewTake()
  filmUnlisten(film)
  filmRestoreFov(film)
  filmUnloadReplay(film)
  film.cues = []
  return stuck
}

/** Stops the run for good and waits until nothing of it runs; returns what still does. A second call waits with the first. */
export function filmStop(film: any): Promise<string[]> {
  film.stopping ??= (async () => {
    film.stopped = true
    if (film.play) filmFail(film, film.play, new Error('the run was stopped'))
    film.endTake()
    return filmQuiet(film)
  })()
  return film.stopping
}

/** Stops the run and puts the app back; a second call gets the first's answer. */
export function filmPutBack(film: any): Promise<string[]> {
  film.puttingBack ??= filmStop(film).then(() => filmRunParts(filmParts(film)))
  return film.puttingBack
}

/** Makes every call to a set of functions one that a stop refuses, ends and waits for. */
export function filmTracked(film: any, functions: any): any {
  const tracked: any = {}
  for (const name of Object.keys(functions)) {
    tracked[name] = async (...args: any[]) => {
      if (film.stopped) throw new Error('the run was stopped')
      const call = { name }
      film.calls.add(call)
      try {
        return await functions[name](...args)
      } finally {
        film.calls.delete(call)
      }
    }
  }
  return tracked
}

/** The state behind window.__film, whose waits a stop or the end of a take cuts short. */
export function filmCreate(rt: any): any {
  const now = (): number => Date.now()
  const film: any = { ...filmState(filmViewerIo(rt)), rt, now, sleep: rt.pause, calls: new Set() }
  Object.assign(film, { cues: [], kept: null, ownFov: null, off: null, stopped: false, isFlyingOut: false, hasReplay: false, replayBefore: null })
  Object.assign(film, { notes: new Map(), waitedOut: new Set(), watchModels: () => filmNoteModels(film) })
  film.renewTake = (): void => {
    film.takeEnd = new Promise((_, reject) => {
      film.endTake = (): void => reject(new Error(film.stopped ? 'the run was stopped' : 'the take was ended'))
    })
    film.takeEnd.catch(() => {})
  }
  film.renewTake()
  rt.pause = (ms: number) => Promise.race([film.sleep(ms), film.takeEnd])
  return film
}

/** Puts the stills helpers on window.__stills and the film's own, under the run's id, on window.__film. */
export function filmDriver(setters: Record<string, string>, runId: string): void {
  const win = globalThis as any
  if (win.__film) throw new Error('a film run before this one did not put the app back; reload the app first')
  const film = filmCreate(pageDriver(setters))
  const { setState, ...stills } = win.__stills
  const setTake = (view: any, expected: any): any => {
    filmHoldAirport(film.rt)
    return setState(view, expected)
  }
  win.__stills = filmTracked(film, { ...stills, setState: setTake })
  win.__film = {
    runId,
    ...filmTracked(film, {
      keep: async () => {
        const kept = await filmKeep(film)
        filmHoldSnow(film.rt)
        return kept
      },
      accept: (packed: any) => filmAccept(film, packed),
      arrive: (view: any, expected: any) => filmArrive(film, view, expected),
      loadReplay: (data: any) => filmLoadReplay(film, data),
      hold: (take: any, share: number, view: any, expected: any) => filmHold(film, take, share, view, expected),
      stormProblem: (view: any) => filmStormProblem(film, view),
      listen: () => filmListen(film),
      awaitAircraft: (hungMs: number, retryMs: number) => filmAwaitAircraft(film, hungMs, retryMs),
      takeNotes: () => filmTakeNotes(film),
      relight: (hungMs: number) => filmRelight(film, hungMs),
      holdProblem: () => filmHoldProblem(film),
      rehearse: () => filmRehearse(film),
      run: (view: any, expected: any) => filmRunTake(film, view, expected, true),
      startRender: (view: any, expected: any, fps: number) => filmStartRender(film, view, expected, fps),
      renderFrame: (hungMs: number) => filmRenderFrame(film, hungMs),
      endRender: () => filmEndRender(film),
    }),
    prepare: async (run: () => unknown) => {
      const work = (async () => run())()
      filmAddJob(film, 'prepare', work)
      await work
    },
    addCue: (at: number, run: () => unknown) => {
      film.cues.push({ at, run })
    },
    releaseCamera: () => {
      film.released = true
    },
    leave: () => filmLeave(film),
    stop: () => filmStop(film),
    putBack: () => filmPutBack(film),
  }
}

const FILM_FUNCTIONS = [
  filmIsSecret,
  filmPackMarked,
  filmPack,
  filmUnpack,
  filmRefreshMode,
  filmHoldSnow,
  filmKeep,
  filmAccept,
  filmRunParts,
  filmHoldAirport,
  filmRestoreSettings,
  filmRestoreAirport,
  filmRestoreViews,
  filmIsAtRest,
  filmRestoreCamera,
  filmRestoreRefresh,
  filmRestoreWeather,
  filmRestoreSwitch,
  filmCheckAirport,
  filmRestoreClock,
  filmParts,
  filmQuiet,
  filmLeave,
  filmStop,
  filmPutBack,
  filmTracked,
  filmCreate,
  filmDriver,
]

/** The script that installs window.__stills and window.__film, under a run's id, in a page where the app is up. */
export function filmScript(runId: string): string {
  const lists = [PAGE_FUNCTIONS, PATH_FUNCTIONS, REPLAY_FUNCTIONS, TAKE_FUNCTIONS, LIGHT_FUNCTIONS, MODEL_FUNCTIONS, RENDER_FUNCTIONS, FILM_FUNCTIONS]
  const functions = lists.flatMap((list) => list.map((fn) => fn.toString())).join('\n')
  const log = `if (!window.__stillsLog) (${collectLog.toString()})()`
  return `(() => {\n${functions}\n${log}\nfilmDriver(${JSON.stringify(SETTINGS_SETTERS)}, ${JSON.stringify(runId)})\n})()`
}
