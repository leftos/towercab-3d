import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import GraphicsQualitySelect, {
  GraphicsQualityView,
  qualityChoice,
} from '@/components/UI/settings/GraphicsQualitySelect'
import type { SegmentedControl } from '@/components/UI/settings/SettingControls'
import { useSettingsStore } from '@/stores/settingsStore'
import type { ShownQualityLevel } from '@/types'
import { matchQualityLevel } from '@/utils/qualityLevel'

type SegmentedProps = Parameters<typeof SegmentedControl>[0]

const drawn = vi.hoisted(() => ({ props: [] as unknown[] }))

// Drawn as it is; its props are kept so that a test can pick an option
vi.mock('@/components/UI/settings/SettingControls', async (importOriginal) => {
  const controls = await importOriginal<typeof import('@/components/UI/settings/SettingControls')>()
  return {
    ...controls,
    SegmentedControl: (props: SegmentedProps) => {
      drawn.props.push(props)
      return controls.SegmentedControl(props)
    },
  }
})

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

/** Each option as the browser gets it: its label, its radio button's state and its title */
function options(html: string) {
  return [...html.matchAll(/<input([^>]*)\/?>\s*<span>([^<]*)<\/span>/g)].map(([, input, label]) => ({
    label,
    checked: input.includes('checked=""'),
    disabled: input.includes('disabled=""'),
    title: input.match(/ title="([^"]*)"/)?.[1] ?? null,
  }))
}

describe('the Graphics Quality buttons', () => {
  const view = (level: ShownQualityLevel, hasKeptSet: boolean) =>
    options(renderToStaticMarkup(createElement(GraphicsQualityView, { level, hasKeptSet, onPick: () => {} })))

  it.each<[string, ShownQualityLevel, boolean, boolean]>([
    ['a level and no kept set', 'high', false, true],
    ['a level and a kept set', 'high', true, false],
    ['Custom and a kept set', 'custom', true, false],
    ['Custom and no kept set', 'custom', false, false],
  ])('show %s', (_state, level, hasKeptSet, customDisabled) => {
    const shown = view(level, hasKeptSet)
    expect(shown.map(({ label }) => label)).toEqual(['Low', 'Medium', 'High', 'Ultra', 'Custom'])
    expect(shown.filter(({ checked }) => checked).map(({ label }) => label.toLowerCase())).toEqual([level])
    expect(shown.filter(({ disabled }) => disabled).map(({ label }) => label)).toEqual(customDisabled ? ['Custom'] : [])
    expect(shown.filter(({ title }) => title !== null)).toEqual(
      customDisabled
        ? [expect.objectContaining({ label: 'Custom', title: 'You have no mix of your own to go back to' })]
        : [],
    )
  })
})

describe('picking a graphics quality', () => {
  const shownLevel = () => matchQualityLevel(useSettingsStore.getState())

  /** Picks an option of the connected control, as a press on its button does */
  function pick(level: ShownQualityLevel): void {
    renderToStaticMarkup(createElement(GraphicsQualitySelect))
    const { onChange } = drawn.props.at(-1) as SegmentedProps
    onChange(level)
  }

  beforeEach(() => {
    // The store warns that this Node run has nothing to save to
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    drawn.props = []
    useSettingsStore.getState().resetToDefaults()
    useSettingsStore.setState({ customQuality: null })
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it.each(['low', 'medium', 'high', 'ultra'] as const)('%s puts its values in the store', (level) => {
    useSettingsStore.getState().applyQualityLevel(level === 'high' ? 'low' : 'high')
    pick(level)
    expect(shownLevel()).toBe(level)
    expect(useSettingsStore.getState().chosenQualityLevel).toBe(level)
  })

  it('Custom brings the kept set back', () => {
    useSettingsStore.getState().applyQualityLevel('high')
    useSettingsStore.getState().updateGraphicsSettings({ msaaSamples: 1 })
    pick('low')
    expect(shownLevel()).toBe('low')
    pick('custom')
    expect(shownLevel()).toBe('custom')
    expect(useSettingsStore.getState().graphics.msaaSamples).toBe(1)
  })
})
