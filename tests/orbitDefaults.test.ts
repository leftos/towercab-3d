import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { DEFAULT_GLOBAL_VIEWPORT_SETTINGS } from '../src/renderer/types/settings'

/** The body of `impl Default for GlobalOrbitSettings` in the host's settings.rs */
function hostOrbitDefault(): string {
  const source = readFileSync(resolve(__dirname, '../src-tauri/src/settings.rs'), 'utf8')
  const body = /impl Default for GlobalOrbitSettings \{[\s\S]*?\n\}/.exec(source)
  if (!body) {
    throw new Error('settings.rs has no `impl Default for GlobalOrbitSettings`')
  }
  return body[0]
}

function hostValue(body: string, field: string): number {
  const value = new RegExp(`\\b${field}: (-?[0-9.]+),`).exec(body)
  if (!value) {
    throw new Error(`GlobalOrbitSettings default gives no number for ${field}`)
  }
  return Number(value[1])
}

describe('orbit camera defaults', () => {
  it('are the same in the frontend and the host', () => {
    const body = hostOrbitDefault()

    expect({
      distance: hostValue(body, 'distance'),
      heading: hostValue(body, 'heading'),
      pitch: hostValue(body, 'pitch'),
    }).toEqual(DEFAULT_GLOBAL_VIEWPORT_SETTINGS.orbitSettings)
  })
})
