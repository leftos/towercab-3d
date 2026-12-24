/**
 * Geometry of the datablocks (aircraft labels) and their leader lines, in CSS pixels.
 */

/** Space between the text and the left and right edges of the box. */
export const LABEL_PADDING_X = 4
/** Space between the text and the top and bottom edges of the box. */
export const LABEL_PADDING_Y = 2
/** Line height over font size: 17 px at the default 12 px. */
const LINE_HEIGHT_RATIO = 17 / 12
/** A label is hidden once its aircraft is further than this outside the view. */
const OFFSCREEN_MARGIN = 50
/** Boxes stay at least this far inside the edges of the view. */
const EDGE_MARGIN = 5
/** Gap between the box edge and the start of the leader line. */
const LEADER_START_GAP = 3
/** Closer than this, the direction from the box to the aircraft means nothing. */
const MIN_LEADER_DISTANCE = 1

export interface Point {
  x: number
  y: number
}

export interface Size {
  width: number
  height: number
}

export interface Box extends Point, Size {}

export interface Line {
  startX: number
  startY: number
  endX: number
  endY: number
}

/** Where a label wants to be, and the aircraft it belongs to. */
export interface LabelAnchor extends Size {
  aircraftX: number
  aircraftY: number
  labelX: number
  labelY: number
}

/** Height of one line of label text. */
export function lineHeight(fontSize: number): number {
  return Math.round(fontSize * LINE_HEIGHT_RATIO)
}

/** Size of the box that holds lines of the given widths. */
export function labelSize(lineWidths: number[], fontSize: number): Size {
  return {
    width: Math.ceil(Math.max(...lineWidths)) + 2 * LABEL_PADDING_X,
    height: lineWidths.length * lineHeight(fontSize) + 2 * LABEL_PADDING_Y,
  }
}

function isNearView(x: number, y: number, view: Size): boolean {
  return (
    x >= -OFFSCREEN_MARGIN &&
    x <= view.width + OFFSCREEN_MARGIN &&
    y >= -OFFSCREEN_MARGIN &&
    y <= view.height + OFFSCREEN_MARGIN
  )
}

/** The box to draw for a label, kept inside the view, or null when its aircraft is too far outside. */
export function placeLabel(label: LabelAnchor, view: Size): Box | null {
  if (!isNearView(label.aircraftX, label.aircraftY, view)) return null
  const { width, height } = label
  return {
    x: Math.max(EDGE_MARGIN, Math.min(label.labelX, view.width - width - EDGE_MARGIN)),
    y: Math.max(EDGE_MARGIN, Math.min(label.labelY, view.height - height - EDGE_MARGIN)),
    width,
    height,
  }
}

/**
 * The line from a box to its aircraft, along the ray from the box centre, or null when there is no
 * room for one.
 *
 * @param endGap - How far short of the aircraft the line ends.
 */
export function leaderLine(box: Box, aircraft: Point, endGap: number): Line | null {
  const centreX = box.x + box.width / 2
  const centreY = box.y + box.height / 2
  const dx = aircraft.x - centreX
  const dy = aircraft.y - centreY
  const distance = Math.hypot(dx, dy)
  if (distance < MIN_LEADER_DISTANCE) return null

  const nx = dx / distance
  const ny = dy / distance
  // A ray parallel to an edge never meets it: the division gives Infinity and the other edge wins.
  const toEdge = Math.min(box.width / 2 / Math.abs(nx), box.height / 2 / Math.abs(ny))
  const start = toEdge + LEADER_START_GAP
  // Past the end, the line would run backwards, over the box or the aircraft.
  if (start >= distance - endGap) return null

  return {
    startX: centreX + nx * start,
    startY: centreY + ny * start,
    endX: aircraft.x - nx * endGap,
    endY: aircraft.y - ny * endGap,
  }
}

/** Rounds a CSS pixel value to a whole device pixel, so edges and text stay sharp. */
export function snap(value: number, dpr: number): number {
  return Math.round(value * dpr) / dpr
}
