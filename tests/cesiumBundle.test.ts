import { mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { copyAsModule, isCesiumBundle } from './setup/cesiumBundle'
import { WORK_LIMITS } from './setup/budgetVerdict'
import { packageFilesRead } from './setup/moduleLoads'

describe('the copy of the Cesium build', () => {
  const built = 'export const built = 1\n'
  let folder: string
  let source: string
  let target: string

  beforeEach(() => {
    folder = mkdtempSync(join(tmpdir(), 'cesium-bundle-'))
    source = join(folder, 'index.js')
    target = join(folder, 'index.tests-1.0.0.mjs')
    writeFileSync(source, built)
  })

  afterEach(() => {
    rmSync(folder, { recursive: true, force: true })
  })

  it('holds the bytes of the original', () => {
    expect(copyAsModule(source, target, renameSync)).toBe(target)
    expect(readFileSync(target).equals(readFileSync(source))).toBe(true)
  })

  it('is left as it is by a second call', () => {
    copyAsModule(source, target, renameSync)
    const before = new Date('2000-01-01T00:00:00Z')
    utimesSync(target, before, before)
    copyAsModule(source, target, renameSync)
    expect(statSync(target).mtimeMs).toBe(before.getTime())
  })

  it('replaces a file of another size at its name', () => {
    writeFileSync(target, 'half')
    copyAsModule(source, target, renameSync)
    expect(readFileSync(target, 'utf8')).toBe(built)
  })

  it('is taken from another run that renamed first', () => {
    const otherRunFirst = (from: string, to: string) => {
      writeFileSync(to, built)
      throw new Error(`EPERM: ${from}`)
    }
    expect(copyAsModule(source, target, otherRunFirst)).toBe(target)
    expect(readdirSync(folder).filter((name) => name.endsWith('.tmp'))).toEqual([])
  })

  it('throws with both paths and the cause when the rename fails and no copy is there', () => {
    const cause = new Error('EACCES')
    let written = ''
    const refused = (from: string) => {
      written = from
      throw cause
    }
    expect(() => copyAsModule(source, target, refused)).toThrow(expect.objectContaining({ cause }))
    expect(() => copyAsModule(source, target, refused)).toThrow(`to ${target}`)
    expect(() => copyAsModule(source, target, refused)).toThrow(/Cannot rename .*\.tmp to /)
    expect(written).toMatch(/\.tmp$/)
    expect(readdirSync(folder).filter((name) => name.endsWith('.tmp'))).toEqual([])
  })

  it('is recognised by its URL, also with a query', () => {
    const url = pathToFileURL(copyAsModule(source, target, renameSync)).href
    expect(isCesiumBundle(url)).toBe(true)
    expect(isCesiumBundle(`${url}?v=1`)).toBe(true)
  })

  it('is told apart from the original and from a file of another package', () => {
    expect(isCesiumBundle(pathToFileURL(source).href)).toBe(false)
    expect(isCesiumBundle(pathToFileURL(join(folder, 'node_modules', 'zustand', 'index.mjs')).href)).toBe(false)
  })
})

describe('the count of package files', () => {
  it('takes a loaded bundle for a load-sized number of files, and another package file for one', () => {
    const folder = pathToFileURL(tmpdir()).href
    expect(packageFilesRead(`${folder}/cesium/index.tests-1.0.0.mjs`)).toBeGreaterThan(WORK_LIMITS.packageFiles)
    expect(packageFilesRead(`${folder}/zustand/index.mjs`)).toBe(1)
    expect(packageFilesRead('node:fs')).toBe(0)
  })
})
