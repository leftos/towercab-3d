import { useCallback, useEffect, useRef } from 'react'
import { PLAYBACK_SPEEDS } from '../../constants/replay'
import { CAB_BUTTON_LABEL, CAB_TITLE, useCabInUse } from '../../hooks/useCabInUse'
import { useReplayPlayback } from '../../hooks/useReplayPlayback'
import { useAircraftTimelineStore } from '../../stores/aircraftTimelineStore'
import { useReplayStore } from '../../stores/replayStore'
import { useUIFeedbackStore } from '../../stores/uiFeedbackStore'
import { useViewportStore } from '../../stores/viewportStore'
import type { PlaybackSpeed } from '../../types/replay'
import { formatDuration, formatRelativeTime, formatUTCTime } from '../../utils/formatting'
import ModsButton from './mods/ModsButton'
import './ControlsBar.css'

/** Why a control of the replay bar is disabled */
export const REPLAY_REASONS = {
  nothingRecorded: 'Nothing recorded yet',
  imported: 'Drag the bar to move through an imported replay',
  atStart: 'This is the start of the recording',
  atEnd: 'This is the end of the recording',
  live: 'Works only in a replay',
}

/** Why a step is disabled, or null while it is not; `end` is the reason at the end it leads to, null away from it */
function stepReason(hasSnapshots: boolean, isImported: boolean, end: string | null): string | null {
  if (!hasSnapshots) return REPLAY_REASONS.nothingRecorded
  return isImported ? REPLAY_REASONS.imported : end
}

interface ReplayControlsProps {
  onSettingsClick: () => void
}

function ReplayControls({ onSettingsClick }: ReplayControlsProps) {
  // Initialize replay playback engine
  useReplayPlayback()

  const scrubberRef = useRef<HTMLInputElement>(null)
  const cabControl = useCabInUse()
  const goToCab = useViewportStore((state) => state.goToCab)

  // Replay store - settings panel
  const replaySnapshots = useReplayStore((state) => state.snapshots)

  // Replay store - playback controls
  const playbackMode = useReplayStore((state) => state.playbackMode)
  const isPlaying = useReplayStore((state) => state.isPlaying)
  const playbackSpeed = useReplayStore((state) => state.playbackSpeed)
  const currentIndex = useReplayStore((state) => state.currentIndex)
  const segmentProgress = useReplayStore((state) => state.segmentProgress)
  const getTotalDuration = useReplayStore((state) => state.getTotalDuration)
  const importedTimeRange = useReplayStore((state) => state.importedTimeRange)
  const play = useReplayStore((state) => state.play)
  const pause = useReplayStore((state) => state.pause)
  const goLive = useReplayStore((state) => state.goLive)
  const seekTo = useReplayStore((state) => state.seekTo)
  const stepBackward = useReplayStore((state) => state.stepBackward)
  const stepForward = useReplayStore((state) => state.stepForward)
  const setPlaybackSpeed = useReplayStore((state) => state.setPlaybackSpeed)

  const isImported = playbackMode === 'imported'

  // Derive active snapshots for buffer replay
  const activeSnapshots = replaySnapshots

  // Computed values
  const isLive = playbackMode === 'live'
  const hasSnapshots = isImported ? importedTimeRange !== null : activeSnapshots.length >= 2
  const totalDuration =
    isImported && importedTimeRange ? (importedTimeRange.end - importedTimeRange.start) / 1000 : getTotalDuration()

  const isAtStart = !isLive && currentIndex === 0
  const isAtEnd = isLive || currentIndex >= activeSnapshots.length - 1
  const noSnapshots = hasSnapshots ? null : REPLAY_REASONS.nothingRecorded
  const backReason = stepReason(hasSnapshots, isImported, isAtStart ? REPLAY_REASONS.atStart : null)
  const forwardReason = stepReason(hasSnapshots, isImported, isAtEnd ? REPLAY_REASONS.atEnd : null)

  // Calculate current timestamp for display
  const currentTimestamp =
    isImported && importedTimeRange
      ? importedTimeRange.start + segmentProgress * (importedTimeRange.end - importedTimeRange.start)
      : activeSnapshots[currentIndex]?.timestamp || Date.now()
  const newestTimestamp =
    isImported && importedTimeRange
      ? importedTimeRange.end
      : activeSnapshots[activeSnapshots.length - 1]?.timestamp || Date.now()
  const timeAgo = isLive ? 0 : (newestTimestamp - currentTimestamp) / 1000

  // Scrubber position: imported uses 0-1000 range, buffer replay uses snapshot indices
  const scrubberValue = isImported ? segmentProgress * 1000 : currentIndex + segmentProgress
  const scrubberMax = isImported ? 1000 : Math.max(1, activeSnapshots.length - 1)

  const handleScrubberChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const value = parseFloat(e.target.value)
      if (isImported) {
        // Map 0-1000 to segmentProgress 0-1 and clear interpolation state
        useAircraftTimelineStore.getState().clearInterpolationState()
        useReplayStore.setState({
          segmentProgress: value / 1000,
          isPlaying: false,
          playbackMode: 'imported',
        })
      } else {
        const index = Math.floor(value)
        seekTo(index)
      }
    },
    [seekTo, isImported],
  )

  const handlePlayPause = useCallback(() => {
    if (isPlaying) {
      pause()
    } else {
      play()
    }
  }, [isPlaying, play, pause])

  const handleSpeedChange = useCallback(
    (speed: PlaybackSpeed) => {
      setPlaybackSpeed(speed)
    },
    [setPlaybackSpeed],
  )

  // Keyboard shortcuts for replay
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) {
        return
      }
      if (useUIFeedbackStore.getState().isInputBlocked()) return
      if (useUIFeedbackStore.getState().isSettingsFocused) return

      switch (e.key) {
        case ' ':
          e.preventDefault()
          handlePlayPause()
          break
        case 'ArrowLeft':
          if (!e.ctrlKey && !e.metaKey) {
            e.preventDefault()
            stepBackward()
          }
          break
        case 'ArrowRight':
          if (!e.ctrlKey && !e.metaKey) {
            e.preventDefault()
            stepForward()
          }
          break
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [handlePlayPause, stepBackward, stepForward])

  return (
    <>
      <div className="replay-controls-left">
        {cabControl !== 'hidden' && (
          <button
            type="button"
            className="control-button cab-button"
            data-testid="back-to-cab-replay"
            title={CAB_TITLE}
            onClick={goToCab}
            disabled={cabControl === 'disabled'}
          >
            <svg
              aria-hidden="true"
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
            >
              <path d="M12 5V1" />
              <path d="M2 5h20l-3 8H5z" />
              <path d="M10 13v10h4V13" />
            </svg>
            <span className="button-label">{CAB_BUTTON_LABEL}</span>
          </button>
        )}

        <button
          type="button"
          className="timeline-btn step-btn"
          onClick={stepBackward}
          disabled={backReason !== null}
          title={backReason ?? 'Back 15 s (←)'}
          aria-label="Back 15 s"
        >
          <svg aria-hidden="true" viewBox="0 0 24 24" width="16" height="16">
            <path fill="currentColor" d="M6 6h2v12H6zm3.5 6l8.5 6V6z" />
          </svg>
        </button>

        <button
          type="button"
          className="timeline-btn play-btn"
          onClick={handlePlayPause}
          disabled={!hasSnapshots}
          title={noSnapshots ?? (isPlaying ? 'Pause (Space)' : 'Play (Space)')}
          aria-label={isPlaying ? 'Pause' : 'Play'}
        >
          {isPlaying ? (
            <svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20">
              <path fill="currentColor" d="M6 19h4V5H6v14zm8-14v14h4V5h-4z" />
            </svg>
          ) : (
            <svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20">
              <path fill="currentColor" d="M8 5v14l11-7z" />
            </svg>
          )}
        </button>

        <button
          type="button"
          className="timeline-btn step-btn"
          onClick={stepForward}
          disabled={forwardReason !== null}
          title={forwardReason ?? 'Forward 15 s (→)'}
          aria-label="Forward 15 s"
        >
          <svg aria-hidden="true" viewBox="0 0 24 24" width="16" height="16">
            <path fill="currentColor" d="M6 18l8.5-6L6 6v12zM16 6v12h2V6h-2z" />
          </svg>
        </button>
      </div>

      <div className="replay-controls-center">
        <div className="timeline-scrubber">
          <input
            ref={scrubberRef}
            type="range"
            min="0"
            max={scrubberMax}
            step="0.01"
            value={scrubberValue}
            onChange={handleScrubberChange}
            disabled={!hasSnapshots}
            title={noSnapshots ?? undefined}
            className="scrubber-input"
          />
          <div className="scrubber-progress" style={{ width: `${(scrubberValue / scrubberMax) * 100}%` }} />
        </div>

        <div className="timeline-time">
          {isLive ? (
            <span className="time-live-indicator">LIVE</span>
          ) : (
            <>
              <span className="time-relative">{formatRelativeTime(timeAgo)}</span>
              <span className="time-separator">-</span>
              <span className="time-absolute">{formatUTCTime(currentTimestamp)}</span>
            </>
          )}
          <span className="time-total">Recorded: {formatDuration(totalDuration)}</span>
        </div>
      </div>

      <div className="replay-controls-right">
        <div className="speed-selector">
          {PLAYBACK_SPEEDS.map((speed) => (
            <button
              type="button"
              key={speed}
              className={`speed-btn ${playbackSpeed === speed ? 'active' : ''}`}
              onClick={() => handleSpeedChange(speed as PlaybackSpeed)}
              disabled={isLive}
              title={isLive ? REPLAY_REASONS.live : `${speed}× playback speed`}
            >
              {speed}x
            </button>
          ))}
        </div>

        <button type="button" className={`live-btn ${isLive ? 'active' : ''}`} onClick={goLive} title="Return to live">
          LIVE
        </button>

        <ModsButton />

        <button type="button" className="control-button" onClick={onSettingsClick} title="Settings (Ctrl+,)">
          <svg
            aria-hidden="true"
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
          >
            <circle cx="12" cy="12" r="3" />
            <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z" />
          </svg>
        </button>
      </div>
    </>
  )
}

export default ReplayControls
