/**
 * The page a film run works in: the script's own browser or a running app, and what gives that app back.
 */

import { randomUUID } from 'node:crypto'
import { connectCdp, errorText, makeEvaluate, pollUntil, scrub } from '../stills/browser.ts'
import type { Cdp } from '../stills/browser.ts'
import { appAppeared, openBrowser, pageSession, sayWebCache, waitUntilLoaded } from '../stills/session.ts'
import type { BrowserSession } from '../stills/session.ts'
import { startFilmServer } from './filmBuild.ts'
import { clockScript } from './filmClock.ts'
import { filmScript } from './filmPage.ts'
import type { TakePlan } from './filmPlan.ts'

export type FilmCall = (name: string, args?: unknown[], timeoutMs?: number) => Promise<unknown>

/** The page a run films in. */
export interface FilmApp {
  session: BrowserSession
  /** Calls a function of window.__film */
  film: FilmCall
  /** Installs the page script and, in an app that is not the script's own, remembers its state */
  begin: () => Promise<void>
  /** Null for the script's own browser, which ends with the run */
  putBack: (() => Promise<string[]>) | null
  /** Why the page no longer holds this run, or null while it does */
  lost: () => Promise<string | null>
}

/** How the page was made, as it says itself: React's development build keeps notes on its elements that a release has not. */
export async function readBuild({ session }: FilmApp): Promise<unknown> {
  return session.evaluate(`(() => {
    const root = document.getElementById('root')
    const key = Object.keys(root).find((name) => name.startsWith('__reactContainer$'))
    const react = !key ? 'unknown' : '_debugHookTypes' in root[key] ? 'development' : 'production'
    return { ...window.__tc3d.build, react }
  })()`)
}

/** What a run needs of its connection to a page. */
export interface AppLink {
  evaluate: (expression: string, timeoutMs?: number) => Promise<unknown>
  isClosed: () => boolean
  /** Connects to the same page again; throws when it is gone */
  reconnect: () => Promise<void>
  /** Waits until the app in the page is up; throws when it does not come up */
  waitForApp: () => Promise<void>
}

export interface FilmRun {
  id: string
  /** The script that installs window.__film under this id */
  install: string
  say: (line: string) => void
}

/** Ends a run from outside: `race` gives up on what it waits for, and `check` throws, once `trip` was called. */
export interface Interrupt {
  trip: () => void
  isTripped: () => boolean
  check: () => void
  race: <T>(work: Promise<T>) => Promise<T>
}

export function createInterrupt(): Interrupt {
  let tripped = false
  let reject: (error: Error) => void = () => {}
  const stopped = new Promise<never>((_, fail) => {
    reject = fail
  })
  stopped.catch(() => {})
  const error = (): Error => new Error('interrupted')
  return {
    trip: () => {
      tripped = true
      reject(error())
    },
    isTripped: () => tripped,
    check: () => {
      if (tripped) throw error()
    },
    race: (work) => Promise.race([work, stopped]),
  }
}

/**
 * Runs work and then a put-back, whether the work ended well or not. What could not be put back is said,
 * line by line; the work's own result or error is the one that comes out.
 */
export async function withPutBack<T>(
  work: () => Promise<T>,
  putBack: () => Promise<string[]>,
  say: (line: string) => void,
): Promise<T> {
  try {
    return await work()
  } finally {
    try {
      for (const problem of await putBack()) say(`could not put back ${problem}`)
    } catch (error) {
      say(`could not put back the app (settings, weather, airport and views, holds, clock): ${errorText(error)}`)
    }
  }
}

/** Writes a message of the film script to stderr. */
export function complain(line: string): void {
  console.error(`film: ${scrub(line)}`)
}

/** Says the notes the page made on models that failed, each file once in a run; returns their texts for the take's report. */
export function warnModels(notes: readonly { file: string; text: string }[], warned: Set<string>, say: (line: string) => void): string[] {
  for (const { file, text } of notes) {
    if (!warned.has(file)) say(text)
    warned.add(file)
  }
  return notes.map(({ text }) => text)
}

function filmCall(evaluate: AppLink['evaluate']): FilmCall {
  return (name, args = [], timeoutMs = 60000) =>
    evaluate(`window.__film.${name}(${args.map((arg) => JSON.stringify(arg)).join(', ')})`, timeoutMs)
}

/** The id of the run whose script is in the page, or null without one. */
async function ownerOf(link: AppLink): Promise<string | null> {
  return (await link.evaluate('window.__film ? window.__film.runId : null', 30000)) as string | null
}

/** Why the page no longer holds a run, or null while it does. */
export async function runLost(link: AppLink, id: string): Promise<string | null> {
  if (link.isClosed()) return 'the connection to the app broke off'
  try {
    return (await ownerOf(link)) === id ? null : 'the page was loaded anew'
  } catch (error) {
    return `the page does not answer: ${errorText(error)}`
  }
}

/**
 * Installs a run in a person's app and gives the app back. The kept state is held here too, so that it
 * outlives a page that is loaded anew; texts that are secret by their name stay in the page.
 */
export function attachedRun(link: AppLink, run: FilmRun): Pick<FilmApp, 'begin'> & { putBack: () => Promise<string[]> } {
  const film = filmCall(link.evaluate)
  let isAttempted = false
  let kept: unknown = null

  const begin = async (): Promise<void> => {
    isAttempted = true
    await link.evaluate(run.install, 30000)
    kept = await film('keep')
  }

  /** Whether this run's script is in the page, put there anew when the page was loaded anew; false with nothing to put back. */
  const takeHold = async (): Promise<boolean> => {
    if (link.isClosed()) await link.reconnect()
    let owner: string | null
    try {
      owner = await ownerOf(link)
    } catch {
      // The page is being loaded, or was busy: asked again once the app is up.
      await link.waitForApp()
      owner = await ownerOf(link)
    }
    if (owner === run.id) return true
    // Without a kept state no take has begun, so nothing of the app was changed.
    if (kept === null) return false
    if (owner !== null) throw new Error('another film run has taken the app over')
    await link.waitForApp()
    await link.evaluate(run.install, 30000)
    await film('accept', [kept])
    return true
  }

  const giveBack = async (): Promise<string[]> => {
    if (!(await takeHold())) return []
    for (const label of (await film('stop', [], 60000)) as string[]) {
      run.say(`could not put back what ${label} still writes: it had not ended after 10 s`)
    }
    const problems = (await film('putBack', [], 120000)) as string[]
    const own = `window.__film && window.__film.runId === ${JSON.stringify(run.id)}`
    await link.evaluate(`void (${own} && (delete window.__film, delete window.__stills))`)
    return problems
  }

  const putBack = async (): Promise<string[]> => {
    if (!isAttempted) return []
    try {
      return await giveBack()
    } catch (error) {
      run.say(`the put-back broke off and is tried once more: ${errorText(error)}`)
      return giveBack()
    }
  }
  return { begin, putBack }
}

/** Loads the page again with the render clock in place before its first script, and the page script put back. */
async function loadWithClock(session: BrowserSession, install: string): Promise<void> {
  const { evaluate, send } = session
  await send('Page.addScriptToEvaluateOnNewDocument', { source: clockScript() })
  await send('Page.reload', {})
  const isUp = await pollUntil(120000, async () => Boolean(await evaluate('Boolean(window.__filmClock && window.__tc3d?.viewer)')))
  if (!isUp) throw new Error('the app did not come up on the render clock within 120 s')
  await waitUntilLoaded(evaluate)
  await evaluate(install, 30000)
}

export interface OwnAppOptions {
  /** Gives the page the render clock */
  isRender: boolean
  /** Films from the development server instead of a build */
  isDevServer: boolean
}

/** Starts the script's own server and browser, with the page script installed. */
export async function ownApp(size: [number, number], repoRoot: string, { isRender, isDevServer }: OwnAppOptions): Promise<FilmApp> {
  const id = randomUUID()
  const server = await startFilmServer(repoRoot, isDevServer)
  const opened = await openBrowser(size, server.origin, filmScript(id))
  const close = async (): Promise<void> => {
    await sayWebCache(server.origin)
    await opened.close()
  }
  const session: BrowserSession = { ...opened, close }
  if (isRender) await loadWithClock(session, filmScript(id))
  const link: AppLink = {
    evaluate: session.evaluate,
    isClosed: () => false,
    reconnect: async () => {},
    waitForApp: async () => {},
  }
  return { session, film: filmCall(session.evaluate), begin: async () => {}, putBack: null, lost: () => runLost(link, id) }
}

/** Whether the page behind a debugger address is the app with its test hook; a page that does not answer is not. */
async function holdsApp(page: Cdp): Promise<boolean> {
  try {
    return (await makeEvaluate(page.send)('Boolean(window.__tc3d)', 5000)) === true
  } catch (error) {
    complain(`a page did not answer and was passed over: ${errorText(error)}`)
    return false
  }
}

async function findApp(port: number): Promise<{ page: Cdp; url: string }> {
  const list = `http://127.0.0.1:${port}/json/list`
  let targets: { type: string; webSocketDebuggerUrl?: string }[]
  try {
    const reply = await fetch(list, { signal: AbortSignal.timeout(5000) })
    targets = (await reply.json()) as typeof targets
  } catch (error) {
    throw new Error(`no debugger answers at ${list}: ${errorText(error)}`)
  }
  const apps: { page: Cdp; url: string }[] = []
  for (const { type, webSocketDebuggerUrl: url } of targets) {
    if (type !== 'page' || !url) continue
    const page = await connectCdp(url)
    if (await holdsApp(page)) apps.push({ page, url })
    else page.close()
  }
  if (apps.length === 1) return apps[0]
  for (const { page } of apps) page.close()
  throw new Error(`port ${port} has ${apps.length} pages with the app's test hook (window.__tc3d); exactly one is needed`)
}

/** Says before a run that an attached app loses what it holds of traffic, when a take of the run loads a replay. */
export function warnReplayLoss(app: Pick<FilmApp, 'putBack'>, takes: readonly TakePlan[], say: (line: string) => void): void {
  if (app.putBack === null || !takes.some((take) => take.replay)) return
  say('this run loads a replay, which clears the traffic the app has recorded and any replay open in it')
}

/** Why a window cannot film a plan of this size, or null when it can. */
export function sizeProblem(plan: readonly [number, number], actual: readonly [number, number]): string | null {
  if (plan[0] === actual[0] && plan[1] === actual[1]) return null
  return `the plan's size is ${plan[0]}x${plan[1]}, but the app's window is ${actual[0]}x${actual[1]}`
}

/** Attaches to a running app; it is not touched before `begin`. */
export async function attachedApp(port: number, size: [number, number]): Promise<FilmApp> {
  const found = await findApp(port)
  let page = found.page
  const send: Cdp['send'] = (method, params, timeoutMs) => page.send(method, params, timeoutMs)
  const session = pageSession(`the app on port ${port}`, send, async () => page.close())
  const { evaluate } = session
  const actual = await evaluate('[innerWidth, innerHeight].map((side) => Math.round(side * devicePixelRatio))')
  const problem = sizeProblem(size, actual as [number, number])
  if (problem) {
    page.close()
    throw new Error(problem)
  }
  const link: AppLink = {
    evaluate,
    isClosed: () => page.isClosed(),
    reconnect: async () => {
      const isBack = await pollUntil(30000, async () => {
        page = await connectCdp(found.url)
        return true
      })
      if (!isBack) throw new Error('the app could not be reached again within 30 s')
    },
    waitForApp: async () => {
      if (!(await appAppeared(evaluate))) throw new Error('the app did not come up again within 60 s')
      await waitUntilLoaded(evaluate)
    },
  }
  const id = randomUUID()
  const run = attachedRun(link, { id, install: filmScript(id), say: complain })
  return { session, film: filmCall(evaluate), ...run, lost: () => runLost(link, id) }
}
