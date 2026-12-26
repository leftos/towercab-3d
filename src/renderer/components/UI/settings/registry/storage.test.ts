import { describe, expect, it } from 'vitest'
import { STORAGE_SECTIONS } from '@/components/UI/settings/registry/storage'

describe('the Storage & Replay page', () => {
  it('has its sections, rows and panels in order', () => {
    expect(STORAGE_SECTIONS.map(({ title, items }) => [title, items.map((item) => item.id)])).toEqual([
      ['Storage', ['storage.storage.tileCache', 'storage.storage.clearTerrainCache']],
      ['Replay', ['storage.replay.bufferDuration', 'storage.replay.file']],
    ])
  })
})
