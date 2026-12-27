import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  assetProblems,
  fileListProblems,
  macFileNames,
  mergeMacPlatforms,
  type ReleaseAsset,
  savedFeedPaths,
  savedSetupProblems,
  setupAsset,
  type UpdateFeed,
  versionOfTag,
} from '../scripts/shipping/release/macUpdateFeed'

const VERSION = '1.2.0-alpha'
const TAG = 'v1.2.0-alpha'
const DMG = 'TowerCab.3D_1.2.0-alpha_aarch64.dmg'
const BUNDLE = 'TowerCab.3D_1.2.0-alpha_aarch64.app.tar.gz'
const SIG = 'TowerCab.3D_1.2.0-alpha_aarch64.app.tar.gz.sig'
const MAC_URL = `https://github.com/leftos/towercab-3d/releases/download/${TAG}/${BUNDLE}`

const windowsEntry = {
  signature: 'win-signature',
  url: 'https://api.github.com/repos/leftos/towercab-3d/releases/assets/1',
}

function windowsFeed(): UpdateFeed {
  return {
    version: VERSION,
    notes: '',
    pub_date: '2026-01-01T00:00:00.000Z',
    platforms: { 'windows-x86_64': { ...windowsEntry }, 'windows-x86_64-nsis': { ...windowsEntry } },
  }
}

const release = { version: VERSION, tag: TAG, signature: 'mac-signature' }
const macEntry = { signature: 'mac-signature', url: MAC_URL }

describe('versionOfTag', () => {
  it('drops the leading v', () => {
    expect(versionOfTag(TAG)).toBe(VERSION)
  })
})

describe('mergeMacPlatforms', () => {
  it('adds both Mac entries and keeps the Windows entries and every key in order', () => {
    const feed = windowsFeed()
    const merged = mergeMacPlatforms(feed, release)

    expect(Object.keys(merged)).toEqual(['version', 'notes', 'pub_date', 'platforms'])
    expect(Object.keys(merged.platforms)).toEqual([
      'windows-x86_64',
      'windows-x86_64-nsis',
      'darwin-aarch64',
      'darwin-aarch64-app',
    ])
    expect(merged.platforms['windows-x86_64']).toEqual(windowsEntry)
    expect(merged.platforms['windows-x86_64-nsis']).toEqual(windowsEntry)
    expect(merged.platforms['darwin-aarch64']).toEqual(macEntry)
    expect(merged.platforms['darwin-aarch64-app']).toEqual(macEntry)
    expect(feed).toEqual(windowsFeed())
  })

  it('replaces old Mac entries where they stand', () => {
    const old = { signature: 'old', url: 'https://example.invalid/old' }
    const feed = windowsFeed()
    feed.platforms = { 'darwin-aarch64': old, 'darwin-aarch64-app': old, ...feed.platforms }
    const merged = mergeMacPlatforms(feed, release)

    expect(Object.keys(merged.platforms)).toEqual([
      'darwin-aarch64',
      'darwin-aarch64-app',
      'windows-x86_64',
      'windows-x86_64-nsis',
    ])
    expect(merged.platforms['darwin-aarch64']).toEqual(macEntry)
    expect(merged.platforms['darwin-aarch64-app']).toEqual(macEntry)
  })

  it('refuses a feed of another version', () => {
    const feed = { ...windowsFeed(), version: '1.1.0-alpha' }

    expect(() => mergeMacPlatforms(feed, release)).toThrow('latest.json is for version 1.1.0-alpha, not 1.2.0-alpha')
  })

  it('refuses a feed without a Windows entry', () => {
    const feed = { ...windowsFeed(), platforms: {} }

    expect(() => mergeMacPlatforms(feed, release)).toThrow('latest.json has no windows-x86_64 entry')
  })
})

describe('fileListProblems', () => {
  it('accepts exactly the three files', () => {
    expect(macFileNames(VERSION)).toEqual({ dmg: DMG, bundle: BUNDLE, signature: SIG })
    expect(fileListProblems([SIG, DMG, BUNDLE], VERSION)).toEqual([])
  })

  it.each([DMG, BUNDLE, SIG])('names %s when it is missing', (missing) => {
    const names = [DMG, BUNDLE, SIG].filter((name) => name !== missing)

    expect(fileListProblems(names, VERSION)).toEqual([`missing file: ${missing}`])
  })

  it('refuses an unsigned file', () => {
    const unsigned = 'TowerCab.3D_1.2.0-alpha_aarch64_unsigned.dmg'

    expect(fileListProblems([DMG, BUNDLE, SIG, unsigned], VERSION)).toEqual([`unsigned file: ${unsigned}`])
  })

  it('refuses a file that is none of the three', () => {
    expect(fileListProblems([DMG, BUNDLE, SIG, 'notes.txt'], VERSION)).toEqual(['unexpected file: notes.txt'])
  })
})

const SETUP = 'TowerCab.3D_1.2.0-alpha_x64-setup.exe'

function asset(name: string, state = 'uploaded'): ReleaseAsset {
  return { name, state, size: 5, id: `id-of-${name}` }
}

describe('assetProblems', () => {
  it('accepts a release with the Windows build', () => {
    expect(assetProblems([asset('latest.json'), asset(SETUP)], false)).toEqual([])
  })

  it.each([
    ['latest.json', [asset(SETUP), asset(`${SETUP}.sig`)]],
    ['the setup', [asset('latest.json'), asset(`${SETUP}.sig`)]],
    ['a finished latest.json', [asset('latest.json', 'starter'), asset(SETUP)]],
    ['a finished setup', [asset('latest.json'), asset(SETUP, 'starter')]],
  ])('refuses a release without %s', (_what, assets) => {
    expect(assetProblems(assets, false)).toEqual([expect.stringContaining('the Windows build has not finished')])
  })

  it('accepts a release that lost latest.json when a saved feed stands in', () => {
    expect(assetProblems([asset(SETUP)], true)).toEqual([])
  })

  it('still refuses a release without the setup when a feed is saved', () => {
    expect(assetProblems([], true)).toEqual([expect.stringContaining('_x64-setup.exe')])
  })
})

describe('setupAsset', () => {
  it('keeps the name, size and id of the uploaded installer', () => {
    expect(setupAsset([asset(`${SETUP}.sig`), asset(SETUP)])).toEqual({ name: SETUP, size: 5, id: `id-of-${SETUP}` })
    expect(setupAsset([asset(SETUP, 'starter')])).toBeUndefined()
  })
})

describe('savedSetupProblems', () => {
  const saved = { name: SETUP, size: 5, id: 'first' }
  const changed = ['the Windows build changed since the feed was saved; wait for its latest.json']

  it('accepts the installer the feed was saved with', () => {
    expect(savedSetupProblems(saved, { ...saved })).toEqual([])
  })

  it.each([
    ['another id', { ...saved, id: 'second' }],
    ['another size', { ...saved, size: 6 }],
    ['another name', { ...saved, name: 'Other_x64-setup.exe' }],
  ])('refuses an installer with %s', (_what, current) => {
    expect(savedSetupProblems(saved, current)).toEqual(changed)
  })

  it('refuses a saved feed with no installer beside it', () => {
    expect(savedSetupProblems(undefined, saved)).toEqual(changed)
  })
})

describe('savedFeedPaths', () => {
  it('keeps the two feeds and the installer of a tag under .tmp/mac-upload', () => {
    const folder = join('root', '.tmp', 'mac-upload', TAG)

    expect(savedFeedPaths('root', TAG)).toEqual({
      folder,
      original: join(folder, 'latest.original.json'),
      merged: join(folder, 'latest.json'),
      setup: join(folder, 'setup.json'),
    })
  })
})
