/**
 * Page functions that hold, move and judge the camera of a take. Each is sent to the page as its own text,
 * so it may use nothing of this module but other functions of the lists filmScript sends.
 */

import {
  pageApplyWeather,
  pageClearWeather,
  pageFrames,
  pageSameJson,
  pageWeatherCleared,
  pageWeatherMatches,
} from '../stills/page.ts'
import { pathGap, pathHourAt, pathInstant, pathPoseAt } from './filmPath.ts'
import type { CameraPose, DrawnPose, FilmClock, FilmPath } from './filmPath.ts'
import { filmJumpReplay, filmSetReplay } from './filmReplay.ts'

/** What a take reads and writes; in the page, the app's viewer and stores. */
export interface FilmIo {
  read: () => CameraPose
  write: (pose: DrawnPose) => void
  setClock: (epochMs: number) => void
  /** Holds the app's imported replay at the moment a take that started at `fromSeconds` of it has come to */
  setReplay: (fromSeconds: number, elapsedSeconds: number) => void
  /** The app's clock as an ISO time */
  clock: () => string
  /** The wall clock as an ISO time */
  wall: () => string
  /** The weather in force, as plain data */
  weather: () => unknown
  /** The filmed view's mode; a take is filmed in '3d' */
  viewMode: () => string
}

export interface FilmMark {
  iso: string
  /** The page's performance.now */
  pageMs: number
}

export interface PageTake {
  seconds: number
  path: FilmPath
  clock?: FilmClock
  /** Set when the app has a replay of the take loaded */
  replay?: { fromSeconds: number }
  /** The tower's longitude, which Fixed Time follows */
  longitude: number
  /** An instant of the UTC day the clock run is counted from */
  dayMs: number
}

export interface PageCue {
  at: number
  run: () => unknown
}

/** Code of the plan that may still run: a cue or prepare. */
export interface FilmJob {
  label: string
  isDone: boolean
  /** Set once a wait for it has run out; it is not waited for again */
  isGivenUp: boolean
}

export interface FilmPlay {
  cues: PageCue[]
  /** Moves the camera alone: the clock and the replay stay at the take's start */
  rehearsal: boolean
  nextCue: number
  startMs: number | null
  lastMs: number
  frames: number
  longestGapMs: number
  foreignFrames: number
  start: FilmMark | null
  end: FilmMark | null
  cueMarks: (FilmMark & { at: number })[]
  clockStart: string | null
  clockEnd: string | null
  /** Whether the weather was another one after a cue than before it */
  hasChangedWeather: boolean
  error: Error | null
  resolve: () => void
  reject: (error: Error) => void
  done: Promise<void>
}

export interface FilmState {
  io: FilmIo
  take: PageTake | null
  /** Share of the take's time the camera and the clock stand at, 0 to 1 */
  share: number
  play: FilmPlay | null
  jobs: FilmJob[]
  released: boolean
  /** The camera as it stood after the last write, or null before one */
  lastSet: CameraPose | null
  stepError: string | null
}

/** The state of a page that holds no take yet. */
export function filmState(io: FilmIo): FilmState {
  return { io, take: null, share: 0, play: null, jobs: [], released: false, lastSet: null, stepError: null }
}

/** Starts the take on the next frame; its `done` settles once the end is drawn, or with the error that ended it. */
export function filmStartPlay(film: FilmState, cues: PageCue[], rehearsal: boolean): FilmPlay {
  const play: any = { cues, rehearsal, nextCue: 0, startMs: null, lastMs: 0, frames: 0, longestGapMs: 0 }
  Object.assign(play, { foreignFrames: 0, start: null, end: null, cueMarks: [], hasChangedWeather: false })
  Object.assign(play, { clockStart: null, clockEnd: null, error: null })
  play.done = new Promise<void>((resolve, reject) => {
    play.resolve = resolve
    play.reject = reject
  })
  play.done.catch(() => {})
  film.play = play
  return play
}

/** Ends a take with an error; the camera stays where it is held. */
export function filmFail(film: FilmState, play: FilmPlay, error: Error): void {
  if (film.play === play) film.play = null
  play.error ??= error
  play.reject(error)
}

/** Counts a frame on which the camera is not where the frame before left it. */
export function filmJudge(film: FilmState): void {
  if (!film.play || film.released || !film.lastSet) return
  const gap = pathGap(film.io.read(), film.lastSet)
  if (gap.metres > 0.01 || gap.degrees > 0.01) film.play.foreignFrames += 1
}

/** Milliseconds of the take, to the microsecond: a clock that goes by sixtieths of a second misses the round times by less. */
export function filmElapsedMs(play: FilmPlay, nowMs: number): number {
  return Math.round((nowMs - (play.startMs as number)) * 1000) / 1000
}

/** Moves the take on to the time of this frame. */
export function filmTick(film: FilmState, play: FilmPlay, nowMs: number): void {
  if (play.startMs === null) {
    play.startMs = nowMs
    play.lastMs = nowMs
    play.start = { iso: film.io.wall(), pageMs: nowMs }
  }
  play.frames += 1
  play.longestGapMs = Math.max(play.longestGapMs, nowMs - play.lastMs)
  play.lastMs = nowMs
  film.share = Math.min(1, filmElapsedMs(play, nowMs) / ((film.take as PageTake).seconds * 1000))
}

/** Notes code of the plan as running until its promise settles. */
export function filmAddJob(film: FilmState, label: string, work: Promise<unknown>): void {
  const job = { label, isDone: false, isGivenUp: false }
  film.jobs.push(job)
  const end = (): void => {
    job.isDone = true
  }
  work.then(end, end)
}

/** Starts every cue whose time has passed, in order, without waiting for the one before to end. */
export function filmRunCues(film: FilmState, play: FilmPlay, nowMs: number): void {
  const elapsedS = filmElapsedMs(play, nowMs) / 1000
  while (play.nextCue < play.cues.length && play.cues[play.nextCue].at <= elapsedS) {
    const cue = play.cues[play.nextCue]
    play.nextCue += 1
    const label = `cue ${play.nextCue} (at ${cue.at} s)`
    play.cueMarks.push({ at: cue.at, iso: film.io.wall(), pageMs: nowMs })
    const before = film.io.weather()
    const run = async (): Promise<void> => {
      try {
        await cue.run()
      } catch (error: any) {
        filmFail(film, play, new Error(`${label}: ${error?.message ?? String(error)}`))
      }
      if (!pageSameJson(before, film.io.weather())) play.hasChangedWeather = true
    }
    filmAddJob(film, label, run())
  }
}

/** Writes the clock and the replay of the moment the take stands at, and the camera unless a cue released it. */
export function filmDraw(film: FilmState): void {
  const take = film.take as PageTake
  const share = film.play?.rehearsal ? 0 : film.share
  if (take.replay) film.io.setReplay(take.replay.fromSeconds, share * take.seconds)
  if (take.clock) {
    const hour = pathHourAt(take.clock, share)
    film.io.setClock(pathInstant(hour, take.longitude, take.dayMs))
  }
  if (film.released) return
  film.io.write(pathPoseAt(take.path, film.share))
  film.lastSet = film.io.read()
}

/** One frame of the listener, at a time of performance.now. */
export function filmStep(film: FilmState, nowMs: number): void {
  const { play } = film
  filmJudge(film)
  if (play) {
    filmTick(film, play, nowMs)
    filmRunCues(film, play, nowMs)
  }
  filmDraw(film)
  if (!play || film.play !== play) return
  if (play.clockStart === null) play.clockStart = film.io.clock()
  if (film.share < 1) return
  play.clockEnd = film.io.clock()
  play.end = { iso: film.io.wall(), pageMs: nowMs }
  film.play = null
  play.resolve()
}

/** Why the camera is not at the moment of the path it is held at, or null when it is, or was released. */
export function filmHoldProblem(film: FilmState): string | null {
  if (film.stepError) return `the camera listener failed: ${film.stepError}`
  if (film.released || !film.take) return null
  if (film.io.viewMode() !== '3d') return `the view is ${film.io.viewMode()} and not 3d`
  const gap = pathGap(film.io.read(), pathPoseAt(film.take.path, film.share))
  if (gap.metres <= 0.5 && gap.degrees <= 0.05) return null
  return `the camera stands ${gap.metres.toFixed(2)} m and ${gap.degrees.toFixed(3)} deg off the path`
}

/** What a finished take shows was wrong: the end of the path, and other writers of the camera. */
export function filmTakeProblems(film: FilmState, play: FilmPlay): string[] {
  const problems: string[] = []
  const end = filmHoldProblem(film)
  if (end) problems.push(`at the end of the take ${end}`)
  if (play.foreignFrames > 0) problems.push(`another writer moved the camera on ${play.foreignFrames} frame(s)`)
  return problems
}

export function filmViewerIo(rt: any): FilmIo {
  const { camera, clock } = rt.app.viewer
  const Cartesian3 = camera.position.constructor
  const JulianDate = clock.currentTime.constructor
  const radians = (degrees: number): number => (degrees * Math.PI) / 180
  const degrees = (angle: number): number => (angle * 180) / Math.PI
  return {
    read: () => {
      const { x, y, z } = camera.positionWC
      return { position: { x, y, z }, heading: degrees(camera.heading), pitch: degrees(camera.pitch) }
    },
    write: ({ position, heading, pitch, fov }) => {
      const destination = new Cartesian3(position.x, position.y, position.z)
      camera.setView({ destination, orientation: { heading: radians(heading), pitch: radians(pitch), roll: 0 } })
      if (fov !== null) camera.frustum.fov = radians(fov)
    },
    setClock: (epochMs) => {
      clock.shouldAnimate = false
      clock.currentTime = JulianDate.fromDate(new Date(epochMs))
    },
    setReplay: (fromSeconds, elapsedSeconds) => filmSetReplay(rt, fromSeconds, elapsedSeconds),
    clock: () => JulianDate.toDate(clock.currentTime).toISOString(),
    wall: () => new Date().toISOString(),
    weather: () => {
      const { currentMetar, fogDensity, cloudLayers, precipitation, wind } = rt.weather.getState()
      return { currentMetar, fogDensity, cloudLayers, precipitation, wind }
    },
    viewMode: () => rt.viewport.getState().viewports[0].cameraState.viewMode,
  }
}

/** Polls until a check holds; false when it does not within the time. `pause` decides whether a stop cuts the wait. */
export async function filmWaitFor(
  film: any,
  check: () => boolean,
  maxMs: number,
  pause: (ms: number) => Promise<unknown>,
): Promise<boolean> {
  const end = film.now() + maxMs
  while (!check()) {
    if (film.now() >= end) return false
    await pause(100)
  }
  return true
}

/** Waits at most 10 s for the plan's own code to end; returns the names of what still runs. */
export async function filmWaitJobs(film: any): Promise<string[]> {
  const isOver = (job: FilmJob): boolean => job.isDone || job.isGivenUp
  await filmWaitFor(film, () => film.jobs.every(isOver), 10000, film.sleep)
  film.jobs = film.jobs.filter((job: FilmJob) => !job.isDone)
  for (const job of film.jobs) job.isGivenUp = true
  return film.jobs.map((job: FilmJob) => job.label)
}

/** Takes the camera listener away. */
export function filmUnlisten(film: any): void {
  film.off?.()
  film.off = null
}

/** Writes back the field of view the app had before the take. */
export function filmRestoreFov(film: any): void {
  if (film.ownFov !== null) film.rt.app.viewer.camera.frustum.fov = film.ownFov
  film.ownFov = null
}

/** Writes the moment of the take again behind what the page did in the frame, without moving the take on. */
export function filmRedraw(film: FilmState): void {
  filmJudge(film)
  filmDraw(film)
}

/** Moves or redraws the take; an error ends the take that runs. */
export function filmMove(film: any, move: () => void): void {
  try {
    move()
  } catch (error: any) {
    film.stepError = error?.message ?? String(error)
    if (film.play) filmFail(film, film.play, new Error(`the camera listener failed: ${film.stepError}`))
  }
}

/** Adds the camera listener behind every other one, so that its camera is the one drawn. */
export function filmListen(film: any): void {
  filmUnlisten(film)
  film.stepError = null
  film.lastSet = null
  film.off = film.rt.scene.preRender.addEventListener(() => {
    // Behind the app's own listener, which asks for the models of the frame's aircraft.
    film.watchModels?.()
    filmMove(film, film.render ? () => filmRedraw(film) : () => filmStep(film, film.rt.win.performance.now()))
  })
}

/**
 * Waits until the app has come to rest at the take's airport, then stops its weather refresh, which would
 * write the live report into the take, and writes the plan's weather over what came in.
 */
export async function filmArrive(film: any, view: any, expected: any): Promise<void> {
  const { rt } = film
  await pageFrames(rt, 3)
  const hasLanded = (): boolean => rt.viewport.getState().mainFlight === null
  if (!(await filmWaitFor(film, hasLanded, 20000, rt.pause))) throw new Error('the camera is still flying to the airport')
  rt.weather.getState().stopAutoRefresh()
  const hasLoaded = (): boolean => !rt.weather.getState().isLoading
  if (!(await filmWaitFor(film, hasLoaded, 30000, rt.pause))) throw new Error('a weather report is still loading')
  film.ownFov = rt.app.viewer.camera.frustum.fov
  await filmForceWeather(rt, view, expected)
}

/**
 * Holds the camera, the clock and the replay at a share of the take's time, in place of the app's camera hold. The weather is
 * written anew even when it matches: after a jump of the camera the app holds a storm back until the next write.
 */
export async function filmHold(film: any, take: any, share: number, view: any, expected: any): Promise<void> {
  const { rt } = film
  filmUnlisten(film)
  const { currentAirport, towerHeight, customTowerPosition } = rt.airports.getState()
  const { getTowerPosition } = rt.helpers
  const { longitude } = getTowerPosition(currentAirport, towerHeight, customTowerPosition ?? undefined)
  const { seconds, path, clock, replay } = take
  film.take = { seconds, path, clock, replay, longitude, dayMs: Date.now() }
  film.share = share
  film.released = false
  // With Fixed Time on, the lit windows follow the setting instead of the clock.
  if (clock) rt.settings.getState().updateCesiumSettings({ timeMode: 'real' })
  await filmJumpReplay(film)
  filmListen(film)
  rt.app.weatherStage.set({ camera: null })
  await pageFrames(rt, 3)
  if (view.weather) await pageApplyWeather(rt, view.weather, expected)
}

/** Why a take that asks for a thunderstorm shows none, or null; the storm has 15 s to start. */
export async function filmStormProblem(film: any, view: any): Promise<string | null> {
  if (!view.weather?.thunderstorm) return null
  const { rt } = film
  const isActive = await filmWaitFor(film, () => rt.app.lightning.state().stormActive, 15000, rt.pause)
  const { showWeatherEffects, showLightning } = rt.settings.getState().weather
  const reasons = [
    [isActive, 'the app holds the thunderstorm report back'],
    [showWeatherEffects, '"Enable Weather Effects" is off'],
    [showLightning, '"Show Lightning (Thunderstorms)" is off'],
    [rt.scene.logarithmicDepthBuffer, 'the view has no logarithmic depth buffer'],
  ].flatMap(([isRight, reason]) => (isRight ? [] : [reason]))
  return reasons.length === 0 ? null : `no storm runs: ${reasons.join(', ')}`
}

/** Shows the slate for half a second; returns when it came up. */
export async function filmSlate(film: any): Promise<FilmMark> {
  const { rt } = film
  const slate = rt.doc.createElement('div')
  slate.id = 'tc3d-film-slate'
  slate.style.cssText =
    'position:fixed;inset:0;z-index:2147483647;background:#FF00FF;visibility:visible!important;pointer-events:none'
  rt.doc.documentElement.append(slate)
  const mark = { iso: film.io.wall(), pageMs: rt.win.performance.now() }
  try {
    await rt.pause(500)
  } finally {
    slate.remove()
  }
  return mark
}

/** Runs the path once with no marks, cues or clock run, and goes back to its start. */
export async function filmRehearse(film: any): Promise<void> {
  await filmStartPlay(film, [], true).done
  film.share = 0
}

export async function filmWeatherProblem(rt: any, view: any, expected: any): Promise<string | null> {
  if (!view.weather || (await pageWeatherMatches(rt, view.weather, expected))) return null
  return 'the weather no longer matches the plan'
}

/** Writes the plan's weather again when something changed it since it settled. */
export async function filmForceWeather(rt: any, view: any, expected: any): Promise<void> {
  if (view.weather) {
    if (!(await pageWeatherMatches(rt, view.weather, expected))) await pageApplyWeather(rt, view.weather, expected)
  } else if (!pageWeatherCleared(rt)) pageClearWeather(rt)
}

/** Waits for the cues of a take that was drawn to its end; throws when one failed late or does not end. */
export async function filmEndCues(film: any, play: FilmPlay): Promise<void> {
  const stuck = await filmWaitJobs(film)
  if (stuck.length > 0) throw new Error(`${stuck.join(', ')} still running 10 s after the end of the take`)
  if (play.error) throw play.error
}

/** Films the take the page holds, slate to slate when it has slates; what went wrong is in the report's `error`. */
export async function filmRunTake(film: any, view: any, expected: any, hasSlates: boolean): Promise<any> {
  const { rt } = film
  const report: any = { slates: [], error: null }
  let play: FilmPlay | null = null
  try {
    await filmForceWeather(rt, view, expected)
    if (hasSlates) report.slates.push(await filmSlate(film))
    await rt.pause(2000)
    play = filmStartPlay(film, film.cues, false)
    await play.done
    await filmEndCues(film, play)
    await rt.pause(2000)
    const problems = filmTakeProblems(film, play)
    const weather = play.hasChangedWeather ? null : await filmWeatherProblem(rt, view, expected)
    if (weather) problems.push(weather)
    if (hasSlates) report.slates.push(await filmSlate(film))
    if (problems.length > 0) report.error = problems.join('; ')
  } catch (error: any) {
    report.error = error?.message ?? String(error)
    await filmWaitJobs(film)
  }
  return { ...report, ...filmPlayReport(play), released: film.released }
}

/** The marks and counts of a take, as far as it came. */
export function filmPlayReport(play: FilmPlay | null): any {
  if (!play) return {}
  const { start, end, clockStart, clockEnd, frames, longestGapMs, foreignFrames, cueMarks: cues } = play
  return { start, end, cues, clockStart, clockEnd, frames, longestGapMs, foreignFrames }
}

/** Every function of this module, as the page needs them. */
export const TAKE_FUNCTIONS = [
  filmState,
  filmStartPlay,
  filmFail,
  filmJudge,
  filmElapsedMs,
  filmTick,
  filmAddJob,
  filmRunCues,
  filmDraw,
  filmStep,
  filmHoldProblem,
  filmTakeProblems,
  filmViewerIo,
  filmWaitFor,
  filmWaitJobs,
  filmUnlisten,
  filmRestoreFov,
  filmRedraw,
  filmMove,
  filmListen,
  filmArrive,
  filmHold,
  filmStormProblem,
  filmSlate,
  filmRehearse,
  filmWeatherProblem,
  filmForceWeather,
  filmEndCues,
  filmRunTake,
  filmPlayReport,
]
