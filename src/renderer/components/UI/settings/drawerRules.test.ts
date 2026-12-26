import { describe, expect, it } from 'vitest'
import { drawerWidth, escapeAction, isFreshEscape } from '@/components/UI/settings/drawerRules'

describe('drawerWidth', () => {
  it.each([
    ['the stored width', 1920, 420, 420],
    ['340 for a narrower stored width', 1920, 100, 340],
    ['62 % of the window for a wider one', 1920, 5000, 1190.4],
    ['62 % of a small window', 1024, 900, 634.88],
    ['62 % one pixel above the full-width limit', 641, 420, 397.42],
    ['the whole window at the full-width limit', 640, 420, 640],
    ['the whole window below the limit', 500, 420, 500],
  ])('is %s (window %d, stored %d)', (_name, windowWidth, stored, expected) => {
    expect(drawerWidth(stored, windowWidth)).toBeCloseTo(expected, 5)
  })
})

describe('escapeAction', () => {
  it.each([
    [true, false, 'drawer', 'ignore'],
    [true, false, 'elsewhere', 'ignore'],
    [true, true, 'drawer', 'ignore'],
    [true, true, 'elsewhere', 'ignore'],
    [false, false, 'drawer', 'closeAndConsume'],
    [false, true, 'drawer', 'closeAndConsume'],
    [false, true, 'elsewhere', 'ignore'],
    [false, false, 'elsewhere', 'close'],
  ] as const)(
    'with input blocked elsewhere %s, a scene action pending %s and the focus %s is %s',
    (inputBlockedElsewhere, sceneActionPending, focus, expected) => {
      expect(escapeAction({ inputBlockedElsewhere, sceneActionPending, focus })).toBe(expected)
    },
  )
})

describe('isFreshEscape', () => {
  it.each([
    [false, false, true],
    [false, true, false],
    [true, false, false],
    [true, true, false],
  ] as const)('with repeat %s and defaultPrevented %s is %s', (repeat, defaultPrevented, expected) => {
    expect(isFreshEscape({ repeat, defaultPrevented })).toBe(expected)
  })
})
