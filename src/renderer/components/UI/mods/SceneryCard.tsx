import type { KeyboardEvent } from 'react'
import { cardAfterKey, type SceneryCardAction, type SceneryCardView, takesClick } from '@/utils/sceneryCards'

interface SceneryCardProps {
  card: SceneryCardView
  /** The address of its picture, if there is one */
  picture: string | undefined
  onAction: (action: SceneryCardAction, code: string) => void
  onPictureError: (code: string) => void
}

/** Arrows move the focus from card to card, and Enter moves it to the card's first button */
function handleKeyDown(e: KeyboardEvent<HTMLElement>) {
  if (e.key === 'Enter' && e.repeat) {
    // A held Enter would press one button after the other
    e.preventDefault()
    return
  }
  if (e.target !== e.currentTarget) return
  if (e.key === 'Enter') {
    e.preventDefault()
    e.currentTarget.querySelector('button')?.focus()
    return
  }
  const cards = [...(e.currentTarget.parentElement?.children ?? [])] as HTMLElement[]
  const perRow = cards.filter(({ offsetTop }) => offsetTop === cards[0].offsetTop).length
  const next = cardAfterKey(e.key, cards.indexOf(e.currentTarget), cards.length, perRow)
  if (next === null) return
  e.preventDefault()
  cards[next].focus()
}

/** One airport's official scenery: its picture, its state and what can be done with it */
function SceneryCard({ card, picture, onAction, onPictureError }: SceneryCardProps) {
  const { code, name, state, tag, size, note, status, progress, buttons, label } = card
  const pictureText = `Picture of ${name}`

  return (
    // biome-ignore lint/a11y/useSemanticElements: a fieldset is for form controls, and this is a card
    <div
      className="mod-item scenery-card"
      role="group"
      // biome-ignore lint/a11y/noNoninteractiveTabindex: the arrow keys move the focus from card to card
      tabIndex={0}
      data-code={code}
      data-state={state}
      aria-label={label}
      onKeyDown={handleKeyDown}
    >
      <div className="scenery-picture">
        {picture ? <img src={picture} alt={pictureText} onError={() => onPictureError(code)} /> : pictureText}
        {tag && <span className="scenery-tag">{tag}</span>}
      </div>
      <div className="scenery-body">
        <div className="scenery-name">
          <span className="scenery-code">{code}</span>
          {name !== code && name}
        </div>
        <div className="scenery-line">
          {size !== null && `${size} · `}
          <span className="scenery-status">{status}</span>
        </div>
        {note !== null && <div className="scenery-line scenery-credit">{note}</div>}
        <SceneryProgressBar name={name} progress={progress} />
        <div className="scenery-buttons">
          {buttons.map(({ action, label: text, isPrimary, isDisabled }) => (
            <button
              key={action}
              type="button"
              className={`control-button position-button ${isPrimary ? 'primary' : ''}`}
              // Not `disabled`, which would take the focus away
              aria-disabled={isDisabled}
              onClick={(e) => {
                if (takesClick(isDisabled, e.detail)) onAction(action, code)
              }}
            >
              {text}
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}

/** The bar of an install; without one an empty strip keeps the card's height */
function SceneryProgressBar({ name, progress }: { name: string; progress: number | null }) {
  if (progress === null) return <div className="scenery-progress" />
  return (
    <div
      className="scenery-progress active"
      role="progressbar"
      aria-label={name}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={progress}
    >
      <div className="scenery-progress-fill" style={{ width: `${progress}%` }} />
    </div>
  )
}

export default SceneryCard
