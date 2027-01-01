// @vitest-environment node
/** A replay file opened over other traffic under the same callsign is drawn as the file is drawn alone. */
import { isDeepStrictEqual } from 'node:util'
import { describe, expect, it, vi } from 'vitest'
import type { InterpolatedAircraftState } from '@/types/vatsim'
import {
  type Aircraft,
  type App,
  CALLSIGN,
  FPS,
  FRAME_MS,
  fly,
  LENGTH_MS,
  loadApp,
  metadataOf,
  observation,
  runLoopFrame,
  sampleTerrain,
  T0,
  terrainStage,
  track,
} from './helicopterRig'

vi.mock('react', () => {
  const api = {
    useEffect: (fn: () => unknown) => {
      fn()
    },
    useState: <T>(v: T) => [v, () => {}],
  }
  return { ...api, default: api }
})

/** Opens a file with one aircraft in it and draws its first frames, as it stands at its start and plays on. */
function openFile(app: App, aircraft: Aircraft, frames: number): InterpolatedAircraftState[] {
  const observations = track(aircraft).map((s) => observation(s, aircraft))
  const metadata = metadataOf(aircraft.type ?? null)
  const lastReceivedAt = observations[observations.length - 1].receivedAt
  app.store
    .getState()
    .loadImportedTimelines([{ callsign: CALLSIGN, observations, metadata, lastSource: 'vnas', lastReceivedAt }])
  app.useReplayStore.setState({
    playbackMode: 'imported',
    importedTimeRange: { start: T0, end: T0 + LENGTH_MS },
    segmentProgress: 0,
  })
  const stage = terrainStage()
  return Array.from({ length: frames }, (_, i) => {
    app.useReplayStore.setState({ segmentProgress: (i * FRAME_MS) / LENGTH_MS })
    sampleTerrain(app, stage, [aircraft], i)
    runLoopFrame()
    const entry = app.map.get(CALLSIGN)
    if (!entry) throw new Error('frame ' + i + ' draws no aircraft')
    return { ...entry }
  })
}

const PARKED: Aircraft = { type: 'B738', legs: [{ n: 10, ft: 0 }] }
// Between the heights the ground is entered and left at, so that a contact carried over would hold
const LOW_PASS: Aircraft = { type: 'B738', legs: [{ n: 10, ft: 4, kt: 130 }] }
const CRUISE: Aircraft = { type: 'B738', legs: [{ n: 10, ft: 9000, kt: 250 }] }

/** Everything drawn of a file opened on an app that has drawn the aircraft parked, its gear down and a phase known. */
async function openedOver(app: App, aircraft: Aircraft) {
  const phases = await import('@/utils/aircraft/flightPhaseDetector')
  const gear = await import('@/utils/gearAnimationController')
  const last = app.map.get(CALLSIGN)
  if (!last) throw new Error('nothing was drawn before the file')
  phases.recordPhase(CALLSIGN, 'landing_roll', last.displayTime)
  gear.initializeGearState(CALLSIGN, 0, 0, true)
  const frames = openFile(app, aircraft, FPS)
  const phase = phases.lastRecordedPhase(CALLSIGN)
  return { frames, phase, gear: gearOf(gear, frames[0]) }
}

/** The gear progress of a drawn frame, its height over the terrain far from any of the gear's limits. */
function gearOf(gear: typeof import('@/utils/gearAnimationController'), entry: InterpolatedAircraftState): number {
  const { interpolatedAltitude, verticalRate, inContact, timestamp } = entry
  const altitudeFt = interpolatedAltitude / 0.3048
  const frame = { altitudeFt, verticalRateFpm: verticalRate / 0.3048, inContact: inContact === true, dataTime: timestamp }
  return gear.updateGearAnimation(CALLSIGN, frame, 0)
}

async function overFile(aircraft: Aircraft) {
  const app = await loadApp()
  openFile(app, PARKED, 1)
  return openedOver(app, aircraft)
}

const overLive = async (aircraft: Aircraft) => openedOver((await fly([PARKED])).app, aircraft)

// The scenarios run at the top level, where collection has no timeout (tests/setup/hookBudget.ts).
const alone = { lowPass: openFile(await loadApp(), LOW_PASS, FPS), cruise: openFile(await loadApp(), CRUISE, FPS) }
const over = {
  file: { lowPass: await overFile(LOW_PASS), cruise: await overFile(CRUISE) },
  live: { lowPass: await overLive(LOW_PASS), cruise: await overLive(CRUISE) },
}

/** Shows only the first frame that differs. */
function expectSameFrames(frames: InterpolatedAircraftState[], expected: InterpolatedAircraftState[]): void {
  expect(frames.length).toBe(expected.length)
  const apart = frames.findIndex((frame, i) => !isDeepStrictEqual(frame, expected[i]))
  expect(frames[apart], 'frame ' + apart).toEqual(expected[apart])
}

describe.each([
  { what: 'an open file', opened: over.file },
  { what: 'live traffic', opened: over.live },
])('a file opened over $what', ({ opened }) => {
  it('is drawn as the file alone', () => {
    expect(alone.lowPass[0].inContact).toBe(false)
    expectSameFrames(opened.lowPass.frames, alone.lowPass)
    expectSameFrames(opened.cruise.frames, alone.cruise)
  })

  it('keeps no flight phase of the aircraft before it', () => {
    expect(opened.lowPass.phase).toBeNull()
  })

  it('has the gear of an aircraft first seen', () => {
    expect(opened.lowPass.gear, 'low over the ground').toBe(1)
    expect(opened.cruise.gear, 'in the cruise').toBe(0)
  })
})
