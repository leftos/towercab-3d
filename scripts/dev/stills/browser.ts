import { spawn, spawnSync } from 'node:child_process'
import type { ChildProcess } from 'node:child_process'
import { existsSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { withoutIonToken } from '../childEnv.ts'

const APP_FLAGS = [
  '--enable-gpu-rasterization',
  '--enable-zero-copy',
  '--ignore-gpu-blocklist',
  '--enable-webgl2-compute-context',
  '--force_high_performance_gpu',
  '--disable-renderer-backgrounding',
  '--disable-backgrounding-occluded-windows',
  '--use-angle=d3d11',
]

const EDGE_PATHS = [
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
]

export interface DevToolsActivePort {
  port: number
  path: string
}

/** Chromium's DevToolsActivePort file: the debugging port, then the browser WebSocket path. */
export function parseDevToolsActivePort(text: string): DevToolsActivePort | null {
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
  if (lines.length < 2) return null
  if (!/^\d+$/.test(lines[0])) return null
  const port = Number(lines[0])
  if (!Number.isInteger(port) || port <= 0 || port > 65535) return null
  if (!lines[1].startsWith('/')) return null
  return { port, path: lines[1] }
}

const PENDING_PORT_FILE_ERRORS = new Set(['ENOENT', 'EBUSY', 'EPERM', 'EACCES'])

export type DevToolsPortProbe = { ready: true; active: DevToolsActivePort } | { ready: false; reason: string }

/**
 * What one poll of DevToolsActivePort found: the parsed port and path, or why the file is not
 * ready yet (a missing or locked file, or one written only in part). An unexpected read error is
 * raised rather than treated as pending.
 */
export function probeDevToolsActivePort(read: { text?: string; errorCode?: string }): DevToolsPortProbe {
  if (read.errorCode !== undefined) {
    if (!PENDING_PORT_FILE_ERRORS.has(read.errorCode)) {
      throw new Error(`reading DevToolsActivePort failed: ${read.errorCode}`)
    }
    return { ready: false, reason: read.errorCode }
  }
  const active = parseDevToolsActivePort(read.text ?? '')
  if (active) return { ready: true, active }
  return { ready: false, reason: 'incomplete DevToolsActivePort' }
}

interface SpawnEvents {
  once: (event: string, listener: (...args: unknown[]) => void) => unknown
  on: (event: string, listener: (...args: unknown[]) => void) => unknown
}

/** Waits for a spawned child to start; its error event becomes a rejected start with a clear line. */
export function whenSpawned(child: SpawnEvents, label: string): Promise<void> {
  return new Promise((resolve, reject) => {
    let settled = false
    const onError = (error: unknown): void => {
      const line = `could not start ${label}: ${scrub(errorText(error))}`
      if (settled) {
        console.error(`${runtimeState.label}: ${line}`)
        return
      }
      settled = true
      reject(new Error(line))
    }
    child.once('spawn', () => {
      if (settled) return
      settled = true
      resolve()
    })
    child.on('error', onError)
  })
}

export function scrub(text: string): string {
  return String(text)
    .replace(/\?[^\s'")]*/g, '?…')
    .replace(/[A-Za-z0-9._~+=-]{40,}/g, '…')
}

interface BrowserBuild {
  prefix: string
  exe: string
}

const HEADLESS_SHELL: BrowserBuild = {
  prefix: 'chromium_headless_shell-',
  exe: join('chrome-headless-shell-win64', 'chrome-headless-shell.exe'),
}

const CHROMIUM: BrowserBuild = { prefix: 'chromium-', exe: join('chrome-win64', 'chrome.exe') }

/** Exe of the newest installed build under a Playwright browsers folder, or null when there is none. */
function newestBuild(
  root: string,
  build: BrowserBuild,
  exists: (path: string) => boolean,
  readdir: (path: string) => string[],
): string | null {
  let names: string[] = []
  try {
    names = readdir(root)
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
  }
  const numbers = names
    .filter((name) => name.startsWith(build.prefix) && /^\d+$/.test(name.slice(build.prefix.length)))
    .map((name) => Number(name.slice(build.prefix.length)))
    .sort((a, b) => b - a)
  const paths = numbers.map((number) => join(root, `${build.prefix}${number}`, build.exe))
  return paths.find((path) => exists(path)) ?? null
}

/**
 * The browsers a run may use, in the order it tries them: the newest Playwright headless shell, the
 * newest Chromium under PLAYWRIGHT_BROWSERS_PATH, then Edge. TC3D_BROWSER replaces the whole list.
 */
export function chooseBrowser(
  env: NodeJS.ProcessEnv,
  exists: (path: string) => boolean = existsSync,
  readdir: (path: string) => string[] = readdirSync,
): string[] {
  const custom = env.TC3D_BROWSER?.trim()
  if (custom) return [custom]
  const root = env.PLAYWRIGHT_BROWSERS_PATH?.trim()
  const localAppData = env.LOCALAPPDATA?.trim()
  const shellRoot = root || (localAppData ? join(localAppData, 'ms-playwright') : null)
  const found = [
    shellRoot ? newestBuild(shellRoot, HEADLESS_SHELL, exists, readdir) : null,
    root ? newestBuild(root, CHROMIUM, exists, readdir) : null,
    EDGE_PATHS.find((path) => exists(path)) ?? null,
  ]
  const browsers = found.filter((path) => path !== null)
  if (browsers.length > 0) return browsers
  throw new Error("no browser found: set TC3D_BROWSER, install Playwright's headless shell or install Edge")
}

/** Starts the first browser that can start; each failed one is named on stderr before the next is tried. */
export async function startInOrder<T>(
  browsers: readonly string[],
  start: (browserPath: string) => Promise<T>,
): Promise<{ browser: string; launched: T }> {
  for (const [index, browser] of browsers.entries()) {
    try {
      return { browser, launched: await start(browser) }
    } catch (error) {
      const next = browsers[index + 1]
      if (next === undefined) throw error
      console.error(`${runtimeState.label}: ${browser} did not start: ${scrub(errorText(error))}; trying ${next}`)
    }
  }
  throw new Error('no browser to start')
}

/**
 * Runs in every page document before its scripts: keeps console errors, warnings and uncaught errors.
 * `__stillsLogOff` takes the collector away again.
 */
export function collectLog(): void {
  const top = globalThis as any
  const log = { errors: [] as string[], warnings: [] as string[], thrown: [] as string[] }
  top.__stillsLog = log
  top.__stillsThrew = false
  const add = (list: string[], text: string): void => {
    const line = String(text).slice(0, 2000)
    if (list.length < 100 && !list.includes(line)) list.push(line)
  }
  const format = (args: any[]): string =>
    args.map((arg: any) => (arg instanceof Error ? arg.message : String(arg))).join(' ')
  const originalError = top.console.error
  top.console.error = (...args: any[]): void => {
    add(log.errors, format(args))
    originalError.apply(top.console, args)
  }
  const originalWarn = top.console.warn
  top.console.warn = (...args: any[]): void => {
    add(log.warnings, format(args))
    originalWarn.apply(top.console, args)
  }
  const onError = (event: any): void => {
    top.__stillsThrew = true
    add(log.thrown, 'uncaught: ' + (event?.message ?? event?.error?.message ?? 'error'))
  }
  const onRejection = (event: any): void => {
    top.__stillsThrew = true
    add(log.thrown, 'unhandled: ' + (event?.reason?.message ?? String(event?.reason)))
  }
  top.addEventListener('error', onError)
  top.addEventListener('unhandledrejection', onRejection)
  top.__stillsLogOff = (): void => {
    top.console.error = originalError
    top.console.warn = originalWarn
    top.removeEventListener('error', onError)
    top.removeEventListener('unhandledrejection', onRejection)
    delete top.__stillsLog
    delete top.__stillsThrew
    delete top.__stillsLogOff
  }
}

interface CdpErrorDetails {
  exception?: { description?: string }
  text?: string
}

interface CdpReply {
  exceptionDetails?: CdpErrorDetails
  result?: { value?: unknown }
}

export interface Cdp {
  send: <T = Record<string, unknown>>(
    method: string,
    params?: Record<string, unknown>,
    timeoutMs?: number,
  ) => Promise<T>
  close: () => void
  /** Whether the connection has ended, from either side */
  isClosed: () => boolean
}

interface Attached {
  page: Cdp
  close: () => Promise<void>
}

interface Launched {
  debugPort: number
  browserUrl: string
  child: ChildProcess
}

/** What this process started, and the name its messages begin with. */
export const runtimeState: { children: ChildProcess[]; profile: string | null; label: string } = {
  children: [],
  profile: null,
  label: 'stills',
}

export function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function isRunning(child: ChildProcess): boolean {
  return child.pid !== undefined && child.exitCode === null
}

function stopProcess(child: ChildProcess): void {
  if (!isRunning(child)) return
  if (process.platform === 'win32') {
    spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], {
      stdio: 'ignore',
      windowsHide: true,
      env: withoutIonToken(process.env),
    })
    return
  }
  child.kill('SIGKILL')
}

export function cleanup(): void {
  for (const child of runtimeState.children.splice(0).reverse()) stopProcess(child)
  removeProfile()
}

function removeProfile(): void {
  const profile = runtimeState.profile
  runtimeState.profile = null
  if (!profile) return
  try {
    rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 })
  } catch (error) {
    console.error(`${runtimeState.label}: could not remove the browser profile folder: ${scrub(errorText(error))}`)
  }
}

function pageErrorText(details: CdpErrorDetails): string {
  return scrub(details.exception?.description ?? details.text ?? 'error').slice(0, 400)
}

/** Connects to a debugger address; calls after the connection has ended are refused at once. */
export function connectCdp(url: string): Promise<Cdp> {
  const socket = new WebSocket(url)
  const pending = new Map<
    number,
    { resolve: (value: unknown) => void; reject: (error: Error) => void; timer: ReturnType<typeof setTimeout>; method: string }
  >()
  let nextId = 0
  let closed = false
  socket.onmessage = (event) => {
    const message = JSON.parse(String(event.data)) as { id?: number; error?: { message: string }; result?: unknown }
    if (message.id === undefined) return
    const call = pending.get(message.id)
    if (!call) return
    pending.delete(message.id)
    clearTimeout(call.timer)
    if (message.error) call.reject(new Error(`${call.method}: ${message.error.message}`))
    else call.resolve(message.result)
  }
  socket.onclose = () => {
    closed = true
    for (const call of pending.values()) {
      clearTimeout(call.timer)
      call.reject(new Error(`${call.method}: the browser went away`))
    }
    pending.clear()
  }
  return new Promise((opened, failed) => {
    socket.onopen = () => {
      const send = <T = Record<string, unknown>>(
        method: string,
        params: Record<string, unknown> = {},
        timeoutMs = 60000,
      ): Promise<T> =>
        new Promise<T>((resolve, reject) => {
          if (closed) {
            reject(new Error(`${method}: the browser went away`))
            return
          }
          const id = ++nextId
          const timer = setTimeout(() => {
            pending.delete(id)
            reject(new Error(`${method}: no answer in ${timeoutMs / 1000} s`))
          }, timeoutMs)
          pending.set(id, { resolve: resolve as (value: unknown) => void, reject, timer, method })
          socket.send(JSON.stringify({ id, method, params }))
        })
      opened({ send, close: () => socket.close(), isClosed: () => closed })
    }
    socket.onerror = () => failed(new Error('no CDP connection'))
  })
}

export async function readHealth(url: string): Promise<{ ionToken?: boolean } | null> {
  let reply: Response
  try {
    reply = await fetch(url, { signal: AbortSignal.timeout(3000) })
  } catch {
    return null
  }
  if (!reply.ok) throw new Error(`/api/dev-health answered HTTP ${reply.status}`)
  return (await reply.json()) as { ionToken?: boolean }
}

export function forwardLines(
  stream: NodeJS.ReadableStream | null,
  write: (line: string) => void,
  onLine: (line: string) => void,
): void {
  if (!stream) return
  let pending = ''
  stream.setEncoding('utf8')
  stream.on('data', (chunk: string) => {
    pending += chunk
    let index = pending.indexOf('\n')
    while (index >= 0) {
      const line = pending.slice(0, index).replace(/\r$/, '')
      pending = pending.slice(index + 1)
      onLine(line)
      write(line)
      index = pending.indexOf('\n')
    }
  })
  stream.on('end', () => {
    if (pending.length === 0) return
    const line = pending.replace(/\r$/, '')
    pending = ''
    onLine(line)
    write(line)
  })
}

export async function launchBrowser(browserPath: string, size: [number, number]): Promise<Launched> {
  if (!existsSync(browserPath)) throw new Error(`browser not found: ${browserPath}`)
  removeProfile()
  const profile = mkdtempSync(join(tmpdir(), 'tc3d-stills-'))
  runtimeState.profile = profile
  const flags = [
    '--headless=new',
    '--disable-extensions',
    ...APP_FLAGS,
    '--remote-debugging-port=0',
    `--user-data-dir=${profile}`,
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-sync',
    '--disable-background-networking',
    '--hide-crash-restore-bubble',
    `--window-size=${size[0]},${size[1]}`,
    'about:blank',
  ]
  const child = spawn(browserPath, flags, {
    stdio: 'ignore',
    windowsHide: true,
    env: withoutIonToken(process.env),
  })
  runtimeState.children.push(child)
  try {
    return await waitForDebugPort(child, profile)
  } catch (error) {
    stopProcess(child)
    throw error
  }
}

async function waitForDebugPort(child: ChildProcess, profile: string): Promise<Launched> {
  const started = whenSpawned(child, 'the browser')
  const activePortFile = join(profile, 'DevToolsActivePort')
  let spawned = false
  let lastReason = 'not read yet'
  const deadline = Date.now() + 60000
  while (Date.now() < deadline) {
    if (!spawned) {
      await started
      spawned = true
    }
    if (child.exitCode !== null) {
      throw new Error(`the browser exited with code ${child.exitCode} before opening its debugging port`)
    }
    let probe: DevToolsPortProbe
    try {
      probe = probeDevToolsActivePort({ text: readFileSync(activePortFile, 'utf8') })
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code
      if (code === undefined) throw error
      probe = probeDevToolsActivePort({ errorCode: code })
    }
    if (probe.ready) {
      return {
        debugPort: probe.active.port,
        browserUrl: `ws://127.0.0.1:${probe.active.port}${probe.active.path}`,
        child,
      }
    }
    lastReason = probe.reason
    await sleep(200)
  }
  throw new Error(`the browser did not open its debugging port within 60 s (${lastReason})`)
}

export function makeEvaluate(send: Cdp['send']): (expression: string, timeoutMs?: number) => Promise<unknown> {
  return async (expression: string, timeoutMs = 60000): Promise<unknown> => {
    const reply = await send<CdpReply>('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }, timeoutMs)
    if (reply.exceptionDetails) throw new Error(`page: ${pageErrorText(reply.exceptionDetails)}`)
    return reply.result?.value
  }
}

export async function runPrepareWith(send: Cdp['send'], text: string): Promise<void> {
  const expression = `(async () => {\n${text}\n})()`
  const reply = await send<CdpReply>('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: false }, 120000)
  if (reply.exceptionDetails) throw new Error(`page: ${pageErrorText(reply.exceptionDetails)}`)
}

export async function pollUntil(timeoutMs: number, check: () => Promise<boolean>): Promise<boolean> {
  const end = Date.now() + timeoutMs
  while (Date.now() < end) {
    try {
      if (await check()) return true
    } catch {
      // the page is still loading
    }
    await sleep(250)
  }
  return false
}

export async function attachPage(launched: Launched, size: [number, number]): Promise<Attached> {
  const browser = await connectCdp(launched.browserUrl)
  const target = await browser.send<{ targetId: string }>('Target.createTarget', { url: 'about:blank' })
  const page = await connectCdp(`ws://127.0.0.1:${launched.debugPort}/devtools/page/${target.targetId}`)
  await page.send('Page.enable')
  await page.send('Emulation.setDeviceMetricsOverride', {
    width: size[0],
    height: size[1],
    deviceScaleFactor: 1,
    mobile: false,
  })
  await page.send('Page.addScriptToEvaluateOnNewDocument', { source: `(${collectLog.toString()})()` })
  await page.send('Page.bringToFront')
  const close = async (): Promise<void> => {
    stopProcess(launched.child)
    for (let i = 0; i < 50 && isRunning(launched.child); i++) await sleep(100)
    page.close()
    browser.close()
  }
  return { page, close }
}

/** Whether Node was started on the module with this `import.meta.url`. */
export function isMainModule(moduleUrl: string): boolean {
  const entryPath = process.argv[1]
  if (!entryPath) return false
  try {
    const selfPath = fileURLToPath(moduleUrl)
    if (process.platform === 'win32') {
      return realpathSync(entryPath).toLowerCase() === realpathSync(selfPath).toLowerCase()
    }
    return realpathSync(entryPath) === realpathSync(selfPath)
  } catch {
    return false
  }
}
