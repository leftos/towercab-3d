import { describe, expect, it } from 'vitest'
import { isMeasureToggleKey, type MeasureKeyEvent } from '@/utils/measureKey'

function press(changes: Partial<MeasureKeyEvent>): MeasureKeyEvent {
  return { key: 'm', ctrlKey: false, altKey: false, metaKey: false, shiftKey: false, repeat: false, ...changes }
}

describe('isMeasureToggleKey', () => {
  it.each(['m', 'M'])('toggles on %s alone', (key) => {
    expect(isMeasureToggleKey(press({ key }))).toBe(true)
  })

  it.each<[string, Partial<MeasureKeyEvent>]>([
    ['Ctrl+M', { ctrlKey: true }],
    ['Alt+M', { altKey: true }],
    ['Meta+M', { metaKey: true }],
    ['Shift+M', { key: 'M', shiftKey: true }],
    ['a held M repeating', { repeat: true }],
  ])('leaves %s alone', (_name, changes) => {
    expect(isMeasureToggleKey(press(changes))).toBe(false)
  })
})
