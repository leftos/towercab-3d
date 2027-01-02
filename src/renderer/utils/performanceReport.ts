/** The words of the performance monitor: its rows, the lines under "Details" and the text its button copies. */

import type { TimingFigure, TimingSummary } from '@/types'

/** What can be switched off in the scene and costs time when it is on the picture */
export const SCENE_EFFECTS = ['buildings', 'shadows', 'clouds', 'rain', 'snow'] as const
export type SceneEffect = (typeof SCENE_EFFECTS)[number]

/** What the monitor knows besides its timings; null is a fact that cannot be had, which is then left out */
export interface PerformanceFacts {
  version: string
  app: 'desktop app' | 'remote browser'
  /** Name and major version */
  browser: string | null
  views: number
  /** The size the scene is drawn at, in pixels */
  drawnSize: { width: number; height: number } | null
  displayScalePercent: number | null
  /** The graphics card and its driver, as the browser names them */
  graphicsCard: string | null
  airport: string | null
  cameraHeightM: number | null
  fovDeg: number | null
  aircraft: number
  models: number | null
  labels: number | null
  /** Whether each is on the picture now */
  effects: Record<SceneEffect, boolean | null>
  edgeSmoothing: string
  terrainQuality: string
  textureQuality: string
  mapTilesSetting: number
  pageMemory: { usedBytes: number; limitBytes: number } | null
  mapTiles: { held: number; limit: number } | null
}

/** One timing row of the monitor */
export interface TimingRow {
  series: keyof TimingSummary
  label: string
  /** The series its percentage is a share of */
  shareOf?: 'frameInterval' | 'work'
}

/** The rows in the order shown, in the groups a line divides */
export const TIMING_GROUPS: readonly (readonly TimingRow[])[] = [
  [
    { series: 'fps', label: 'FPS' },
    { series: 'frameInterval', label: 'Frame interval' },
  ],
  [
    { series: 'work', label: 'Work time', shareOf: 'frameInterval' },
    { series: 'idle', label: 'Idle/VSync', shareOf: 'frameInterval' },
    { series: 'blockedJs', label: 'Blocked JS' },
    { series: 'present', label: 'GPU/present' },
  ],
  [{ series: 'gpu', label: 'GPU' }],
  [
    { series: 'cesium', label: 'Cesium', shareOf: 'work' },
    { series: 'cesiumUpdate', label: 'Update' },
    { series: 'cesiumDraw', label: 'Draw' },
    { series: 'interpolation', label: 'Interpolation' },
    { series: 'aircraft', label: 'Aircraft', shareOf: 'work' },
    { series: 'labels', label: 'Labels', shareOf: 'work' },
    { series: 'tugs', label: 'Pushback tugs', shareOf: 'work' },
    { series: 'other', label: 'Other', shareOf: 'work' },
  ],
]

/** A row's figure without its unit: whole frames a second, or milliseconds to the hundredth */
export function timingText(series: keyof TimingSummary, value: number): string {
  return series === 'fps' ? String(Math.round(value)) : value.toFixed(2)
}

const whole = (value: number) => Math.round(value).toLocaleString('en-US')
const count = (value: number, one: string, many: string) => `${whole(value)} ${value === 1 ? one : many}`

/** Gigabytes to the tenth, without a zero after the point */
const gigabytes = (bytes: number) => String(Math.round((bytes / 1024 ** 3) * 10) / 10)

/** A fact put into words, or null when there is none */
function say<Fact>(fact: Fact | null, words: (fact: Fact) => string): string | null {
  return fact === null ? null : words(fact)
}

const joined = (parts: readonly (string | null)[]) => parts.filter((part) => part !== null).join(', ')

const sizeText = ({ width, height }: { width: number; height: number }) => `${width}×${height}`

const effectsThatAre = ({ effects }: PerformanceFacts, on: boolean) =>
  SCENE_EFFECTS.filter((name) => effects[name] === on)

/** One line under "Details" */
export interface DetailLine {
  title: 'Setup' | 'Scene' | 'Settings' | 'Memory'
  text: string
}

function pictureText({ drawnSize, displayScalePercent }: PerformanceFacts): string | null {
  const scale = say(displayScalePercent, (percent) => `${percent}%`)
  if (!drawnSize) return say(scale, (percent) => `display scale ${percent}`)
  return [sizeText(drawnSize), scale].filter(Boolean).join(' at ')
}

/**
 * The lines under "Details", in short words.
 *
 * @param facts - What the monitor knows now
 * @returns Setup, Scene, Settings and Memory, without a line that has no fact
 */
export function detailLines(facts: PerformanceFacts): DetailLine[] {
  const setup = [facts.version, facts.app, facts.browser, count(facts.views, 'view', 'views'), pictureText(facts)]
  const scene = [
    facts.airport,
    say(facts.cameraHeightM, (height) => `camera ${whole(height)} m`),
    say(facts.fovDeg, (fov) => `${whole(fov)}° view`),
    `${whole(facts.aircraft)} aircraft`,
    say(facts.models, (models) => count(models, 'model', 'models')),
    say(facts.labels, (labels) => count(labels, 'label', 'labels')),
    ...effectsThatAre(facts, true),
  ]
  const settings = [
    `edge smoothing ${facts.edgeSmoothing}`,
    `terrain ${facts.terrainQuality}`,
    `textures ${facts.textureQuality}`,
  ]
  const memory = [
    say(facts.pageMemory, ({ usedBytes, limitBytes }) => `${gigabytes(usedBytes)}/${gigabytes(limitBytes)} GB`),
    say(facts.mapTiles, ({ held, limit }) => `${whole(held)}/${whole(limit)} map tiles`),
  ]
  const lines: DetailLine[] = [
    { title: 'Setup', text: joined(setup) },
    { title: 'Scene', text: joined(scene) },
    { title: 'Settings', text: joined(settings) },
    { title: 'Memory', text: joined(memory) },
  ]
  return lines.filter(({ text }) => text !== '')
}

/** What a scene's drawing is made of, as Cesium counts it */
export interface SceneCounts {
  primitives: number
  tilesLoaded: number
  tilesLoading: number
}

/** Everything the copied text tells */
export interface PerformanceReport {
  facts: PerformanceFacts
  timings: TimingSummary
  /** Null before the first frame */
  counts: SceneCounts | null
  at: Date
}

function factLines(facts: PerformanceFacts): string[] {
  const setup = [
    `version ${facts.version}`,
    facts.app,
    facts.browser,
    count(facts.views, 'view', 'views'),
    say(facts.drawnSize, (size) => `drawn at ${sizeText(size)} px`),
    say(facts.displayScalePercent, (percent) => `display scale ${percent}%`),
  ]
  const scene = [
    facts.airport,
    say(facts.cameraHeightM, (height) => `camera ${whole(height)} m above the ground`),
    say(facts.fovDeg, (fov) => `field of view ${whole(fov)}°`),
    `${whole(facts.aircraft)} aircraft`,
    say(facts.models, (models) => `${whole(models)} drawn as models`),
    say(facts.labels, (labels) => `${whole(labels)} labelled`),
  ]
  const settings = [
    `edge smoothing (MSAA) ${facts.edgeSmoothing}`,
    `terrain quality ${facts.terrainQuality}`,
    `aircraft texture quality ${facts.textureQuality}`,
    `map tiles in memory ${whole(facts.mapTilesSetting)}`,
  ]
  const memory = [
    say(facts.pageMemory, ({ usedBytes, limitBytes }) => `page ${gigabytes(usedBytes)} of ${gigabytes(limitBytes)} GB`),
    say(facts.mapTiles, ({ held, limit }) => `map tiles ${whole(held)} of ${whole(limit)}`),
  ]
  const lines: [title: string, text: string][] = [
    ['Setup', joined(setup)],
    ['Graphics card', facts.graphicsCard ?? ''],
    ['Scene', joined(scene)],
    ['On', joined(effectsThatAre(facts, true))],
    ['Off', joined(effectsThatAre(facts, false))],
    ['Settings', joined(settings)],
    ['Memory', joined(memory)],
  ]
  return lines.filter(([, text]) => text !== '').map(([title, text]) => `${title}: ${text}`)
}

const tableLine = (label: string, mean: string, slow: string) => label.padEnd(16) + mean.padStart(9) + slow.padStart(9)

function timingLines(timings: TimingSummary): string[] {
  const rows = TIMING_GROUPS.flat().flatMap(({ series, label }) => {
    const figure: TimingFigure | null = timings[series]
    return figure ? [tableLine(label, timingText(series, figure.mean), timingText(series, figure.p95))] : []
  })
  return rows.length > 0 ? ['', tableLine('Milliseconds', 'Average', 'Slow 5%'), ...rows] : []
}

function countLines(counts: SceneCounts | null): string[] {
  if (!counts) return []
  const loading = counts.tilesLoading > 0 ? `${whole(counts.tilesLoading)} loading` : null
  return ['', joined([`Primitives ${whole(counts.primitives)}`, `tiles ${whole(counts.tilesLoaded)} loaded`, loading])]
}

function dateText(at: Date): string {
  const date = at.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
  return `${date} ${at.toISOString().slice(11, 16)} UTC`
}

/** The text the monitor's button copies: every fact and every figure, whether "Details" is open or not */
export function reportText({ facts, timings, counts, at }: PerformanceReport): string {
  return [
    `TowerCab 3D performance monitor, ${dateText(at)}`,
    '',
    ...factLines(facts),
    ...timingLines(timings),
    ...countLines(counts),
  ].join('\n')
}
