import type {
  ChoiceSpec,
  ControlSpec,
  SettingValue,
  SliderSpec,
  TextSpec,
} from '@/components/UI/settings/registry/types'
import type { AxisInvertSettings } from '@/types/settings'

const MAX_DECIMALS = 8

/** The decimals a shown slider value needs to tell one step from the next */
function stepDecimals({ step, scale = 1 }: SliderSpec): number {
  const shownStep = step * scale
  for (let decimals = 0; decimals < MAX_DECIMALS; decimals++) {
    const shifted = shownStep * 10 ** decimals
    if (Math.abs(shifted - Math.round(shifted)) < 1e-9) return decimals
  }
  return MAX_DECIMALS
}

function sliderText(spec: SliderSpec, value: number): string {
  const { scale = 1, unit = '', format } = spec
  if (format) return format(value)
  return `${(value * scale).toFixed(stepDecimals(spec))}${unit}`
}

function plainText({ secret }: TextSpec, value: string): string {
  if (secret) return 'default'
  return value === '' ? 'empty' : value
}

/** An option's label without its trailing explanation in brackets */
function choiceText({ options }: ChoiceSpec<SettingValue>, value: SettingValue): string {
  const label = options.find((option) => option.value === value)?.label ?? String(value)
  return label.replace(/ \(.*\)$/, '')
}

function axesText({ invertX, invertY }: AxisInvertSettings): string {
  return [invertX && 'left-right', invertY && 'up-down'].filter(Boolean).join(' and ') || 'Off'
}

/**
 * A setting's value as its row names it: `30%`, `On`, an option's label.
 *
 * @param control - The control that shows the value
 * @param value - The stored value
 * @returns The text for the value
 */
export function formatSettingValue(control: ControlSpec, value: SettingValue): string {
  switch (control.kind) {
    case 'toggle':
      return value ? 'On' : 'Off'
    case 'slider':
      return sliderText(control, Number(value))
    case 'text':
      return plainText(control, String(value))
    case 'axes':
      return axesText(value as AxisInvertSettings)
    case 'select':
    case 'segmented':
      return choiceText(control, value)
  }
}
