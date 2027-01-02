import { describe, expect, it } from 'vitest'

import type { SourceModelInfo } from '@/services/MSFSModelConversionService'

import { plainBeforeSpecial } from './plainLivery'

function model(modelName: string, aircraftType = 'A320', airlineCode: string | null = 'ASL'): SourceModelInfo {
  return {
    source: 'aig',
    modelName,
    folderName: '',
    aircraftFolderPath: '',
    gltfPath: '',
    textureDirs: [],
    aircraftType,
    airlineCode,
    atcId: null,
  }
}

const names = (models: SourceModelInfo[]) => plainBeforeSpecial(models).map((m) => m.modelName)

describe('plainBeforeSpecial', () => {
  it('moves the plain livery to just before a special one listed first, and nothing else', () => {
    const models = [
      model('X A319', 'A319'),
      model('X A320 - White'),
      model('X A321', 'A321'),
      model('X A320'),
      model('X A330', 'A330'),
    ]

    expect(names(models)).toEqual(['X A319', 'X A320', 'X A320 - White', 'X A321', 'X A330'])
  })

  it('keeps a plain livery listed first where it is', () => {
    expect(names([model('X A320'), model('X A320 - White')])).toEqual(['X A320', 'X A320 - White'])
  })

  it('keeps special liveries with no plain one as listed', () => {
    expect(names([model('X A320 - White'), model('X A320 - Red')])).toEqual(['X A320 - White', 'X A320 - Red'])
  })

  it.each([
    ['type', model('X A320', 'A21N')],
    ['airline', model('X A320', 'A320', 'DLH')],
  ])('does not move the title without its suffix when it is of another %s', (_case, plain) => {
    expect(names([model('X A320 - White'), model('X A320 - Red'), plain])).toEqual([
      'X A320 - White',
      'X A320 - Red',
      'X A320',
    ])
  })

  it('never moves a model with no airline code', () => {
    const models = [model('X A320 - White', 'A320', null), model('X A320', 'A320', null)]

    expect(names(models)).toEqual(['X A320 - White', 'X A320'])
  })

  it('puts two pairs in one list right, each on its own', () => {
    const models = [
      model('X A320 - White'),
      model('Y A321 - Star', 'A321', 'DLH'),
      model('X A320'),
      model('Y A321', 'A321', 'DLH'),
    ]

    expect(names(models)).toEqual(['X A320', 'X A320 - White', 'Y A321', 'Y A321 - Star'])
  })
})
