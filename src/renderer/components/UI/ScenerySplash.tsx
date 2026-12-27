import { useEffect, useRef, useState } from 'react'
import { useModalRegistration } from '@/hooks/useModalRegistration'
import { useSceneryPictures } from '@/hooks/useSceneryPictures'
import { useSceneryStore } from '@/stores/sceneryStore'
import { useSettingsStore } from '@/stores/settingsStore'
import { useUIFeedbackStore } from '@/stores/uiFeedbackStore'
import { isRemoteMode } from '@/utils/remoteMode'
import { type ScenerySplash as Splash, type SplashDecision, scenerySplashDecision } from '@/utils/sceneryOffers'
import './ControlsBar.css'
import './ScenerySplash.css'

interface CardProps {
  splash: Splash
  onChoose: () => void
  onClose: () => void
}

/** The picture above the words: the named airport's card picture for new scenery, else the stylesheet's own */
function SplashPicture({ splash }: { splash: Splash }) {
  const airport = splash.kind === 'new' && splash.hasCard ? splash : null
  const { pictures, dropPicture, failed } = useSceneryPictures(airport === null ? [] : [airport.code])

  if (airport === null || failed.has(airport.code)) return <div className="scenery-splash-picture" />

  const url = pictures[airport.code]
  return (
    <div className="scenery-splash-picture own">
      {url !== undefined && (
        // biome-ignore lint/a11y/noRedundantAlt: the wording says the image is the airport's card picture, not the place
        <img src={url} alt={`Picture of ${airport.name}`} onError={() => dropPicture(airport.code)} />
      )}
    </div>
  )
}

/** The card itself; mounted only while it is open */
function SplashCard({ splash, onChoose, onClose }: CardProps) {
  const chooseRef = useRef<HTMLButtonElement>(null)
  useModalRegistration(onClose)
  useEffect(() => chooseRef.current?.focus(), [])

  const isFirst = splash.kind === 'first'
  const heading = isFirst ? 'New: official TowerCab 3D scenery' : 'New official scenery'
  const text = splash.kind === 'first' ? 'Download detailed buildings for the airports you work.' : splash.text

  return (
    <div className="scenery-splash-overlay">
      <div className="scenery-splash" role="dialog" aria-modal="true" aria-labelledby="scenery-splash-heading">
        <SplashPicture splash={splash} />
        <div className="scenery-splash-body">
          <h2 id="scenery-splash-heading">{heading}</h2>
          <p>{text}</p>
          <div className="scenery-splash-buttons">
            <button ref={chooseRef} type="button" className="control-button primary" onClick={onChoose}>
              Choose airports
            </button>
            <button type="button" className="control-button" onClick={onClose}>
              Not now
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

function DesktopScenerySplash({ isClear }: { isClear: boolean }) {
  const data = useSceneryStore()
  const announced = useSettingsStore((state) => state.ui.sceneryAnnounced)
  // The splash that is on screen, which new data neither changes nor closes
  const [open, setOpen] = useState<SplashDecision | null>(null)
  const decision = scenerySplashDecision({ isRemote: false, data, announced, isClear })

  const remember = (codes: readonly string[] | null) => {
    useSettingsStore.getState().updateUISettings({ sceneryAnnounced: codes === null ? null : [...codes] })
  }

  useEffect(() => {
    if (open !== null) return
    if (decision.splash !== null) setOpen(decision)
    else if (decision.announced !== announced) remember(decision.announced)
  })

  if (open === null || open.splash === null) return null

  const close = () => {
    remember(open.announced)
    setOpen(null)
  }
  const choose = () => {
    close()
    useUIFeedbackStore.getState().openBarScreen('mods')
  }

  return <SplashCard splash={open.splash} onChoose={choose} onClose={close} />
}

/** Tells once that there is official scenery, and again when new scenery is released. Absent in a remote browser. */
function ScenerySplash({ isClear }: { isClear: boolean }) {
  return isRemoteMode() ? null : <DesktopScenerySplash isClear={isClear} />
}

export default ScenerySplash
