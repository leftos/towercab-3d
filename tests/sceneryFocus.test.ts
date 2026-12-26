import { describe, expect, it } from 'vitest'
import { type FocusPlace, keepFocus } from '@/utils/sceneryCards'

type Step = [codes: string[], place: FocusPlace]

const toCard = (code: string) => ({ kind: 'card', code })
const MENU = { kind: 'menu' }

describe('the focus on the Official scenery page', () => {
  it.each([
    ['was not on the page', null, ['KLAX'], 'nowhere', null, null],
    ['is still on the page', 'KLAX', ['KLAX'], 'page', null, 'KLAX'],
    ['is on the page outside the cards', '', ['KLAX'], 'page', null, ''],
    ['lost its button', 'KSFO', ['KLAX', 'KSFO'], 'nowhere', toCard('KSFO'), 'KSFO'],
    ['lost its button outside the cards', '', ['KLAX', 'KSFO'], 'nowhere', toCard('KLAX'), 'KLAX'],
    ['lost its card', 'KSFO', ['KLAX'], 'nowhere', MENU, null],
    ['lost its button, and there are no cards', '', [], 'nowhere', MENU, null],
    ['went elsewhere', 'KSFO', ['KLAX', 'KSFO'], 'elsewhere', null, null],
  ] as const)('that %s', (_case, remembered, codes, place, target, nowRemembered) => {
    expect(keepFocus(remembered, codes, place)).toEqual({ target, remembered: nowRemembered })
  })

  /** Where the focus goes at each render, from what each one finds */
  function moves(remembered: string, steps: Step[]) {
    let kept: string | null = remembered
    return steps.map(([codes, place]) => {
      const move = keepFocus(kept, codes, place)
      kept = move.remembered
      return move.target
    })
  }

  it.each<[string, string, Step[]]>([
    [
      'a removed card, then a click on empty ground, then progress',
      'KSFO',
      [
        [['KLAX'], 'nowhere'],
        [['KLAX'], 'nowhere'],
      ],
    ],
    [
      'Try again with no cards, then the list arrives',
      '',
      [
        [[], 'nowhere'],
        [['KLAX', 'KSFO'], 'elsewhere'],
        [['KLAX', 'KSFO'], 'nowhere'],
      ],
    ],
  ])('goes to the menu once: %s', (_case, remembered, steps) => {
    expect(moves(remembered, steps)).toEqual([MENU, ...steps.slice(1).map(() => null)])
  })
})
