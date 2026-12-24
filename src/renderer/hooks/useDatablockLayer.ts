import type * as Cesium from 'cesium'
import { useEffect, useRef, useState } from 'react'
import { LEADER_LINE_END_GAP_2D_PX, LEADER_LINE_END_GAP_3D_PX } from '@/constants/rendering'
import { useDatablockPositionStore } from '@/stores/datablockPositionStore'
import { useSettingsStore } from '@/stores/settingsStore'
import {
  type Box,
  LABEL_PADDING_X,
  LABEL_PADDING_Y,
  type LabelAnchor,
  labelSize,
  leaderLine,
  lineHeight,
  placeLabel,
  type Size,
  snap,
} from '@/utils/datablockDraw'

const BOX_COLOR = 'rgba(0, 0, 0, 0.85)'
const FOLLOWED_BOX_COLOR = 'rgba(0, 50, 80, 0.85)'
const BORDER_WIDTH = 1
const CORNER_RADIUS = 4
const LEADER_WIDTH = 3
/** Every speed or altitude change makes a new text, so the cache would grow for as long as the app runs. */
const MAX_MEASUREMENTS = 1000

/** One label to draw. Positions and sizes are in CSS pixels, from the top left of the view. */
export interface DatablockLabel extends LabelAnchor {
  callsign: string
  text: string
  /** CSS colour of the text, the border and the leader line. */
  color: string
  isFollowed: boolean
}

export interface DatablockLayer {
  /** The size of the box that holds this text at the current font size. */
  measure: (text: string) => Size
  /** Replaces everything drawn, and every click area, with these labels. */
  draw: (labels: DatablockLabel[]) => void
}

interface PlacedLabel {
  label: DatablockLabel
  box: Box
}

/** The font's own ascent and descent, which are the same for every label drawn at one size. */
interface FontMetrics {
  ascent: number
  descent: number
}

/** What the layer reads on each call, so a change never replaces the layer. */
interface LayerOptions {
  fontSize: number
  isTopDownView: boolean
}

function datablockFont(fontSize: number): string {
  return `bold ${fontSize}px "Geist Mono", monospace`
}

function createCanvas(): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.className = 'datablock-canvas'
  canvas.style.position = 'absolute'
  canvas.style.top = '0'
  canvas.style.left = '0'
  canvas.style.width = '100%'
  canvas.style.height = '100%'
  canvas.style.pointerEvents = 'none'
  canvas.style.zIndex = '10'
  return canvas
}

/** Matches the backing store to the view and clears it, leaving the context in CSS pixels. */
function beginFrame(context: CanvasRenderingContext2D, canvas: HTMLCanvasElement, view: Size, dpr: number): void {
  const width = Math.round(view.width * dpr)
  const height = Math.round(view.height * dpr)
  // Assigning a canvas size reallocates the backing store, even when the size is the same.
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width
    canvas.height = height
  }
  context.setTransform(1, 0, 0, 1, 0, 0)
  context.clearRect(0, 0, width, height)
  context.setTransform(dpr, 0, 0, dpr, 0, 0)
}

/** The labels to draw, bottom first, with their boxes on whole device pixels. */
function placeLabels(labels: DatablockLabel[], view: Size, dpr: number): PlacedLabel[] {
  const ordered = [...labels.filter((label) => !label.isFollowed), ...labels.filter((label) => label.isFollowed)]
  const placed: PlacedLabel[] = []
  for (const label of ordered) {
    const box = placeLabel(label, view)
    if (!box) continue
    const x = snap(box.x, dpr)
    const y = snap(box.y, dpr)
    placed.push({ label, box: { x, y, width: snap(box.width, dpr), height: snap(box.height, dpr) } })
  }
  return placed
}

function drawLeader(context: CanvasRenderingContext2D, { label, box }: PlacedLabel, endGap: number): void {
  const line = leaderLine(box, { x: label.aircraftX, y: label.aircraftY }, endGap)
  if (!line) return
  context.strokeStyle = label.color
  context.lineWidth = LEADER_WIDTH
  context.beginPath()
  context.moveTo(line.startX, line.startY)
  context.lineTo(line.endX, line.endY)
  context.stroke()
}

function drawBox(context: CanvasRenderingContext2D, { label, box }: PlacedLabel, dpr: number): void {
  // A stroke is centred on its path, so the path runs half a border inside the box.
  const border = Math.max(1, Math.round(BORDER_WIDTH * dpr)) / dpr
  context.beginPath()
  context.roundRect(box.x + border / 2, box.y + border / 2, box.width - border, box.height - border, CORNER_RADIUS)
  context.fillStyle = label.isFollowed ? FOLLOWED_BOX_COLOR : BOX_COLOR
  context.fill()
  context.strokeStyle = label.color
  context.lineWidth = border
  context.stroke()
}

function drawText(
  context: CanvasRenderingContext2D,
  { label, box }: PlacedLabel,
  fontSize: number,
  dpr: number,
  fontMetrics: FontMetrics,
): void {
  const step = lineHeight(fontSize)
  // The font's own height is centred in the line, whichever font of the stack is in use.
  const baseline = (step - fontMetrics.ascent - fontMetrics.descent) / 2 + fontMetrics.ascent
  const x = snap(box.x + LABEL_PADDING_X, dpr)
  context.fillStyle = label.color
  label.text.split('\n').forEach((line, index) => {
    context.fillText(line, x, snap(box.y + LABEL_PADDING_Y + index * step + baseline, dpr))
  })
}

/** Makes the boxes drawn the only click areas, in drawing order. */
function publishClickAreas(placed: PlacedLabel[]): void {
  const store = useDatablockPositionStore.getState()
  store.clearAllLabelBounds()
  for (const { label, box } of placed) store.setLabelBounds(label.callsign, box)
}

function createLayer(
  viewer: Cesium.Viewer,
  context: CanvasRenderingContext2D,
  options: { current: LayerOptions },
  measurements: Map<string, Size>,
  fontMetrics: Map<number, FontMetrics>,
): DatablockLayer {
  const metricsForFontSize = (fontSize: number): FontMetrics => {
    const known = fontMetrics.get(fontSize)
    if (known) return known
    context.font = datablockFont(fontSize)
    const measured = context.measureText('M')
    const metrics = { ascent: measured.fontBoundingBoxAscent, descent: measured.fontBoundingBoxDescent }
    fontMetrics.set(fontSize, metrics)
    return metrics
  }

  const measure = (text: string): Size => {
    const { fontSize } = options.current
    const key = `${fontSize}|${text}`
    const known = measurements.get(key)
    if (known) return known

    context.font = datablockFont(fontSize)
    const size = labelSize(
      text.split('\n').map((line) => context.measureText(line).width),
      fontSize,
    )
    if (measurements.size >= MAX_MEASUREMENTS) measurements.clear()
    measurements.set(key, size)
    return size
  }

  const draw = (labels: DatablockLabel[]): void => {
    const { fontSize, isTopDownView } = options.current
    // Read on every frame: moving the window to another monitor changes it without a resize.
    const dpr = window.devicePixelRatio || 1
    const view = { width: viewer.canvas.clientWidth, height: viewer.canvas.clientHeight }
    beginFrame(context, context.canvas, view, dpr)

    const placed = placeLabels(labels, view, dpr)
    const endGap = isTopDownView ? LEADER_LINE_END_GAP_2D_PX : LEADER_LINE_END_GAP_3D_PX
    for (const item of placed) drawLeader(context, item, endGap)

    context.font = datablockFont(fontSize)
    for (const item of placed) {
      drawBox(context, item, dpr)
      drawText(context, item, fontSize, dpr, metricsForFontSize(fontSize))
    }
    publishClickAreas(placed)
  }

  return { measure, draw }
}

/**
 * A 2D canvas over the Cesium view that draws the datablocks and their leader lines.
 *
 * The layer keeps nothing per aircraft: each `draw` replaces the whole picture and every click area,
 * so neither can outlive its label. All coordinates are CSS pixels, the unit of Cesium's window
 * coordinates; only the canvas transform knows the device pixel ratio.
 *
 * @param viewer - The Cesium viewer, or null before it exists.
 * @param isTopDownView - Whether leader lines keep the larger top-down gap to the aircraft.
 * @returns The layer, the same object for as long as the viewer lives, or null before the canvas exists.
 */
export function useDatablockLayer(viewer: Cesium.Viewer | null, isTopDownView: boolean): DatablockLayer | null {
  const fontSize = useSettingsStore((state) => state.aircraft.datablockFontSize)
  const [layer, setLayer] = useState<DatablockLayer | null>(null)
  const optionsRef = useRef<LayerOptions>({ fontSize, isTopDownView })
  optionsRef.current = { fontSize, isTopDownView }
  const measurementsRef = useRef(new Map<string, Size>())
  const fontMetricsRef = useRef(new Map<number, FontMetrics>())

  useEffect(() => {
    if (!viewer || viewer.isDestroyed()) return

    const canvas = createCanvas()
    const context = canvas.getContext('2d')
    if (!context) {
      console.error('[Datablocks] No 2D canvas context: aircraft labels cannot be drawn')
      return
    }
    viewer.container.appendChild(canvas)
    setLayer(createLayer(viewer, context, optionsRef, measurementsRef.current, fontMetricsRef.current))

    return () => {
      canvas.remove()
      useDatablockPositionStore.getState().clearAllLabelBounds()
      setLayer(null)
    }
  }, [viewer])

  // Text measured before the font arrives has the fallback font's width.
  useEffect(() => {
    document.fonts.load(datablockFont(fontSize)).then(
      () => {
        measurementsRef.current.clear()
        fontMetricsRef.current.clear()
      },
      (error) => console.warn('[Datablocks] Label font failed to load, using the fallback font:', error),
    )
  }, [fontSize])

  return layer
}
