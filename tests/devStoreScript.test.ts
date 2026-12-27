import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, join, resolve } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { NODE_FILES, putAirport, removeAirport, scenerySourceRoot, type StoreFiles } from '../scripts/scenery/dev-store'

const REPO = resolve(__dirname, '..')
const SCRIPT = join(REPO, 'scripts', 'scenery', 'dev-store.ts')
const MARKER = 'placed-by-dev-store.txt'
const THROWAWAY = 'KZZZ'
const VERSION = '0.0.0'

let store: string
let source: string

function manifestFor(code: string, models: string[]): string {
  return JSON.stringify({
    type: 'scenery',
    airport: code,
    models: models.map((modelFile) => ({ id: basename(modelFile, '.glb'), modelFile, role: 'tower' })),
  })
}

function writeAirport(root: string, code: string, files: Record<string, string>): void {
  mkdirSync(join(root, code), { recursive: true })
  for (const [name, content] of Object.entries(files)) writeFileSync(join(root, code, name), content)
}

function run(args: string[], env: Record<string, string | undefined> = {}) {
  return spawnSync(process.execPath, [SCRIPT, ...args], {
    cwd: REPO,
    env: { ...process.env, TC3D_DEV_STORE: store, TC3D_SCENERY_DIR: source, ...env },
    encoding: 'utf8',
  })
}

function versionFolder(code: string, version: string): string {
  return join(store, 'files', code, version)
}

function sourceFiles(code: string): string[] {
  return readdirSync(join(source, code)).sort()
}

/** File functions whose copy of the second model throws, as an interrupted put would leave it. */
function failingSecondModel(code: string): StoreFiles {
  let models = 0
  return {
    ...NODE_FILES,
    copyFileSync(from, to) {
      if (from.endsWith('.glb')) {
        models += 1
        if (models === 2) throw Object.assign(new Error(`${code}: the second model could not be read`), { code })
      }
      NODE_FILES.copyFileSync(from, to)
    },
  }
}

beforeEach(() => {
  store = mkdtempSync(join(tmpdir(), 'tc3d-dev-store-'))
  source = mkdtempSync(join(tmpdir(), 'tc3d-dev-scenery-'))
  writeAirport(source, 'KSFO', {
    'tower.glb': 'ksfo-tower-from-temp',
    'terminal.glb': 'ksfo-terminal-from-temp',
    'manifest.json': manifestFor('KSFO', ['tower.glb', 'terminal.glb']),
  })
  writeAirport(source, 'KOAK', {
    'tower.glb': 'koak-tower-from-temp',
    'manifest.json': manifestFor('KOAK', ['tower.glb']),
  })
})

afterEach(() => {
  rmSync(store, { recursive: true, force: true })
  rmSync(source, { recursive: true, force: true })
})

describe('devStoreScript', () => {
  it('takesItsSourceFromTC3DSceneryDirWhenSetElseTheReposScenery', () => {
    expect(scenerySourceRoot({})).toBe(join(REPO, 'scenery'))
    expect(scenerySourceRoot({ TC3D_SCENERY_DIR: '' })).toBe(join(REPO, 'scenery'))
    expect(scenerySourceRoot({ TC3D_SCENERY_DIR: '   ' })).toBe(join(REPO, 'scenery'))
    expect(scenerySourceRoot({ TC3D_SCENERY_DIR: source })).toBe(resolve(source))
    expect(scenerySourceRoot({ TC3D_SCENERY_DIR: ` ${source} ` })).toBe(resolve(source))
  })

  it('putsSceneryIntoTheDevVersionWithMarker', () => {
    const result = run(['put', 'KSFO'])
    expect({ status: result.status, stderr: result.stderr }).toEqual({ status: 0, stderr: '' })
    expect(result.stdout).toContain("reload the app's window to see it")
    expect(result.stdout).toContain(`version ${VERSION}`)
    expect(result.stdout).toContain('installing the listed version replaces the copy')

    const sourceFolder = join(source, 'KSFO')
    const files = sourceFiles('KSFO')
    const target = versionFolder('KSFO', VERSION)
    expect(readdirSync(target).sort()).toEqual([...files, MARKER].sort())
    for (const name of files) expect(readFileSync(join(target, name))).toEqual(readFileSync(join(sourceFolder, name)))
    expect(readFileSync(join(target, 'tower.glb'), 'utf8')).toBe('ksfo-tower-from-temp')
    const marker = readFileSync(join(target, MARKER), 'utf8')
    expect(marker.trimEnd().split('\n')).toHaveLength(1)
    expect(marker).toContain('scripts/scenery/dev-store.ts')
    expect(marker).toContain('KSFO')
    expect(marker).toMatch(/remove/i)
    expect(existsSync(versionFolder('KSFO', '1'))).toBe(false)
    expect(existsSync(join(REPO, 'scenery', THROWAWAY))).toBe(false)
  })

  it('writesTheMarkerBeforeTheFirstModelAndTheManifestLast', () => {
    const events: string[] = []
    const recording: StoreFiles = {
      ...NODE_FILES,
      mkdirSync(path, options) {
        events.push(`mkdir:${basename(path)}`)
        NODE_FILES.mkdirSync(path, options)
      },
      writeFileSync(path, data) {
        events.push(`write:${basename(path)}`)
        NODE_FILES.writeFileSync(path, data)
      },
      copyFileSync(from, to) {
        events.push(`copy:${basename(to)}`)
        NODE_FILES.copyFileSync(from, to)
      },
    }
    putAirport(store, source, 'KSFO', recording)
    expect(events[0]).toBe(`mkdir:${VERSION}`)
    expect(events[1]).toBe(`write:${MARKER}`)
    const copies = events.filter((event) => event.startsWith('copy:'))
    expect(copies.at(-1)).toBe('copy:manifest.json')
    expect(copies.slice(0, -1).sort()).toEqual(['copy:terminal.glb', 'copy:tower.glb'])
  })

  it('anInterruptedPutLeavesAMarkedFolderThatPutAndRemoveAccept', () => {
    for (const code of ['ENOENT', 'EACCES']) {
      expect(() => putAirport(store, source, 'KSFO', failingSecondModel(code))).toThrow(/second model could not be read/)
      const target = versionFolder('KSFO', VERSION)
      expect(existsSync(join(target, MARKER))).toBe(true)
      expect(existsSync(join(target, 'manifest.json'))).toBe(false)
      expect(readdirSync(target).filter((name) => name.endsWith('.glb'))).toHaveLength(1)

      const again = run(['put', 'KSFO'])
      expect({ code, status: again.status, stderr: again.stderr }).toEqual({ code, status: 0, stderr: '' })
      expect(readdirSync(target).sort()).toEqual([...sourceFiles('KSFO'), MARKER].sort())
    }

    expect(() => putAirport(store, source, 'KSFO', failingSecondModel('ENOENT'))).toThrow(/second model could not be read/)
    const target = versionFolder('KSFO', VERSION)
    expect(existsSync(join(target, MARKER))).toBe(true)
    expect(existsSync(join(target, 'manifest.json'))).toBe(false)
    const removed = run(['remove', 'KSFO'])
    expect({ status: removed.status, stderr: removed.stderr }).toEqual({ status: 0, stderr: '' })
    expect(existsSync(target)).toBe(false)
  })

  it('emptiesOrRemovesAMarkedFolderInDeletionOrder', () => {
    const target = versionFolder('KSFO', VERSION)
    mkdirSync(target, { recursive: true })
    writeFileSync(join(target, MARKER), 'marker')
    writeFileSync(join(target, 'manifest.json'), '{}')
    writeFileSync(join(target, 'a.glb'), 'a')
    writeFileSync(join(target, 'z.glb'), 'z')
    const calls: string[] = []
    const recording: StoreFiles = {
      ...NODE_FILES,
      unlinkSync(path) {
        calls.push(`unlink:${basename(path)}`)
        NODE_FILES.unlinkSync(path)
      },
      rmdirSync(path) {
        calls.push(`rmdir:${basename(path)}`)
        NODE_FILES.rmdirSync(path)
      },
    }
    removeAirport(store, source, 'KSFO', recording)
    expect(calls[0]).toBe('unlink:manifest.json')
    expect(calls.slice(-2)).toEqual([`unlink:${MARKER}`, `rmdir:${VERSION}`])
    expect(calls.slice(1, -2).sort()).toEqual(['unlink:a.glb', 'unlink:z.glb'])
    expect(existsSync(target)).toBe(false)

    putAirport(store, source, 'KOAK', NODE_FILES)
    const koak = versionFolder('KOAK', VERSION)
    writeFileSync(join(koak, 'stale.glb'), 'stale')
    const putCalls: string[] = []
    const recordingPut: StoreFiles = {
      ...NODE_FILES,
      unlinkSync(path) {
        putCalls.push(`unlink:${basename(path)}`)
        NODE_FILES.unlinkSync(path)
      },
      rmdirSync(path) {
        putCalls.push(`rmdir:${basename(path)}`)
        NODE_FILES.rmdirSync(path)
      },
    }
    putAirport(store, source, 'KOAK', recordingPut)
    expect(putCalls[0]).toBe('unlink:manifest.json')
    expect(putCalls.slice(-2)).toEqual([`unlink:${MARKER}`, `rmdir:${VERSION}`])
    expect(putCalls.slice(1, -2).sort()).toEqual(['unlink:stale.glb', 'unlink:tower.glb'])
  })

  it('aDeletionFailureNamesTheFileAndLeavesTheMarker', () => {
    const target = versionFolder('KSFO', VERSION)
    mkdirSync(target, { recursive: true })
    writeFileSync(join(target, MARKER), 'marker')
    writeFileSync(join(target, 'manifest.json'), '{}')
    writeFileSync(join(target, 'locked.glb'), 'locked')
    const failing: StoreFiles = {
      ...NODE_FILES,
      unlinkSync(path) {
        if (basename(path) === 'locked.glb') throw Object.assign(new Error('EBUSY: resource busy or locked'), { code: 'EBUSY' })
        NODE_FILES.unlinkSync(path)
      },
    }
    expect(() => removeAirport(store, source, 'KSFO', failing)).toThrow(/locked\.glb/)
    expect(readdirSync(target).sort()).toEqual([MARKER, 'locked.glb'].sort())
    expect(existsSync(target)).toBe(true)

    putAirport(store, source, 'KOAK', NODE_FILES)
    const koak = versionFolder('KOAK', VERSION)
    writeFileSync(join(koak, 'locked.glb'), 'locked')
    expect(() => putAirport(store, source, 'KOAK', failing)).toThrow(/locked\.glb/)
    expect(existsSync(join(koak, MARKER))).toBe(true)
    expect(existsSync(join(koak, 'manifest.json'))).toBe(false)
  })

  it('putAgainOverMarkedFolderEmptiesAndReplacesIt', () => {
    expect(run(['put', 'KSFO']).status).toBe(0)
    writeFileSync(join(versionFolder('KSFO', VERSION), 'stale.glb'), 'stale')
    mkdirSync(versionFolder('KSFO', '2'), { recursive: true })
    writeFileSync(join(versionFolder('KSFO', '2'), MARKER), 'placed by scripts/scenery/dev-store.ts; remove it\n')
    writeFileSync(join(versionFolder('KSFO', '2'), 'keep.glb'), 'keep')

    const again = run(['put', 'KSFO'])
    expect({ status: again.status, stderr: again.stderr }).toEqual({ status: 0, stderr: '' })
    expect(readdirSync(versionFolder('KSFO', VERSION)).sort()).toEqual([...sourceFiles('KSFO'), MARKER].sort())
    expect(existsSync(join(versionFolder('KSFO', VERSION), 'stale.glb'))).toBe(false)
    expect(readdirSync(versionFolder('KSFO', '2')).sort()).toEqual([MARKER, 'keep.glb'].sort())
    expect(readFileSync(join(versionFolder('KSFO', '2'), 'keep.glb'), 'utf8')).toBe('keep')
  })

  it('putRefusesOverAnUnmarkedDevVersion', () => {
    mkdirSync(versionFolder('KSFO', VERSION), { recursive: true })
    writeFileSync(join(versionFolder('KSFO', VERSION), 'app.glb'), 'installed by the app')

    const refused = run(['put', 'KSFO'])
    expect({ status: refused.status, stdout: refused.stdout }).toEqual({ status: 1, stdout: '' })
    expect(refused.stderr).toMatch(/installed by the app/i)
    expect(refused.stderr).toContain(`version ${VERSION} of KSFO`)
    expect(readdirSync(versionFolder('KSFO', VERSION))).toEqual(['app.glb'])
    expect(readFileSync(join(versionFolder('KSFO', VERSION), 'app.glb'), 'utf8')).toBe('installed by the app')
  })

  it('putRefusesOverAnUnmarkedPublishedVersion', () => {
    mkdirSync(versionFolder('KSFO', '2'), { recursive: true })
    writeFileSync(join(versionFolder('KSFO', '2'), 'app.glb'), 'installed by the app')

    const refused = run(['put', 'KSFO'])
    expect({ status: refused.status, stdout: refused.stdout }).toEqual({ status: 1, stdout: '' })
    expect(refused.stderr).toMatch(/version 2/)
    expect(refused.stderr).toMatch(/installed by the app/i)
    expect(existsSync(versionFolder('KSFO', VERSION))).toBe(false)
    expect(readdirSync(versionFolder('KSFO', '2'))).toEqual(['app.glb'])
  })

  it('removeRefusesAnUnmarkedDevVersionAndDeletesNothing', () => {
    mkdirSync(versionFolder('KSFO', VERSION), { recursive: true })
    writeFileSync(join(versionFolder('KSFO', VERSION), 'app.glb'), 'installed by the app')

    const refused = run(['remove', 'KSFO'])
    expect({ status: refused.status, stdout: refused.stdout }).toEqual({ status: 1, stdout: '' })
    expect(refused.stderr).toMatch(/installed by the app/i)
    expect(readdirSync(versionFolder('KSFO', VERSION))).toEqual(['app.glb'])
    expect(readFileSync(join(versionFolder('KSFO', VERSION), 'app.glb'), 'utf8')).toBe('installed by the app')
  })

  it('removesDevVersionOnlyAndLeavesOtherVersionsAlone', () => {
    expect(run(['put', 'KSFO', 'KOAK']).status).toBe(0)
    mkdirSync(versionFolder('KSFO', '2'), { recursive: true })
    writeFileSync(join(versionFolder('KSFO', '2'), 'keep.glb'), 'keep')

    const removed = run(['remove', 'KSFO', 'KOAK'])
    expect({ status: removed.status, stderr: removed.stderr }).toEqual({ status: 0, stderr: '' })
    expect(removed.stdout).toContain("reload the app's window to see it")
    expect(existsSync(versionFolder('KSFO', VERSION))).toBe(false)
    expect(readdirSync(join(store, 'files', 'KOAK'))).toEqual([])
    expect(readdirSync(versionFolder('KSFO', '2'))).toEqual(['keep.glb'])
    expect(readFileSync(join(versionFolder('KSFO', '2'), 'keep.glb'), 'utf8')).toBe('keep')
  })

  it('putThenRemoveLeavesNothing', () => {
    expect(run(['put', 'KSFO']).status).toBe(0)
    const folder = versionFolder('KSFO', VERSION)
    expect(readdirSync(folder)).toContain('tower.glb')

    const removed = run(['remove', 'KSFO'])
    expect({ status: removed.status, stderr: removed.stderr }).toEqual({ status: 0, stderr: '' })
    expect(existsSync(folder)).toBe(false)
    expect(readdirSync(join(store, 'files', 'KSFO'))).toEqual([])

    const again = run(['remove', 'KSFO'])
    expect({ status: again.status, stdout: again.stdout }).toEqual({ status: 1, stdout: '' })
    expect(again.stderr).toContain(`no version ${VERSION} of KSFO in the dev store`)
  })

  it('refusesAFolderWithoutAManifest', () => {
    writeAirport(source, THROWAWAY, { 'tower.glb': 'no manifest' })

    const refused = run(['put', THROWAWAY])
    expect({ status: refused.status, stdout: refused.stdout }).toEqual({ status: 1, stdout: '' })
    expect(refused.stderr).toMatch(/manifest\.json/)
    expect(existsSync(join(store, 'files', THROWAWAY))).toBe(false)
  })

  it('refusesABadCodeAndAFolderNotInScenery', () => {
    for (const code of ['ksfo', 'KSFO1', 'K', 'KLAXX', 'K-1']) {
      const refused = run(['put', code])
      expect({ code, status: refused.status, stdout: refused.stdout }).toEqual({ code, status: 1, stdout: '' })
      expect(refused.stderr).toMatch(/airport code/i)
    }
    const missing = run(['put', 'KXYZ'])
    expect({ status: missing.status, stdout: missing.stdout }).toEqual({ status: 1, stdout: '' })
    expect(missing.stderr).toMatch(/no scenery folder/i)
    expect(readdirSync(store)).toEqual([])
    expect(run(['remove', 'KXYZ']).status).toBe(1)
    expect(run(['put']).status).toBe(1)
    expect(run(['bogus', 'KSFO']).status).toBe(1)
  })
})
