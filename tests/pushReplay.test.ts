// @vitest-environment node
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { aircraftDimensionsService } from '@/services/AircraftDimensionsService'
import { useAircraftTimelineStore } from '@/stores/aircraftTimelineStore'
import { useReplayStore } from '@/stores/replayStore'
import type { AircraftObservation } from '@/types/aircraft-timeline'
import type { Runway } from '@/types/airport'
import type { ReplayExportDataV2 } from '@/types/replay'
import { isOnRunway } from '@/utils/aircraft/runwayGeometry'
import { haversineDistanceFt } from '@/utils/aircraft/geoMath'
import { findPush, type TugFacts, tugKindFor, tugStateAt } from '@/utils/aircraft/pushbackTug'
import { pushReplay, SCENES } from '../scripts/dev/tugs/pushReplay'

const sceneNamed = (name: string): ReplayExportDataV2 => JSON.parse(JSON.stringify(pushReplay(SCENES[name]())))

const metresBetween = (a: AircraftObservation, b: AircraftObservation) =>
  haversineDistanceFt(a.latitude, a.longitude, b.latitude, b.longitude) * 0.3048

/** KSFO's runways: both thresholds as latitude, longitude, and the true heading of the first */
const KSFO_RUNWAYS = [
  [37.628742, -122.39341, 37.613538, -122.35716, 118, 11870],
  [37.626298, -122.393124, 37.61172, -122.358367, 118, 11381],
  [37.607898, -122.38295, 37.626476, -122.37063, 28, 7650],
  [37.606333, -122.381061, 37.627346, -122.367124, 28, 8660],
].map(([lat, lon, highLat, highLon, headingTrue, lengthFt], i): Runway => {
  const end = { elevationFt: null, displacedThresholdFt: 0 }
  return {
    ident: `KSFO ${i}`,
    lengthFt,
    widthFt: 200,
    surface: 'ASPH',
    lighted: true,
    closed: false,
    lowEnd: { ...end, ident: 'low', lat, lon, headingTrue },
    highEnd: { ...end, ident: 'high', lat: highLat, lon: highLon, headingTrue: (headingTrue + 180) % 360 },
  }
})

const runwayFacts = (samples: AircraftObservation[]): TugFacts => ({
  droppedAt: null,
  isOnRunwayAt: (time) => {
    const sample = samples.find(({ observedAt }) => observedAt === time)
    if (!sample) throw new Error(`no sample of ${time}`)
    return KSFO_RUNWAYS.some((runway) => isOnRunway(sample.latitude, sample.longitude, runway))
  },
})

it('the KSFO runways given to the tug rule have a surface', () => {
  expect(KSFO_RUNWAYS.some((runway) => isOnRunway(37.621135, -122.375285, runway))).toBe(true)
})

beforeAll(async () => {
  const json = readFileSync(resolve(__dirname, '../src/renderer/public/aircraft-dimensions.json'), 'utf8')
  vi.stubGlobal('fetch', async () => new Response(json))
  await aircraftDimensionsService.load()
  vi.unstubAllGlobals()
})

afterEach(() => useReplayStore.getState().clearImportedReplay())

describe('the push replay file', () => {
  it.each(Object.keys(SCENES))('%s is a file the app imports, one sample a second for every aircraft', (name) => {
    const replay = sceneNamed(name)
    expect(useReplayStore.getState().importReplay(replay)).toBe(true)
    expect(useAircraftTimelineStore.getState().timelines.size).toBe(replay.timelines.length)
    for (const { observations } of replay.timelines) {
      const gaps = observations.slice(1).map(({ observedAt }, i) => observedAt - observations[i].observedAt)
      expect(new Set(gaps)).toEqual(new Set([1000]))
    }
  })

  it.each(Object.keys(SCENES))('every aircraft of %s stands 10 s first and 60 s at the end', (name) => {
    for (const { observations } of sceneNamed(name).timelines) {
      const places = (from: number, to?: number) =>
        new Set(observations.slice(from, to).map(({ latitude, longitude, heading }) => `${latitude} ${longitude} ${heading}`))
      expect(places(0, 11).size).toBe(1)
      expect(places(0, 12).size).toBe(2)
      expect(places(-61).size).toBe(1)
    }
  })

  it.each([
    ['UAL926', 'right', 'towbarless', 50, false],
    ['UAL1838', 'left', 'towBar', 55, false],
    ['UAL512', 'right', 'towBar', 55, false],
    ['SKW5402', 'right', 'towBar', 70, false],
    ['ASA331', 'right', 'towBar', 55, true],
  ] as const)('%s is pushed once, from the %s, and last moves back at %i s', (callsign, side, kind, until, movesOff) => {
    const timeline = sceneNamed('flights').timelines.find((flight) => flight.callsign === callsign)
    if (!timeline) throw new Error(`no ${callsign}`)
    const { observations, metadata } = timeline
    const facts = runwayFacts(observations)
    const pushes = observations.flatMap(({ observedAt }) => findPush(observations, observedAt, facts) ?? [])
    expect(new Set(pushes.map(({ startedAt }) => startedAt)).size).toBe(1)
    expect(pushes.at(-1)).toMatchObject({
      side,
      source: 'vnas',
      replaced: null,
      lastBackwardAt: observations[0].observedAt + until * 1000,
    })
    expect(pushes.at(-1)?.movedOffAt !== null).toBe(movesOff)
    expect(tugKindFor(metadata.aircraftType)).toBe(kind)
  })

  it('flights covers every callsign of the scene', () => {
    expect(sceneNamed('flights').timelines).toHaveLength(5)
  })

  it('twenty has twenty tugs hitched at once for 60 s or more, of both kinds, every other aircraft turning', () => {
    const { timelines } = sceneNamed('twenty')
    const allHitchedAt = (time: number) =>
      timelines.every(({ observations }) => tugStateAt(observations, time, runwayFacts(observations))?.phase === 'hitched')
    const instants = timelines[0].observations.filter(({ observedAt }) => allHitchedAt(observedAt))
    expect(timelines).toHaveLength(20)
    expect(instants.length).toBeGreaterThan(60)
    expect(instants.at(-1)!.observedAt - instants[0].observedAt).toBe((instants.length - 1) * 1000)
    expect(new Set(timelines.map(({ metadata }) => tugKindFor(metadata.aircraftType)))).toEqual(new Set(['towBar', 'towbarless']))
    const turns = timelines.map(({ observations }) => observations[0].heading !== observations.at(-1)?.heading)
    expect(turns).toEqual(timelines.map((_, i) => i % 2 === 1))
  })

  it('the aircraft of twenty stand 60 m or more from each other', () => {
    const places = sceneNamed('twenty').timelines.map(({ observations }) => observations[0])
    const gaps = places.flatMap((a, i) => places.slice(i + 1).map((b) => metresBetween(a, b)))
    expect(Math.min(...gaps)).toBeCloseTo(60, 0)
  })
})

describe('the command', () => {
  const run = (...args: string[]) =>
    spawnSync(process.execPath, [resolve(__dirname, '../scripts/dev/tugs/pushReplay.ts'), ...args], { encoding: 'utf8' })

  it.each([
    ['no argument', []],
    ['no output file', ['flights']],
    ['an unknown scene', ['thirty', 'out.json']],
    ['a name every object has', ['toString', 'out.json']],
  ])('ends with exit 1 and one line of usage on %s', (_, args) => {
    const { status, stdout, stderr } = run(...args)
    expect({ status, stdout }).toEqual({ status: 1, stdout: '' })
    expect(stderr.trimEnd().split('\n')).toHaveLength(1)
    expect(stderr).toMatch(/^usage: .*flights\|twenty/)
  })

  it('writes the scene it is asked for', () => {
    const folder = mkdtempSync(join(tmpdir(), 'push-replay-'))
    try {
      const out = join(folder, 'new', 'flights.json')
      expect(run('flights', out).status).toBe(0)
      expect(JSON.parse(readFileSync(out, 'utf8'))).toEqual(sceneNamed('flights'))
    } finally {
      rmSync(folder, { recursive: true, force: true })
    }
  })
})
