import { afterEach, describe, expect, it, vi } from 'vitest'
import { judgeHookBudget } from './setup/budgetVerdict'

const OVER = ['"a slow test" evaluated 3 module(s), using 900 ms of thread CPU']

describe('the verdict on a test file over its CPU budget', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it.each([undefined, ''])('fails the file when CI is %j', (ci) => {
    expect(() => judgeHookBudget(OVER, 250, ci)).toThrow('900 ms')
  })

  it('warns once with the figure, and does not fail, when CI is set', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    judgeHookBudget(OVER, 250, 'true')
    expect(warn).toHaveBeenCalledTimes(1)
    expect(warn.mock.calls[0]?.[0]).toContain('900 ms')
  })

  it.each([undefined, 'true'])('says nothing about a file within budget, CI %j', (ci) => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    expect(() => judgeHookBudget([], 250, ci)).not.toThrow()
    expect(warn).not.toHaveBeenCalled()
  })
})
