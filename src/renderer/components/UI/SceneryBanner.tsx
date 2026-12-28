import { useEffect, useState, useSyncExternalStore } from 'react'
import { modService } from '@/services/ModService'
import { useAirportStore } from '@/stores/airportStore'
import { useSceneryStore } from '@/stores/sceneryStore'
import { useSettingsStore } from '@/stores/settingsStore'
import { useUpdateStore } from '@/stores/updateStore'
import { isRemoteMode } from '@/utils/remoteMode'
import { type Following, type SceneryBannerView, sceneryBannerView, stillFollowed } from '@/utils/sceneryOffers'
import './UpdateNotification.css'

type ViewOf<K extends SceneryBannerView['kind']> = Extract<SceneryBannerView, { kind: K }>

/** Airports answered with "Not now" since the app started */
const notNowThisRun = new Set<string>()

/** The statuses of the app update for which its banner is drawn */
const UPDATE_BANNER_STATUSES: readonly string[] = ['available', 'downloading', 'ready', 'error']

const BOX_CLASSES = { offer: 'update-available', progress: 'update-downloading', failed: 'update-error' } as const

function OfferContent({ view, onDownload, onNotNow, onNever }: OfferProps) {
  return (
    <>
      <span className="update-message">{view.text}</span>
      <button type="button" className="update-button primary" onClick={onDownload}>
        Download
      </button>
      <button type="button" className="update-button secondary" onClick={onNotNow}>
        Not now
      </button>
      <button type="button" className="update-button secondary" onClick={onNever}>
        Don't ask again
      </button>
    </>
  )
}

interface OfferProps {
  view: ViewOf<'offer'>
  onDownload: () => void
  onNotNow: () => void
  onNever: () => void
}

function ProgressContent({ view }: { view: ViewOf<'progress'> }) {
  return (
    <>
      <span className="update-message">
        {view.text}
        {view.amount !== null && <span className="progress-text">{view.amount}</span>}
      </span>
      <div className="progress-bar">
        <div className="progress-fill" style={{ width: `${view.percent ?? 0}%` }} />
      </div>
      <button
        type="button"
        className="update-button secondary"
        disabled={!view.canCancel}
        onClick={() => useSceneryStore.getState().cancel(view.code)}
      >
        Cancel
      </button>
    </>
  )
}

function FailedContent({ view, onClose }: { view: ViewOf<'failed'>; onClose: () => void }) {
  return (
    <>
      <span className="update-message error">{view.text}</span>
      <button
        type="button"
        className="update-button primary"
        onClick={() => useSceneryStore.getState().retry(view.code)}
      >
        Try again
      </button>
      <button type="button" className="update-button secondary" aria-label="Close" onClick={onClose}>
        ×
      </button>
    </>
  )
}

/** The downloads started from the banner that are not over */
function useFollowedDownloads(data: ReturnType<typeof useSceneryStore.getState>) {
  const [following, setFollowing] = useState<Following>({ followed: new Set(), seen: new Set() })

  useEffect(() => {
    const next = stillFollowed(following, data)
    if (next !== following) setFollowing(next)
  }, [following, data])

  const follow = (code: string) => {
    setFollowing(({ followed, seen }) => ({ followed: new Set([...followed, code]), seen }))
  }
  const unfollow = (code: string) => {
    const others = (codes: ReadonlySet<string>) => new Set([...codes].filter((other) => other !== code))
    setFollowing(({ followed, seen }) => ({ followed: others(followed), seen: others(seen) }))
  }
  return { followed: following.followed, follow, unfollow }
}

/** What the banner has to show now, and what its buttons remember */
function useSceneryBanner(isClear: boolean) {
  const code = useAirportStore((state) => state.currentAirport?.icao ?? null)
  const data = useSceneryStore()
  const areBuildingsShown = useSettingsStore((state) => state.cesium.buildings3D !== 'off')
  const dismissed = useSettingsStore((state) => state.ui.sceneryBannerDismissed)
  useSyncExternalStore(modService.subscribe, modService.getRegistryVersion, modService.getRegistryVersion)
  const { followed, follow, unfollow } = useFollowedDownloads(data)
  const [notNow, setNotNow] = useState<ReadonlySet<string>>(() => new Set(notNowThisRun))
  const view = sceneryBannerView({
    isRemote: false,
    code,
    data,
    areBuildingsShown,
    hasOwnScenery: code !== null && modService.hasUserScenery(code),
    dismissed,
    notNow,
    followed,
    isClear,
  })
  const answerNotNow = (answered: string) => {
    notNowThisRun.add(answered)
    setNotNow(new Set(notNowThisRun))
  }
  return { view, dismissed, follow, unfollow, answerNotNow }
}

function DesktopSceneryBanner({ isClear }: { isClear: boolean }) {
  const { view, dismissed, follow, unfollow, answerNotNow } = useSceneryBanner(isClear)
  const updateStatus = useUpdateStore((state) => state.status)
  const isBelowUpdate = UPDATE_BANNER_STATUSES.includes(updateStatus)
  if (view === null || (isBelowUpdate && view.kind === 'offer')) return null

  const download = () => {
    follow(view.code)
    void useSceneryStore.getState().install(view.code)
  }
  const never = () => {
    useSettingsStore.getState().updateUISettings({ sceneryBannerDismissed: [...dismissed, view.code] })
  }
  const position = isBelowUpdate ? ' below-update' : ''

  return (
    <div className={`update-notification ${BOX_CLASSES[view.kind]}${position}`} role="status">
      <div className="update-content">
        {view.kind === 'offer' && (
          <OfferContent view={view} onDownload={download} onNotNow={() => answerNotNow(view.code)} onNever={never} />
        )}
        {view.kind === 'progress' && <ProgressContent view={view} />}
        {view.kind === 'failed' && <FailedContent view={view} onClose={() => unfollow(view.code)} />}
      </div>
    </div>
  )
}

/**
 * Offers the official scenery of the selected airport, and follows the download started here. Absent in a remote
 * browser, since only the host downloads.
 */
function SceneryBanner({ isClear }: { isClear: boolean }) {
  return isRemoteMode() ? null : <DesktopSceneryBanner isClear={isClear} />
}

export default SceneryBanner
