import { describe, expect, it } from 'vitest'
import { qualityChoice } from '@/components/UI/settings/GraphicsQualitySelect'
import type { ShownQualityLevel } from '@/types'

const LEVELS: [ShownQualityLevel, string][] = [
  ['low', 'For phones and slow computers: no 3D buildings or shadows.'],
  ['medium', 'For tablets and laptops: simpler 3D buildings, no shadows.'],
  ['high', 'The standard look: detailed 3D buildings and shadows.'],
  ['ultra', 'Sharper ground, more houses and smoother edges, for a strong graphics card.'],
  ['custom', 'Your own mix of the settings below.'],
]

const KEPT_HINT = 'Pick Custom to go back to your own mix.'

describe('qualityChoice', () => {
  it.each(LEVELS)('shows the %s hint and disables Custom when no set is kept', (level, base) => {
    expect(qualityChoice(level, false)).toEqual({
      hint: base,
      customDisabled: level !== 'custom',
    })
  })

  it.each(LEVELS)('shows the %s hint with a kept set', (level, base) => {
    expect(qualityChoice(level, true)).toEqual({
      hint: level === 'custom' ? base : `${base} ${KEPT_HINT}`,
      customDisabled: false,
    })
  })
})
