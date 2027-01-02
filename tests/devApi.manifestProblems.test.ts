import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { discoverMods } from '../scripts/dev/mods'

const GOOD = '{"type":"scenery","airport":"KSFO","models":[]}'
const NO_SCENERY = null

let root: string

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'tc3d-manifest-problems-'))
})
afterEach(() => rmSync(root, { recursive: true, force: true }))

function place(folder: string, manifest: string | Uint8Array): void {
  mkdirSync(join(root, folder), { recursive: true })
  writeFileSync(join(root, folder, 'manifest.json'), manifest)
}

/** The path, type and problem of every mod of the mods folder */
function found(): unknown[] {
  return discoverMods(root, NO_SCENERY, () => {}).map((mod) => [mod.path, mod.modType, mod.problem])
}

describe('the dev server lists a manifest that gives no mod', () => {
  it.each([
    ['one cut short', '{"type":"scenery",', 'invalidJson'],
    ['a good one after a byte order mark', `\ufeff${GOOD}`, 'byteOrderMark'],
    ['bytes that are not UTF-8', Uint8Array.from([0x7b, 0x22, 0xff, 0x22, 0x7d]), 'unreadable'],
    ['a type the app does not know', '{"type":"boat"}', 'unknownType'],
    ['a type that is no text', '{"type":5,"models":[]}', 'unknownType'],
    ['the fields of a mod and no type', '{"airport":"KSFO","models":[]}', 'missingType'],
  ])('%s', (_name, manifest, problem) => {
    place('KSFO', manifest)
    expect(found()).toEqual([['mods/KSFO', 'unknown', problem]])
  })

  it('with the name of the repository it is in', () => {
    place('repo/scenery/KSFO', 'not json')
    mkdirSync(join(root, 'repo', '.git'))
    expect(discoverMods(root, NO_SCENERY, () => {})).toEqual([
      {
        id: 'mods/repo/scenery/ksfo',
        path: 'mods/repo/scenery/KSFO',
        modType: 'unknown',
        problem: 'invalidJson',
        isGitRepo: true,
        repoName: 'repo',
        official: false,
      },
    ])
  })

  it('but not one inside the folder of a mod', () => {
    place('a', GOOD)
    place('a/b', 'not json')
    expect(found()).toEqual([['mods/a', 'scenery', null]])
  })

  it('also one below a manifest that is no manifest of a mod', () => {
    place('a', '{"name":"x","icons":[]}')
    place('a/b', 'not json')
    expect(found()).toEqual([['mods/a/b', 'unknown', 'invalidJson']])
  })

  it('but not one below another that gives no mod', () => {
    place('a', 'not json')
    place('a/b', 'not json')
    expect(found()).toEqual([['mods/a', 'unknown', 'invalidJson']])
  })

  it.each(['{"name":"x","icons":[]}', '[]', '"x"'])('but not %s, which is no manifest of a mod', (manifest) => {
    place('page', manifest)
    expect(found()).toEqual([])
  })

  it.each([
    ['{"airports":["KOAK"]}', 'tower'],
    ['{"aircraftTypes":["B738"]}', 'aircraft'],
  ])('and takes %s as %s', (manifest, type) => {
    place('KOAK', manifest)
    expect(found()).toEqual([['mods/KOAK', type, null]])
  })
})
