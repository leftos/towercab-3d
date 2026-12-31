import { beforeEach, describe, expect, it, vi } from 'vitest'

const fakes = vi.hoisted(() => ({
  files: [] as string[],
  read: {} as Record<string, string | Error>,
  refused: new Set<string>(),
  unlistable: false,
}))

vi.mock('@tauri-apps/api/path', () => ({ appDataDir: async () => 'C:/data/com.towercab.app' }))
vi.mock('@tauri-apps/plugin-fs', () => ({
  exists: async () => true,
  readDir: async () => {
    if (fakes.unlistable) throw new Error('access denied')
    return fakes.files.map((name) => ({ name }))
  },
  readFile: async (path: string) => {
    const content = fakes.read[path.slice(path.lastIndexOf('/') + 1)]
    if (content instanceof Error) throw content
    return new TextEncoder().encode(content)
  },
}))
vi.mock('@/stores/settingsStore', () => ({
  useSettingsStore: {
    getState: () => ({ importSettings: (json: string) => !fakes.refused.has(JSON.parse(json).tag) }),
  },
}))

import { isMigrationComplete, migrateFromElectron, reimportFromElectron, setMigrationComplete } from '@/services/MigrationService'

/** A file holding settings under the key the old version used */
const settings = (tag: string) => `settings-store {"state":{"tag":"${tag}"},"version":0}`
const BROKEN = 'settings-store {"state":{"tag":},"version":0}'

beforeEach(() => {
  const items = new Map<string, string>()
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => items.set(key, value),
    removeItem: (key: string) => items.delete(key),
  })
  vi.stubGlobal('window', { __TAURI__: {} })
  vi.spyOn(console, 'log').mockImplementation(() => {})
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  vi.spyOn(console, 'error').mockImplementation(() => {})
  fakes.refused = new Set()
  fakes.unlistable = false
})

/** Puts the files in the old folder, the newest first */
function folder(files: Record<string, string | Error>): void {
  fakes.files = Object.keys(files)
  fakes.read = files
}

describe('the move of settings from the old Electron version', () => {
  it.each([
    ['a file cannot be read', { '000001.log': new Error('locked') }, []],
    ['a file holds broken JSON', { '000001.log': BROKEN }, []],
    ['the settings are refused', { '000001.log': settings('bad') }, ['bad']],
  ])('fails, and is not run at the next start, when %s', async (_case, files, refused) => {
    folder(files)
    fakes.refused = new Set(refused)

    expect(await migrateFromElectron()).toMatchObject({ success: false, settingsFound: false })
    expect(isMigrationComplete()).toBe(true)
  })

  it('is run again at the next start when the old folder cannot be listed', async () => {
    folder({})
    fakes.unlistable = true

    expect(await migrateFromElectron()).toMatchObject({ success: false, settingsFound: false })
    expect(isMigrationComplete()).toBe(false)
  })

  it('succeeds when a good file follows a failed one', async () => {
    folder({ '000002.log': new Error('locked'), '000001.log': settings('good') })

    expect(await migrateFromElectron()).toMatchObject({ success: true, settingsFound: true })
    expect(isMigrationComplete()).toBe(true)
  })

  it('succeeds with nothing found when no file fails and none holds settings', async () => {
    folder({ '000001.log': 'nothing here' })

    expect(await migrateFromElectron()).toMatchObject({ success: true, settingsFound: false })
    expect(isMigrationComplete()).toBe(true)
  })
})

describe('the import button for the old Electron settings', () => {
  it.each([
    ['a file fails', { '000001.log': new Error('locked') }, false, { success: false, settingsFound: false }],
    ['the folder cannot be listed', {}, true, { success: false, settingsFound: false }],
    ['the settings are imported', { '000001.log': settings('good') }, false, { success: true, settingsFound: true }],
    ['nothing is found', { '000001.log': 'nothing here' }, false, { success: true, settingsFound: false }],
  ])('tries again and leaves the start alone when %s', async (_case, files, unlistable, result) => {
    setMigrationComplete()
    folder(files)
    fakes.unlistable = unlistable

    expect(await reimportFromElectron()).toMatchObject(result)
    expect(isMigrationComplete()).toBe(true)
  })
})
