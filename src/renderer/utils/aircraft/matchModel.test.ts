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

  it('orders the six steps', () => {
    const all = [ANY, GENERIC, AIRLINE, EXACT, REGISTRATION, RULE]
    expect(steps([all], A320_UAL, ['RULE'])).toEqual([
      'rule:RULE',
      'registration:REG',
      'exact:EXACT',
      'closestAirline:EXACT',
      'generic:GENERIC',
      'closestAny:ANY',
    ])
  })

  it('takes the first source in priority order', () => {
    const fsltl = [model('F', 'A320', 'UAL')]
    const aig = [model('A', 'A320', 'UAL', { source: 'aig' })]

    expect(steps([fsltl, aig])).toEqual(['exact:F', 'closestAirline:F', 'closestAny:F'])
    expect(steps([aig, fsltl])).toEqual(['exact:A', 'closestAirline:A', 'closestAny:A'])
  })

  it('knows nothing of a source switched off, one that is not passed', () => {
    const fsltl = [model('F', 'A320', 'UAL')]

    expect(steps([fsltl], A320_UAL, ['A'])).toEqual(['rule:-', 'exact:F', 'closestAirline:F', 'closestAny:F'])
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
