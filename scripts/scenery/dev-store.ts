#!/usr/bin/env node
import {
  copyFileSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  rmdirSync,
  rmSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')
const AIRPORT_CODE = /^[A-Z0-9]{3,4}$/
const RELEASE = '1'
const MARKER = 'placed-by-dev-store.txt'
const MANIFEST = 'manifest.json'

interface DirentLike {
  name: string
  isFile(): boolean
  isDirectory(): boolean
  isSymbolicLink(): boolean
}

/** The file operations the script uses, injectable so tests can observe or fail them. */
export interface StoreFiles {
  copyFileSync(source: string, target: string): void
  existsSync(path: string): boolean
  lstatSync(path: string): { isDirectory(): boolean; isFile(): boolean }
  mkdirSync(path: string, options: { recursive: true }): void
  readdirSync(path: string, options: { withFileTypes: true }): DirentLike[]
  rmdirSync(path: string): void
  rmSync(path: string, options: { recursive: true; force: true }): void
  statSync(path: string): { isDirectory(): boolean; isFile(): boolean }
  unlinkSync(path: string): void
  writeFileSync(path: string, data: string): void
}

export const NODE_FILES: StoreFiles = {
  copyFileSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  rmdirSync,
  rmSync,
  statSync,
  unlinkSync,
  writeFileSync,
}

export function storeRoot(env: Record<string, string | undefined>): string {
  const configured = env.TC3D_DEV_STORE?.trim()
  if (configured) return resolve(configured)
  const localAppData = env.LOCALAPPDATA?.trim()
  if (!localAppData) throw new Error('LOCALAPPDATA is not set; set TC3D_DEV_STORE to the dev store folder')
  return join(localAppData, 'com.towercab.viewer.dev', 'scenery')
}

/** The folder the airports are copied from: `TC3D_SCENERY_DIR` when set and not blank, else the repo's `scenery/`. */
export function scenerySourceRoot(env: Record<string, string | undefined>): string {
  const configured = env.TC3D_SCENERY_DIR?.trim()
  return configured ? resolve(configured) : join(REPO, 'scenery')
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

function errorCode(error: unknown): string | undefined {
  return (error as { code?: string }).code
}

function sceneryFolder(sourceRoot: string, code: string, files: StoreFiles): string {
  if (!AIRPORT_CODE.test(code)) throw new Error(`${code} is not an airport code (3 or 4 of A-Z and 0-9)`)
  const folder = join(sourceRoot, code)
  if (!files.existsSync(folder) || !files.statSync(folder).isDirectory()) {
    throw new Error(`no scenery folder for ${code} in scenery/`)
  }
  return folder
}

function checkedSource(sourceRoot: string, code: string, files: StoreFiles): string {
  const source = sceneryFolder(sourceRoot, code, files)
  const manifest = join(source, MANIFEST)
  if (!files.existsSync(manifest) || !files.statSync(manifest).isFile()) {
    throw new Error(`scenery/${code} has no ${MANIFEST}`)
  }
  return source
}

function isPlaced(folder: string, files: StoreFiles): boolean {
  try {
    return files.lstatSync(join(folder, MARKER)).isFile()
  } catch (error) {
    const code = errorCode(error)
    if (code === 'ENOENT' || code === 'ENOTDIR') return false
    throw error
  }
}

function releaseFolders(root: string, code: string, files: StoreFiles): string[] {
  const airport = join(root, 'files', code)
  if (!files.existsSync(airport)) return []
  try {
    return files
      .readdirSync(airport, { withFileTypes: true })
      .filter((entry) => entry.isDirectory() || entry.isSymbolicLink())
      .map((entry) => entry.name)
  } catch (error) {
    const code = errorCode(error)
    if (code === 'ENOENT' || code === 'ENOTDIR') return []
    throw error
  }
}

function refuseUnmarked(root: string, code: string, files: StoreFiles): void {
  for (const name of releaseFolders(root, code, files)) {
    if (!isPlaced(join(root, 'files', code, name), files)) {
      throw new Error(`release ${name} of ${code} was installed by the app, not placed by this script; refusing to touch it`)
    }
  }
}

function checkRemove(root: string, sourceRoot: string, code: string, files: StoreFiles): void {
  sceneryFolder(sourceRoot, code, files)
  const target = join(root, 'files', code, RELEASE)
  if (!isPlaced(target, files)) {
    throw new Error(
      files.existsSync(target)
        ? `release ${RELEASE} of ${code} was installed by the app, not placed by this script; remove it in the app`
        : `no release ${RELEASE} of ${code} in the dev store`,
    )
  }
}

function markerLine(code: string): string {
  return `placed here by scripts/scenery/dev-store.ts; remove it with: node scripts/scenery/dev-store.ts remove ${code}\n`
}

function deleteEntry(path: string, name: string, files: StoreFiles): void {
  try {
    if (files.lstatSync(path).isDirectory()) files.rmSync(path, { recursive: true, force: true })
    else files.unlinkSync(path)
  } catch (error) {
    throw new Error(`could not delete ${name}: ${messageOf(error)}`)
  }
}

/** Empties a marked release folder: manifest first, everything else, the marker last, then the folder. */
function clearReleaseFolder(folder: string, files: StoreFiles): void {
  if (!files.existsSync(folder)) return
  const names = files.readdirSync(folder, { withFileTypes: true }).map((entry) => entry.name)
  if (names.includes(MANIFEST)) deleteEntry(join(folder, MANIFEST), MANIFEST, files)
  const rest = names.filter((name) => name !== MANIFEST && name !== MARKER).sort()
  for (const name of rest) deleteEntry(join(folder, name), name, files)
  if (names.includes(MARKER)) deleteEntry(join(folder, MARKER), MARKER, files)
  try {
    files.rmdirSync(folder)
  } catch (error) {
    throw new Error(`could not remove ${folder}: ${messageOf(error)}`)
  }
}

function copyFile(from: string, to: string, name: string, files: StoreFiles): void {
  try {
    files.copyFileSync(from, to)
  } catch (error) {
    throw new Error(`could not copy ${name}: ${messageOf(error)}`)
  }
}

/** Puts `code` into release 1 of the dev store, replacing a folder this script placed there. */
export function putAirport(root: string, sourceRoot: string, code: string, files: StoreFiles): void {
  const source = checkedSource(sourceRoot, code, files)
  refuseUnmarked(root, code, files)
  const target = join(root, 'files', code, RELEASE)
  clearReleaseFolder(target, files)
  files.mkdirSync(target, { recursive: true })
  files.writeFileSync(join(target, MARKER), markerLine(code))
  const names = files
    .readdirSync(source, { withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => entry.name)
  for (const name of names.filter((name) => name !== MANIFEST)) {
    copyFile(join(source, name), join(target, name), name, files)
  }
  copyFile(join(source, MANIFEST), join(target, MANIFEST), MANIFEST, files)
}

/** Removes release 1 of `code` from the dev store when this script placed it there. */
export function removeAirport(root: string, sourceRoot: string, code: string, files: StoreFiles): void {
  checkRemove(root, sourceRoot, code, files)
  clearReleaseFolder(join(root, 'files', code, RELEASE), files)
}

function validate(root: string, sourceRoot: string, command: Command, code: string, files: StoreFiles): void {
  if (command === 'put') {
    checkedSource(sourceRoot, code, files)
    refuseUnmarked(root, code, files)
  } else {
    checkRemove(root, sourceRoot, code, files)
  }
}

function putDone(list: string): string {
  return (
    `installed ${list} into the dev store as release ${RELEASE}; reload the app's window to see it; ` +
    'take it out with remove before you install a published release, since the app takes release 1 for already installed'
  )
}

function removeDone(list: string): string {
  return `removed release ${RELEASE} of ${list} from the dev store; reload the app's window to see it`
}

type Command = 'put' | 'remove'

function parseCommand(value: string | undefined): Command | null {
  return value === 'put' || value === 'remove' ? value : null
}

function usage(): number {
  console.error('usage: node scripts/scenery/dev-store.ts put|remove <ICAO>...')
  return 1
}

function execute(root: string, source: string, command: Command, codes: string[], files: StoreFiles): void {
  for (const code of codes) validate(root, source, command, code, files)
  for (const code of codes) {
    if (command === 'put') putAirport(root, source, code, files)
    else removeAirport(root, source, code, files)
  }
  console.log(command === 'put' ? putDone(codes.join(', ')) : removeDone(codes.join(', ')))
}

function main(argv: string[], env: Record<string, string | undefined>, files: StoreFiles): number {
  const [rawCommand, ...codes] = argv
  const command = parseCommand(rawCommand)
  if (!command || codes.length === 0) return usage()
  try {
    const root = storeRoot(env)
    const source = scenerySourceRoot(env)
    execute(root, source, command, codes, files)
    return 0
  } catch (error) {
    console.error(`dev-store: ${messageOf(error)}`)
    return 1
  }
}

function isEntryPoint(): boolean {
  if (!process.argv[1]) return false
  const invoked = resolve(process.argv[1])
  const self = fileURLToPath(import.meta.url)
  return process.platform === 'win32' ? invoked.toLowerCase() === self.toLowerCase() : invoked === self
}

if (isEntryPoint()) process.exitCode = main(process.argv.slice(2), process.env, NODE_FILES)
