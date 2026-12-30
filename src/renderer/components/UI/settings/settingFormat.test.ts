import { describe, expect, it } from 'vitest'
import { formatSettingValue } from '@/components/UI/settings/settingFormat'

describe('formatSettingValue', () => {
  it.each([
    [{ min: 0, max: 1, step: 0.05, scale: 100, unit: '%' }, 0.3, '30%'],
    [{ min: 0, max: 1, step: 0.05, scale: 100, unit: '%' }, 0.55, '55%'],
    [{ min: 0.5, max: 2, step: 0.1, unit: 'x' }, 1, '1.0x'],
    [{ min: 0.00001, max: 0.01, step: 0.00001 }, 0.0004, '0.00040'],
    [{ min: 5, max: 100, step: 1, unit: ' nm' }, 30, '30 nm'],
  ])('shows a slider with %o at %s as %s', (range, value, text) => {
    expect(formatSettingValue({ kind: 'slider', ...range }, value)).toBe(text)
  })

  it("shows a slider's value as its own format writes it", () => {
    const format = (hours: number) => `${hours} o'clock`
    expect(formatSettingValue({ kind: 'slider', min: 0, max: 24, step: 0.5, format }, 12)).toBe("12 o'clock")
  })

  it('shows a toggle as On or Off', () => {
    expect(formatSettingValue({ kind: 'toggle' }, true)).toBe('On')
    expect(formatSettingValue({ kind: 'toggle' }, false)).toBe('Off')
  })

  it.each([
    [false, false, 'Off'],
    [true, false, 'left-right'],
    [false, true, 'up-down'],
    [true, true, 'left-right and up-down'],
  ])('names the inverted axes for X %s and Y %s as %s', (invertX, invertY, text) => {
    expect(formatSettingValue({ kind: 'axes' }, { invertX, invertY })).toBe(text)
  })

  it('shows an option by its label without the explanation in brackets', () => {
    const options = [
      { value: 'full', label: 'Full (callsign + type)' },
      { value: 'none', label: 'None' },
    ]
    expect(formatSettingValue({ kind: 'select', options }, 'full')).toBe('Full')
    expect(formatSettingValue({ kind: 'segmented', options }, 'none')).toBe('None')
    expect(formatSettingValue({ kind: 'select', options }, 'gone')).toBe('gone')
  })

  it('names an empty text and never shows a secret one', () => {
    expect(formatSettingValue({ kind: 'text' }, 'http://localhost')).toBe('http://localhost')
    expect(formatSettingValue({ kind: 'text' }, '')).toBe('empty')
    expect(formatSettingValue({ kind: 'text', secret: true }, 'key')).toBe('default')
  })
})
