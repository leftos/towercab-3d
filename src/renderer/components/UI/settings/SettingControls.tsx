import { type CSSProperties, type ReactNode, useState } from 'react'
import { ActionButton } from '@/components/UI/settings/ActionButton'
import type {
  AxesSpec,
  ChoiceSpec,
  SettingValue,
  SliderSpec,
  TextSpec,
  ToggleSpec,
} from '@/components/UI/settings/registry/types'
import { SecretInput } from '@/components/UI/settings/SecretInput'
import { axisFieldId } from '@/components/UI/settings/settingAccess'
import { formatSettingValue } from '@/components/UI/settings/settingFormat'
import type { AxisInvertSettings } from '@/types/settings'
import '@/components/UI/settings/SettingsDrawer.css'

export interface ControlProps<Spec, V extends SettingValue> {
  /** The id of the field, for the row's label */
  id: string
  /** The accessible name */
  label: string
  /** The ids of the texts that explain the field */
  describedBy?: string
  disabled: boolean
  spec: Spec
  value: V
  onChange(value: V): void
}

export function ToggleControl({
  id,
  label,
  describedBy,
  disabled,
  value,
  onChange,
}: ControlProps<ToggleSpec, boolean>) {
  return (
    <span className="drawer-switch">
      <input
        id={id}
        type="checkbox"
        role="switch"
        aria-checked={value}
        aria-label={label}
        aria-describedby={describedBy}
        disabled={disabled}
        checked={value}
        onChange={(event) => onChange(event.target.checked)}
      />
      <span className="drawer-switch-track" aria-hidden="true" />
    </span>
  )
}

const AXES = [
  { axis: 'Left-right', flag: 'invertX' },
  { axis: 'Up-down', flag: 'invertY' },
] as const

/** One switch for each axis; a press writes its own flag and keeps the other */
export function AxesControl({
  id,
  label,
  describedBy,
  disabled,
  value,
  onChange,
}: ControlProps<AxesSpec, AxisInvertSettings>) {
  return (
    <span className="drawer-axes">
      {AXES.map(({ axis, flag }) => (
        <label key={flag}>
          <input
            id={axisFieldId(id, flag)}
            type="checkbox"
            role="switch"
            aria-checked={value[flag]}
            aria-label={`${label}: invert ${axis.toLowerCase()}`}
            aria-describedby={describedBy}
            disabled={disabled}
            checked={value[flag]}
            onChange={(event) => onChange({ ...value, [flag]: event.target.checked })}
          />
          <span>{axis}</span>
        </label>
      ))}
    </span>
  )
}

/** Where a value lies in the slider's range, from 0 to 1 */
function sliderPosition({ min, max }: SliderSpec, value: number): number {
  return Math.min(1, Math.max(0, (value - min) / (max - min)))
}

interface SliderControlProps extends ControlProps<SliderSpec, number> {
  /** The unchanged value, marked with a tick on the track */
  reference: number
}

export function SliderControl(props: SliderControlProps) {
  const { id, label, describedBy, disabled, spec, value, reference, onChange } = props
  const text = formatSettingValue(spec, value)
  const positions = {
    '--slider-value': sliderPosition(spec, value),
    '--slider-reference': sliderPosition(spec, reference),
  } as CSSProperties
  return (
    <span className="drawer-slider">
      <span className="drawer-slider-track" style={positions}>
        <input
          id={id}
          type="range"
          aria-label={label}
          aria-describedby={describedBy}
          aria-valuetext={text}
          disabled={disabled}
          min={spec.min}
          max={spec.max}
          step={spec.step}
          value={value}
          onChange={(event) => onChange(Number(event.target.value))}
        />
      </span>
      <output htmlFor={id}>{text}</output>
    </span>
  )
}

type ChoiceProps = ControlProps<ChoiceSpec<SettingValue>, SettingValue>

/** The options, with a stored value that is not one of them put first */
function shownOptions({ options }: ChoiceSpec<SettingValue>, value: SettingValue) {
  const listed = options.some((option) => option.value === value)
  return listed ? options : [{ value, label: String(value) }, ...options]
}

export function SelectControl({ id, label, describedBy, disabled, spec, value, onChange }: ChoiceProps) {
  const options = shownOptions(spec, value)
  return (
    <select
      id={id}
      className="drawer-select"
      aria-label={label}
      aria-describedby={describedBy}
      disabled={disabled}
      value={String(value)}
      onChange={(event) => {
        const picked = options.find((option) => String(option.value) === event.target.value)
        if (picked) onChange(picked.value)
      }}
    >
      {options.map((option) => (
        <option key={String(option.value)} value={String(option.value)}>
          {option.label}
        </option>
      ))}
    </select>
  )
}

interface SegmentedProps extends ChoiceProps {
  /** The one option that cannot be picked at the moment, and why; the others stay free */
  unavailable?: { value: SettingValue; reason: string }
}

export function SegmentedControl(props: SegmentedProps) {
  const { id, label, describedBy, disabled, spec, value, onChange, unavailable } = props
  const reasonFor = (option: SettingValue) => (option === unavailable?.value ? unavailable.reason : undefined)
  return (
    <span className="drawer-segmented" role="radiogroup" aria-label={label} aria-describedby={describedBy}>
      {shownOptions(spec, value).map((option) => (
        <label key={String(option.value)} className={reasonFor(option.value) && 'unavailable'}>
          <input
            type="radio"
            name={id}
            title={reasonFor(option.value)}
            disabled={disabled || reasonFor(option.value) !== undefined}
            checked={option.value === value}
            onChange={() => onChange(option.value)}
          />
          <span>{option.label}</span>
        </label>
      ))}
    </span>
  )
}

type TextControlProps = ControlProps<TextSpec, string>

interface TextControlViewProps extends TextControlProps {
  /** The text in the field, not saved yet */
  draft: string
  onDraft(draft: string): void
}

export function TextControlView(props: TextControlViewProps) {
  const { id, label, describedBy, disabled, spec, value, onChange, draft, onDraft } = props
  return (
    <form
      className="drawer-text"
      onSubmit={(event) => {
        event.preventDefault()
        if (!disabled && draft !== value) onChange(draft)
      }}
    >
      {spec.secret ? (
        <SecretInput
          id={id}
          label={label}
          describedBy={describedBy}
          placeholder={spec.placeholder}
          disabled={disabled}
          value={draft}
          onChange={onDraft}
        />
      ) : (
        <input
          id={id}
          type="text"
          aria-label={label}
          aria-describedby={describedBy}
          placeholder={spec.placeholder}
          autoComplete="off"
          spellCheck={false}
          disabled={disabled}
          value={draft}
          onChange={(event) => onDraft(event.target.value)}
        />
      )}
      <ActionButton type="submit" className={null} label={`Save ${label}`} unavailable={disabled || draft === value}>
        Save
      </ActionButton>
    </form>
  )
}

/** A text being typed, and the stored value it started from */
interface TextDraft {
  text: string
  of: string
}

/** The draft to show for a stored value: the one being typed, or the value itself once it changed elsewhere */
export function draftFor(draft: TextDraft, value: string): TextDraft {
  return draft.of === value ? draft : { text: value, of: value }
}

/** A text field that writes on Save or Enter; a value changed elsewhere replaces the draft */
export function TextControl(props: TextControlProps) {
  const { value } = props
  const [typed, setTyped] = useState<TextDraft>({ text: value, of: value })
  const draft = draftFor(typed, value)
  if (draft !== typed) setTyped(draft)
  return <TextControlView {...props} draft={draft.text} onDraft={(text) => setTyped({ text, of: value })} />
}

/** The main view's control beside the inset views' one */
export function PairControl({ main, inset }: { main: ReactNode; inset: ReactNode }) {
  return (
    <span className="drawer-pair">
      <span>
        <small>Main view</small>
        {main}
      </span>
      <span>
        <small>Insets</small>
        {inset}
      </span>
    </span>
  )
}
