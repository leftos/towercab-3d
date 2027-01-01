import { describe, expect, it } from 'vitest'
import { formatTopdownHeight } from '@/utils/topdownHeight'

describe('formatTopdownHeight', () => {
  it('reads a height of 4572 m as 15,000 ft', () => {
    expect(formatTopdownHeight(4572)).toBe(`${(15000).toLocaleString()} ft`)
  })
})
