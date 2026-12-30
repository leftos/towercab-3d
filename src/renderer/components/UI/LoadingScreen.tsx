import { useEffect, useState } from 'react'
import type { SettingsLoadFailure } from '@/stores/globalSettingsStore'
import './LoadingScreen.css'

export interface LoadingStep {
  id: string
  label: string
  weight: number
}

export interface LoadingProgress {
  currentStep: number
  totalSteps: number
  stepProgress: number
  status: string
}

export interface SettingsFailure {
  kind: SettingsLoadFailure
  /** Whether this page is a remote browser, which cannot start over */
  remote: boolean
  /** Whether a read or write of the settings is running */
  busy: boolean
  startOverFailed: boolean
  onRetry: () => void
  onStartOver: () => void
}

interface LoadingScreenProps {
  progress: LoadingProgress
  steps: LoadingStep[]
  /** Set while the settings cannot be read: a card then stands in place of the progress */
  settingsFailure?: SettingsFailure
}

const STALLED_HINT_DELAY_MS = 10_000

function CompassRose() {
  const cx = 64
  const cy = 64
  const ringR = 60
  const longSpoke = 56
  const shortSpoke = 40
  const spokes: { x: number; y: number; long: boolean }[] = []
  for (let i = 0; i < 16; i++) {
    const angle = (i * Math.PI) / 8
    const long = i % 2 === 0
    const r = long ? longSpoke : shortSpoke
    spokes.push({ x: Math.sin(angle) * r, y: -Math.cos(angle) * r, long })
  }
  return (
    <svg className="loading-compass" viewBox="0 0 128 128" aria-hidden="true" focusable="false" role="presentation">
      <circle cx={cx} cy={cy} r={ringR} fill="none" stroke="currentColor" strokeWidth="0.6" />
      <circle cx={cx} cy={cy} r={ringR - 14} fill="none" stroke="currentColor" strokeWidth="0.4" />
      {spokes.map((s) => (
        <line
          key={`${s.x.toFixed(2)}-${s.y.toFixed(2)}`}
          x1={cx}
          y1={cy}
          x2={cx + s.x}
          y2={cy + s.y}
          stroke="currentColor"
          strokeWidth={s.long ? 0.8 : 0.4}
        />
      ))}
      <polygon
        points={`${cx},${cy - longSpoke - 4} ${cx - 4},${cy - longSpoke + 6} ${cx + 4},${cy - longSpoke + 6}`}
        fill="currentColor"
      />
      <text x={cx} y={cy - longSpoke - 8} textAnchor="middle" fontSize="10" fontWeight="600" fill="currentColor">
        N
      </text>
    </svg>
  )
}

/** What the settings failure card says: in a remote browser, of a damaged file, and of any other failure */
export const SETTINGS_FAILURE_TEXT = {
  remote:
    'The host PC, which runs TowerCab 3D, could not be reached, or could not read its settings. Trying again usually works.',
  damaged:
    'Trying again will not help unless the file is repaired. ' +
    'Starting over resets your settings, the Cesium Ion token included. ' +
    'Saved views stay, and the damaged file is kept as a copy.',
  unavailable: 'Another program may be using the settings file. Trying again usually works.',
}

function settingsFailureText(remote: boolean, damaged: boolean): string {
  if (remote) return SETTINGS_FAILURE_TEXT.remote
  return damaged ? SETTINGS_FAILURE_TEXT.damaged : SETTINGS_FAILURE_TEXT.unavailable
}

export function SettingsFailureCard({ kind, remote, busy, startOverFailed, onRetry, onStartOver }: SettingsFailure) {
  const damaged = kind === 'damaged' && !remote
  const press = (action: () => void) => () => {
    if (!busy) {
      action()
    }
  }
  return (
    <div className="settings-failure-card" role="alert">
      <p className="settings-failure-title">
        {damaged ? 'The settings file is damaged' : 'Settings could not be read'}
      </p>
      <p className="settings-failure-text">{settingsFailureText(remote, damaged)}</p>
      {damaged && startOverFailed && (
        <p className="settings-failure-text">Starting over failed. The damaged file was left as it was.</p>
      )}
      <div className="settings-failure-actions">
        <button
          type="button"
          className={`settings-failure-button ${damaged ? 'secondary' : 'primary'}`}
          aria-disabled={busy}
          onClick={press(onRetry)}
        >
          Try again
        </button>
        {damaged && (
          <button
            type="button"
            className="settings-failure-button primary"
            aria-disabled={busy}
            onClick={press(onStartOver)}
          >
            Start over with defaults
          </button>
        )}
      </div>
    </div>
  )
}

function LoadingScreen({ progress, steps, settingsFailure }: LoadingScreenProps) {
  const { currentStep } = progress
  const [isStalled, setIsStalled] = useState(false)

  useEffect(() => {
    // Reset stall hint whenever the current step changes; reading currentStep
    // here makes the dependency explicit to lint.
    void currentStep
    setIsStalled(false)
    const timer = setTimeout(() => setIsStalled(true), STALLED_HINT_DELAY_MS)
    return () => clearTimeout(timer)
  }, [currentStep])

  const totalWeight = steps.reduce((sum, step) => sum + step.weight, 0)

  let completedWeight = 0
  for (let i = 0; i < progress.currentStep; i++) {
    completedWeight += steps[i]?.weight || 0
  }

  const currentStepWeight = steps[progress.currentStep]?.weight || 0
  const currentStepContribution = (currentStepWeight * progress.stepProgress) / 100

  const overallProgress = Math.min(100, Math.round(((completedWeight + currentStepContribution) / totalWeight) * 100))

  return (
    <div className="loading-screen">
      <div className={settingsFailure ? 'loading-content has-card' : 'loading-content'}>
        <div className="loading-logo-stack">
          <CompassRose />
          <img src="/logo.png" alt="TowerCab 3D" className="loading-logo" />
        </div>

        {settingsFailure ? (
          <SettingsFailureCard {...settingsFailure} />
        ) : (
          <>
            <div className="loading-progress-container">
              <div className="loading-progress-bar" style={{ width: `${overallProgress}%` }} />
            </div>

            <div className="loading-progress-text">
              <span className="loading-percentage">{overallProgress}%</span>
              <span className="loading-step-count">
                Step {progress.currentStep + 1} of {progress.totalSteps}
              </span>
            </div>

            <p className="loading-status">{progress.status}</p>
            {isStalled && <p className="loading-stalled-hint">This is taking longer than usual...</p>}
          </>
        )}
      </div>
    </div>
  )
}

export default LoadingScreen
