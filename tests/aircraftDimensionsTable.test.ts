import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

describe('the aircraft size table', () => {
  it.each([
    ['F100', 28.08, 35.53],
    ['F70', 28.08, 30.91],
    ['F50', 29, 25.25],
    ['CRJX', 26.2, 39.1],
    ['BN2P', 14.92, 10.86],
    ['A3ST', 44.84, 56.15],
  ])('gives the %s its wingspan and length', (type, wingspan, length) => {
    const json = readFileSync(resolve(__dirname, '../src/renderer/public/aircraft-dimensions.json'), 'utf8')
    const table = JSON.parse(json) as Record<string, { wingspan: number; length: number }>

    expect(table[type]).toEqual({ wingspan, length })
  })

  it('gives the 777-300 its own length, not the 777-200 one', () => {
    const json = readFileSync(resolve(__dirname, '../src/renderer/public/aircraft-dimensions.json'), 'utf8')
    const table = JSON.parse(json) as Record<string, { wingspan: number; length: number }>

    expect(table.B773.length - table.B772.length).toBeGreaterThan(8)
    expect(Math.abs(table.B773.length - table.B77W.length)).toBeLessThan(0.1)
  })
})
