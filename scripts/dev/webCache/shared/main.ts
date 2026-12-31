import { appendFileSync, mkdirSync, renameSync, statSync } from 'node:fs'
import type { Server } from 'node:http'
import { isIPv4 } from 'node:net'
import type { Socket } from 'node:net'
import { networkInterfaces } from 'node:os'
import { dirname } from 'node:path'
import { parseArgs } from 'node:util'
import { webCacheSettingsFromEnv } from '../config.ts'
import { createFolderStore, errorCode } from '../store.ts'
import { createSharedService, MARKER, MARKER_VALUE, atMostOnce, STATUS_PATH } from './service.ts'
import type { ServiceCounts, SharedService } from './service.ts'

const ADDRESS_EVERY_MS = 5000
const HOUR_MS = 3_600_000
const STATUS_TIMEOUT_MS = 2000
const MAX_LOG_BYTES = 2 ** 20

interface Arguments {
  address: string
  port: number
  allowed: readonly string[]
  build: string
  logFile: string
}

export interface RunOptions extends Omit<Arguments, 'logFile'> {
  folder: { dir: string; maxBytes: number }
  log: (line: string) => void
  now: () => number
  /** Calls `end` after `ms`; what it returns stops the timer */
  startTimer: (ms: number, end: () => void) => () => void
  /** The addresses this machine has now */
  addresses: () => readonly string[]
}

function isPort(text: string): boolean {
  return /^\d{1,5}$/.test(text) && Number(text) <= 65535
}

/**
 * Reads the service's arguments.
 *
 * Raises:
 *     Error: One is missing or unknown, or would open the service to more than the callers that are named.
 */
function argumentsOf(argv: readonly string[]): Arguments {
  const text = { type: 'string' } as const
  const { values } = parseArgs({
    args: [...argv],
    options: { address: text, port: text, allow: { type: 'string', multiple: true }, build: text, log: text },
  })
  const { address, port, allow, build, log } = { address: '', port: '', allow: [], build: '', log: '', ...values }
  const problems: [boolean, string][] = [
    [!isIPv4(address) || address === '0.0.0.0', '--address has to be one IPv4 address of this machine'],
    [!isPort(port), '--port has to be a port'],
    [allow.length === 0 || !allow.every((caller) => isIPv4(caller)), '--allow has to name the IPv4 address of a caller'],
    [allow.includes(address), '--allow cannot name the address of this machine'],
    [build === '' || log === '', '--build and --log have to be given'],
  ]
  const problem = problems.find(([isWrong]) => isWrong)
  if (problem) throw new Error(problem[1])
  return { address, port: Number(port), allowed: allow, build, logFile: log }
}

/** Writes lines to a file that is put aside, over the one before it, when it is full. */
function fileLog(path: string): (line: string) => void {
  mkdirSync(dirname(path), { recursive: true })
  return (line) => {
    const text = `${new Date().toISOString()} ${line}\n`
    try {
      const size = statSync(path, { throwIfNoEntry: false })?.size ?? 0
      if (size + text.length > MAX_LOG_BYTES) renameSync(path, `${path}.1`)
      appendFileSync(path, text)
    } catch (error) {
      console.error(`could not write the log (${errorCode(error)})`)
    }
  }
}

function listen(server: Server, port: number, address: string): Promise<void> {
  return new Promise((done, fail) => {
    server.once('error', fail)
    server.listen(port, address, () => {
      server.off('error', fail)
      done()
    })
  })
}

/** Whether what holds the port is this service. */
async function isOurs({ address, port, startTimer }: RunOptions): Promise<boolean> {
  const controller = new AbortController()
  const stop = startTimer(STATUS_TIMEOUT_MS, () => controller.abort())
  try {
    const headers = { [MARKER]: MARKER_VALUE }
    const reply = await fetch(`http://${address}:${port}${STATUS_PATH}`, { headers, redirect: 'manual', signal: controller.signal })
    await reply.body?.cancel()
    return reply.headers.get(MARKER) === MARKER_VALUE
  } catch {
    // No HTTP, or no answer in time: not this service, which the caller logs.
    return false
  } finally {
    stop()
  }
}

/** Listens once the machine has the address; false when the port is taken. */
async function listenWhenThere(server: Server, { address, port, addresses, startTimer, log }: RunOptions): Promise<boolean> {
  for (let isSaid = false; ; isSaid = true) {
    try {
      if (addresses().includes(address)) {
        await listen(server, port, address)
        return true
      }
    } catch (error) {
      if (errorCode(error) === 'EADDRINUSE') return false
      if (errorCode(error) !== 'EADDRNOTAVAIL') throw error
    }
    if (!isSaid) log(`waiting for the address ${address}`)
    await new Promise<void>((done) => startTimer(ADDRESS_EVERY_MS, done))
  }
}

function countsLine({ hits, misses, taken, takenBytes, refused, faults }: ServiceCounts): string {
  const written = `${taken} taken (${(takenBytes / 2 ** 20).toFixed(1)} MB)`
  return `since the start: ${hits} hits, ${misses} misses, ${written}, ${refused} refused, ${faults} faults`
}

function logHourly(service: SharedService, { log, startTimer }: Pick<RunOptions, 'log' | 'startTimer'>): void {
  startTimer(HOUR_MS, () => {
    log(countsLine(service.counts()))
    logHourly(service, { log, startTimer })
  })
}

/**
 * Runs the service, waiting for its address first. Resolves to the running service, or to the exit code of a copy that
 * finds the port taken: 0 when this service holds it, 1 when another program does. Such a copy never opens the folder.
 */
export async function runService(options: RunOptions): Promise<SharedService | number> {
  const { address, allowed, build, folder, log, now } = options
  const say = atMostOnce(log, now)
  const store = createFolderStore({ ...folder, now, warn: say, note: say })
  const sourceOf = (socket: Socket): string | undefined => socket.remoteAddress
  const service = createSharedService({ store, address, allowed, build, maxBytes: folder.maxBytes, now, log, sourceOf })
  if (!(await listenWhenThere(service.server, options))) {
    const isRunning = await isOurs(options)
    log(isRunning ? 'the service runs already; this copy ends' : 'another program holds the port; the service ends')
    return isRunning ? 0 : 1
  }
  service.server.on('error', (error) => say(`the listener failed (${errorCode(error)})`))
  const listening = service.server.address()
  const port = typeof listening === 'object' ? listening?.port : options.port
  log(`build ${build} started on ${address}:${port}; ${allowed.length} callers; limit ${folder.maxBytes / 2 ** 30} GB`)
  store.start().then(
    (bytes) => {
      service.setBytesAtStart(bytes)
      log(`the folder holds ${(bytes / 2 ** 30).toFixed(2)} GB`)
    },
    (error: unknown) => log(`could not look through the folder (${errorCode(error)})`),
  )
  logHourly(service, options)
  return service
}

/** The folder's settings; one that is wrong ends the service with a line that names its variable. */
function settingsOrEnd(log: (line: string) => void): { dir: string; maxBytes: number } {
  let problem = 'TC3D_WEB_CACHE=off is set on this machine'
  try {
    const settings = webCacheSettingsFromEnv(process.env)
    if (settings) return { dir: settings.dir, maxBytes: settings.maxBytes }
  } catch (error) {
    // These errors name a variable, never its value.
    problem = error instanceof Error ? error.message : 'the settings cannot be read'
  }
  log(`${problem}; the service ends`)
  process.exit(1)
}

async function main(): Promise<void> {
  const { logFile, ...given } = argumentsOf(process.argv.slice(2))
  const log = fileLog(logFile)
  const end = (error: unknown): never => {
    log(`ended by an error (${errorCode(error)})`)
    process.exit(1)
  }
  process.on('uncaughtException', end)
  const result = await runService({
    ...given,
    folder: settingsOrEnd(log),
    log,
    now: Date.now,
    startTimer: (ms, done) => {
      const timer = setTimeout(done, ms)
      return () => clearTimeout(timer)
    },
    addresses: () => Object.values(networkInterfaces()).flatMap((all) => (all ?? []).map(({ address }) => address)),
  }).catch(end)
  if (typeof result === 'number') process.exit(result)
}

if (import.meta.main) await main()
