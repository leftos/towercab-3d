import { type MouseEvent, useEffect, useRef, useState } from 'react'
import type { PerformanceMetrics, TimingSummary } from '@/types'
import { copyText } from '@/utils/copyText'
import { readPerformanceFacts } from '@/utils/performanceFacts'
import { performanceMonitor } from '@/utils/performanceMonitor'
import {
  type DetailLine,
  detailLines,
  reportText,
  TIMING_GROUPS,
  type TimingRow,
  timingText,
} from '@/utils/performanceReport'
import './PerformanceHUD.css'

const FIGURES_MS = 100
const DETAILS_MS = 1000
const COPY_ANSWER_MS = 2000

/** How much a figure stands out */
type Tone = 'good' | 'slow' | 'bad' | 'minor' | undefined

/** Shown where there is no figure yet, or the browser cannot measure one */
const NO_FIGURE = '–'

/** The tone of a time that is fine up to one limit and bad over another */
const toneOver = (value: number, slowOver: number, badOver: number): Tone => {
  if (value > badOver) return 'bad'
  return value > slowOver ? 'slow' : 'good'
}

const rateTone = (_value: number, interval: number) => toneOver(interval, 1000 / 55, 1000 / 30)
const minor = (): Tone => 'minor'

/** The tone of a figure; `interval` is the frame interval of the same column. A series without one is plain. */
const TONES: Partial<Record<TimingRow['series'], (value: number, interval: number) => Tone>> = {
  fps: rateTone,
  frameInterval: rateTone,
  work: (value) => toneOver(value, 16.67, 33.33),
  blockedJs: (value) => (value > 4 ? toneOver(value, 4, 16.67) : 'minor'),
  present: minor,
  gpu: (value, interval) => toneOver(value, Math.min(16.67, interval * 0.7), interval * 0.7),
  cesiumUpdate: minor,
  cesiumDraw: minor,
  other: () => 'slow',
}

interface FigureProps {
  row: TimingRow
  timings: TimingSummary
  column: 'mean' | 'p95'
}

function Figure({ row: { series }, timings, column }: FigureProps) {
  const value = timings[series]?.[column]
  if (value === undefined) return <span className="performance-value minor">{NO_FIGURE}</span>
  const tone = TONES[series]?.(value, timings.frameInterval?.[column] ?? 0)
  return (
    <span className={tone ? `performance-value ${tone}` : 'performance-value'}>
      {timingText(series, value) + (series === 'fps' ? '' : 'ms')}
    </span>
  )
}

/** A row's share of the series it is a part of, such as "(68.6%)" */
function shareText({ series, shareOf }: TimingRow, timings: TimingSummary): string {
  const part = timings[series]?.mean
  const total = shareOf && timings[shareOf]?.mean
  return part !== undefined && total ? `(${((part / total) * 100).toFixed(1)}%)` : ''
}

function Timings({ timings }: { timings: TimingSummary }) {
  return (
    <>
      <div className="performance-row performance-head">
        <span />
        <span>Average</span>
        <span />
        <span>Slow 5%</span>
      </div>
      {TIMING_GROUPS.map((rows) => (
        <div key={rows[0].series} className="performance-group">
          {rows.map((row) => (
            <div key={row.series} className="performance-row">
              <span className="performance-label">{row.label}:</span>
              <Figure row={row} timings={timings} column="mean" />
              <span className="performance-pct">{shareText(row, timings)}</span>
              <Figure row={row} timings={timings} column="p95" />
            </div>
          ))}
        </div>
      ))}
    </>
  )
}

function Counts({ metrics }: { metrics: PerformanceMetrics }) {
  return (
    <div className="performance-group">
      <div className="performance-row wide">
        <span className="performance-label">Primitives:</span>
        <span className="performance-value">{metrics.cesiumPrimitives}</span>
      </div>
      <div className="performance-row wide">
        <span className="performance-label">Tiles:</span>
        <span className="performance-value">
          {metrics.cesiumTilesLoaded} loaded
          {metrics.cesiumTilesLoading > 0 && <span className="slow"> +{metrics.cesiumTilesLoading} loading</span>}
        </span>
      </div>
    </div>
  )
}

/** How the last press of the copy button ended, or null when that is over */
export type CopyAnswer = 'copied' | 'failed' | null

const COPY_LABELS = { copied: 'Copied', failed: 'Could not copy' } as const
const COPY_CLASSES = { copied: 'performance-copy done', failed: 'performance-copy failed' } as const

/** Keeps a mouse or touch press from taking the focus, so that F1 and the camera keys go on working */
const keepFocus = (event: MouseEvent) => event.preventDefault()

export interface PerformanceMonitorViewProps {
  timings: TimingSummary
  metrics: PerformanceMetrics
  /** The lines under "Details", or null while they are closed */
  details: readonly DetailLine[] | null
  copyAnswer: CopyAnswer
  onToggleDetails: () => void
  onCopy: () => void
}

function FoldLine({
  details,
  copyAnswer,
  onToggleDetails,
  onCopy,
}: Omit<PerformanceMonitorViewProps, 'timings' | 'metrics'>) {
  return (
    <div className="performance-foldline">
      <button
        type="button"
        className="performance-details"
        aria-expanded={details !== null}
        onMouseDown={keepFocus}
        onClick={onToggleDetails}
      >
        Details
      </button>
      <button
        type="button"
        className={copyAnswer ? COPY_CLASSES[copyAnswer] : 'performance-copy'}
        onMouseDown={keepFocus}
        onClick={onCopy}
      >
        {copyAnswer ? COPY_LABELS[copyAnswer] : 'Copy text'}
      </button>
    </div>
  )
}

export function PerformanceMonitorView({ timings, metrics, ...fold }: PerformanceMonitorViewProps) {
  return (
    <div className="performance-hud">
      <div className="performance-header">Performance monitor (F1)</div>
      <Timings timings={timings} />
      <Counts metrics={metrics} />
      <FoldLine {...fold} />
      {fold.details && (
        <dl className="performance-block">
          {fold.details.map(({ title, text }) => (
            <div key={title}>
              <dt>{title}</dt>
              <dd>{text}</dd>
            </div>
          ))}
        </dl>
      )}
      {metrics.gpuRenderer && <div className="performance-footer">{metrics.gpuRenderer}</div>}
    </div>
  )
}

/** Everything the monitor knows now, as text */
function currentReport(): string {
  const timings = performanceMonitor.getTimingSummary()
  const { cesiumPrimitives, cesiumTilesLoaded, cesiumTilesLoading } = performanceMonitor.getMetrics()
  return reportText({
    facts: readPerformanceFacts(),
    timings,
    counts: timings.frameInterval && {
      primitives: cesiumPrimitives,
      tilesLoaded: cesiumTilesLoaded,
      tilesLoading: cesiumTilesLoading,
    },
    at: new Date(),
  })
}

const currentFigures = () => ({
  timings: performanceMonitor.getTimingSummary(),
  metrics: performanceMonitor.getMetrics(),
})

/** The monitor while it is on screen; it starts with "Details" closed each time */
export function PerformanceMonitor() {
  const [figures, setFigures] = useState(currentFigures)
  const [details, setDetails] = useState<readonly DetailLine[] | null>(null)
  const [copyAnswer, setCopyAnswer] = useState<CopyAnswer>(null)
  const answerTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const isOpen = details !== null

  useEffect(() => {
    const poll = setInterval(() => setFigures(currentFigures()), FIGURES_MS)
    return () => {
      clearInterval(poll)
      clearTimeout(answerTimer.current)
    }
  }, [])
  useEffect(() => {
    if (!isOpen) return
    const poll = setInterval(() => setDetails(detailLines(readPerformanceFacts())), DETAILS_MS)
    return () => clearInterval(poll)
  }, [isOpen])

  const onCopy = async () => {
    const isCopied = await copyText(currentReport())
    setCopyAnswer(isCopied ? 'copied' : 'failed')
    clearTimeout(answerTimer.current)
    answerTimer.current = setTimeout(() => setCopyAnswer(null), COPY_ANSWER_MS)
  }

  return (
    <PerformanceMonitorView
      {...figures}
      details={details}
      copyAnswer={copyAnswer}
      onToggleDetails={() => setDetails(isOpen ? null : detailLines(readPerformanceFacts()))}
      onCopy={() => void onCopy()}
    />
  )
}

export function PerformanceHUD({ visible }: { visible: boolean }) {
  return visible ? <PerformanceMonitor /> : null
}
