import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { changesSince, type SettingsChanges, withAcknowledged } from '@/stores/settingsChanges'
import { DEFAULT_GLOBAL_SETTINGS, type GlobalSettings } from '@/types'

/** A case the host's merge is tested against too; its settings hold only the sections it is about */
interface SharedCase {
  name: string
  known: Partial<GlobalSettings>
  current?: Partial<GlobalSettings>
  changes: SettingsChanges
  expected: Partial<GlobalSettings>
}

const fixture = resolve(import.meta.dirname, 'fixtures/settings-changes.json')
const cases = JSON.parse(readFileSync(fixture, 'utf8')) as SharedCase[]
const derived = cases.flatMap(({ current, ...rest }) => (current ? [{ ...rest, current }] : []))

const settings = (sections: Partial<GlobalSettings>): GlobalSettings => ({ ...DEFAULT_GLOBAL_SETTINGS, ...sections })


describe('the cases shared with the host', () => {
  it('are there', () => {
    expect(derived.length).toBeGreaterThan(0)
    expect(cases.length).toBeGreaterThan(derived.length)
  })

  it.each(cases)('merge as written: $name', ({ known, changes, expected }) => {
    expect(withAcknowledged(settings(known), changes)).toEqual(settings(expected))
  })

  it.each(derived)('are found as written: $name', ({ known, current, changes }) => {
    // A case with no changes is written as an empty object
    expect(changesSince(settings(known), settings(current))).toEqual(Object.keys(changes).length > 0 ? changes : null)
  })

  it.each(derived)('are not found again once the host has them: $name', ({ known, current, changes }) => {
    expect(changesSince(withAcknowledged(settings(known), changes), settings(current))).toBeNull()
  })
})
