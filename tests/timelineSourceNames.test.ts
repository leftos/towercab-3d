import { describe, expect, it, vi } from 'vitest'

/** A window before the app's modules load, which read it */
vi.hoisted(() => {
  const listeners = { addEventListener: () => {}, removeEventListener: () => {} }
  globalThis.window = { ...listeners, location: { search: '', href: 'http://localhost/' } } as unknown as Window & typeof globalThis
})

import { SOURCE_COLORS, SOURCE_NAMES } from '@/components/UI/AircraftTimelineModal'

describe('the sources of the timeline', () => {
  it('each have a name to show beside their colour', () => {
    expect(Object.keys(SOURCE_NAMES ?? {}).sort()).toEqual(Object.keys(SOURCE_COLORS ?? {}).sort())
    for (const name of Object.values(SOURCE_NAMES)) expect(name).toMatch(/\S/)
  })
})
