import { RotateCcw } from 'lucide-react'
import { memo, type Ref, useContext, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { ActionButton } from '@/components/UI/settings/ActionButton'
import { useWaitingIds } from '@/components/UI/settings/changedHooks'
import { MarkedText } from '@/components/UI/settings/MarkedText'
import { isReadOnly } from '@/components/UI/settings/pageRules'
import type { SettingDef } from '@/components/UI/settings/registry/types'
import { restartNow } from '@/components/UI/settings/restartWait'
import {
  AxesControl,
  PairControl,
  SegmentedControl,
  SelectControl,
  SliderControl,
  TextControl,
  ToggleControl,
} from '@/components/UI/settings/SettingControls'
import { ExpertTag, HostNoteContext, RestartTag, ScopeTag } from '@/components/UI/settings/SettingTags'
import {
  resetFocusSelector,
  rowValuesReader,
  type SettingPartState,
  type SettingRowState,
  settingFieldId,
  settingRowState,
  subscribeToSettings,
} from '@/components/UI/settings/settingAccess'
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

interface ShownRowState extends SettingRowState {
  /** Whether the host PC sets the value, and this device only shows it */
  readOnly: boolean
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
  if (!isReadOnly(def, remote)) return { ...state, readOnly: false }
  return { ...state, blockedReason: null, readOnly: true }
}

interface RowProps {
  def: SettingDef
  state: ShownRowState
}

function isBlocked({ readOnly, blockedReason }: ShownRowState): boolean {
  return readOnly || blockedReason !== null
}

function RowControl({ def, state, describedBy }: RowProps & { describedBy?: string }) {
  const { main, inset } = state
  const id = settingFieldId(def, 'main')
  const field = { describedBy, disabled: isBlocked(state) }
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

interface RowFootProps extends RowProps {
  reasonId?: string
  /** The id of the text that the setting waits for a restart; left out while it does not */
  waitingId?: string
}

/** Why the setting does nothing at the moment, the reset button while it is changed, and that it waits for a restart */
function RowFoot({ def, state, reasonId, waitingId }: RowFootProps) {
  const { blockedReason, changed, resetTo, readOnly, onReset } = state
  if (!blockedReason && !changed && !waitingId) return null
  return (
    <div className="drawer-foot">
      {blockedReason && <span id={reasonId}>{blockedReason}</span>}
      {changed && (
        <ActionButton
          className="drawer-reset"
          label={`Reset ${def.label} to ${resetTo}`}
          unavailable={readOnly}
          onClick={onReset}
        >
          <RotateCcw size={13} aria-hidden="true" />
          Reset to <b>{resetTo}</b>
        </ActionButton>
      )}
      {waitingId && (
        <span className="drawer-waiting">
          <span id={waitingId}>Takes effect after a restart.</span>{' '}
          <button type="button" className="drawer-link" onClick={restartNow}>
            Restart now
          </button>
        </span>
      )}
    </div>
  )
}

function rowClass(state: ShownRowState): string {
  const { main, inset, changed } = state
  const kind = inset ? 'pair' : main.control.kind
  return ['drawer-row', `drawer-row-${kind}`, changed && 'changed', isBlocked(state) && 'blocked']
    .filter(Boolean)
    .join(' ')
}

/** The row's name, tied to its field when it has just one */
function RowLabel({ def, state, query }: RowProps & { query: string }) {
  const oneField = !state.inset && !['segmented', 'axes'].includes(state.main.control.kind)
  const name = <MarkedText text={def.label} query={query} />
  if (!oneField) return <span className="drawer-label">{name}</span>
  return (
    <label className="drawer-label" htmlFor={settingFieldId(def, 'main')}>
      {name}
    </label>
  )
}

interface RowPlace {
  /** Whether the row says itself whose setting it is, because nothing above it does */
  showScope: boolean
  /** The id of the text above the row that says the host PC sets it; null when there is none */
  hostNoteId: string | null
  /** Whether the setting was changed since the app started and needs a restart to take effect */
  waiting: boolean
}

/** The ids of the texts that describe a row's control; an id is left out when the row has no such text */
function rowTextIds(def: SettingDef, state: ShownRowState, { showScope, hostNoteId, waiting }: RowPlace) {
  const id = settingFieldId(def, 'main')
  const scope = `${id}-scope`
  const restart = `${id}-restart`
  const hint = def.hint ? `${id}-hint` : undefined
  const reason = state.blockedReason ? `${id}-reason` : undefined
  const waitingId = waiting ? `${id}-waiting` : undefined
  const scopeSaidBy = showScope ? scope : state.readOnly && hostNoteId
  const said = [def.restart && restart, scopeSaidBy, hint, reason, waitingId]
  return { scope, restart, hint, reason, waitingId, describedBy: said.filter(Boolean).join(' ') || undefined }
}

type SettingRowViewProps = RowProps & RowPlace & { query: string; rowRef: Ref<HTMLDivElement> }

export function SettingRowView({ def, state, query, rowRef, ...place }: SettingRowViewProps) {
  const ids = rowTextIds(def, state, place)
  return (
    <div ref={rowRef} tabIndex={-1} className={rowClass(state)} data-setting={def.id}>
      <div className="drawer-row-head">
        <RowLabel def={def} state={state} query={query} />
        {def.advanced && <ExpertTag />}
        {def.restart && <RestartTag id={ids.restart} />}
        {place.showScope && <ScopeTag id={ids.scope} scope={def.scope} readOnly={state.readOnly} />}
      </div>
      <div className="drawer-control">
        <RowControl def={def} state={state} describedBy={ids.describedBy} />
      </div>
      {def.hint && (
        <p id={ids.hint} className="drawer-hint">
          <MarkedText text={def.hint} query={query} />
        </p>
      )}
      <RowFoot def={def} state={state} reasonId={ids.reason} waitingId={ids.waitingId} />
    </div>
  )
}

interface SettingRowProps {
  def: SettingDef
  /** Whether the row says itself whose setting it is, because nothing above it does */
  showScope: boolean
  /** The search that found the row, whose words are marked in it; empty on a page */
  query: string
}

/** One setting of the drawer: label, control, hint, and a reset button while it is changed */
export const SettingRow = memo(function SettingRow({ def, showScope, query }: SettingRowProps) {
  const hostNoteId = useContext(HostNoteContext)
  const readValues = useMemo(() => rowValuesReader(def), [def])
  const values = useSyncExternalStore(subscribeToSettings, readValues, readValues)
  const state = shownRowState(def, settingRowState(def, values), isRemoteMode())
  const waiting = useWaitingIds().includes(def.id)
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
  return (
    <SettingRowView
      def={def}
      state={{ ...state, onReset }}
      showScope={showScope}
      hostNoteId={hostNoteId}
      waiting={waiting}
      query={query}
      rowRef={rowRef}
    />
  )
})
