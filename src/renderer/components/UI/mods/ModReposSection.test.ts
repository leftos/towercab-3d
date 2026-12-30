import { describe, expect, it, vi } from 'vitest'

vi.mock('@/utils/tauriApi', () => ({ modApi: { updateModRepos: vi.fn() } }))

import { updateFeedback } from '@/components/UI/mods/ModReposSection'

const feedback = (total: number, updated: number, failed: number) =>
  updateFeedback({ total, updated, failed, results: [] })

describe('the message after an update of the mod repositories', () => {
  it('is an error with both counts when some were updated and others failed', () => {
    const { message, type } = feedback(9, 4, 3)
    expect(type).toBe('error')
    expect(message.match(/\d+/g)).toEqual(['4', '3'])
  })

  it('is a success with the updated count and the total when none failed', () => {
    const { message, type } = feedback(9, 4, 0)
    expect(type).toBe('success')
    expect(message.match(/\d+/g)).toEqual(['4', '9'])
  })

  it('is an error with the failed count and the total when none was updated', () => {
    const { message, type } = feedback(9, 0, 3)
    expect(type).toBe('error')
    expect(message.match(/\d+/g)).toEqual(['3', '9'])
  })

  it('is a success without a count when there was nothing to update', () => {
    for (const { message, type } of [feedback(0, 0, 0), feedback(9, 0, 0)]) {
      expect(type).toBe('success')
      expect(message).not.toMatch(/\d/)
    }
  })
})
