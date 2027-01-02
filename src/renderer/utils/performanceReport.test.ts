import { describe, expect, it } from 'vitest'
import type { TimingSummary } from '@/types'
import { detailLines, type PerformanceFacts, reportText } from '@/utils/performanceReport'

const CARD = 'ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 (0x00002504) Direct3D11 vs_5_0 ps_5_0, D3D11)'

const FACTS: PerformanceFacts = {
  version: '0.4.0-alpha',
  app: 'desktop app',
  browser: 'Edge 150',
  views: 1,
  drawnSize: { width: 2048, height: 1112 },
  displayScalePercent: 125,
  graphicsCard: CARD,
  airport: 'KSFO',
  cameraHeightM: 64.2,
  fovDeg: 45,
  aircraft: 84,
  models: 61,
  labels: 38,
  effects: { buildings: true, shadows: true, clouds: true, rain: true, snow: false },
  edgeSmoothing: '4x',
  terrainQuality: 'high',
  textureQuality: '2K',
  mapTilesSetting: 2000,
  pageMemory: { usedBytes: 2.9 * 1024 ** 3, limitBytes: 4 * 1024 ** 3 },
  mapTiles: { held: 6180, limit: 20_000 },
}

const TIMINGS: TimingSummary = {
  fps: { mean: 24.27, p95: 12.1 },
  frameInterval: { mean: 41.2, p95: 82.6 },
  work: { mean: 28.28, p95: 39.74 },
  idle: { mean: 12.92, p95: 54.1 },
  blockedJs: { mean: 3.12, p95: 52 },
  present: { mean: 9.8, p95: 21.35 },
  gpu: { mean: 36.9, p95: 58.42 },
  cesium: { mean: 16.9, p95: 23.18 },
  cesiumUpdate: { mean: 5.35, p95: 8.02 },
  cesiumDraw: { mean: 11.55, p95: 16.47 },
  interpolation: { mean: 1.82, p95: 2.96 },
  aircraft: { mean: 4.65, p95: 7.31 },
  labels: { mean: 4.05, p95: 9.88 },
  tugs: { mean: 0.24, p95: 0.61 },
  other: { mean: 0.62, p95: 1.14 },
}
const COUNTS = { primitives: 164, tilesLoaded: 412, tilesLoading: 38 }
const AT = new Date('2027-01-02T05:40:12Z')

const NO_TIMINGS = Object.fromEntries(Object.keys(TIMINGS).map((series) => [series, null])) as TimingSummary
const UNKNOWN: Partial<PerformanceFacts> = {
  browser: null,
  drawnSize: null,
  displayScalePercent: null,
  graphicsCard: null,
  airport: null,
  cameraHeightM: null,
  fovDeg: null,
  models: null,
  labels: null,
  effects: { buildings: false, shadows: false, clouds: null, rain: null, snow: null },
  pageMemory: null,
  mapTiles: null,
}

/** The numbers and other facts of a line, in their order */
const factsIn = (line: string | undefined) =>
  line?.match(/KSFO|Edge 150|[\d.,×]*\d(?:-alpha|%|°| ?GB| ?m\b| px|x\b|K\b)?/g)

/** The value of each "Title: text" line of a report */
function linesOf(text: string): Map<string, string> {
  return new Map([...text.matchAll(/^([A-Z][\w ]*): (.*)$/gm)].map(([, title, rest]) => [title, rest]))
}

describe('the lines under Details', () => {
  it('have the facts of the scene in their order', () => {
    const lines = detailLines(FACTS)
    expect(lines.map(({ title }) => title)).toEqual(['Setup', 'Scene', 'Settings', 'Memory'])
    const [setup, scene, settings, memory] = lines.map(({ text }) => text)
    expect(factsIn(setup)).toEqual(['0.4.0-alpha', 'Edge 150', '1', '2048×1112', '125%'])
    expect(factsIn(scene)).toEqual(['KSFO', '64 m', '45°', '84', '61', '38'])
    expect(scene.split(', ').slice(-4)).toEqual(['buildings', 'shadows', 'clouds', 'rain'])
    expect(factsIn(settings)).toEqual(['4x', '2K'])
    expect(factsIn(memory)).toEqual(['2.9', '4 GB', '6,180', '20,000'])
  })

  it('leave out every fact that cannot be had, and a line without any', () => {
    const lines = detailLines({ ...FACTS, ...UNKNOWN })
    expect(lines.map(({ title }) => title)).toEqual(['Setup', 'Scene', 'Settings'])
    expect(factsIn(lines[0].text)).toEqual(['0.4.0-alpha', '1'])
    expect(factsIn(lines[1].text)).toEqual(['84'])
  })
})

describe('the copied text', () => {
  it('has every fact', () => {
    const text = reportText({ facts: FACTS, timings: TIMINGS, counts: COUNTS, at: AT })
    const lines = linesOf(text)
    expect(text.split('\n')[0]).toContain('2 Jan 2027 05:40 UTC')
    expect([...lines.keys()]).toEqual(['Setup', 'Graphics card', 'Scene', 'On', 'Off', 'Settings', 'Memory'])
    expect(factsIn(lines.get('Setup'))).toEqual(['0.4.0-alpha', 'Edge 150', '1', '2048×1112 px', '125%'])
    expect(lines.get('Graphics card')).toBe(CARD)
    expect(factsIn(lines.get('Scene'))).toEqual(['KSFO', '64 m', '45°', '84', '61', '38'])
    expect(lines.get('On')?.split(', ')).toEqual(['buildings', 'shadows', 'clouds', 'rain'])
    expect(lines.get('Off')).toBe('snow')
    expect(factsIn(lines.get('Settings'))).toEqual(['4x', '2K', '2,000'])
    expect(factsIn(lines.get('Memory'))).toEqual(['2.9', '4 GB', '6,180', '20,000'])
    expect(factsIn(text.split('\n').at(-1))).toEqual(['164', '412', '38'])
  })

  it('has both figures of every timing, in the order of the monitor', () => {
    const text = reportText({ facts: FACTS, timings: TIMINGS, counts: COUNTS, at: AT })
    const figures = [...text.matchAll(/^\S.{15} *([\d.]+) +([\d.]+)$/gm)].map(([, mean, slow]) => [mean, slow])
    const { fps, ...times } = TIMINGS
    expect(fps).not.toBeNull()
    expect(figures).toEqual([
      ['24', '12'],
      ...Object.values(times).map((figure) => [figure?.mean.toFixed(2), figure?.p95.toFixed(2)]),
    ])
  })

  it('has nothing in place of what is not known', () => {
    const text = reportText({ facts: { ...FACTS, ...UNKNOWN }, timings: NO_TIMINGS, counts: null, at: AT })
    expect([...linesOf(text).keys()]).toEqual(['Setup', 'Scene', 'Off', 'Settings'])
    expect(text).not.toMatch(/null|undefined|NaN|Infinity|n\/a|, ,/i)
    expect(text.trimEnd()).toBe(text)
  })
})
