/** The app the film script serves itself: a release's build with the dev tools in it, or the development server. */

import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, rmSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { withoutIonToken } from '../childEnv.ts'
import { DEV_TOOLS_BUILDS_DIR } from '../devTools.ts'
import { errorText, forwardLines, runtimeState, scrub, whenSpawned } from '../stills/browser.ts'
import { startServer } from '../stills/session.ts'
import { WEB_CACHE_PAGE_VARIABLE } from '../webCache/config.ts'

/** A build that has not ended within this time is taken as hung. */
const BUILD_HUNG_MS = 600_000

/** A build folder untouched for this long was left behind by a run that was killed. */
const LEFT_BEHIND_MS = 86_400_000

/** The folder this process builds into, until it is removed. */
let ownBuild: string | null = null

/**
 * Waits for work a child process does.
 *
 * @throws Error starting with "hung:" when it takes longer than `hungMs`; the child is then killed
 */
export async function orHung<T>(work: Promise<T>, what: string, hungMs: number, kill: () => void): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const hung = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      kill()
      reject(new Error(`hung: ${what} had not ended after ${Math.round(hungMs / 1000)} s`))
    }, hungMs)
  })
  try {
    return await Promise.race([work, hung])
  } finally {
    clearTimeout(timer)
  }
}

function removeFolder(path: string): void {
  try {
    rmSync(path, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 })
  } catch (error) {
    console.error(`${runtimeState.label}: could not remove the build folder ${path}: ${errorText(error)}`)
  }
}

/** Removes the build folders under `root` that a run left behind over a day before `nowMs`. */
export function removeOldBuilds(root: string, nowMs: number): void {
  if (!existsSync(root)) return
  for (const entry of readdirSync(root, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue
    const path = join(root, entry.name)
    const found = statSync(path, { throwIfNoEntry: false })
    if (found && nowMs - found.mtimeMs > LEFT_BEHIND_MS) removeFolder(path)
  }
}

/** Makes the folder this run builds into, which no other run writes; `removeBuildFolder` removes it. */
export function createBuildFolder(root: string): string {
  ownBuild = join(root, `film-${randomUUID()}`)
  mkdirSync(ownBuild, { recursive: true })
  return ownBuild
}

/** Removes the folder this run built into, if it did; the server that serves it has to be stopped before. */
export function removeBuildFolder(): void {
  const folder = ownBuild
  ownBuild = null
  if (folder) removeFolder(folder)
}

/** Builds the frontend as a release does, with the test hook kept in it, into a folder. */
async function buildApp(repoRoot: string, folder: string): Promise<void> {
  const viteBin = join(repoRoot, 'node_modules', 'vite', 'bin', 'vite.js')
  const child = spawn(process.execPath, [viteBin, 'build', '--outDir', folder], {
    cwd: repoRoot,
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
    env: { ...withoutIonToken(process.env), TC3D_DEV_TOOLS: '1', [WEB_CACHE_PAGE_VARIABLE]: '1' },
  })
  runtimeState.children.push(child)
  forwardLines(child.stdout, (line) => process.stdout.write(`${scrub(line)}\n`), () => {})
  forwardLines(child.stderr, (line) => process.stderr.write(`${scrub(line)}\n`), () => {})
  const ended = new Promise<number | null>((resolve) => child.once('close', resolve))
  await whenSpawned(child, 'the build')
  const code = await orHung(ended, 'the build of the app', BUILD_HUNG_MS, () => child.kill('SIGKILL'))
  if (code !== 0) throw new Error(`the build of the app ended with code ${code}`)
}

/** Starts the server a run films from; without `isDevServer` the app is built first, into this run's own folder. */
export async function startFilmServer(repoRoot: string, isDevServer: boolean): Promise<{ origin: string; port: number }> {
  if (isDevServer) return startServer(repoRoot, [])
  const root = join(repoRoot, DEV_TOOLS_BUILDS_DIR)
  removeOldBuilds(root, Date.now())
  const folder = createBuildFolder(root)
  console.log('film: building the app with the dev tools')
  await buildApp(repoRoot, folder)
  return startServer(repoRoot, [folder, '--config', 'scripts/dev/film/filmServe.config.ts'])
}
