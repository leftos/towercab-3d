// @vitest-environment node
/**
 * A remote browser maps the host's WebSocket observation into the timeline observation, carrying the height above
 * ground when the host sends it and leaving it absent when the key is missing (an older host, or a source without
 * a height). The host relays ground track, vertical rate and ground state as unknown when its source gives none,
 * so the remote timeline derives them from positions the way the host does.
 */
import { describe, expect, it, vi } from 'vitest'
import type { AircraftMetadata, AircraftObservation, RemoteObservationData } from '@/types'

const { invoke } = vi.hoisted(() => ({ invoke: vi.fn() }))
vi.mock('@tauri-apps/api/core', () => ({ invoke }))

type RemoteModule = typeof import('@/hooks/useRemoteObservations')
type ServiceModule = typeof import('@/services/SettingsSharedWorkerService')
type TimelineModule = typeof import('@/stores/aircraftTimelineStore')

const NOW = 1_700_000_000_000

// The modules load at the top level, where collection runs them with no timeout (tests/setup/hookBudget.ts).
// vnasStore registers a removal listener at module init; loading it first resolves the store import cycle in the
// order the app does.
await import('@/stores/vnasStore')
const { toTimelineObservation }: RemoteModule = await import('@/hooks/useRemoteObservations')
const { settingsSharedWorkerService, toRemoteObservation }: ServiceModule = await import(
  '@/services/SettingsSharedWorkerService'
)
const { useAircraftTimelineStore }: TimelineModule = await import('@/stores/aircraftTimelineStore')
const { restingHeightFor } = await import('@/utils/aircraft/restingHeight')

const METADATA: AircraftMetadata = {
  cid: 1234567,
  aircraftType: 'B738',
  transponder: '1200',
  departure: 'KLAX',
  arrival: 'KOAK',
}

function wireObservation(extra: Partial<RemoteObservationData> = {}): RemoteObservationData {
  return {
    callsign: 'DAL123',
    latitude: 37.72,
    longitude: -122.22,
    altitude: 10,
    heading: 90,
    groundspeed: 140,
    groundTrack: 90,
    verticalRate: 0,
    onGround: false,
    pitch: null,
    roll: null,
    source: 'vnas',
    observedAt: NOW - 500,
    receivedAt: NOW - 400,
    typeCode: 'B738',
    origin: 'KLAX',
    destination: 'KOAK',
    flightRules: null,
    ...extra,
  }
}

function hostObservation(
  source: AircraftObservation['source'],
  extra: Partial<AircraftObservation> = {},
): AircraftObservation {
  return {
    latitude: 37.72,
    longitude: -122.22,
    altitude: 10,
    heading: 90,
    groundspeed: 140,
    groundTrack: null,
    headingIsTrue: source === 'vnas' || source === 'vatsim',
    onGround: null,
    pitch: null,
    roll: null,
    verticalRate: null,
    observedAt: NOW - 500,
    receivedAt: NOW - 400,
    source,
    displayDelay: 0,
    ...extra,
  }
}

function relay(observation: AircraftObservation): RemoteObservationData {
  return toRemoteObservation({ callsign: 'DAL123', observation, metadata: METADATA })
}

describe('toRemoteObservation', () => {
  it('relays a VATSIM observation with unknown ground track, vertical rate and ground state', () => {
    const remote = relay(hostObservation('vatsim'))
    expect(remote.groundTrack).toBeNull()
    expect(remote.verticalRate).toBeNull()
    expect(remote.onGround).toBeNull()
  })

  it('relays a RealTraffic observation as reported', () => {
    const remote = relay(
      hostObservation('realtraffic', {
        groundTrack: 87,
        verticalRate: -640,
        onGround: false,
        pitch: 1.5,
        roll: -3.5,
      }),
    )
    expect(remote.groundTrack).toBe(87)
    expect(remote.verticalRate).toBe(-640)
    expect(remote.onGround).toBe(false)
    expect(remote.pitch).toBe(1.5)
    expect(remote.roll).toBe(-3.5)
  })

  it('relays a vNAS observation with its ground track, ground state and height above ground', () => {
    const remote = relay(
      hostObservation('vnas', {
        groundTrack: 90,
        verticalRate: null,
        onGround: true,
        heightAboveGround: 1.25,
      }),
    )
    expect(remote.groundTrack).toBe(90)
    expect(remote.verticalRate).toBeNull()
    expect(remote.onGround).toBe(true)
    expect(remote.heightAboveGround).toBe(1.25)
  })

  it('relays the flag of a seeded groundspeed', () => {
    expect(relay(hostObservation('vnas', { groundspeedIsSeed: true })).groundspeedIsSeed).toBe(true)
  })

  it('leaves the flag undefined for a measured groundspeed', () => {
    expect(relay(hostObservation('vnas')).groundspeedIsSeed).toBeUndefined()
  })
})

describe('toTimelineObservation', () => {
  it('carries heightAboveGround into the observation', () => {
    const { callsign, observation } = toTimelineObservation(wireObservation({ heightAboveGround: 1.25 }), NOW)
    expect(callsign).toBe('DAL123')
    expect(observation.heightAboveGround).toBe(1.25)
  })

  it('leaves heightAboveGround absent when the message has no such key', () => {
    const { observation } = toTimelineObservation(wireObservation(), NOW)
    expect(observation.heightAboveGround).toBeUndefined()
    expect(observation.receivedAt).toBe(NOW)
  })

  it('carries groundspeedIsSeed into the observation', () => {
    const { observation } = toTimelineObservation(wireObservation({ groundspeedIsSeed: true }), NOW)
    expect(observation.groundspeedIsSeed).toBe(true)
  })

  it('leaves groundspeedIsSeed absent when the message has no such key', () => {
    const { observation } = toTimelineObservation(wireObservation(), NOW)
    expect(observation.groundspeedIsSeed).toBeUndefined()
  })

  it('leaves groundspeedIsSeed absent when the message has it null', () => {
    const { observation } = toTimelineObservation(wireObservation({ groundspeedIsSeed: null }), NOW)
    expect(observation.groundspeedIsSeed).toBeUndefined()
  })

  it('keeps the three unknown values null', () => {
    const wire = wireObservation({ groundTrack: null, verticalRate: null, onGround: null })
    const { observation } = toTimelineObservation(wire, NOW)
    expect(observation.groundTrack).toBeNull()
    expect(observation.verticalRate).toBeNull()
    expect(observation.onGround).toBeNull()
  })

  it('reads a message without the three keys as null', () => {
    const legacy: Record<string, unknown> = { ...wireObservation() }
    delete legacy.groundTrack
    delete legacy.verticalRate
    delete legacy.onGround
    const { observation } = toTimelineObservation(legacy as unknown as RemoteObservationData, NOW)
    expect(observation.groundTrack).toBeNull()
    expect(observation.verticalRate).toBeNull()
    expect(observation.onGround).toBeNull()
  })
})

describe('host to remote round trip', () => {
  const cases: Array<{ name: string; observation: AircraftObservation }> = [
    { name: 'VATSIM', observation: hostObservation('vatsim') },
    {
      name: 'vNAS',
      observation: hostObservation('vnas', {
        groundTrack: 90,
        verticalRate: null,
        onGround: true,
        heightAboveGround: 1.25,
      }),
    },
    {
      name: 'vNAS with a seeded groundspeed',
      observation: hostObservation('vnas', {
        groundTrack: 90,
        verticalRate: null,
        onGround: true,
        heightAboveGround: 1.25,
        groundspeedIsSeed: true,
      }),
    },
    {
      name: 'RealTraffic',
      observation: hostObservation('realtraffic', {
        groundTrack: 87,
        verticalRate: -640,
        onGround: false,
        pitch: 1.5,
        roll: -3.5,
      }),
    },
  ]

  for (const { name, observation } of cases) {
    it(`carries ${name} fields back unchanged`, () => {
      const remote = toRemoteObservation({ callsign: 'DAL123', observation, metadata: METADATA })
      const roundTripped = toTimelineObservation(remote, NOW).observation
      expect(roundTripped.groundTrack).toBe(observation.groundTrack)
      expect(roundTripped.verticalRate).toBe(observation.verticalRate)
      expect(roundTripped.onGround).toBe(observation.onGround)
      expect(roundTripped.heightAboveGround).toBe(observation.heightAboveGround)
      expect(roundTripped.groundspeedIsSeed).toBe(observation.groundspeedIsSeed)
      expect(roundTripped.pitch).toBe(observation.pitch)
      expect(roundTripped.roll).toBe(observation.roll)
    })
  }
})

describe('resting heights a remote screen learns from relayed samples', () => {
  const type = 'AT76'
  const restFt = 9
  const metres = restFt * 0.3048

  /** Relay three stopped vNAS samples from second `fromS` to the timeline store, as a remote browser files them. */
  function relayStopped(callsign: string, fromS: number, extra: Partial<AircraftObservation> = {}): void {
    for (let t = fromS; t < fromS + 3; t++) {
      const observation = hostObservation('vnas', {
        groundspeed: 0,
        onGround: true,
        heightAboveGround: metres,
        observedAt: NOW + t * 1000,
        ...extra,
      })
      const remote = toRemoteObservation({ callsign, observation, metadata: { ...METADATA, aircraftType: type } })
      useAircraftTimelineStore.getState().addObservationBatch([toTimelineObservation(remote, NOW + t * 1000)])
    }
  }

  it('learns nothing from seeded samples and learns from measured ones', () => {
    useAircraftTimelineStore.getState().clear()
    relayStopped('SEED753', 0, { groundspeedIsSeed: true })
    expect(restingHeightFor('SEED753', type)).toBeNull()

    relayStopped('SEED753', 3)
    expect(restingHeightFor('SEED753', type)).toBeCloseTo(metres, 9)
  })
})

describe('broadcastObservations', () => {
  it('sends the host observation to remote browsers with its unknown values null', async () => {
    const input = hostObservation('vatsim')
    const expected = toRemoteObservation({ callsign: 'DAL123', observation: input, metadata: METADATA })
    globalThis.window = { __TAURI_INTERNALS__: {} } as unknown as Window & typeof globalThis

    let resolveCall: (call: { cmd: string; args: unknown }) => void = () => {}
    const called = new Promise<{ cmd: string; args: unknown }>((resolve) => {
      resolveCall = resolve
    })
    invoke.mockReset()
    invoke.mockImplementation((cmd: string, args?: unknown) => {
      resolveCall({ cmd, args })
      return Promise.resolve()
    })

    settingsSharedWorkerService.broadcastObservations([{ callsign: 'DAL123', observation: input, metadata: METADATA }])

    const { cmd, args } = await called
    expect(cmd).toBe('broadcast_observations')
    const payload = args as { observations: RemoteObservationData[] }
    expect(payload.observations[0]).toEqual(expected)
    expect(payload.observations[0].groundTrack).toBeNull()
    expect(payload.observations[0].verticalRate).toBeNull()
    expect(payload.observations[0].onGround).toBeNull()
  })
})

describe('VATSIM pushback through the relay round trip', () => {
  it('interpolates the derived westbound ground track between two reports', () => {
    useAircraftTimelineStore.getState().clear()
    const metresPerDegreeLongitude = 111_320 * Math.cos((37.72 * Math.PI) / 180)
    const first = hostObservation('vatsim', {
      latitude: 37.72,
      longitude: -122.22,
      observedAt: NOW,
      receivedAt: NOW + 1_000,
    })
    const second = hostObservation('vatsim', {
      latitude: 37.72,
      longitude: -122.22 - 20 / metresPerDegreeLongitude,
      observedAt: NOW + 15_000,
      receivedAt: NOW + 16_000,
    })

    for (const [host, receivedAt] of [
      [first, NOW],
      [second, NOW + 15_000],
    ] as const) {
      const remote = toRemoteObservation({ callsign: 'PUSH1', observation: host, metadata: METADATA })
      const { callsign, observation, metadata } = toTimelineObservation(remote, receivedAt)
      useAircraftTimelineStore.getState().addObservation(callsign, observation, metadata)
    }

    const result = useAircraftTimelineStore.getState().getInterpolatedState('PUSH1', NOW + 7_500 + 17_000)
    expect(result).not.toBeNull()
    const track = result?.groundTrack
    expect(track).not.toBeNull()
    const differenceFromWest = Math.abs((((track ?? 0) - 270 + 540) % 360) - 180)
    expect(differenceFromWest).toBeLessThanOrEqual(5)
  })
})
