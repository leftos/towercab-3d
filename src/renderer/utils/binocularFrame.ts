/** Half the distance between the two fields, over their radius */
const GAP = 0.69

/**
 * How far the soft edge reaches into a field and out of it. All lengths here are over half the window's height.
 * A window taller than wide has the frame of the same window on its side, squeezed to its shape: round fields
 * across its width would leave most of it dark.
 */
const INNER_SOFTNESS = 0.22
const OUTER_SOFTNESS = 0.38

/** How round the notch is where the fields meet */
const NOTCH_ROUNDING = 0.035

/** The darkness just outside the soft edge, and far out */
const INNER_DARK = 0.8
const FULL_DARK = 0.965
const FULL_DARK_REACH = 0.9

/** The share of the window that is dark, and the darkness that counts as such */
const DARK_SHARE = 0.1
const SEEN_AS_DARK = 0.675

/** The search for the radius: its ends, its halvings, and the rows of the quarter window it measures on */
const RADIUS_MIN = 0.6
const RADIUS_MAX = 5
const RADIUS_HALVINGS = 12
const RADIUS_ROWS = 16

/** How fast the darkness rises where it starts to be seen as dark, over half the window's height */
const DARK_SLOPE = 1.9

function clampShare(value: number): number {
  return Math.max(0, Math.min(1, value))
}

function smooth(value: number): number {
  const t = clampShare(value)
  return t * t * t * (t * (6 * t - 15) + 10)
}

/** The darkness from 0 to 1 at a point right of and below the middle, for fields of a radius */
function darknessAt(x: number, y: number, radius: number): number {
  const near = Math.hypot(x - GAP * radius, y) - radius
  const far = Math.hypot(x + GAP * radius, y) - radius
  const lead = Math.max(-50, Math.min(50, (near - far) / NOTCH_ROUNDING))
  const outside = near - NOTCH_ROUNDING * Math.log1p(Math.exp(lead))
  const rise = smooth((outside + INNER_SOFTNESS) / (INNER_SOFTNESS + OUTER_SOFTNESS))
  const deep = clampShare((outside - OUTER_SOFTNESS / 2) / FULL_DARK_REACH)
  return rise * (INNER_DARK + (FULL_DARK - INNER_DARK) * deep)
}

/** The share of the window that fields of a radius leave dark, measured on one quarter of it */
function darkShare(aspect: number, radius: number): number {
  const columns = Math.max(1, Math.round(RADIUS_ROWS * aspect))
  // A cell on the edge counts by the part of it that is dark, which is what lets so few of them do
  const rise = DARK_SLOPE / RADIUS_ROWS
  let dark = 0
  for (let row = 0; row < RADIUS_ROWS; row++) {
    for (let column = 0; column < columns; column++) {
      const x = ((column + 0.5) / columns) * aspect
      dark += clampShare(0.5 + (darknessAt(x, (row + 0.5) / RADIUS_ROWS, radius) - SEEN_AS_DARK) / rise)
    }
  }
  return dark / (columns * RADIUS_ROWS)
}

/** The width over the height of the window the frame is made for, which is never taller than wide */
function frameAspect(aspect: number): number {
  return Math.max(aspect, 1 / aspect)
}

/**
 * The radius of the two fields that leaves a tenth of the window dark, over half the height of the window the
 * frame is made for.
 *
 * @param windowAspect - The window's width over its height
 */
export function frameRadius(windowAspect: number): number {
  const aspect = frameAspect(windowAspect)
  let low = RADIUS_MIN
  let high = RADIUS_MAX
  for (let i = 0; i < RADIUS_HALVINGS; i++) {
    const middle = (low + high) / 2
    if (darkShare(aspect, middle) > DARK_SHARE) low = middle
    else high = middle
  }
  return (low + high) / 2
}

/**
 * The frame of the binoculars: how opaque its black is, from 0 to 255, for each pixel row by row.
 *
 * @param width - The picture's width in pixels
 * @param height - The picture's height in pixels
 */
export function binocularFrame(width: number, height: number): Uint8ClampedArray {
  const alpha = new Uint8ClampedArray(width * height)
  const aspect = frameAspect(width / height)
  const radius = frameRadius(aspect)
  for (let row = 0; row < Math.ceil(height / 2); row++) {
    const y = 1 - (2 * row + 1) / height
    for (let column = 0; column < Math.ceil(width / 2); column++) {
      const x = (1 - (2 * column + 1) / width) * aspect
      const darkness = darknessAt(x, y, radius) * 255
      for (const start of [row * width, (height - 1 - row) * width]) {
        alpha[start + column] = darkness
        alpha[start + (width - 1 - column)] = darkness
      }
    }
  }
  return alpha
}
