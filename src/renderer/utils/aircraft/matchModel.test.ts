import { describe, expect, it, vi } from 'vitest'
import type { SourceModelInfo } from '@/services/MSFSModelConversionService'
import {
  airlineFallback,
  buildModelIndex,
  type DimensionsOf,
  type MatchRequest,
  matchCandidates,
} from '@/utils/aircraft/matchModel'

const DIMENSIONS: Record<string, { wingspan: number; length: number }> = {
  A320: { wingspan: 35.8, length: 37.6 },
  A21N: { wingspan: 35.8, length: 44.5 },
  A321: { wingspan: 35.8, length: 44.5 },
  // 0.51 longer than the A320, at its wingspan
  LONG: { wingspan: 35.8, length: 37.6 * 1.51 },
}

const dimensionsOf: DimensionsOf = (type) => DIMENSIONS[type] ?? null

function model(
  modelName: string,
  aircraftType: string,
  airlineCode: string | null,
  extra: Partial<SourceModelInfo> = {},
): SourceModelInfo {
  return {
    source: 'fsltl',
    modelName,
    folderName: '',
    aircraftFolderPath: '',
    gltfPath: '',
    textureDirs: [],
    aircraftType,
    airlineCode,
    atcId: null,
    ...extra,
  }
}

const A320_UAL: MatchRequest = { aircraftType: 'A320', airlineCode: 'UAL', callsign: 'UAL1' }

/** Each candidate as "step:model" */
function steps(sources: SourceModelInfo[][], request: MatchRequest = A320_UAL, rules: string[] = []): string[] {
  const candidates = [...matchCandidates(request, buildModelIndex(sources), rules, dimensionsOf)]
  return candidates.map((c) => `${c.step}:${c.model?.modelName ?? '-'}`)
}

const RULE = model('RULE', 'B744', 'BAW')
const REGISTRATION = model('REG', 'A320', null, { atcId: 'ual1' })
const EXACT = model('EXACT', 'A320', 'UAL')
const AIRLINE = model('AIRLINE', 'A21N', 'UAL')
const GENERIC = model('GENERIC', 'A320', 'ZZZZ')
const ANY = model('ANY', 'A320', 'DAL')

describe('matchCandidates', () => {
  it.each([
    ['rule', RULE, ['RULE'], ['rule:RULE']],
    ['registration', REGISTRATION, [], ['registration:REG']],
    ['exact', EXACT, [], ['exact:EXACT', 'closestAirline:EXACT', 'closestAny:EXACT']],
    ['closest of the airline', AIRLINE, [], ['closestAirline:AIRLINE', 'closestAny:AIRLINE']],
    ['generic', GENERIC, [], ['generic:GENERIC', 'closestAny:GENERIC']],
    ['closest of any airline', ANY, [], ['closestAny:ANY']],
  ])('finds by %s alone', (_step, only, rules, expected) => {
    expect(steps([[only]], A320_UAL, rules)).toEqual(expected)
  })

  const WHITE = model('WHITE', 'A320', null)
  const SECOND = model('SECOND', 'A320', 'UAL')
  const THIRD = model('THIRD', 'A320', 'UAL')
  const NO_AIRLINE: MatchRequest = { ...A320_UAL, airlineCode: null }

  it.each([
    [
      'airline rule names another type and the exact livery is installed: exact first, rule next',
      { models: [RULE, EXACT], rules: ['RULE'] },
      ['exact:EXACT', 'rule:RULE', 'closestAirline:EXACT', 'closestAny:EXACT'],
    ],
    [
      'type-only rule and the exact livery is installed: exact first, rule next',
      { models: [EXACT, GENERIC], rules: ['GENERIC'] },
      ['exact:EXACT', 'rule:GENERIC', 'closestAirline:EXACT', 'generic:GENERIC', 'closestAny:EXACT'],
    ],
    [
      'no exact livery: the rule before closestAirline',
      { models: [RULE, AIRLINE], rules: ['RULE'] },
      ['rule:RULE', 'closestAirline:AIRLINE', 'closestAny:AIRLINE'],
    ],
    [
      'the rule names the second of two exact liveries: that one, then the first, then the name as a rule',
      { models: [EXACT, SECOND], rules: ['SECOND'] },
      ['exact:SECOND', 'exact:EXACT', 'rule:SECOND', 'closestAirline:EXACT', 'closestAny:EXACT'],
    ],
    [
      'three exact liveries and no rule: every one, in index order',
      { models: [EXACT, SECOND, THIRD], rules: [] },
      ['exact:EXACT', 'exact:SECOND', 'exact:THIRD', 'closestAirline:EXACT', 'closestAny:EXACT'],
    ],
    [
      'the rule names two exact liveries: those in the rule order, then the others',
      { models: [EXACT, SECOND, THIRD], rules: ['THIRD', 'SECOND', 'THIRD'] },
      [
        'exact:THIRD',
        'exact:SECOND',
        'exact:EXACT',
        'rule:THIRD',
        'rule:SECOND',
        'rule:THIRD',
        'closestAirline:EXACT',
        'closestAny:EXACT',
      ],
    ],
    [
      'the rule names a livery of the exact type and another airline: a rule, not exact',
      { models: [ANY, EXACT], rules: ['ANY'] },
      ['exact:EXACT', 'rule:ANY', 'closestAirline:EXACT', 'closestAny:ANY'],
    ],
    [
      'the rule names a model the index lacks: at the place of a rule',
      { models: [EXACT], rules: ['MISSING'] },
      ['exact:EXACT', 'rule:-', 'closestAirline:EXACT', 'closestAny:EXACT'],
    ],
    [
      'registration and a rule: registration first',
      { models: [RULE, REGISTRATION], rules: ['RULE'] },
      ['registration:REG', 'rule:RULE'],
    ],
    [
      'a callsign with an airline and a registration of its own: registration, then exact',
      { models: [EXACT, REGISTRATION], rules: [] },
      ['registration:REG', 'exact:EXACT', 'closestAirline:EXACT', 'closestAny:EXACT'],
    ],
    [
      'no airline: registration, rule, generic, closestAny',
      { models: [REGISTRATION, WHITE, GENERIC], rules: ['WHITE'], request: NO_AIRLINE },
      ['registration:REG', 'rule:WHITE', 'generic:GENERIC', 'closestAny:WHITE'],
    ],
    [
      'two alternatives, one exact and one not: exact, then both as rules',
      { models: [RULE, EXACT], rules: ['RULE', 'EXACT'] },
      ['exact:EXACT', 'rule:RULE', 'rule:EXACT', 'closestAirline:EXACT', 'closestAny:EXACT'],
    ],
    [
      'the rule names the registration livery: registration, then the name as a rule',
      { models: [REGISTRATION], rules: ['REG'] },
      ['registration:REG', 'rule:REG'],
    ],
  ])(
    '%s',
    (_case, {
      models,
      rules,
      request = A320_UAL,
    }: { models: SourceModelInfo[]; rules: string[]; request?: MatchRequest }, expected) => {
      expect(steps([models], request, rules)).toEqual(expected)
    },
  )

  it('orders the six steps', () => {
    const all = [ANY, GENERIC, AIRLINE, EXACT, REGISTRATION, RULE]
    expect(steps([all], A320_UAL, ['RULE'])).toEqual([
      'registration:REG',
      'exact:EXACT',
      'rule:RULE',
      'closestAirline:EXACT',
      'generic:GENERIC',
      'closestAny:ANY',
    ])
  })

  it('takes the first source in priority order', () => {
    const fsltl = [model('F', 'A320', 'UAL')]
    const aig = [model('A', 'A320', 'UAL', { source: 'aig' })]

    expect(steps([fsltl, aig])).toEqual(['exact:F', 'exact:A', 'closestAirline:F', 'closestAny:F'])
    expect(steps([aig, fsltl])).toEqual(['exact:A', 'exact:F', 'closestAirline:A', 'closestAny:A'])
  })

  it('knows nothing of a source switched off, one that is not passed', () => {
    const fsltl = [model('F', 'A320', 'UAL')]

    expect(steps([fsltl], A320_UAL, ['A'])).toEqual(['exact:F', 'rule:-', 'closestAirline:F', 'closestAny:F'])
  })

  /** Each candidate as "step:model", a model that may not be converted marked */
  function marked(sources: SourceModelInfo[][], rules: string[]): string[] {
    const candidates = [...matchCandidates(A320_UAL, buildModelIndex(sources), rules, dimensionsOf)]
    return candidates.map((c) => `${c.step}:${c.model?.modelName ?? '-'}${c.mayConvert ? '' : ' as converted'}`)
  }

  it('yields every exact livery, those the rules name first, and lets three of them be converted', () => {
    const fourth = model('FOURTH', 'A320', 'UAL')
    const exact = marked([[EXACT, SECOND, THIRD, fourth]], ['FOURTH']).filter((s) => s.startsWith('exact:'))

    expect(exact).toEqual(['exact:FOURTH', 'exact:EXACT', 'exact:SECOND', 'exact:THIRD as converted'])
  })

  it('lets a livery over the limit be converted in no step', () => {
    const fourth = model('FOURTH', 'A320', 'UAL')
    const names = ['SECOND', 'THIRD', 'FOURTH', 'RULE', 'MISSING']

    expect(marked([[EXACT, SECOND, THIRD, fourth, RULE]], names)).toEqual([
      'exact:SECOND',
      'exact:THIRD',
      'exact:FOURTH',
      'exact:EXACT as converted',
      'rule:SECOND',
      'rule:THIRD',
      'rule:FOURTH',
      'rule:RULE',
      'rule:-',
      'closestAirline:EXACT as converted',
      'closestAny:EXACT as converted',
    ])
  })

  it('lets a rule model be converted whose title a livery over the limit shares', () => {
    const other = model('SHARED', 'A21N', 'DAL')
    const cut = model('SHARED', 'A320', 'UAL', { source: 'aig' })
    const found = marked([[other], [EXACT, SECOND, THIRD, cut]], ['SHARED'])

    expect(found).toContain('exact:SHARED as converted')
    expect(found).toContain('rule:SHARED')
  })

  it('takes the first generic livery of a type that has several', () => {
    const second = model('GENERIC2', 'A320', 'ZZZZ')

    expect(steps([[GENERIC, second]])).toEqual(['generic:GENERIC', 'closestAny:GENERIC'])
  })

  it('gives a tie in distance to the model met first', () => {
    const first = model('FIRST', 'A21N', 'UAL')
    const second = model('SECOND', 'A321', 'UAL')

    expect(steps([[first, second]])).toEqual(['closestAirline:FIRST', 'closestAny:FIRST'])
    expect(steps([[second, first]])).toEqual(['closestAirline:SECOND', 'closestAny:SECOND'])
  })

  it('refuses a size match at a distance just over 0.5', () => {
    expect(steps([[model('LONG', 'LONG', 'UAL')]])).toEqual([])
  })

  it('makes no size match for a target without dimensions', () => {
    const request = { ...A320_UAL, aircraftType: 'NONE' }

    expect(steps([[AIRLINE]], request)).toEqual([])
  })

  it('passes over a model without dimensions', () => {
    const unknown = model('UNKNOWN', 'NONE', 'UAL')

    expect(steps([[unknown, AIRLINE]])).toEqual(['closestAirline:AIRLINE', 'closestAny:AIRLINE'])
  })

  it('keeps a private livery out of closestAny and lets it into registration in mixed case', () => {
    const own = model('PRIVATE', 'A320', null, { atcId: 'n100Ve' })
    const request = { aircraftType: 'A320', airlineCode: null, callsign: 'N100vE' }

    expect(steps([[own]], request)).toEqual(['registration:PRIVATE'])
    expect(steps([[own]], { ...request, callsign: 'N200XY' })).toEqual([])
  })

  it('lets a livery with no airline and no atc_id into closestAny', () => {
    const request = { aircraftType: 'A320', airlineCode: null, callsign: 'N100VE' }

    expect(steps([[model('WHITE', 'A320', null)]], request)).toEqual(['closestAny:WHITE'])
    expect(steps([[model('BLANK', 'A320', null, { atcId: '' })]], request)).toEqual(['closestAny:BLANK'])
  })

  it('yields a rule name the index lacks, with no model', () => {
    expect(steps([[ANY]], A320_UAL, ['MISSING'])).toEqual(['rule:-', 'closestAny:ANY'])
  })

  it('skips the airline steps without an airline', () => {
    const request = { ...A320_UAL, airlineCode: null }

    expect(steps([[EXACT, AIRLINE, GENERIC]], request)).toEqual(['generic:GENERIC', 'closestAny:EXACT'])
  })

  it('skips the registration step without a callsign', () => {
    expect(steps([[REGISTRATION]], { ...A320_UAL, callsign: null })).toEqual([])
  })

  it('computes no later step when the first candidate is taken', () => {
    const counted = vi.fn(dimensionsOf)
    const [first] = matchCandidates(A320_UAL, buildModelIndex([[EXACT, AIRLINE, ANY]]), [], counted)

    expect(first?.step).toBe('exact')
    expect(counted).not.toHaveBeenCalled()
  })
})

describe('airlineFallback', () => {
  it('searches by source before type', () => {
    const fsltl = [model('F_B739', 'B739', 'UAL'), model('F_A320', 'A320', 'UAL')]
    const aig = [model('A_B738', 'B738', 'UAL', { source: 'aig' })]

    expect(airlineFallback(buildModelIndex([fsltl, aig]), 'UAL')?.modelName).toBe('F_A320')
    expect(airlineFallback(buildModelIndex([aig, fsltl]), 'UAL')?.modelName).toBe('A_B738')
    expect(airlineFallback(buildModelIndex([fsltl, aig]), 'DAL')).toBeNull()
  })
})
