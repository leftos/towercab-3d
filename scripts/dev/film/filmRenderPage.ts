/**
 * Page functions that draw a take frame by frame on the held clock of filmClock.ts. Each is sent to the page as its
 * own text, so it may use nothing of this module but other functions of the lists filmScript sends.
 */

import { pageFindTileset, pageTilesLoaded } from '../stills/page.ts'
import { filmAllLit } from './filmLightPage.ts'
import { filmAircraftLoaded } from './filmModelPage.ts'
import { filmMove, filmRunTake, filmSlate, filmStep } from './filmTake.ts'

export function filmFrameLoaded(film: any): boolean {
  const { rt } = film
  // A cue may have moved the test aircraft or taken it away since the take began.
  const { testAircraft } = rt.app.stores.weatherStage.getState()
  return pageTilesLoaded(rt, { testAircraft }) && filmAircraftLoaded(rt) && filmAllLit(film)
}

/** Counts the draws from now on, and notes whether all the last one shows had loaded when it began. */
export function filmWatchDraws(film: any): any {
  const { scene } = film.rt
  const watch: any = { drawn: 0, wasLoaded: false }
  const offs = [
    scene.preRender.addEventListener(() => {
      watch.wasLoaded = filmFrameLoaded(film)
    }),
    scene.postRender.addEventListener(() => {
      watch.drawn += 1
    }),
  ]
  watch.off = (): void => {
    for (const off of offs) off()
  }
  return watch
}

/** Throws while the page holds an inset view: that is a page of its own, whose clock runs on in real time. */
export function filmRefuseInsets(rt: any): void {
  const insets = rt.viewport.getState().viewports.length - 1
  if (insets > 0) throw new Error(`the page holds ${insets} inset view(s), which --render cannot draw; close them in the plan`)
}

/**
 * Holds the CSS animations and transitions that started since the last look, with the moment each began. One that ran
 * before the render goes on from where it stood, and one seen for the first time later starts now.
 */
export function filmTakeAnimations({ render, rt }: any): void {
  const { clock, animations, frames } = render
  for (const animation of rt.doc.getAnimations()) {
    if (animations.has(animation) || animation.playState !== 'running' || animation.timeline !== rt.doc.timeline) continue
    animation.pause()
    animations.set(animation, clock.now() - (frames === 0 ? Number(animation.currentTime) : 0))
  }
}

/** Puts the page's CSS animations and transitions at the moment of the held clock. */
export function filmDriveAnimations(film: any): void {
  const { clock, animations } = film.render
  filmTakeAnimations(film)
  for (const [animation, startedAt] of animations) {
    const time = clock.now() - startedAt
    if (animation.playState === 'idle') animations.delete(animation)
    else if (time < animation.effect.getComputedTiming().endTime) animation.currentTime = time
    else {
      animations.delete(animation)
      animation.finish()
    }
  }
}

/** Lets the animations a render held run on in real time. */
export function filmReleaseAnimations({ animations }: any): void {
  for (const animation of animations.keys()) if (animation.playState !== 'idle') animation.play()
  animations.clear()
}

/**
 * Turns off what trades a whole picture for speed, and returns what turns it on again: the frame limit, which leaves
 * out steps as long as itself, and Cesium's wait with the buildings at the sides until the camera stands still.
 */
export function filmDrawWhole(film: any): () => void {
  const { viewer } = film.rt.app
  const tileset = pageFindTileset(film.rt)
  const { targetFrameRate } = viewer
  const delay = tileset?.foveatedTimeDelay
  viewer.targetFrameRate = undefined
  if (tileset) tileset.foveatedTimeDelay = 0
  return () => {
    viewer.targetFrameRate = targetFrameRate
    if (tileset) tileset.foveatedTimeDelay = delay
  }
}

/**
 * Holds the page's clock and starts the take on it, from the hold before it to the hold after it; time then passes
 * only by `filmRenderFrame`.
 */
export function filmStartRender(film: any, view: any, expected: any, fps: number): void {
  const clock = film.rt.win.__filmClock
  if (!clock) throw new Error('the page has no render clock')
  filmRefuseInsets(film.rt)
  const render: any = { clock, fps, frames: 0, isDone: false, report: null, animations: new Map(), giveBack: filmDrawWhole(film) }
  film.render = render
  clock.hold()
  filmDriveAnimations(film)
  void filmRunTake(film, view, expected, false).then((report) => {
    render.report = report
    render.isDone = true
  })
}

/** Draws the frame again, at the same time, until one is drawn whose content had loaded before and after; returns how often. */
export async function filmLoadFrame(film: any, watch: any, hungMs: number): Promise<number> {
  const { clock, frames } = film.render
  const { host } = clock
  const end = host.now() + hungMs
  let redraws = 0
  await host.turn()
  filmDriveAnimations(film)
  // What came in during a draw is shown only by a draw after it.
  while (!(watch.wasLoaded && filmFrameLoaded(film))) {
    if (host.now() > end) throw new Error(`hung: frame ${frames} had not loaded after ${Math.round(hungMs / 1000)} s`)
    await new Promise<void>((resolve) => host.setTimeout(resolve, 5))
    // Cesium puts off some terrain requests with a timer of no wait.
    await clock.runTimers()
    film.rt.app.viewer.render()
    redraws += 1
    await host.turn()
    filmDriveAnimations(film)
  }
  return redraws
}

/** Steps the clock by one frame, draws it whole and waits until the browser shows it. */
export async function filmRenderFrame(film: any, hungMs: number): Promise<{ isDone: boolean; redraws: number; pageMs: number }> {
  const { render, rt } = film
  const { clock } = render
  const watch = filmWatchDraws(film)
  let redraws: number
  try {
    render.frames += 1
    clock.stepTo((render.frames * 1000) / render.fps)
    await clock.runTimers()
    // The page's own callbacks place the aircraft, so the replay has to stand at this frame's moment before them.
    filmMove(film, () => filmStep(film, clock.now()))
    filmDriveAnimations(film)
    await clock.runFrames()
    // The app may draw more than once in a step, as when it drops its terrain: every draw shows the same moment.
    if (watch.drawn === 0) throw new Error(`frame ${render.frames} was not drawn`)
    filmRefuseInsets(rt)
    redraws = await filmLoadFrame(film, watch, hungMs)
  } finally {
    watch.off()
  }
  const nextFrame = (): Promise<void> => new Promise((resolve) => clock.host.requestFrame(() => resolve()))
  await nextFrame()
  // React writes some changes a message later: a transition they start would run in real time through the picture.
  filmDriveAnimations(film)
  await nextFrame()
  return { isDone: render.isDone, redraws, pageMs: clock.now() }
}

/** Lets the clock run on in real time and returns the take's report, or null for a take that was not drawn to its end. */
export async function filmEndRender(film: any): Promise<any> {
  const { render } = film
  if (!render) return null
  film.render = null
  render.clock.release()
  filmReleaseAnimations(render)
  render.giveBack()
  // A cue may run until it sees the slate after the take.
  await filmSlate(film)
  return render.report
}

/** Every function of this module, as the page needs them. */
export const RENDER_FUNCTIONS = [
  filmFrameLoaded,
  filmWatchDraws,
  filmRefuseInsets,
  filmTakeAnimations,
  filmDriveAnimations,
  filmReleaseAnimations,
  filmDrawWhole,
  filmStartRender,
  filmLoadFrame,
  filmRenderFrame,
  filmEndRender,
]
