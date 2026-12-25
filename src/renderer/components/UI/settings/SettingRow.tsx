import { RotateCcw } from 'lucide-react'
import { memo, type Ref, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import type { SettingDef } from '@/components/UI/settings/registry/types'
import {
  AxesControl,
  PairControl,
  SegmentedControl,
  SelectControl,
  SliderControl,
  TextControl,
  ToggleControl,
} from '@/components/UI/settings/SettingControls'
import {
  resetFocusSelector,
  rowValuesReader,
  type SettingPartState,
  type SettingRowState,
  settingFieldId,
  settingRowState,
  subscribeToSettings,
} from '@/components/UI/settings/settingAccess'
import { useUIFeedbackStore } from '@/stores/uiFeedbackStore'
import type { AxisInvertSettings } from '@/types/settings'
import { isRemoteMode } from '@/utils/remoteMode'
import '@/components/UI/settings/SettingsDrawer.css'

interface PartControlProps {
  part: SettingPartState
  id: string
  label: string
  describedBy?: string
  disabled: boolean
}

/** The control a part's kind names; the registry has checked the kind against the value's type */
function PartControl({ part, ...field }: PartControlProps) {
  const { control, value, reference, onChange } = part
  switch (control.kind) {
    case 'toggle':
      return <ToggleControl {...field} spec={control} value={value as boolean} onChange={onChange} />
    case 'slider':
      return (
        <SliderControl
          {...field}
          spec={control}
          value={value as number}
          reference={reference as number}
          onChange={onChange}
        />
      )
    case 'text':
      return <TextControl {...field} spec={control} value={value as string} onChange={onChange} />
    case 'axes':
      return <AxesControl {...field} spec={control} value={value as AxisInvertSettings} onChange={onChange} />
    case 'select':
      return <SelectControl {...field} spec={control} value={value} onChange={onChange} />
    case 'segmented':
      return <SegmentedControl {...field} spec={control} value={value} onChange={onChange} />
  }
}

/** Focuses what the selector finds in the row, or the row itself when nothing found takes the focus */
function focusInRow(row: HTMLElement, selector: string | null): void {
  const target = selector === null ? null : row.querySelector<HTMLElement>(selector)
  target?.focus({ preventScroll: true })
  if (!target || document.activeElement !== target) row.focus({ preventScroll: true })
}

/** Why a shared setting is read-only in a remote browser */
export const HOST_REASON = 'Set on the host computer'

interface ShownRowState extends SettingRowState {
  resetDisabled: boolean
}

/**
 * The state a row shows on this device: in a remote browser a shared setting is read-only,
 * whatever it depends on.
 *
 * @param def - The registry entry
 * @param state - The row's state from the stores
 * @param remote - Whether this is a remote browser
 * @returns The state to draw
 */
export function shownRowState(def: SettingDef, state: SettingRowState, remote: boolean): ShownRowState {
  if (!remote || def.scope === 'device') return { ...state, resetDisabled: false }
  return { ...state, blockedReason: HOST_REASON, resetDisabled: true }
}

/** The row's state, asking for the restart notice when the user changes a setting that needs a restart */
function withRestartNotice(def: SettingDef, state: ShownRowState): ShownRowState {
  if (!def.restart) return state
  const { requestRestartNotice } = useUIFeedbackStore.getState()
  const asking = (part: SettingPartState): SettingPartState => ({
    ...part,
    onChange: (value) => {
      part.onChange(value)
      if (!Object.is(value, part.value)) requestRestartNotice()
    },
  })
  return {
    ...state,
    main: asking(state.main),
    inset: state.inset && asking(state.inset),
    onReset: () => {
      state.onReset()
      if (state.changed) requestRestartNotice()
    },
  }
}

interface RowProps {
  def: SettingDef
  state: ShownRowState
}

function RowControl({ def, state, describedBy }: RowProps & { describedBy?: string }) {
  const { main, inset } = state
  const id = settingFieldId(def, 'main')
  const field = { describedBy, disabled: state.blockedReason !== null }
  if (!inset) return <PartControl {...field} part={main} id={id} label={def.label} />
  return (
    <PairControl
      main={<PartControl {...field} part={main} id={id} label={`${def.label}, main view`} />}
      inset={
        <PartControl {...field} part={inset} id={settingFieldId(def, 'inset')} label={`${def.label}, inset views`} />
      }
    />
  )
}

/** Why the setting does nothing at the moment, and the reset button while it is changed */
function RowFoot({ def, state, reasonId }: RowProps & { reasonId?: string }) {
  const { blockedReason, changed, resetTo, resetDisabled, onReset } = state
  if (!blockedReason && !changed) return null
  return (
    <div className="drawer-foot">
      {blockedReason && <span id={reasonId}>{blockedReason}</span>}
      {changed && (
        <button
          type="button"
          className="drawer-reset"
          aria-label={`Reset ${def.label} to ${resetTo}`}
          disabled={resetDisabled}
          onClick={onReset}
        >
          <RotateCcw size={13} aria-hidden="true" />
          Reset to <b>{resetTo}</b>
        </button>
      )}
    </div>
  )
}

function rowClass({ main, inset, changed, blockedReason }: SettingRowState): string {
  const kind = inset ? 'pair' : main.control.kind
  return ['drawer-row', `drawer-row-${kind}`, changed && 'changed', blockedReason && 'blocked']
    .filter(Boolean)
    .join(' ')
}

/** The row's name, tied to its field when it has just one, with the badge of a setting of this device */
function RowLabel({ def, state, badgeId }: RowProps & { badgeId?: string }) {
  const oneField = !state.inset && !['segmented', 'axes'].includes(state.main.control.kind)
  const content = (
    <>
      {def.label}
      {badgeId && (
        <span id={badgeId} className="drawer-badge">
          This device only
        </span>
      )}
    </>
  )
  if (!oneField) return <span className="drawer-label">{content}</span>
  return (
    <label className="drawer-label" htmlFor={settingFieldId(def, 'main')}>
      {content}
    </label>
  )
}

export function SettingRowView({ def, state: shown, rowRef }: RowProps & { rowRef: Ref<HTMLDivElement> }) {
  const state = withRestartNotice(def, shown)
  const id = settingFieldId(def, 'main')
  const hintId = def.hint ? `${id}-hint` : undefined
  const reasonId = state.blockedReason ? `${id}-reason` : undefined
  const badgeId = def.scope === 'device' && def.deviceBadge ? `${id}-scope` : undefined
  const describedBy = [badgeId, hintId, reasonId].filter(Boolean).join(' ') || undefined
  return (
    <div ref={rowRef} tabIndex={-1} className={rowClass(state)} data-setting={def.id}>
      <RowLabel def={def} state={state} badgeId={badgeId} />
      <div className="drawer-control">
        <RowControl def={def} state={state} describedBy={describedBy} />
      </div>
      {def.hint && (
        <p id={hintId} className="drawer-hint">
          {def.hint}
        </p>
      )}
      <RowFoot def={def} state={state} reasonId={reasonId} />
    </div>
  )
}

/** One setting of the drawer: label, control, hint, and a reset button while it is changed */
export const SettingRow = memo(function SettingRow({ def }: { def: SettingDef }) {
  const readValues = useMemo(() => rowValuesReader(def), [def])
  const values = useSyncExternalStore(subscribeToSettings, readValues, readValues)
  const state = shownRowState(def, settingRowState(def, values), isRemoteMode())
  const rowRef = useRef<HTMLDivElement>(null)
  // A new object for every reset, so that the effect runs once the reset value is drawn
  const [resetFocus, setResetFocus] = useState<{ selector: string | null } | null>(null)
  useLayoutEffect(() => {
    if (resetFocus && rowRef.current) focusInRow(rowRef.current, resetFocus.selector)
  }, [resetFocus])
  const onReset = () => {
    state.onReset()
    setResetFocus({ selector: resetFocusSelector(def, state) })
  }
  return <SettingRowView def={def} state={{ ...state, onReset }} rowRef={rowRef} />
})
