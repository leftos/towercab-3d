// @vitest-environment node
/**
 * Flight-phase detection on the final approach course.
 *
 * The positive control is an aircraft on a 3 deg glide about 4 nm from the threshold: the distance
 * branch labels it, and that label has to survive the altitude gate finals carry. An aircraft
 * overflying the same course at altitude is not labelled as being on final, and a go-around is
 * labelled as one once the aircraft has been on a sustained approach.
 */
import { expect, it, vi } from 'vitest'
import type { SmartSortContext } from '@/utils/aircraft/types'

const LAT0 = 37.72
const LON0 = -122.22
const M_PER_DEG_LON = 111320 * Math.cos((LAT0 * Math.PI) / 180)

/**
 * Runway 09/27 at the test site: 09's threshold at the origin, 3000 m long, both ends at
 * `endElevationFt` on a field at `airportElevationFt` (10 ft MSL by default).
 */
function makeContext(endElevationFt: number | null = 10, airportElevationFt = 10): SmartSortContext {
  const far = { lat: LAT0, lon: LON0 + 3000 / M_PER_DEG_LON }
  return {
    airportLat: LAT0,
    airportLon: LON0,
    airportElevationFt,
    icao: 'KOAK',
    runways: [
      {
        ident: '09/27',
        lowEnd: {
          ident: '09',
          lat: LAT0,
          lon: LON0,
          headingTrue: 90,
          elevationFt: endElevationFt,
          displacedThresholdFt: 0,
        },
        highEnd: {
          ident: '27',
          lat: far.lat,
          lon: far.lon,
          headingTrue: 270,
          elevationFt: endElevationFt,
          displacedThresholdFt: 0,
        },
        lengthFt: 3000 / 0.3048,
        widthFt: 150,
        surface: 'ASPH',
        lighted: true,
        closed: false,
      },
    ],
  }
}

/** Longitude of a point `distNm` west of the 09 threshold, on its final approach course. */
function finalLon(distNm: number): number {
  return LON0 - (distNm * 1852) / M_PER_DEG_LON
}

/** Altitude in metres ellipsoidal, the unit `interpolatedAltitude` carries. */
async function ellipsoidalAltitude(lat: number, lon: number, altFt: number): Promise<number> {
  const geo = await import('@/services/GeoidService')
  return geo.geoidService.mslToEllipsoidal(lat, lon, altFt * 0.3048)
}

/** An aircraft on the 09 final approach course, `distNm` from the threshold at `altFt` MSL. */
async function onFinalCourse(
  callsign: string,
  distNm: number,
  altFt: number,
  groundspeed: number,
  verticalRateFpm: number,
) {
  const lon = finalLon(distNm)
  return {
    callsign,
    interpolatedLatitude: LAT0,
    interpolatedLongitude: lon,
    interpolatedAltitude: await ellipsoidalAltitude(LAT0, lon, altFt),
    interpolatedGroundspeed: groundspeed,
    interpolatedHeading: 90,
    track: 90,
    verticalRate: verticalRateFpm / 3.28084,
    acceleration: 0,
    departure: 'KLAX',
    arrival: 'KSEA',
    // The displayed instant follows the faked clock, as a source with no display delay
    get displayTime() {
      return Date.now()
    },
  }
}

/** An aircraft on runway 09, `eastM` past the threshold at field elevation, heading down the runway. */
async function onRunway(callsign: string, eastM: number, groundspeed: number, acceleration: number) {
  const lon = LON0 + eastM / M_PER_DEG_LON
  return {
    callsign,
    interpolatedLatitude: LAT0,
    interpolatedLongitude: lon,
    interpolatedAltitude: await ellipsoidalAltitude(LAT0, lon, 10),
    interpolatedGroundspeed: groundspeed,
    interpolatedHeading: 90,
    track: 90,
    verticalRate: 0,
    acceleration,
    departure: 'KOAK',
    arrival: 'KLAX',
    heightAboveGround: 0,
    inContact: true,
    get displayTime() {
      return Date.now()
    },
  }
}

it('an aircraft on a 3 deg glide 4 nm from the threshold is labelled long_final', async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  try {
    vi.setSystemTime(Date.UTC(2026, 0, 1, 12))
    const { detectFlightPhase } = await import('@/utils/aircraft/flightPhaseDetector')
    const context = makeContext()
    // A 3 deg glide at 4 nm is 4 x 6076.12 x tan(3 deg) = 1274 ft above the threshold; at 140 kt that is -743 fpm.
    const aircraft = await onFinalCourse('GLIDE1', 4, 1300, 140, -743)
    let phase = ''
    for (let i = 0; i < 5; i++) {
      vi.setSystemTime(Date.now() + 1000)
      // biome-ignore lint/suspicious/noExplicitAny: partial state is enough for the detector
      phase = detectFlightPhase(aircraft as any, context).phase
    }
    expect(phase).toBe('long_final')
  } finally {
    vi.useRealTimers()
  }
})

it('7.1 "Go Around" is shown after a go-around instead of "Climbing" (TC3D-49)', async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  try {
    vi.setSystemTime(Date.UTC(2026, 0, 1, 12))
    const { detectFlightPhase } = await import('@/utils/aircraft/flightPhaseDetector')
    const context = makeContext()
    // A 30 s approach: longer than the 23 s the old expiry allowed before it lost the approach.
    const aircraft = await onFinalCourse('GA-SUSTAINED', 2.5, 750, 140, -743)
    let phase = ''
    for (let i = 0; i < 30; i++) {
      vi.setSystemTime(Date.now() + 1000)
      // biome-ignore lint/suspicious/noExplicitAny: partial state is enough for the detector
      phase = detectFlightPhase(aircraft as any, context).phase
    }
    expect(phase).toBe('long_final')
    aircraft.verticalRate = 2000 / 3.28084
    for (let i = 0; i < 6; i++) {
      vi.setSystemTime(Date.now() + 1000)
      // biome-ignore lint/suspicious/noExplicitAny: partial state is enough for the detector
      phase = detectFlightPhase(aircraft as any, context).phase
    }
    expect(phase).toBe('go_around')
  } finally {
    vi.useRealTimers()
  }
})

it('7.2 the go-around vertical-rate fallback compares fpm against its 300 threshold, not m/min (TC3D-49)', async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  try {
    vi.setSystemTime(Date.UTC(2026, 0, 1, 12))
    const { stabilizePhase } = await import('@/utils/aircraft/phaseStabilization')
    const context = makeContext()
    const proximity = {
      runway: context.runways[0],
      endIdent: '09',
      distanceNm: 2.5,
      distanceFt: 2.5 * 6076.12,
      isAligned: true,
      isInbound: true,
      lateralOffsetFt: 0,
    }
    // 9 s on a sustained approach, then 5 s of a go-around whose current climb is the only
    // vertical-rate signal left: no timeline, so the fallback at phaseStabilization.ts decides.
    const goAround = async (callsign: string, climbFpm: number): Promise<string> => {
      const aircraft = await onFinalCourse(callsign, 2.5, 750, 140, -743)
      let phase: string = ''
      for (let i = 0; i < 9; i++) {
        vi.setSystemTime(Date.now() + 1000)
        phase = stabilizePhase(
          callsign,
          { phase: 'long_final', runway: '09', runwayDistance: 2.5, runwaySurface: null },
          // biome-ignore lint/suspicious/noExplicitAny: partial state is enough for the stabilizer
          aircraft as any,
          context,
          undefined,
          proximity,
        )
      }
      aircraft.verticalRate = climbFpm / 3.28084
      for (let i = 0; i < 5; i++) {
        vi.setSystemTime(Date.now() + 1000)
        phase = stabilizePhase(
          callsign,
          { phase: 'go_around', runway: '09', runwayDistance: 2.5, runwaySurface: null },
          // biome-ignore lint/suspicious/noExplicitAny: partial state is enough for the stabilizer
          aircraft as any,
          context,
          undefined,
          proximity,
        )
      }
      return phase
    }
    expect(await goAround('GA-FALLBACK-SLOW', 250)).toBe('departing_climb')
    expect(await goAround('GA-FALLBACK-CLIMB', 1000)).toBe('go_around')
  } finally {
    vi.useRealTimers()
  }
})

it('7.3 an overflying aircraft at altitude is not labelled "Short Final" or "Final" (TC3D-49)', async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  try {
    vi.setSystemTime(Date.UTC(2026, 0, 1, 12))
    const { detectFlightPhase } = await import('@/utils/aircraft/flightPhaseDetector')
    const context = makeContext()
    // Aligned with the course and inbound, but nowhere near the glidepath to the threshold.
    const jet = await onFinalCourse('OVER-JET', 1.5, 35000, 450, 0)
    const mid = await onFinalCourse('OVER-MID', 4, 12000, 250, 0)
    // The positive control: a normal 3 deg approach at 4 nm is still on final.
    const glide = await onFinalCourse('ON-GLIDE', 4, 1300, 140, -743)
    const phases = new Map<string, string>()
    for (let i = 0; i < 5; i++) {
      vi.setSystemTime(Date.now() + 1000)
      phases.set(
        'OVER-JET',
        // biome-ignore lint/suspicious/noExplicitAny: partial state is enough for the detector
        detectFlightPhase(jet as any, context).phase,
      )
      phases.set(
        'OVER-MID',
        // biome-ignore lint/suspicious/noExplicitAny: partial state is enough for the detector
        detectFlightPhase(mid as any, context).phase,
      )
      phases.set(
        'ON-GLIDE',
        // biome-ignore lint/suspicious/noExplicitAny: partial state is enough for the detector
        detectFlightPhase(glide as any, context).phase,
      )
    }
    expect(phases.get('OVER-JET')).not.toBe('short_final')
    expect(phases.get('OVER-JET')).not.toBe('long_final')
    expect(phases.get('OVER-MID')).not.toBe('short_final')
    expect(phases.get('OVER-MID')).not.toBe('long_final')
    expect(phases.get('ON-GLIDE')).toBe('long_final')
  } finally {
    vi.useRealTimers()
  }
})

it('7.3 finals still show at a field whose runway end elevations are missing (TC3D-49)', async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  try {
    vi.setSystemTime(Date.UTC(2026, 0, 1, 12))
    const { detectFlightPhase } = await import('@/utils/aircraft/flightPhaseDetector')
    // A 5000 ft field whose runway ends carry no elevation.
    const context = makeContext(null, 5000)
    const at4 = await onFinalCourse('NO-ELEV-4NM', 4, 5000 + 1274, 140, -743)
    const at1 = await onFinalCourse('NO-ELEV-1NM', 1, 5000 + 319, 140, -743)
    let far = ''
    let near = ''
    for (let i = 0; i < 5; i++) {
      vi.setSystemTime(Date.now() + 1000)
      // biome-ignore lint/suspicious/noExplicitAny: partial state is enough for the detector
      far = detectFlightPhase(at4 as any, context).phase
      // biome-ignore lint/suspicious/noExplicitAny: partial state is enough for the detector
      near = detectFlightPhase(at1 as any, context).phase
    }
    expect(far).toBe('long_final')
    expect(near).toBe('short_final')
  } finally {
    vi.useRealTimers()
  }
})

it('7.3 a descending overflight at altitude is not labelled "Final" (TC3D-49)', async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  try {
    vi.setSystemTime(Date.UTC(2026, 0, 1, 12))
    const { detectFlightPhase } = await import('@/utils/aircraft/flightPhaseDetector')
    const context = makeContext()
    // Aligned, inbound and descending 1500 fpm inside 2 nm, but 8000 ft above the field: the
    // base-to-final branch has to apply the same glidepath ceiling as the finals branch.
    const overflight = await onFinalCourse('OVER-DESC', 1.5, 8010, 250, -1500)
    let phase = ''
    for (let i = 0; i < 5; i++) {
      vi.setSystemTime(Date.now() + 1000)
      // biome-ignore lint/suspicious/noExplicitAny: partial state is enough for the detector
      phase = detectFlightPhase(overflight as any, context).phase
    }
    expect(phase).not.toBe('short_final')
    expect(phase).not.toBe('long_final')
  } finally {
    vi.useRealTimers()
  }
})

/** Runs the detector once per simulated second on each state in turn, returning every phase it reports. */
async function detectEachSecond(states: Array<() => Promise<unknown>>, context: SmartSortContext): Promise<string[]> {
  const { detectFlightPhase } = await import('@/utils/aircraft/flightPhaseDetector')
  const phases: string[] = []
  for (const state of states) {
    vi.setSystemTime(Date.now() + 1000)
    // biome-ignore lint/suspicious/noExplicitAny: partial state is enough for the detector
    phases.push(detectFlightPhase((await state()) as any, context).phase)
  }
  return phases
}

it('7.4 a runway aircraft below 15 kt reads lined_up, not a roll', async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  try {
    vi.setSystemTime(Date.UTC(2026, 0, 1, 12))
    const context = makeContext()
    // Turning onto the runway at a steady 8 kt with a departure filed from here
    const steady = await detectEachSecond(
      Array.from({ length: 5 }, () => () => onRunway('LINEUP-STEADY', 300, 8, 0)),
      context,
    )
    expect(steady).not.toContain('departure_roll')
    expect(steady.at(-1)).toBe('lined_up')
    // Lining up at 8 kt and decelerating to a stop
    const speeds = [8, 6, 4, 2, 0, 0, 0]
    const stopping = await detectEachSecond(
      speeds.map((gs) => () => onRunway('LINEUP-STOP', 300, gs, gs > 0 ? -2 : 0)),
      context,
    )
    expect(stopping).not.toContain('departure_roll')
    expect(stopping).not.toContain('landing_roll')
    expect(stopping.at(-1)).toBe('lined_up')
  } finally {
    vi.useRealTimers()
  }
})

it('7.4 a landing roll slowing through 15 kt on the runway keeps reading landing_roll, not lined_up', async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  try {
    vi.setSystemTime(Date.UTC(2026, 0, 1, 12))
    const context = makeContext()
    // The ARR1 rollout: 60 kt down to the 12-20 kt of its exit turn, still aligned on the runway
    const speeds = [60, 50, 40, 30, 20, 16, 14, 12, 12, 12, 12, 12]
    const phases = await detectEachSecond(
      speeds.map(
        (gs, i) => async () => ({
          ...(await onRunway('ROLLOUT-SLOW', 1500 + i * 15, gs, gs > 12 ? -4 : 0)),
          departure: 'KLAX',
          arrival: 'KOAK',
        }),
      ),
      context,
    )
    expect(phases).not.toContain('lined_up')
    expect(phases.at(-1)).toBe('landing_roll')
  } finally {
    vi.useRealTimers()
  }
})

it('7.6 stabilizePhase confirms a candidate after its dwell on the display clock while Date.now() stands still', async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  try {
    vi.setSystemTime(Date.UTC(2026, 0, 1, 12))
    const { stabilizePhase } = await import('@/utils/aircraft/phaseStabilization')
    const context = makeContext()
    const aircraft = { ...(await onRunway('CLOCK-DWELL', -500, 10, 0)), displayTime: Date.UTC(2026, 0, 1, 11, 59) }
    const raw = (phase: 'stopped_taxi' | 'active_taxi') => ({
      phase,
      runway: null,
      runwayDistance: null,
      runwaySurface: null,
    })
    // biome-ignore lint/suspicious/noExplicitAny: partial state is enough for the stabilizer
    stabilizePhase('CLOCK-DWELL', raw('stopped_taxi'), aircraft as any, context, undefined, null)
    let phase = ''
    // active_taxi dwells 2000 ms: five display seconds confirm it
    for (let i = 0; i < 5; i++) {
      aircraft.displayTime += 1000
      // biome-ignore lint/suspicious/noExplicitAny: partial state is enough for the stabilizer
      phase = stabilizePhase('CLOCK-DWELL', raw('active_taxi'), aircraft as any, context, undefined, null)
    }
    expect(phase).toBe('active_taxi')
  } finally {
    vi.useRealTimers()
  }
})

/** A timeline holding only the groundspeed of each observation at its `observedAt`, enough for the window. */
function timelineOf(points: Array<[number, number]>) {
  return {
    callsign: 'WINDOW',
    observations: points.map(([observedAt, groundspeed]) => ({ observedAt, groundspeed })),
  }
}

it('7.6 the acceleration window spans two VATSIM samples 15 s apart at the display time, whatever Date.now() reads', async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  try {
    const t0 = Date.UTC(2026, 0, 1, 12)
    const { computeWindowedAcceleration } = await import('@/utils/aircraft/phaseStabilization')
    // Displayed at the second sample while the wall clock runs 20 s ahead of it
    vi.setSystemTime(t0 + 15000 + 20000)
    const timeline = timelineOf([
      [t0, 8],
      [t0 + 15000, 40],
    ])
    // biome-ignore lint/suspicious/noExplicitAny: partial observations are enough for the window
    const result = computeWindowedAcceleration(timeline.observations as any, t0 + 15000)
    expect(result.confidence).toBeGreaterThan(0)
    expect(result.acceleration).toBeCloseTo(32 / 15, 5)
  } finally {
    vi.useRealTimers()
  }
})

it('7.6 an observation newer than the display time is left out of the acceleration window', async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  try {
    const t0 = Date.UTC(2026, 0, 1, 12)
    const { computeWindowedAcceleration } = await import('@/utils/aircraft/phaseStabilization')
    vi.setSystemTime(t0 + 4000)
    // 1 Hz: accelerating 2 kt/s up to the displayed instant, braking hard in the samples after it
    const timeline = timelineOf([
      [t0, 10],
      [t0 + 1000, 12],
      [t0 + 2000, 14],
      [t0 + 3000, 16],
      [t0 + 4000, 18],
      [t0 + 5000, 10],
      [t0 + 6000, 5],
      [t0 + 7000, 0],
    ])
    // biome-ignore lint/suspicious/noExplicitAny: partial observations are enough for the window
    const result = computeWindowedAcceleration(timeline.observations as any, t0 + 4000)
    expect(result.acceleration).toBeCloseTo(2, 5)
  } finally {
    vi.useRealTimers()
  }
})

it('reportedMotion reads the change of speed and the climb between the two reports around the display time', async () => {
  const { reportedMotion } = await import('@/utils/aircraft/phaseStabilization')
  const t0 = Date.UTC(2026, 0, 1, 12)
  /** Reports of [ms after t0, knots, feet], altitudes in metres as observations carry them */
  const reports = (...points: Array<[number, number, number]>) =>
    // biome-ignore lint/suspicious/noExplicitAny: partial observations are enough for the pair
    points.map(([ms, groundspeed, ft]) => ({ observedAt: t0 + ms, groundspeed, altitude: ft * 0.3048 })) as any
  // 1 Hz: 100 ft/s of climb and 2 kt/s of braking over the window, other motion before it and after the display time
  const dense = reports(
    [0, 200, 900],
    [2000, 100, 100],
    [3000, 98, 90],
    [4000, 96, 80],
    [5000, 94, 70],
    [6000, 92, 60],
    [7000, 150, 500],
  )
  const windowed = reportedMotion(dense, t0 + 6000)
  expect(windowed?.accelerationKtsPerS).toBeCloseTo(-2, 5)
  expect(windowed?.climbFpm).toBeCloseTo(-600, 1)
  // The two reports the display time lies between, however far apart
  for (const spanMs of [15000, 30000]) {
    const motion = reportedMotion(reports([0, 100, 145], [spanMs, 70, 45]), t0 + 7000)
    expect(motion?.accelerationKtsPerS).toBeCloseTo(-30000 / spanMs, 5)
    expect(motion?.climbFpm).toBeCloseTo(-6000000 / spanMs, 1)
  }
  // No pair wholly in the past counts, nor a lone report on either side, nor a pair under 500 ms apart
  expect(reportedMotion(reports([0, 100, 145], [15000, 70, 45]), t0 + 20000)).toBeNull()
  expect(reportedMotion(reports([0, 100, 145]), t0 + 7000)).toBeNull()
  expect(reportedMotion(reports([10000, 100, 145]), t0 + 7000)).toBeNull()
  expect(reportedMotion(reports([0, 100, 145], [400, 99, 144]), t0 + 200)).toBeNull()
  expect(reportedMotion(reports(), t0)).toBeNull()
  expect(reportedMotion(undefined, t0)).toBeNull()
})

it('7.4 a VATSIM arrival flying level at 80 ft over the runway after an approach, then climbing away, never reads landing_roll', async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  try {
    vi.setSystemTime(Date.UTC(2026, 0, 1, 12))
    const context = makeContext()
    const approach = Array.from({ length: 10 }, (_, i) => () => onFinalCourse('LOW-PASS', 1.2 - i * 0.07, 400 - i * 25, 130, -700))
    // A low approach: level at 80 ft over the runway at 120 kt (about 62 m/s), then a 1000 fpm climb; no height above
    // ground and no ground flag, as VATSIM reports
    const overRunway = (i: number, climbFpm: number) => async () => {
      const eastM = 200 + i * 62
      return {
        ...(await onRunway('LOW-PASS', eastM, 120, 0)),
        interpolatedAltitude: await ellipsoidalAltitude(LAT0, LON0 + eastM / M_PER_DEG_LON, 90 + (climbFpm / 60) * Math.max(0, i - 10)),
        verticalRate: climbFpm / 3.28084,
        departure: 'KLAX',
        arrival: 'KOAK',
        heightAboveGround: null,
        inContact: null,
        isOnGround: null,
      }
    }
    const level = Array.from({ length: 10 }, (_, i) => overRunway(i, 0))
    const climb = Array.from({ length: 10 }, (_, i) => overRunway(10 + i, 1000))
    const phases = await detectEachSecond([...approach, ...level, ...climb], context)
    expect(phases).not.toContain('landing_roll')
  } finally {
    vi.useRealTimers()
  }
})

it('7.6 a replay scrubbed back past an approach shows no go-around from the approach it left behind', async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  try {
    vi.setSystemTime(Date.UTC(2026, 0, 1, 12))
    const { detectFlightPhase } = await import('@/utils/aircraft/flightPhaseDetector')
    const context = makeContext()
    // The 30 s sustained approach that makes a climb near the runway a go-around (as in 7.1)
    const aircraft = await onFinalCourse('SCRUB-BACK', 2.5, 750, 140, -743)
    for (let i = 0; i < 30; i++) {
      vi.setSystemTime(Date.now() + 1000)
      // biome-ignore lint/suspicious/noExplicitAny: partial state is enough for the detector
      detectFlightPhase(aircraft as any, context)
    }
    // Scrubbed back two minutes, to before that approach, where the aircraft climbs near the runway
    vi.setSystemTime(Date.now() - 120000)
    aircraft.verticalRate = 2000 / 3.28084
    const phases: string[] = []
    for (let i = 0; i < 6; i++) {
      vi.setSystemTime(Date.now() + 1000)
      // biome-ignore lint/suspicious/noExplicitAny: partial state is enough for the detector
      phases.push(detectFlightPhase(aircraft as any, context).phase)
    }
    expect(phases).not.toContain('go_around')
  } finally {
    vi.useRealTimers()
  }
})

it('7.6 a display time stepping back by less than the tolerance neither ends nor restarts the landing roll hold', async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  try {
    vi.setSystemTime(Date.UTC(2026, 0, 1, 12))
    const { stabilizePhase } = await import('@/utils/aircraft/phaseStabilization')
    const context = makeContext()
    const entry = Date.UTC(2026, 0, 1, 12, 5)
    const aircraft = {
      ...(await onRunway('JITTER-HOLD', 1500, 20, 0)),
      departure: 'KLAX',
      arrival: 'KOAK',
      displayTime: entry,
    }
    const at = (offsetMs: number, phase: 'landing_roll' | 'active_taxi'): string => {
      aircraft.displayTime = entry + offsetMs
      const raw = { phase, runway: '09', runwayDistance: null, runwaySurface: null }
      // biome-ignore lint/suspicious/noExplicitAny: partial state is enough for the stabilizer
      return stabilizePhase('JITTER-HOLD', raw, aircraft as any, context, undefined, null)
    }
    expect(at(0, 'landing_roll')).toBe('landing_roll')
    // Down to taxi speed from 1 s in; at 2 s the display time steps back 1.5 s as live data re-anchors
    at(1000, 'active_taxi')
    at(2000, 'active_taxi')
    at(500, 'active_taxi')
    const shown = [1000, 2000, 3000, 4000, 5000].map((offsetMs) => at(offsetMs, 'active_taxi'))
    // The phase clock holds at 2 s through the step back, so the 5 s hold ends at 5 s, neither earlier nor later
    expect(shown).toEqual(['landing_roll', 'landing_roll', 'landing_roll', 'landing_roll', 'active_taxi'])
  } finally {
    vi.useRealTimers()
  }
})

it('7.6 the acceleration confidence is 1 for a chord spanning the 4 s window, however few samples it holds', async () => {
  const t0 = Date.UTC(2026, 0, 1, 12)
  const { computeWindowedAcceleration } = await import('@/utils/aircraft/phaseStabilization')
  const confidenceFor = (samples: Array<[number, number]>, displayAtMs: number): number => {
    const shown = samples.map(([atMs, groundspeed]) => ({ observedAt: t0 + atMs, groundspeed }))
    // biome-ignore lint/suspicious/noExplicitAny: partial observations are enough for the window
    return computeWindowedAcceleration(shown as any, t0 + displayAtMs).confidence
  }
  // Two VATSIM samples 15 s apart
  expect(confidenceFor([[0, 8], [15000, 40]], 15000)).toBe(1)
  // Two samples exactly 4000 ms apart, both in the window
  expect(confidenceFor([[0, 8], [4000, 40]], 4000)).toBe(1)
  // A millisecond short of the window: 3999/4000 coverage times 2/4 density
  expect(confidenceFor([[0, 8], [3999, 40]], 3999)).toBeCloseTo(0.5, 3)
  // The widest span the window widens to, and a millisecond past it
  expect(confidenceFor([[0, 8], [20000, 40]], 20000)).toBe(1)
  expect(confidenceFor([[0, 8], [20001, 40]], 20001)).toBe(0)
  // Four samples at 1 Hz span 3 s: 0.75 coverage at full density
  expect(confidenceFor([[0, 10], [1000, 11], [2000, 12], [3000, 13]], 3000)).toBeCloseTo(0.75, 5)
  // Five samples at 1 Hz span the full window
  expect(confidenceFor([[0, 10], [1000, 11], [2000, 12], [3000, 13], [4000, 14]], 4000)).toBe(1)
  // A single sample
  expect(confidenceFor([[0, 10]], 1000)).toBe(0)
})

it('7.6 the acceleration window straddles the display time when fewer than two observations are shown in it', async () => {
  const t0 = Date.UTC(2026, 0, 1, 12)
  const { computeWindowedAcceleration } = await import('@/utils/aircraft/phaseStabilization')
  const at = (samples: Array<[number, number]>, displayAtMs: number) => {
    const shown = samples.map(([atMs, groundspeed]) => ({ observedAt: t0 + atMs, groundspeed }))
    // biome-ignore lint/suspicious/noExplicitAny: partial observations are enough for the window
    return computeWindowedAcceleration(shown as any, t0 + displayAtMs)
  }
  // Reports at 0 s (25 kt), 15 s (18 kt) and 30 s (70 kt), displayed at 20 s: the pair 15 to 30 s
  const reports: Array<[number, number]> = [
    [0, 25],
    [15000, 18],
    [30000, 70],
  ]
  const straddling = at(reports, 20000)
  expect(straddling.acceleration).toBeCloseTo((70 - 18) / 15, 5)
  expect(straddling.confidence).toBe(1)
  // Displayed at the last report, or after it with nothing later: the two newest reports, 15 s and 30 s
  for (const displayAtMs of [30000, 35000]) {
    const newest = at(reports, displayAtMs)
    expect(newest.acceleration).toBeCloseTo((70 - 18) / 15, 5)
    expect(newest.confidence).toBe(1)
  }
  // Reports at 0, 15 and 40 s, displayed at 20 s: the next report is 25 s away, so the 0 to 15 s pair
  const far = at([[0, 25], [15000, 18], [40000, 70]], 20000)
  expect(far.acceleration).toBeCloseTo((18 - 25) / 15, 5)
  expect(far.confidence).toBe(1)
  // One report before the display time and one 15 s after it
  const single = at([[0, 10], [15000, 40]], 5000)
  expect(single.acceleration).toBeCloseTo((40 - 10) / 15, 5)
  expect(single.confidence).toBe(1)
  // The pair straddling the display time exactly ACCEL_WINDOW_MAX_SPAN_MS apart
  const widest = at([[0, 10], [20000, 50]], 5000)
  expect(widest.acceleration).toBeCloseTo((50 - 10) / 20, 5)
  expect(widest.confidence).toBe(1)
  // No observation at or before the display time
  expect(at([[15000, 40]], 5000)).toEqual({ acceleration: 0, confidence: 0, dense: false })
  // 1 Hz reports displayed between two samples: the later samples stay out, as in a full window
  const dense = at([[0, 10], [1000, 12], [2000, 14], [3000, 16], [4000, 5]], 2500)
  expect(dense.acceleration).toBeCloseTo(2, 5)
  expect(dense.confidence).toBeCloseTo(0.375, 5)
})

it('7.6 the acceleration measurement is dense only when its coverage times density is over 0.5', async () => {
  const t0 = Date.UTC(2026, 0, 1, 12)
  const { computeWindowedAcceleration } = await import('@/utils/aircraft/phaseStabilization')
  const denseFor = (samples: Array<[number, number]>, displayAtMs: number): boolean => {
    const shown = samples.map(([atMs, groundspeed]) => ({ observedAt: t0 + atMs, groundspeed }))
    // biome-ignore lint/suspicious/noExplicitAny: partial observations are enough for the window
    return computeWindowedAcceleration(shown as any, t0 + displayAtMs).dense
  }
  // Four samples over 3 s: 0.75 coverage times full density
  expect(denseFor([[0, 10], [1000, 11], [2000, 12], [3000, 13]], 3000)).toBe(true)
  // Two VATSIM samples 15 s apart: 1 coverage times 2/4 density, exactly 0.5
  expect(denseFor([[0, 8], [15000, 40]], 15000)).toBe(false)
  // Two samples 3 s apart: 0.75 coverage times 2/4 density
  expect(denseFor([[0, 10], [3000, 20]], 3000)).toBe(false)
})

/** One VATSIM sample, carrying only what the acceleration window reads. */
interface Sample {
  observedAt: number
  groundspeed: number
}

function sampleAt(t0: number, seconds: number, groundspeed: number): Sample {
  return { observedAt: t0 + seconds * 1000, groundspeed }
}

/**
 * Run detectFlightPhase once per second over `seconds.from..seconds.to` on the state `stateAt` builds for each
 * second, with the observation `samples` as the shown history, returning the phase shown each second.
 */
async function detectVatsimAcross(
  run: { callsign: string; context: SmartSortContext; t0: number; samples: Sample[] },
  seconds: { from: number; to: number },
  stateAt: (s: number) => Promise<unknown>,
): Promise<string[]> {
  const { detectFlightPhase } = await import('@/utils/aircraft/flightPhaseDetector')
  const phases: string[] = []
  for (let s = seconds.from; s <= seconds.to; s++) {
    vi.setSystemTime(run.t0 + s * 1000)
    // biome-ignore lint/suspicious/noExplicitAny: partial state and observations are enough for the detector
    phases.push(detectFlightPhase((await stateAt(s)) as any, run.context, run.samples as any).phase)
  }
  return phases
}

it('a VATSIM takeoff roll from a stop on the runway reads departure_roll above 15 kt and never landing_roll', async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  try {
    const t0 = Date.UTC(2026, 0, 1, 12)
    const context = makeContext()
    const callsign = 'VATSIM-TAKEOFF'
    // Stopped on the runway at the first report, rolling at 3 kt/s from there: 45 kt at the report 15 s later.
    const samples = [sampleAt(t0, 0, 0), sampleAt(t0, 15, 45)]
    const phases = await detectVatsimAcross(
      { callsign, context, t0, samples },
      { from: 0, to: 20 },
      async (s) => ({
        ...(await onRunway(callsign, 300, 3 * s, 0)),
        departure: 'KOAK',
        arrival: 'KOAK',
      }),
    )
    // Above 15 kt from the 6th second
    expect(phases).not.toContain('landing_roll')
    expect(phases.slice(0, 6)).toEqual(Array(6).fill('lined_up'))
    expect(phases.indexOf('departure_roll')).toBeLessThanOrEqual(8)
    expect(phases.slice(8).every((p) => p === 'departure_roll')).toBe(true)
  } finally {
    vi.useRealTimers()
  }
})

it('a VATSIM landing roll after an approach with a round-trip flight plan reads landing_roll to 15 kt, never departure_roll', async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  try {
    const t0 = Date.UTC(2026, 0, 1, 12)
    const context = makeContext()
    const callsign = 'VATSIM-LANDING'
    const flightPlan = { departure: 'KOAK', arrival: 'KOAK' }
    // 140 kt on a 3 deg glide at 1.9 nm, then a rollout from 125 kt at 4 kt/s from the report 15 s later
    const samples = [sampleAt(t0, 0, 140), sampleAt(t0, 15, 125), sampleAt(t0, 30, 65), sampleAt(t0, 45, 5)]
    const phases = await detectVatsimAcross(
      { callsign, context, t0, samples },
      { from: 12, to: 47 },
      async (s) => {
        if (s < 15) return { ...(await onFinalCourse(callsign, 1.9, 615, 140, -743)), ...flightPlan }
        return {
          ...(await onRunway(callsign, 300 + (s - 15) * 20, Math.max(0, 125 - 4 * (s - 15)), 0)),
          ...flightPlan,
        }
      },
    )
    expect(phases.slice(0, 3)).toEqual(['short_final', 'short_final', 'short_final'])
    expect(phases).not.toContain('departure_roll')
    const confirmed = phases.indexOf('landing_roll')
    expect(confirmed).toBeGreaterThanOrEqual(3)
    expect(phases.slice(confirmed).every((p) => p === 'landing_roll')).toBe(true)
    expect(phases.at(-1)).toBe('landing_roll')
  } finally {
    vi.useRealTimers()
  }
})

it('a VATSIM landing roll after an approach with a departure flight plan reads landing_roll while decelerating at 1 kt/s or more', async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  try {
    const t0 = Date.UTC(2026, 0, 1, 12)
    const context = makeContext()
    const callsign = 'VATSIM-LANDING-DEPARTS-HERE'
    const flightPlan = { departure: 'KOAK', arrival: 'KLAX' }
    // 140 kt on approach at the 0 s report and 125 kt on the rollout at the 15 s report: a 1 kt/s chord, then
    // 1 kt/s down the runway (110 kt at the 30 s report)
    const samples = [sampleAt(t0, 0, 140), sampleAt(t0, 15, 125), sampleAt(t0, 30, 110)]
    const phases = await detectVatsimAcross(
      { callsign, context, t0, samples },
      { from: 12, to: 30 },
      async (s) => {
        if (s < 15) return { ...(await onFinalCourse(callsign, 1.9, 615, 140, -743)), ...flightPlan }
        return { ...(await onRunway(callsign, 300 + (s - 15) * 50, 125 - (s - 15), 0)), ...flightPlan }
      },
    )
    const rollout = phases.slice(3)
    expect(rollout, phases.join(' > ')).not.toContain('departure_roll')
    const confirmed = rollout.indexOf('landing_roll')
    expect(confirmed, phases.join(' > ')).toBeGreaterThanOrEqual(0)
    expect(rollout.slice(confirmed).every((p) => p === 'landing_roll')).toBe(true)
    expect(rollout.at(-1)).toBe('landing_roll')
  } finally {
    vi.useRealTimers()
  }
})

it('a VATSIM line-up from 15 kt to a stop with no flight plan reads lined_up then departure_roll, never landing_roll', async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  try {
    const t0 = Date.UTC(2026, 0, 1, 12)
    const context = makeContext()
    const callsign = 'VATSIM-LINEUP'
    // 15 kt at the 0 s report, stopped aligned at the 15 s report, then rolling at 3 kt/s: 45 kt at 30 s, 90 at 45 s.
    const samples = [sampleAt(t0, 0, 15), sampleAt(t0, 15, 0), sampleAt(t0, 30, 45), sampleAt(t0, 45, 90)]
    const phases = await detectVatsimAcross(
      { callsign, context, t0, samples },
      { from: 15, to: 35 },
      async (s) => ({
        ...(await onRunway(callsign, 300 + (s - 15) * 25, 3 * (s - 15), 3)),
        departure: null,
        arrival: null,
      }),
    )
    expect(phases, phases.join(' > ')).not.toContain('landing_roll')
    const firstRoll = phases.indexOf('departure_roll')
    expect(firstRoll, phases.join(' > ')).toBeGreaterThan(0)
    expect(phases.slice(0, firstRoll).every((p) => p === 'lined_up')).toBe(true)
    expect(phases.slice(firstRoll).every((p) => p === 'departure_roll')).toBe(true)
  } finally {
    vi.useRealTimers()
  }
})

/** A VATSIM report: seconds after t0 and groundspeed in knots. */
type Report = [number, number]

/**
 * Groundspeed and its change per second where the drawn speed lies at `s`: linearly interpolated between the reports,
 * the first report's speed held before it and the last report's speed held after it (change 0 outside the reports).
 */
function drawnSpeedAt(reports: Report[], s: number): { gs: number; accel: number } {
  const first = reports[0]
  const last = reports[reports.length - 1]
  if (s < first[0]) return { gs: first[1], accel: 0 }
  if (s >= last[0]) return { gs: last[1], accel: 0 }
  for (let i = 0; i < reports.length - 1; i++) {
    const [t1, v1] = reports[i]
    const [t2, v2] = reports[i + 1]
    if (s < t2) {
      const accel = (v2 - v1) / (t2 - t1)
      return { gs: v1 + accel * (s - t1), accel }
    }
  }
  return { gs: last[1], accel: 0 }
}

/**
 * Fly detectFlightPhase once per second over `seconds.from..seconds.to` on a VATSIM feed of `reports`, building each
 * second's state from the drawn groundspeed and its change per second, and returning the phase shown each second.
 */
async function flyVatsim(
  run: { callsign: string; context: SmartSortContext; t0: number; reports: Report[]; source?: 'vatsim' | 'vnas' },
  seconds: { from: number; to: number },
  stateAt: (s: number, gs: number, accel: number) => Promise<unknown>,
): Promise<string[]> {
  const { detectFlightPhase } = await import('@/utils/aircraft/flightPhaseDetector')
  const source = run.source ?? 'vatsim'
  const shown = run.reports.map(([at, gs]) => ({ observedAt: run.t0 + at * 1000, groundspeed: gs, source }))
  const phases: string[] = []
  for (let s = seconds.from; s <= seconds.to; s++) {
    vi.setSystemTime(run.t0 + s * 1000)
    const { gs, accel } = drawnSpeedAt(run.reports, s)
    // biome-ignore lint/suspicious/noExplicitAny: partial state and observations are enough for the detector
    phases.push(detectFlightPhase((await stateAt(s, gs, accel)) as any, run.context, shown as any).phase)
  }
  return phases
}

/** Reports for a line-up: aligned at 28 kt from -15 s, slowing 28 to 0 over 0..15 s, stopped to 45 s, rolling at 3 kt/s. */
const LINEUP_REPORTS: Report[] = [
  [-15, 28],
  [0, 28],
  [15, 0],
  [30, 0],
  [45, 0],
  [60, 45],
  [75, 90],
]

/** Flies the line-up from -10 s (before the slowing pair is drawn) to 70 s with `flightPlan`. */
async function vatsimLineupPhases(
  callsign: string,
  context: SmartSortContext,
  t0: number,
  flightPlan: { departure: string | null; arrival: string | null },
): Promise<string[]> {
  return flyVatsim({ callsign, context, t0, reports: LINEUP_REPORTS }, { from: -10, to: 70 }, async (_s, gs, accel) => ({
    ...(await onRunway(callsign, 300, gs, accel)),
    ...flightPlan,
  }))
}

/** Asserts the line-up sequence: no landing roll or departing climb, lined up through the stop, departure_roll on the roll. */
function expectVatsimLineup(phases: string[]): void {
  const index = (s: number) => s + 10
  const summary = phases.join(' > ')
  expect(phases, summary).not.toContain('landing_roll')
  expect(phases, summary).not.toContain('departing_climb')
  expect(phases.slice(index(15), index(44) + 1).every((p) => p === 'lined_up'), summary).toBe(true)
  const roll = phases.findIndex((p, i) => i > index(44) && p === 'departure_roll')
  expect(roll, summary).toBeGreaterThan(index(44))
  expect(phases.slice(roll).every((p) => p === 'departure_roll'), summary).toBe(true)
  expect(phases.at(-1), summary).toBe('departure_roll')
}

it('a VATSIM departure-plan line-up aligned at about 24 kt while slowing never reads landing_roll and rolls as departure_roll', async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  try {
    const t0 = Date.UTC(2026, 0, 1, 12)
    const context = makeContext()
    const callsign = 'VATSIM-LINEUP-SLOW-PLAN'
    // Slowing from 28 to 0 kt over 0..15 s, stopped to 45 s, then rolling at 3 kt/s; aligned from the 2nd second, about
    // 24 kt, already slowing by more than 0.5 kt/s.
    const reports: Report[] = [
      [0, 28],
      [15, 0],
      [30, 0],
      [45, 0],
      [60, 45],
      [75, 90],
    ]
    const phases = await flyVatsim({ callsign, context, t0, reports }, { from: 0, to: 70 }, async (s, gs, accel) => {
      const state = await onRunway(callsign, 300, gs, accel)
      // Turning onto the runway for the first two seconds, then aligned while already slowing
      const heading = s < 2 ? 60 : 90
      return { ...state, interpolatedHeading: heading, track: heading, departure: 'KOAK', arrival: 'KLAX' }
    })
    const summary = phases.join(' > ')
    expect(phases, summary).not.toContain('landing_roll')
    expect(phases, summary).not.toContain('departing_climb')
    expect(phases.slice(15, 45).every((p) => p === 'lined_up'), summary).toBe(true)
    const roll = phases.findIndex((p, i) => i > 44 && p === 'departure_roll')
    expect(roll, summary).toBeGreaterThan(44)
    expect(phases.slice(roll).every((p) => p === 'departure_roll'), summary).toBe(true)
    expect(phases.at(-1), summary).toBe('departure_roll')
  } finally {
    vi.useRealTimers()
  }
})

it('a VATSIM line-up slowing from 28 kt to a 30 s stop and rolling with no flight plan never reads landing_roll or departing_climb', async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  try {
    const t0 = Date.UTC(2026, 0, 1, 12)
    const phases = await vatsimLineupPhases('VATSIM-LINEUP-SLOW-NOPLAN', makeContext(), t0, {
      departure: null,
      arrival: null,
    })
    expectVatsimLineup(phases)
  } finally {
    vi.useRealTimers()
  }
})

it('a no-plan VATSIM rolling takeoff slowing 25 to 18 kt then accelerating reads departure_roll, never landing_roll or departing_climb', async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  try {
    const t0 = Date.UTC(2026, 0, 1, 12)
    const context = makeContext()
    const callsign = 'VATSIM-ROLLING-NOPLAN'
    const reports: Report[] = [
      [0, 25],
      [15, 18],
      [30, 63],
      [45, 108],
    ]
    const phases = await flyVatsim({ callsign, context, t0, reports }, { from: 1, to: 40 }, async (_s, gs, accel) => ({
      ...(await onRunway(callsign, 300, gs, accel)),
      departure: null,
      arrival: null,
    }))
    const summary = phases.join(' > ')
    expect(phases, summary).not.toContain('landing_roll')
    expect(phases, summary).not.toContain('departing_climb')
    expect(phases.every((p) => p === 'departure_roll'), summary).toBe(true)
  } finally {
    vi.useRealTimers()
  }
})

it('a VATSIM arrival speeding up from 12 to 28 kt along the runway never reads departure_roll', async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  try {
    const t0 = Date.UTC(2026, 0, 1, 12)
    const context = makeContext()
    const callsign = 'VATSIM-ARRIVAL-SPEEDS-UP'
    const reports: Report[] = [
      [0, 12],
      [15, 28],
    ]
    const phases = await flyVatsim({ callsign, context, t0, reports }, { from: 0, to: 20 }, async (s, gs, accel) => {
      const state = await onRunway(callsign, 300, gs, accel)
      // Taxiing onto the runway (not aligned) for the first two seconds, then aligned along it
      const heading = s < 2 ? 60 : 90
      return { ...state, interpolatedHeading: heading, track: heading, departure: 'KLAX', arrival: 'KOAK' }
    })
    expect(phases, phases.join(' > ')).not.toContain('departure_roll')
  } finally {
    vi.useRealTimers()
  }
})

it('a VATSIM arrival-plan takeoff roll first aligned at 41 kt confirms departure_roll by 60 kt', async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  try {
    const t0 = Date.UTC(2026, 0, 1, 12)
    const context = makeContext()
    const callsign = 'VATSIM-ARRIVAL-PLAN-TAKEOFF'
    const reports: Report[] = [
      [0, 20],
      [15, 65],
      [30, 110],
      [45, 155],
    ]
    const phases = await flyVatsim({ callsign, context, t0, reports }, { from: 0, to: 14 }, async (s, gs, accel) => {
      const state = await onRunway(callsign, 300 + s * 15, gs, accel)
      // Turning onto the runway (not aligned) until the 7th second, then aligned and rolling: the gain of the 15 s
      // acceleration holds only for an aircraft first aligned at about 40 kt or more
      const heading = s < 7 ? 60 : 90
      return { ...state, interpolatedHeading: heading, track: heading, departure: 'KLAX', arrival: 'KOAK' }
    })
    const summary = phases.join(' > ')
    expect(phases, summary).not.toContain('landing_roll')
    const confirmed = phases.indexOf('departure_roll')
    expect(confirmed, summary).toBeGreaterThanOrEqual(0)
    // Drawn speed is 20 + 3 s: 60 kt at the 13th second
    expect(confirmed, summary).toBeLessThanOrEqual(13)
    expect(phases.slice(confirmed).every((p) => p === 'departure_roll'), summary).toBe(true)
    expect(phases.at(-1), summary).toBe('departure_roll')
  } finally {
    vi.useRealTimers()
  }
})

it('a VATSIM landing after an approach with a departure plan reads landing_roll slowing from 125 kt to 15 kt, below 40 kt too', async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  try {
    const t0 = Date.UTC(2026, 0, 1, 12)
    const context = makeContext()
    const callsign = 'VATSIM-LANDING-SLOW-TO-15'
    const reports: Report[] = [
      [0, 140],
      [15, 125],
      [30, 65],
      [45, 5],
    ]
    const phases = await flyVatsim({ callsign, context, t0, reports }, { from: 12, to: 43 }, async (s, gs, accel) => {
      if (s < 15) {
        return { ...(await onFinalCourse(callsign, 1.9, 615, gs, -743)), departure: 'KOAK', arrival: 'KLAX' }
      }
      return {
        ...(await onRunway(callsign, 300 + (s - 15) * 20, Math.max(0, gs), accel)),
        departure: 'KOAK',
        arrival: 'KLAX',
      }
    })
    const summary = phases.join(' > ')
    expect(phases.slice(0, 3), summary).toEqual(['short_final', 'short_final', 'short_final'])
    expect(phases, summary).not.toContain('departure_roll')
    const confirmed = phases.indexOf('landing_roll')
    expect(confirmed, summary).toBeGreaterThanOrEqual(3)
    expect(phases.slice(confirmed).every((p) => p === 'landing_roll'), summary).toBe(true)
    // Drawn speed falls below 40 kt from the 37th second
    expect(phases.slice(37 - 12).every((p) => p === 'landing_roll'), summary).toBe(true)
    expect(phases.at(-1), summary).toBe('landing_roll')
  } finally {
    vi.useRealTimers()
  }
})

it('the roll acceleration scores a deceleration at exactly 40 kt but not at 39.9 kt without an approach', async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  try {
    const t0 = Date.UTC(2026, 0, 1, 12)
    const context = makeContext()
    const samples = [sampleAt(t0, 0, 45), sampleAt(t0, 15, 40)]
    const phasesAtSpeed = (callsign: string, speed: number) =>
      detectVatsimAcross(
        { callsign, context, t0, samples },
        { from: 15, to: 18 },
        async () => ({ ...(await onRunway(callsign, 300, speed, 0)), departure: null, arrival: null }),
      )
    const at40 = await phasesAtSpeed('VATSIM-DECEL-40', 40)
    const at399 = await phasesAtSpeed('VATSIM-DECEL-39.9', 39.9)
    expect(at40, at40.join(' > ')).toContain('landing_roll')
    expect(at40.at(-1), at40.join(' > ')).toBe('landing_roll')
    expect(at399, at399.join(' > ')).not.toContain('landing_roll')
    expect(at399.at(-1), at399.join(' > ')).toBe('departure_roll')
  } finally {
    vi.useRealTimers()
  }
})

it('a 1 Hz arrival-plan takeoff turning on at 24 kt, 3 kt/s, confirms departure_roll before 40 kt to liftoff', async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  try {
    const t0 = Date.UTC(2026, 0, 1, 12)
    const context = makeContext()
    const callsign = 'VATSIM-1HZ-TAKEOFF'
    // 1 Hz reports from 24 kt at 0 s, accelerating at 3 kt/s, reaching 150 kt at the 42nd second
    const reports: Report[] = Array.from({ length: 43 }, (_, s): Report => [s, 24 + 3 * s])
    const phases = await flyVatsim({ callsign, context, t0, reports, source: 'vnas' }, { from: 0, to: 42 }, async (s, gs, accel) => {
      const state = await onRunway(callsign, 300 + s * 10, gs, accel)
      // Turning onto the runway for the first two seconds, then aligned and accelerating
      const heading = s < 2 ? 60 : 90
      return { ...state, interpolatedHeading: heading, track: heading, departure: 'KLAX', arrival: 'KOAK' }
    })
    const summary = phases.join(' > ')
    expect(phases, summary).not.toContain('landing_roll')
    const confirmed = phases.indexOf('departure_roll')
    expect(confirmed, summary).toBeGreaterThanOrEqual(0)
    // Drawn speed is 24 + 3 s: below 40 kt through the 5th second
    expect(confirmed, summary).toBeLessThanOrEqual(5)
    expect(phases.slice(confirmed).every((p) => p === 'departure_roll'), summary).toBe(true)
    expect(phases.at(-1), summary).toBe('departure_roll')
  } finally {
    vi.useRealTimers()
  }
})

it('a 1 Hz landing, plan departs here, first seen at 98 kt on rollout reads landing_roll, never departure_roll after', async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  try {
    const t0 = Date.UTC(2026, 0, 1, 12)
    const context = makeContext()
    const callsign = 'VATSIM-1HZ-LANDING'
    // 1 Hz reports from 98 kt at 0 s, slowing at 3 kt/s down past 15 kt at the 28th second
    const reports: Report[] = Array.from({ length: 29 }, (_, s): Report => [s, 98 - 3 * s])
    const phases = await flyVatsim({ callsign, context, t0, reports, source: 'vnas' }, { from: 0, to: 28 }, async (s, gs, accel) => ({
      ...(await onRunway(callsign, 300 + s * 20, Math.max(0, gs), accel)),
      departure: 'KOAK',
      arrival: 'KLAX',
    }))
    const summary = phases.join(' > ')
    const confirmed = phases.indexOf('landing_roll')
    expect(confirmed, summary).toBeGreaterThanOrEqual(0)
    expect(phases.slice(confirmed), summary).not.toContain('departure_roll')
    expect(phases.at(-1), summary).toBe('landing_roll')
  } finally {
    vi.useRealTimers()
  }
})

/** Metres of latitude per degree, the scale `rawFrame` places an aircraft north of the runway with. */
const M_PER_DEG_LAT = 111320

/**
 * An aircraft state placed `eastM` and `northM` from the 09 threshold, `aglFt` above the field. Defaults to one taxiing
 * well clear of the runway, with neither end of its plan at this airport.
 */
interface RawFrame {
  eastM: number
  northM: number
  aglFt: number
  gs: number
  heading: number
  track: number
  fpm: number
  accel: number
  departure: string | null
  arrival: string | null
}

const RAW_DEFAULTS: RawFrame = {
  eastM: 1500,
  northM: 300,
  aglFt: 0,
  gs: 10,
  heading: 0,
  track: 0,
  fpm: 0,
  accel: 0,
  departure: 'KLAX',
  arrival: 'KSEA',
}

/** What the detector reports on first sight of an aircraft, which is the instantaneous label. */
async function firstSight(callsign: string, frame: Partial<RawFrame>) {
  const { detectFlightPhase } = await import('@/utils/aircraft/flightPhaseDetector')
  const f = { ...RAW_DEFAULTS, ...frame }
  const lat = LAT0 + f.northM / M_PER_DEG_LAT
  const lon = LON0 + f.eastM / M_PER_DEG_LON
  const aircraft = {
    callsign,
    interpolatedLatitude: lat,
    interpolatedLongitude: lon,
    interpolatedAltitude: await ellipsoidalAltitude(lat, lon, 10 + f.aglFt),
    interpolatedGroundspeed: f.gs,
    interpolatedHeading: f.heading,
    track: f.track,
    verticalRate: f.fpm / 3.28084,
    acceleration: f.accel,
    departure: f.departure,
    arrival: f.arrival,
    displayTime: Date.UTC(2026, 0, 1, 12),
  }
  // biome-ignore lint/suspicious/noExplicitAny: partial state is enough for the detector
  return detectFlightPhase(aircraft as any, makeContext())
}

const NO_PLAN = { departure: null, arrival: null }
const ARRIVING = { departure: 'KLAX', arrival: 'KOAK' }
const DEPARTING = { departure: 'KOAK', arrival: 'KLAX' }
const ON_RUNWAY = { eastM: 1500, northM: 0, heading: 90, track: 90 }
const PATTERN = { eastM: 1500, northM: 2000, aglFt: 1000, gs: 90, heading: 270, track: 270, ...NO_PLAN }
const DISTANT = { eastM: 0, northM: 15000, aglFt: 3000, gs: 200, heading: 180, track: 180 }
const CLIMB_OUT = { eastM: 4000, northM: 0, aglFt: 500, gs: 140, heading: 90, track: 90, fpm: 1000 }
const BASE_TO_FINAL = { eastM: -1852, northM: 0, aglFt: 300, gs: 110, heading: 117, track: 117, fpm: -500 }
const finalAt = (distNm: number) => ({ eastM: -distNm * 1852, northM: 0, aglFt: 300, gs: 130, heading: 90, track: 90 })

const RAW_CASES: Array<[string, Partial<RawFrame>, string, string | null]> = [
  // Ground, off the runway
  ['pushback: slow with the track behind the heading', { gs: 4, track: 180 }, 'pushback', null],
  ['taxi, not pushback, above the pushback speed', { gs: 9, track: 180 }, 'active_taxi', null],
  ['taxi just above the stopped speed', { gs: 3 }, 'active_taxi', null],
  ['stopped just below the stopped speed', { gs: 1 }, 'stopped_taxi', null],
  ['holding short: stopped 330 ft from a threshold', { eastM: 0, northM: 100, gs: 1 }, 'holding_short', '09'],
  ['stopped, not holding short, 660 ft from a threshold', { eastM: 0, northM: 200, gs: 1 }, 'stopped_taxi', null],
  ['moving 330 ft from a threshold is taxiing', { eastM: 0, northM: 100, gs: 3 }, 'active_taxi', null],
  ['ground below 40 kt', { gs: 39 }, 'active_taxi', null],
  ['not ground above 40 kt', { gs: 41 }, 'unknown', null],
  ['ground below 100 ft above the field', { aglFt: 90 }, 'active_taxi', null],
  ['not ground above 100 ft above the field', { aglFt: 110 }, 'unknown', null],
  // Runway surface
  ['crossing the runway is taxiing', { eastM: 1500, northM: 0 }, 'active_taxi', null],
  ['lined up below roll speed', { ...ON_RUNWAY, gs: 14 }, 'lined_up', '09'],
  ['rolling at roll speed', { ...ON_RUNWAY, gs: 16 }, 'departure_roll', '09'],
  ['accelerating on the runway', { ...ON_RUNWAY, ...ARRIVING, gs: 30, accel: 0.6 }, 'departure_roll', '09'],
  ['slowing on the runway', { ...ON_RUNWAY, ...DEPARTING, gs: 30, accel: -0.6 }, 'landing_roll', '09'],
  ['steady arrival below 60 kt', { ...ON_RUNWAY, ...ARRIVING, gs: 30, accel: -0.4 }, 'landing_roll', '09'],
  ['steady arrival above 60 kt', { ...ON_RUNWAY, ...ARRIVING, gs: 70, accel: 0.4 }, 'landing_roll', '09'],
  ['steady departure above 60 kt', { ...ON_RUNWAY, ...DEPARTING, gs: 70 }, 'departure_roll', '09'],
  ['steady departure below 60 kt', { ...ON_RUNWAY, ...DEPARTING, gs: 30 }, 'departure_roll', '09'],
  ['steady with no plan', { ...ON_RUNWAY, ...NO_PLAN, gs: 30 }, 'departure_roll', '09'],
  // Finals
  ['short final inside 2 nm', finalAt(1.9), 'short_final', '09'],
  ['long final outside 2 nm', finalAt(2.1), 'long_final', '09'],
  ['long final inside 6 nm', { ...finalAt(5.9), aglFt: 1500 }, 'long_final', '09'],
  ['no final outside 6 nm', { ...finalAt(6.1), aglFt: 1500 }, 'unknown', null],
  ['climbing on the course beyond 2 nm is not final', { ...finalAt(3), fpm: 300 }, 'departing_climb', null],
  ['base to final: close, heading inbound, descending', BASE_TO_FINAL, 'long_final', '09'],
  ['no base to final when level', { ...BASE_TO_FINAL, fpm: 0 }, 'unknown', null],
  // Climbing
  ['climbing out on the runway heading', CLIMB_OUT, 'departing_climb', '09'],
  ['climbing off a runway end below the field', { ...CLIMB_OUT, aglFt: -20, gs: 150, fpm: 1800 }, 'departing_climb', '09'],
  ['climbing turned away shows no runway', { ...CLIMB_OUT, heading: 180, track: 180 }, 'departing_climb', null],
  ['not departing when the climb rate is below 200 fpm', { ...CLIMB_OUT, fpm: 150 }, 'unknown', null],
  ['not departing beyond 10 nm', { ...CLIMB_OUT, eastM: 11 * 1852 }, 'unknown', null],
  // Pattern
  ['pattern: low, near, pointing at no runway', PATTERN, 'pattern', null],
  ['pattern for a plan back to its own field', { ...PATTERN, departure: 'KSEA', arrival: 'KSEA' }, 'pattern', null],
  ['no pattern for a plan between other fields', { ...PATTERN, departure: 'KLAX', arrival: 'KSEA' }, 'unknown', null],
  ['pattern inside 5 nm', { ...PATTERN, northM: 4.9 * 1852, eastM: 0 }, 'pattern', null],
  ['no pattern outside 5 nm', { ...PATTERN, northM: 5.1 * 1852, eastM: 0 }, 'unknown', null],
  ['pattern below 2000 ft', { ...PATTERN, aglFt: 1990 }, 'pattern', null],
  ['no pattern above 2000 ft', { ...PATTERN, aglFt: 2010 }, 'unknown', null],
  // Distant arrival
  ['distant arrival: heading to the airport it is filed to', { ...DISTANT, ...ARRIVING }, 'distant_arrival', null],
  ['distant arrival: descending toward the airport', { ...DISTANT, fpm: -300 }, 'distant_arrival', null],
  ['no distant arrival descending less than 200 fpm', { ...DISTANT, fpm: -150 }, 'unknown', null],
  ['distant arrival 44 deg off the airport bearing', { ...DISTANT, ...ARRIVING, heading: 224 }, 'distant_arrival', null],
  ['no distant arrival 46 deg off the airport bearing', { ...DISTANT, ...ARRIVING, heading: 226 }, 'unknown', null],
]

it.each(RAW_CASES)('raw detection, %s', async (name, frame, phase, runway) => {
  const result = await firstSight(`RAW ${name}`, frame)
  expect({ phase: result.phase, runway: result.runway }).toEqual({ phase, runway })
})

/** Runs the detector once a second on the states of one source, returning the phase shown each second. */
async function detectFrom(
  source: 'vatsim' | 'vnas',
  seconds: number,
  stateAt: (s: number) => Promise<{ interpolatedAltitude: number; interpolatedGroundspeed: number }>,
): Promise<string[]> {
  const { detectFlightPhase } = await import('@/utils/aircraft/flightPhaseDetector')
  const startAt = Date.now()
  const phases: string[] = []
  for (let s = 0; s < seconds; s++) {
    vi.setSystemTime(startAt + s * 1000)
    const state = await stateAt(s)
    const own = source === 'vatsim' ? { heightAboveGround: null, inContact: null, isOnGround: null } : {}
    const aircraft = { ...state, ...own, reportedAltitude: state.interpolatedAltitude, displayTime: Date.now() }
    const shown = [2, 1, 0].map((back) => ({
      observedAt: Date.now() - back * (source === 'vatsim' ? 15000 : 1000),
      groundspeed: state.interpolatedGroundspeed,
      altitude: state.interpolatedAltitude,
      source,
    }))
    // biome-ignore lint/suspicious/noExplicitAny: partial state and observations are enough for the detector
    phases.push(detectFlightPhase(aircraft as any, makeContext(), shown as any).phase)
  }
  vi.setSystemTime(startAt + seconds * 1000)
  return phases
}

it('a replay seek 30 minutes on, from short final to a line-up, reads lined_up', async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  try {
    vi.setSystemTime(Date.UTC(2026, 0, 1, 12))
    const final = await detectFrom('vnas', 10, () => onFinalCourse('SEEK-ON', 1.5, 480, 130, -700))
    expect(final.at(-1)).toBe('short_final')
    vi.setSystemTime(Date.now() + 30 * 60_000)
    const lined = await detectFrom('vnas', 10, () => onRunway('SEEK-ON', 300, 8, 0))
    expect(lined, lined.join(' > ')).toEqual(lined.map(() => 'lined_up'))
  } finally {
    vi.useRealTimers()
  }
})

it('a vNAS line-up whose feed is lost reads go_around on a circuit flown under VATSIM', async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  try {
    vi.setSystemTime(Date.UTC(2026, 0, 1, 12))
    const callsign = 'CIRCUIT'
    const lined = await detectFrom('vnas', 10, () => onRunway(callsign, 300, 0, 0))
    expect(lined.at(-1)).toBe('lined_up')
    await detectFrom('vatsim', 40, (s) => onFinalCourse(callsign, -3, 10 + s * 25, 100, 1500))
    const final = await detectFrom('vatsim', 20, () => onFinalCourse(callsign, 1.5, 480, 100, -600))
    expect(final.at(-1)).toBe('short_final')
    const climb = await detectFrom('vatsim', 8, () => onFinalCourse(callsign, 1, 400, 100, 1500))
    expect(climb.at(-1), climb.join(' > ')).toBe('go_around')
  } finally {
    vi.useRealTimers()
  }
})
