/**
 * A dev server and a browser page with the app loaded, as the stills and film scripts drive them.
 */

import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import {
  attachPage,
  chooseBrowser,
  errorText,
  forwardLines,
  launchBrowser,
  makeEvaluate,
  pollUntil,
  readHealth,
  runPrepareWith,
  runtimeState,
  scrub,
  sleep,
  startInOrder,
  whenSpawned,
} from './browser.ts'
import type { Cdp } from './browser.ts'
import { buildStillsMetar } from './plan.ts'
import type { ViewPlan } from './plan.ts'
import { formatWebCacheLine } from '../webCache/report.ts'
import type { WebCacheCounts } from '../webCache/report.ts'

const ANSI_PATTERN = /\u001b\[[0-?]*[ -/]*[@-~]/g

/** Port of the dev server's own ready line, colour codes included, or null for any other line. */
export function parseReadyPort(line: string): number | null {
  const plain = line.replace(ANSI_PATTERN, '')
  const match = /\bLocal:\s*https?:\/\/[^\s/]+:(\d+)\/?/.exec(plain)
  if (!match) return null
  const port = Number(match[1])
  return Number.isInteger(port) && port > 0 && port <= 65535 ? port : null
}

export interface BrowserSession {
  browser: string
  send: Cdp['send']
  evaluate: (expression: string, timeoutMs?: number) => Promise<unknown>
  /** Calls a function of window.__stills. */
  call: (name: string, args?: unknown[], timeoutMs?: number) => Promise<unknown>
  runPrepare: (text: string) => Promise<void>
  screenshot: () => Promise<string>
  close: () => Promise<void>
}

/** A session with a browser this process started, and the port that browser listens on for debuggers. */
export interface OpenedBrowser extends BrowserSession {
  debugPort: number
}

export interface ConsoleDrain {
  errors: string[]
  warnings: string[]
  thrown: string[]
  threw: boolean
}

/**
 * Starts the repository's own Vite in headless mode and waits until it serves with an ion token.
 *
 * @param viteArgs - Further arguments for Vite, such as another config file
 * @throws Error when it exits early, has no token or is not ready within 180 s
 */
export async function startServer(repoRoot: string, viteArgs: readonly string[]): Promise<{ origin: string; port: number }> {
  const viteBin = join(repoRoot, 'node_modules', 'vite', 'bin', 'vite.js')
  if (!existsSync(viteBin)) throw new Error(`Vite not found at ${viteBin}; run pnpm install first`)
  const child = spawn(process.execPath, [viteBin, '--mode', 'headless', '--port', '0', ...viteArgs], {
    cwd: repoRoot,
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
    env: process.env,
  })
  runtimeState.children.push(child)
  const started = whenSpawned(child, 'the dev server')
  let readyPort: number | null = null
  forwardLines(
    child.stdout,
    (line) => process.stdout.write(`${scrub(line)}\n`),
    (line) => {
      if (readyPort !== null) return
      const port = parseReadyPort(line)
      if (port !== null) readyPort = port
    },
  )
  forwardLines(
    child.stderr,
    (line) => process.stderr.write(`${scrub(line)}\n`),
    () => {},
  )
  let spawned = false
  const deadline = Date.now() + 180000
  while (Date.now() < deadline) {
    if (!spawned) {
      await started
      spawned = true
    }
    if (child.exitCode !== null) {
      throw new Error(`the dev server exited with code ${child.exitCode} before printing its ready line`)
    }
    if (readyPort !== null) {
      const origin = `http://localhost:${readyPort}`
      const health = await readHealth(`${origin}/api/dev-health`)
      if (health) {
        if (health.ionToken !== true) {
          throw new Error('the dev server has no Cesium ion token loaded (dev-health ionToken is false); refusing to run')
        }
        return { origin, port: readyPort }
      }
    }
    await sleep(250)
  }
  throw new Error('the dev server did not print its ready line and answer /api/dev-health within 180 s')
}

/** How the counts of a run are waited for. */
export interface WaitClock {
  now: () => number
  sleep: (ms: number) => Promise<void>
}

const UPLOADS_WAIT_MS = 10_000
const UPLOADS_LOOK_EVERY_MS = 250

/** The counts of a run once its uploads to the shared cache are through, or as they are after 10 s; null without a cache. */
export async function countsOnceSent(read: () => Promise<WebCacheCounts | null>, { now, sleep }: WaitClock): Promise<WebCacheCounts | null> {
  const deadline = now() + UPLOADS_WAIT_MS
  let counts = await read()
  while (counts?.shared && counts.shared.pending > 0 && now() < deadline) {
    await sleep(UPLOADS_LOOK_EVERY_MS)
    counts = await read()
  }
  return counts
}

async function readCounts(origin: string): Promise<WebCacheCounts | null> {
  const reply = await fetch(`${origin}/api/web-cache`, { signal: AbortSignal.timeout(5000) })
  if (reply.status === 404) return null
  if (!reply.ok) throw new Error(`HTTP ${reply.status}`)
  return (await reply.json()) as WebCacheCounts
}

/**
 * Prints what the server's web cache answered in this run, once its uploads are through: stopping the server ends them.
 * Prints nothing when the server has the cache off.
 */
export async function sayWebCache(origin: string): Promise<void> {
  try {
    const counts = await countsOnceSent(() => readCounts(origin), { now: Date.now, sleep })
    if (counts) console.log(formatWebCacheLine(counts))
  } catch (error) {
    console.error(`${runtimeState.label}: could not read the web cache's counts: ${scrub(errorText(error))}`)
  }
}

/** The session of a page connection: evaluation, the window.__stills calls and pictures. */
export function pageSession(browser: string, send: Cdp['send'], close: () => Promise<void>): BrowserSession {
  const evaluate = makeEvaluate(send)
  const call = (name: string, args: unknown[] = [], timeoutMs = 60000): Promise<unknown> =>
    evaluate(`window.__stills.${name}(${args.map((arg) => JSON.stringify(arg)).join(', ')})`, timeoutMs)
  const screenshot = async (): Promise<string> => {
    const shot = await send<{ data: string }>('Page.captureScreenshot', { format: 'png', fromSurface: true }, 60000)
    return shot.data
  }
  return { browser, send, evaluate, call, runPrepare: (text) => runPrepareWith(send, text), screenshot, close }
}

/** Whether the app's test hook came up within a minute. */
export function appAppeared(evaluate: BrowserSession['evaluate']): Promise<boolean> {
  return pollUntil(60000, async () => Boolean(await evaluate('Boolean(window.__tc3d && window.__tc3d.viewer)')))
}

/** Waits until an app whose test hook is up has its airports and has taken its loading screen away. */
export async function waitUntilLoaded(evaluate: BrowserSession['evaluate']): Promise<void> {
  const airportsProbe = 'window.__tc3d.stores.airport.getState().airports.size > 0'
  const airportsReady = await pollUntil(120000, async () => Boolean(await evaluate(airportsProbe)))
  if (!airportsReady) throw new Error('the airport list did not load within 120 s')
  const screenGoneProbe =
    'Boolean(document.querySelector(".main-content")) && !document.querySelector(".loading-screen")'
  const screenGone = await pollUntil(60000, async () => Boolean(await evaluate(screenGoneProbe)))
  if (!screenGone) throw new Error("the app's loading screen did not go away within 60 s")
}

/**
 * Starts a headless browser of the given size, loads the app and installs a page script in it.
 *
 * @param script - Evaluated once the app and its airport list are up
 */
export async function openBrowser(size: [number, number], origin: string, script: string): Promise<OpenedBrowser> {
  const { browser, launched } = await startInOrder(chooseBrowser(process.env), (path) => launchBrowser(path, size))
  console.log(`${runtimeState.label}: browser ${browser}`)
  const attached = await attachPage(launched, size)
  const session = pageSession(browser, attached.page.send, attached.close)
  const { evaluate } = session
  await attached.page.send('Page.navigate', { url: `${origin}/` })
  if (!(await appAppeared(evaluate))) {
    await attached.page.send('Page.reload', {})
    if (!(await appAppeared(evaluate))) throw new Error('window.__tc3d did not appear within 60 s, also after one reload')
  }
  await waitUntilLoaded(evaluate)
  await evaluate(script, 30000)
  return { ...session, debugPort: launched.debugPort }
}

/** Reads and empties the page's console log; a page that does not answer gives one error line. */
export async function drainLogSafe(call: BrowserSession['call']): Promise<ConsoleDrain> {
  const empty = { errors: [], warnings: [], thrown: [], threw: false }
  try {
    const log = (await call('drainLog', [], 30000)) as Partial<ConsoleDrain> | undefined
    return {
      errors: Array.isArray(log?.errors) ? log.errors.map(String) : [],
      warnings: Array.isArray(log?.warnings) ? log.warnings.map(String) : [],
      thrown: Array.isArray(log?.thrown) ? log.thrown.map(String) : [],
      threw: Boolean(log?.threw),
    }
  } catch {
    return { ...empty, errors: [`${runtimeState.label}: could not read the page log`] }
  }
}

/** Waits until the view's airport is current and the camera stands there. */
export async function arriveAtView(view: ViewPlan, call: BrowserSession['call']): Promise<void> {
  const target = view.camera && 'lat' in view.camera ? { lat: view.camera.lat, lon: view.camera.lon } : null
  const arrival = (await call('waitForCamera', [view.airport, target, 60000], 90000)) as {
    ok: boolean
    error?: string
  }
  if (!arrival.ok) throw new Error(arrival.error ?? 'the airport did not become current')
}

const FOG_EASE_MS = 6000
const WEATHER_SETTLE_MS = 120000

type StillsMetar = ReturnType<typeof buildStillsMetar>

/** Waits for tiles, the view's own wait and the weather; false when one did not settle in time. */
export async function settleView(view: ViewPlan, expected: StillsMetar | null, call: BrowserSession['call']): Promise<boolean> {
  let settled = (await call('settled', [view, 60000, 1000], 90000)) as boolean
  if (view.waitMs) await sleep(view.waitMs)
  const weatherSettled = (await call(
    'settleWeather',
    [view.weather ?? null, expected, WEATHER_SETTLE_MS, FOG_EASE_MS],
    WEATHER_SETTLE_MS + 60000,
  )) as boolean
  if (!weatherSettled) {
    console.error(`${runtimeState.label}: ${view.name} weather did not settle within ${WEATHER_SETTLE_MS / 1000} s`)
    settled = false
  }
  return settled
}
