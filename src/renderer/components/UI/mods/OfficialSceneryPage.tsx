import { type FocusEvent, type RefObject, useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import { useSceneryPictures } from '@/hooks/useSceneryPictures'
import { type SceneryData, useSceneryStore } from '@/stores/sceneryStore'
import { useUIFeedbackStore } from '@/stores/uiFeedbackStore'
import {
  describeCard,
  downloadAllLabel,
  type FocusPlace,
  isEverythingInstalled,
  keepFocus,
  type SceneryCardAction,
  type SceneryMessage,
  sceneryNotes,
  sceneryPageState,
} from '@/utils/sceneryCards'
import SceneryCard from './SceneryCard'
import './OfficialSceneryPage.css'

const SKELETON_CARDS = ['1', '2', '3', '4', '5', '6']

function runCardAction(action: SceneryCardAction, code: string): void {
  const { install, cancel, remove } = useSceneryStore.getState()
  if (action === 'install') void install(code)
  else if (action === 'cancel') void cancel(code)
  else {
    remove(code).catch((error: unknown) => {
      console.error(`[OfficialSceneryPage] Failed to remove the scenery of ${code}:`, error)
      const message = error instanceof Error ? error.message : String(error)
      useUIFeedbackStore.getState().showFeedback(message, 'error')
    })
  }
}

/** The Official scenery page, desktop only: every published airport, to download, update and remove */
function OfficialSceneryPage() {
  const data = useSceneryStore()
  const { installAll, refresh } = data
  const { pictures, dropPicture } = useSceneryPictures(
    data.airports.filter((row) => row.hasCard).map((row) => row.code),
  )
  const actions = useMemo(
    () => ({ act: runCardAction, installAll, refresh: () => void refresh(), dropPicture }),
    [installAll, refresh, dropPicture],
  )

  useEffect(() => {
    void refresh()
  }, [refresh])

  return <OfficialSceneryView data={data} pictures={pictures} actions={actions} />
}

interface OfficialSceneryViewProps {
  data: SceneryData
  /** Picture addresses by airport code */
  pictures: Readonly<Record<string, string>>
  actions: {
    act: (action: SceneryCardAction, code: string) => void
    installAll: () => void
    refresh: () => void
    dropPicture: (code: string) => void
  }
}

/** What the page shows for the store's data */
export function OfficialSceneryView({ data, pictures, actions }: OfficialSceneryViewProps) {
  const viewRef = useRef<HTMLDivElement>(null)
  const focusHandlers = useKeptFocus(viewRef)
  const state = sceneryPageState(data)
  const downloadAll = downloadAllLabel(data)

  return (
    <div ref={viewRef} {...focusHandlers}>
      <div className="scenery-header">
        <h3 className="mods-page-title">Official scenery</h3>
        {downloadAll && (
          <button type="button" className="control-button position-button" onClick={actions.installAll}>
            {downloadAll}
          </button>
        )}
        {isEverythingInstalled(data) && <span className="scenery-complete">Everything is installed</span>}
      </div>
      {state.kind === 'cards' && (
        <p className="mods-hint">
          Official TowerCab 3D scenery for these airports. An update is installed only when you press Update.
        </p>
      )}
      {sceneryNotes(data).map((note) => (
        <SceneryNote key={note.title} note={note} onRetry={actions.refresh} />
      ))}
      {state.kind === 'loading' && <SceneryLoading />}
      {state.kind === 'message' && <SceneryEmpty message={state.message} onRetry={actions.refresh} />}
      {state.kind === 'cards' && (
        <div className="scenery-grid">
          {data.airports.map((airport) => (
            <SceneryCard
              key={airport.code}
              card={describeCard(data, airport)}
              picture={airport.hasCard ? pictures[airport.code] : undefined}
              onAction={actions.act}
              onPictureError={actions.dropPicture}
            />
          ))}
        </div>
      )}
    </div>
  )
}

function focusPlace(view: HTMLElement | null): FocusPlace {
  const active = document.activeElement
  if (!active || active === document.body) return 'nowhere'
  return view?.contains(active) ? 'page' : 'elsewhere'
}

/** Keeps the focus on the page when the button that has it goes away, as `keepFocus` tells */
function useKeptFocus(viewRef: RefObject<HTMLDivElement | null>) {
  /** The airport of the card with the focus, '' outside the cards, null when the focus is not on the page */
  const focusedCode = useRef<string | null>(null)

  useLayoutEffect(() => {
    if (focusedCode.current === null) return
    const cards = [...(viewRef.current?.querySelectorAll<HTMLElement>('[data-code]') ?? [])]
    const codes = cards.map(({ dataset }) => dataset.code ?? '')
    const { target, remembered } = keepFocus(focusedCode.current, codes, focusPlace(viewRef.current))
    focusedCode.current = remembered
    if (!target) return
    const element =
      target.kind === 'card' ? cards[codes.indexOf(target.code)] : document.getElementById('mods-tab-official')
    element?.focus({ preventScroll: true })
  })

  return {
    onFocus: ({ target }: FocusEvent) => {
      focusedCode.current = target.closest<HTMLElement>('[data-code]')?.dataset.code ?? ''
    },
    onBlur: ({ target }: FocusEvent) => {
      // The element stays the active one when only the window loses the focus
      if (document.activeElement !== target) focusedCode.current = null
    },
  }
}

interface SceneryMessageProps {
  onRetry: () => void
}

function SceneryNote({ note, onRetry }: SceneryMessageProps & { note: SceneryMessage }) {
  return (
    <div className="scenery-note" role="status">
      <div>
        <b>{note.title}</b>
        {note.text}
      </div>
      {note.canRetry && (
        <button type="button" className="control-button position-button" onClick={onRetry}>
          Try again
        </button>
      )}
    </div>
  )
}

function SceneryEmpty({ message, onRetry }: SceneryMessageProps & { message: SceneryMessage }) {
  return (
    <div className="mods-empty" role="status">
      <b>{message.title}</b>
      <span>{message.text}</span>
      {message.canRetry && (
        <button type="button" className="control-button position-button primary scenery-retry" onClick={onRetry}>
          Try again
        </button>
      )}
    </div>
  )
}

function SceneryLoading() {
  return (
    <>
      <p className="mods-hint" role="status">
        Fetching the list of airports…
      </p>
      <div className="scenery-grid" aria-hidden="true">
        {SKELETON_CARDS.map((key) => (
          <div key={key} className="mod-item scenery-card scenery-skeleton">
            <div className="scenery-picture" />
            <div className="scenery-body">
              <b />
              <b />
              <div className="scenery-buttons" />
            </div>
          </div>
        ))}
      </div>
    </>
  )
}

export default OfficialSceneryPage
