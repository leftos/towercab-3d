import { describe, expect, it } from 'vitest'
import { judgeHookBudget, overLimit } from './setup/budgetVerdict'

const NONE = { modules: 0, packageFiles: 0, clockSteps: 0 }

describe('the limits on work under a hook or a test', () => {
  it.each([
    ['the store graph with Cesium mocked', { ...NONE, modules: 121, packageFiles: 13 }],
    ['the settings store, which loads Cesium', { ...NONE, modules: 32, packageFiles: 1613 }],
    ['a 180 s scenario at 60 fps', { ...NONE, clockSteps: 10_801 }],
  ])('refuse %s', (_, work) => {
    expect(overLimit('a hook', work)).toContain('a hook')
  })

  it.each([
    ['nothing', NONE],
    ['the flight phase detector', { ...NONE, modules: 23, packageFiles: 2 }],
    ['a Vite build', { ...NONE, packageFiles: 92 }],
  ])('allow %s', (_, work) => {
    expect(overLimit('a hook', work)).toBeNull()
  })
})

it('fails the file when there is a problem, and only then', () => {
  expect(() => judgeHookBudget(['a hook: 121 modules'])).toThrow('121 modules')
  expect(() => judgeHookBudget([])).not.toThrow()
})
