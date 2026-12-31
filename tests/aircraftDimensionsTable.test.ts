import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

describe('the aircraft size table', () => {
  it('gives the 777-300 its own length, not the 777-200 one', () => {
    const json = readFileSync(resolve(__dirname, '../src/renderer/public/aircraft-dimensions.json'), 'utf8')
    const table = JSON.parse(json) as Record<string, { wingspan: number; length: number }>

    expect(table.B773.length - table.B772.length).toBeGreaterThan(8)
    expect(Math.abs(table.B773.length - table.B77W.length)).toBeLessThan(0.1)
  })
})
