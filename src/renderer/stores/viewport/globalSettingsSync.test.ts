import { describe, expect, it } from 'vitest'
import type { AirportViewportConfig, GlobalAirportViewportConfig } from '@/types'
import { mergeGlobalAirportConfig, toGlobalAirportConfig, toGlobalAirportConfigs } from './globalSettingsSync'

const local = (parts: Partial<AirportViewportConfig>): AirportViewportConfig => ({
  viewports: [],
  activeViewportId: 'main',
  ...parts,
})

describe('the bookmark list an airport shares', () => {
  it('is sent when it is empty', () => {
    expect(toGlobalAirportConfig(local({ bookmarks: {} }))).toEqual({ bookmarks: {} })
    expect(toGlobalAirportConfigs({ KOAK: local({ bookmarks: {} }) })).toEqual({ KOAK: { bookmarks: {} } })
  })

  it('is left out when the device holds none', () => {
    expect(toGlobalAirportConfig(local({}))).toEqual({})
    expect(toGlobalAirportConfigs({ KOAK: local({}) })).toEqual({})
  })

  it('replaces the device list when it is empty', () => {
    expect(mergeGlobalAirportConfig({ bookmarks: {} })).toEqual({ bookmarks: {} })
  })

  it('leaves the device list alone when the host knows none', () => {
    const shared: GlobalAirportViewportConfig = { datablockPosition: 7 }
    expect(mergeGlobalAirportConfig(shared)).not.toHaveProperty('bookmarks')
  })
})
